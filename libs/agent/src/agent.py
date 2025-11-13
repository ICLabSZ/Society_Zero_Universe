"""公开的 Agent 入口。"""

from __future__ import annotations

import inspect
from typing import TYPE_CHECKING, Any, AsyncGenerator, Awaitable, Callable, Iterable, List, Optional

from .loop import LiteLLMService, LoopState
from .events import BaseEvent, LoopInput
from .plugins import (
    BasePlugin,
    InMemoryStateBackend,
    PluginManager,
    StateBackend,
)
from .runtime import ConversationRuntime
from .session import SessionData, SessionStore
from .session_repository import SessionRepository
from .tool_service import Tool, ToolService, tool
from .config import LLMConfig, load_llm_config
from .state_coordinator import StateCoordinator
from .turn_aggregator import TurnAggregator
from .turn_persistence import TurnPersistence
from .chunks import BaseChunk, ToolChunk
from .user_attachments import UserAttachment, render_user_prompt

if TYPE_CHECKING:  # pragma: no cover
    from .runtime import ConversationContext
    from .events import ToolCallRequest


class ChatSession:
    def __init__(
        self,
        session: SessionData,
        *,
        session_store: SessionStore,
        tool_service: ToolService,
        plugin_manager: PluginManager,
        llm_service: LiteLLMService,
        auto_execute_tools: bool,
        role: Optional[str] = None,
        instructions: Optional[List[str]] = None,
        tool_execution_decider: Optional[
            Callable[["ConversationContext", "ToolCallRequest"], Awaitable[bool] | bool]
        ] = None,
        initialized: bool = False,
        state_coordinator: Optional[StateCoordinator] = None,
        turn_aggregator: Optional[TurnAggregator] = None,
        turn_persistence: Optional[TurnPersistence] = None,
        session_repository: SessionRepository,
    ) -> None:
        self._session = session
        self._session_store = session_store
        self._tool_service = tool_service
        self._initialized = initialized
        self._auto_execute_tools = auto_execute_tools
        self._session_repository = session_repository
        self._runtime = ConversationRuntime(
            session_store=session_store,
            tool_service=tool_service,
            plugin_manager=plugin_manager,
            llm=llm_service,
            role=role,
            instructions=instructions,
            auto_execute_tools=auto_execute_tools,
            tool_execution_decider=tool_execution_decider,
            state_coordinator=state_coordinator,
            turn_aggregator=turn_aggregator,
            turn_persistence=turn_persistence,
            session_repository=self._session_repository,
        )
        self._state_coordinator = state_coordinator

    @property
    def session_id(self) -> str:
        return self._session.session_id

    @property
    def metadata(self) -> dict:
        return self._session.metadata

    async def _build_loop_state(
        self,
        prompt: Optional[str],
        *,
        resume: bool,
    ) -> LoopState:
        checkpoint = await self._session_repository.get_checkpoint(self.session_id)
        if resume and not checkpoint:
            raise ValueError("no checkpoint available to resume")

        if checkpoint:
            base_state = LoopState.from_checkpoint(checkpoint)
        else:
            base_state = LoopState(
                session_id=self.session_id,
                user_prompt=prompt or "",
                turn=1,
                messages=[],
            )

        if resume:
            next_turn = base_state.turn
        else:
            next_turn = base_state.turn + 1 if checkpoint else 1

        user_prompt = prompt or base_state.user_prompt
        messages = list(base_state.messages)
        prompt_bundle = self._tool_service.build_prompt_bundle()
        available_tools = prompt_bundle.llm_tools
        stream_arguments = self._tool_service.stream_arguments_map()
        tool_context_index = prompt_bundle.context_index
        if resume:
            pending_tool_calls = list(base_state.pending_tool_calls)
            reminder_cache = {
                key: list(entries)
                for key, entries in base_state.reminder_cache.items()
            }
        else:
            pending_tool_calls = []
            reminder_cache = {}

        return LoopState(
            session_id=self.session_id,
            user_prompt=user_prompt,
            turn=next_turn,
            messages=messages,
            available_tools=available_tools,
            tool_context_index=tool_context_index,
            pending_tool_calls=pending_tool_calls,
            tool_stream_arguments=stream_arguments,
            reminder_cache=reminder_cache,
        )

    async def chat(
        self,
        prompt: str,
        *,
        metadata: Optional[dict] = None,
    ) -> AsyncGenerator:
        state = await self._build_loop_state(prompt, resume=False)
        self._session.metadata["turn"] = state.turn
        generator = self._runtime.start(
            session=self._session,
            prompt=prompt,
            metadata=metadata,
            state=state,
            initialize_session=not self._initialized,
            resume=False,
        )
        self._initialized = True
        return generator

    async def stream_chat(
        self,
        prompt: str,
        *,
        metadata: Optional[dict] = None,
        attachments: Optional[List[UserAttachment]] = None,
        tool_handler: Optional[
            Callable[["ToolCallRequest"], Awaitable[Any] | Any]
        ] = None,
    ) -> AsyncGenerator[BaseChunk, None]:
        attachment_list = list(attachments or [])
        prompt_for_llm = (
            render_user_prompt(prompt, attachment_list)
            if attachment_list
            else prompt
        )
        self._runtime.prepare_user_turn(
            original_content=prompt,
            attachments=attachment_list,
            llm_prompt=prompt_for_llm,
        )
        generator = await self.chat(prompt_for_llm, metadata=metadata)

        async def iterator() -> AsyncGenerator[BaseChunk, None]:
            pending: LoopInput | None = None
            try:
                while True:
                    chunk: BaseChunk = await generator.asend(pending)
                    pending = None
                    yield chunk

                    if isinstance(chunk, ToolChunk) and chunk.stage == "request":
                        pending = await self._resolve_tool_request(tool_handler)
            except StopAsyncIteration:
                return

        return iterator()

    async def resume(
        self,
        *,
        metadata: Optional[dict] = None,
    ) -> AsyncGenerator:
        state = await self._build_loop_state(None, resume=True)
        self._session.metadata["turn"] = state.turn
        self._initialized = True
        generator = self._runtime.start(
            session=self._session,
            prompt=state.user_prompt,
            metadata=metadata,
            state=state,
            initialize_session=False,
            resume=True,
        )
        return generator

    async def _resolve_tool_request(
        self,
        tool_handler: Optional[Callable[["ToolCallRequest"], Awaitable[Any] | Any]],
    ) -> LoopInput:
        pending = self._runtime.current_tool_request()
        if pending is None:
            return LoopInput()

        request, turn = pending

        decision: Any = None
        if tool_handler is not None:
            decision = tool_handler(request)
            if inspect.isawaitable(decision):
                decision = await decision

        if isinstance(decision, LoopInput):
            return decision
        if isinstance(decision, BaseEvent):
            return LoopInput(tool_result_event=decision)
        if isinstance(decision, bool):
            if decision:
                tool_event = await self._execute_tool(turn, request)
                return LoopInput(tool_result_event=tool_event)
            return LoopInput()
        if decision not in (None, False):
            raise TypeError(
                "tool_handler must return bool, LoopInput, BaseEvent, or None"
            )

        if self._auto_execute_tools:
            return LoopInput()
        if tool_handler is None:
            raise RuntimeError(
                "tool_handler is required when auto_execute_tools is disabled"
            )
        return LoopInput()

    async def _execute_tool(
        self, turn: int, request: "ToolCallRequest"
    ) -> BaseEvent:
        return await self._tool_service.execute(
            self.session_id,
            turn,
            request.name,
            request.arguments,
            request_id=request.request_id,
        )


class Agent:
    """负责装配依赖并暴露对外接口。"""

    def __init__(
        self,
        *,
        session_store: Optional[SessionStore] = None,
        tool_service: Optional[ToolService] = None,
        plugins: Optional[Iterable[BasePlugin]] = None,
        llm_base_url: Optional[str] = None,
        llm_model: Optional[str] = None,
        llm_api_key: Optional[str] = None,
        llm_service: LiteLLMService | None = None,
        llm_config: LLMConfig | None = None,
        llm_provider="openai",
        auto_execute_tools: bool = True,
        role: Optional[str] = None,
        instructions: Optional[List[str]] = None,
        tool_execution_decider: Optional[
            Callable[["ConversationContext", "ToolCallRequest"], Awaitable[bool] | bool]
        ] = None,
        tools: Optional[Iterable[Callable[..., Awaitable[Any]] | Tool]] = None,
        plugin_state_backend: Optional[StateBackend] = None,
        state_coordinator: Optional[StateCoordinator] = None,
        turn_aggregator: Optional[TurnAggregator] = None,
        turn_persistence: Optional[TurnPersistence] = None,
        session_repository: SessionRepository,
    ) -> None:
        store = session_store or session_repository.store
        if session_repository.store is not store:
            raise ValueError("session_repository 的底层存储与提供的 session_store 不匹配")
        self._session_store = store
        self._session_repository = session_repository
        self._tool_service = tool_service or ToolService()
        self._plugins = list(plugins or [])
        backend = plugin_state_backend or InMemoryStateBackend()
        self._plugin_manager = PluginManager(self._tool_service, state_backend=backend)
        self._plugins_initialized = False
        self._state_coordinator = state_coordinator
        if llm_service is None:
            config = llm_config or load_llm_config()
            base_url = llm_base_url or config.base_url
            model = llm_model or config.model
            api_key = llm_api_key or config.api_key
            llm_service = LiteLLMService(
                base_url=base_url,
                model=model,
                api_key=api_key,
                provider=llm_provider,
            )
        self._llm_service = llm_service
        self._role = role
        self._instructions = instructions
        self._auto_execute_tools = auto_execute_tools
        self._tool_execution_decider = tool_execution_decider
        self._turn_aggregator = turn_aggregator or TurnAggregator()
        self._turn_persistence = turn_persistence

        if tools:
            for entry in tools:
                self._tool_service.register(entry)

    async def _ensure_plugins_ready(self) -> None:
        if not self._plugins_initialized:
            if self._plugins:
                await self._plugin_manager.setup_plugins(self._plugins)
            self._plugins_initialized = True

    async def start_session(
        self,
        *,
        metadata: Optional[dict] = None,
    ) -> ChatSession:
        await self._ensure_plugins_ready()
        session = await self._session_store.create(metadata=metadata)
        if metadata:
            session.metadata.update(metadata)
        return ChatSession(
            session,
            session_store=self._session_store,
            tool_service=self._tool_service,
            plugin_manager=self._plugin_manager,
            llm_service=self._llm_service,
            role=self._role,
            instructions=self._instructions,
            auto_execute_tools=self._auto_execute_tools,
            tool_execution_decider=self._tool_execution_decider,
            initialized=False,
            state_coordinator=self._state_coordinator,
            turn_aggregator=self._turn_aggregator,
            turn_persistence=self._turn_persistence,
            session_repository=self._session_repository,
        )

    async def resume_session(
        self,
        session_id: str,
        *,
        metadata: Optional[dict] = None,
    ) -> ChatSession:
        await self._ensure_plugins_ready()
        session = await self._session_store.load(session_id)
        if metadata:
            session.metadata.update(metadata)
        return ChatSession(
            session,
            session_store=self._session_store,
            tool_service=self._tool_service,
            plugin_manager=self._plugin_manager,
            llm_service=self._llm_service,
            role=self._role,
            instructions=self._instructions,
            auto_execute_tools=self._auto_execute_tools,
            tool_execution_decider=self._tool_execution_decider,
            initialized=bool(session.events),
            state_coordinator=self._state_coordinator,
            turn_aggregator=self._turn_aggregator,
            turn_persistence=self._turn_persistence,
            session_repository=self._session_repository,
        )

    @property
    def tool_service(self) -> ToolService:
        return self._tool_service

    @property
    def session_store(self) -> SessionStore:
        return self._session_store

    @property
    def plugin_manager(self) -> Optional["PluginManager"]:
        """暴露 PluginManager 供外部访问 (如状态聚合)"""
        return self._plugin_manager

    async def shutdown(self) -> None:
        await self._tool_service.close()
