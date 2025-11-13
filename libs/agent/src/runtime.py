"""会话运行时。"""
from __future__ import annotations

import asyncio
import json
import textwrap
from contextlib import suppress
from dataclasses import dataclass, field, replace
from typing import Any, AsyncGenerator, Awaitable, Callable, Dict, Iterable, List, Optional, Tuple, TYPE_CHECKING

if TYPE_CHECKING:  # pragma: no cover
    from .plugins.manager import PluginManager

from .prompts import DEFAULT_ROLE, DEFAULT_GUIDELINES
from .events import (
    BaseEvent,
    EventKind,
    LoopInput,
    LoopStep,
    ToolCallRequest,
    feature_event,
    system_event,
    tool_result_event,
    user_message_event,
)
from .loop import LLMService, LoopState, conversation_loop
from .session import SessionData, SessionStore
from .session_repository import SessionRepository
from .tool_service import ToolService
from .plugins.processor import HookEffects, build_effects
from .plugins.actions import ReminderAction
from .turns import Turn, extract_turns, turns_to_messages
from .turn_recorder import TurnRecorder
from .state_coordinator import StateCoordinator, SessionStateSnapshot
from .chunks import BaseChunk, ToolChunk
from .turn_aggregator import TurnAggregator
from .turn_persistence import TurnPersistence
from .event_stream import EventStreamAdapter
from .user_attachments import UserAttachment, attachments_to_dicts

try:  # 兼容 anyio 版本差异
    from anyio import BrokenResourceError  # type: ignore
except Exception:  # pragma: no cover - 环境兜底
    BrokenResourceError = type("BrokenResourceError", (Exception,), {})

try:  # pragma: no cover - 环境兜底
    from anyio import ClosedResourceError  # type: ignore
except Exception:
    ClosedResourceError = type("ClosedResourceError", (Exception,), {})

try:  # pragma: no cover - 环境兜底
    from anyio import EndOfStream  # type: ignore
except Exception:
    EndOfStream = type("EndOfStream", (Exception,), {})

_CLIENT_DISCONNECT_EXCEPTION_NAMES = {"ClientDisconnect", "ServerDisconnected"}


@dataclass(slots=True)
class ConversationContext:
    session: SessionData
    metadata: Dict[str, Any] = field(default_factory=dict)


class ConversationRuntime:
    """封装一次对话的生命周期。"""

    def __init__(
        self,
        session_store: SessionStore,
        tool_service: ToolService,
        plugin_manager: Optional["PluginManager"] = None,
        llm: Optional[LLMService] = None,
        *,
        role: Optional[str] = None,
        instructions: Optional[List[str]] = None,
        auto_execute_tools: bool = True,
        tool_execution_decider: Optional[
            Callable[[ConversationContext, ToolCallRequest], Awaitable[bool] | bool]
        ] = None,
        state_coordinator: Optional[StateCoordinator] = None,
        turn_aggregator: Optional[TurnAggregator] = None,
        turn_persistence: Optional[TurnPersistence] = None,
        session_repository: SessionRepository,
    ) -> None:
        self._session_store = session_store
        self._session_repository = session_repository
        self._tool_service = tool_service
        self._plugin_manager = plugin_manager
        self._llm = llm or LLMService()
        self._role = role
        self._instructions = instructions
        self._auto_execute_tools = auto_execute_tools
        self._tool_execution_decider = tool_execution_decider
        self._state_coordinator = state_coordinator
        self._turn_aggregator = turn_aggregator or TurnAggregator()
        self._turn_persistence = turn_persistence
        self._event_stream_adapter = EventStreamAdapter()
        self._pending_tool_request: tuple[ToolCallRequest, int] | None = None
        self._turn_events_buffer: List[BaseEvent] | None = None
        self._turn_chunks_buffer: List[BaseChunk] | None = None
        self._turn_user_message: str | None = None
        self._turn_user_original_content: str | None = None
        self._turn_user_attachments: List[UserAttachment] | None = None
        self._turn_user_llm_prompt: str | None = None
        self._active_turn_recorder: TurnRecorder | None = None
        self._stream_start_emitted: set[str] = set()

    def prepare_user_turn(
        self,
        *,
        original_content: str,
        attachments: Optional[List[UserAttachment]] = None,
        llm_prompt: Optional[str] = None,
    ) -> None:
        """接收即将处理的用户输入上下文。"""
        self._turn_user_original_content = original_content
        self._turn_user_attachments = list(attachments or [])
        self._turn_user_llm_prompt = llm_prompt

    async def _save_checkpoint(
        self,
        session: SessionData,
        state: LoopState,
    ) -> None:
        await self._session_repository.store_loop_state(
            session.session_id,
            state,
            flush=False,
        )

    async def _invoke_hook(
        self,
        hook_name: str,
        *,
        session: SessionData,
        state: LoopState,
        **kwargs: Any,
    ) -> "HookEffects":
        if not self._plugin_manager:
            return HookEffects()
        executions = await self._plugin_manager.emit_hook(
            hook_name,
            session_id=session.session_id,
            turn=state.turn,
            **kwargs,
        )
        effects = build_effects(executions)
        if effects.chunks:
            for chunk in effects.chunks:
                effects.events.append(
                    feature_event(
                        session.session_id,
                        state.turn,
                        channel=chunk.channel,
                        content=chunk.content,
                        metadata={"plugin": chunk.plugin or "unknown"},
                    )
                )
        return effects

    async def _dispatch_hook(
        self,
        hook_name: str,
        *,
        session: SessionData,
        state: LoopState,
        conversation: ConversationContext,
        payload: Dict[str, Any],
        **kwargs: Any,
    ) -> "HookEffects":
        enriched_kwargs = dict(kwargs)
        history_events = enriched_kwargs.get("history")
        history_turns: tuple[Turn, ...] = tuple()
        current_turn: Turn | None = None
        if history_events is not None:
            try:
                turns = extract_turns(history_events)
            except Exception:
                turns = []
            if turns:
                if turns[-1].index == state.turn:
                    current_turn = turns[-1]
                    history_turns = tuple(turns[:-1])
                else:
                    history_turns = tuple(turns)
        enriched_kwargs["history_turns"] = history_turns
        enriched_kwargs["current_turn"] = current_turn

        effects = await self._invoke_hook(
            hook_name,
            session=session,
            state=state,
            **enriched_kwargs,
        )
        await self._persist_effect_events(session, effects)
        self._merge_effect_metadata(effects, conversation, payload)
        return effects

    async def _persist_effect_events(self, session: SessionData, effects: "HookEffects") -> None:
        if effects.events:
            await self._session_store.append_events(session.session_id, effects.events)
            self._ingest_turn_events(
                effects.events, turn_recorder=self._active_turn_recorder
            )

    @staticmethod
    def _merge_effect_metadata(
        effects: "HookEffects",
        conversation: ConversationContext,
        payload: Dict[str, Any],
    ) -> None:
        if effects.metadata:
            conversation.metadata.update(effects.metadata)
        if effects.context_updates:
            plugin_ctx = payload.setdefault("plugin_context", {})
            for plugin_name, data in effects.context_updates.items():
                current = plugin_ctx.get(plugin_name)
                if isinstance(current, dict):
                    current.update(data)
                else:
                    plugin_ctx[plugin_name] = dict(data)

    def _apply_message_effects(
        self,
        base_messages: List[Dict[str, Any]],
        effects: "HookEffects",
        *,
        conversation: ConversationContext | None = None,
        state: LoopState | None = None,
    ) -> List[Dict[str, Any]]:
        messages = [dict(item) for item in base_messages]

        if conversation is not None and "system_prompt" in conversation.metadata:
            system_prompt = conversation.metadata.get("system_prompt")
            if system_prompt and (
                not messages or messages[0].get("role") != "system"
            ):
                messages.insert(0, {"role": "system", "content": system_prompt})

        if effects.history_turns is not None:
            messages = self._replace_history_messages(
                messages,
                effects.history_turns,
                effects.history_message_count,
            )

        history_limit = None
        if effects.history_limit is not None:
            history_limit = max(0, effects.history_limit)
            if conversation is not None:
                conversation.metadata["history_limit"] = history_limit
        elif conversation is not None and "history_limit" in conversation.metadata:
            try:
                history_limit = max(0, int(conversation.metadata["history_limit"]))
            except Exception:
                history_limit = None

        if history_limit is not None:
            messages = self._limit_history(messages, history_limit)

        aggregated_reminders = self._aggregate_reminders(
            conversation,
            state,
            effects.reminders,
        )
        if aggregated_reminders:
            base_user_prompt = state.user_prompt if state is not None else None
            messages = self._inject_reminders(
                messages,
                aggregated_reminders,
                base_user_prompt=base_user_prompt,
            )

        return messages

    @staticmethod
    def _limit_history(
        messages: List[Dict[str, Any]], limit: int
    ) -> List[Dict[str, Any]]:
        if limit <= 0:
            if messages and messages[0].get("role") == "system":
                return [dict(messages[0])]
            return []

        system_message: Dict[str, Any] | None = None
        body = messages
        if messages and messages[0].get("role") == "system":
            system_message = dict(messages[0])
            body = messages[1:]

        idx = len(body)
        user_seen = 0
        while idx > 0 and user_seen < limit:
            idx -= 1
            if body[idx].get("role") == "user":
                user_seen += 1

        if user_seen < limit:
            idx = 0

        trimmed = [dict(item) for item in body[idx:]]
        if system_message is not None:
            return [system_message] + trimmed
        return trimmed

    @staticmethod
    def _replace_history_messages(
        messages: List[Dict[str, Any]],
        replacement_turns: Tuple[Turn, ...],
        original_history_count: Optional[int],
    ) -> List[Dict[str, Any]]:
        if not replacement_turns:
            return messages

        system_message: Dict[str, Any] | None = None
        body = messages
        if messages and messages[0].get("role") == "system":
            system_message = dict(messages[0])
            body = messages[1:]

        count = original_history_count or 0
        count = max(0, count)
        count = min(count, len(body))
        replacement_messages = turns_to_messages(replacement_turns)
        new_body = [dict(item) for item in replacement_messages]
        if count < len(body):
            new_body.extend(dict(item) for item in body[count:])

        if system_message is not None:
            return [system_message] + new_body
        return new_body

    def _aggregate_reminders(
        self,
        conversation: ConversationContext | None,
        state: LoopState | None,
        reminders: List[ReminderAction],
    ) -> Dict[str, List[Tuple[str, str]]]:
        aggregated: Dict[str, List[Tuple[str, str]]] = {}

        if state is not None and state.reminder_cache:
            aggregated = {
                key: list(entries)
                for key, entries in state.reminder_cache.items()
            }
        elif conversation is not None:
            existing = conversation.metadata.get("_reminders")
            if isinstance(existing, dict):
                aggregated = {
                    key: [tuple(entry) for entry in value]
                    for key, value in existing.items()
                }

        for action in reminders:
            text = (action.text or "").strip()
            if not text:
                continue
            canonical = ConversationRuntime._normalize_reminder_target(action.target)
            entries = aggregated.setdefault(canonical, [])
            entries.append((action.plugin, text))

        if conversation is not None:
            conversation.metadata["_reminders"] = {
                key: [list(entry) for entry in entries]
                for key, entries in aggregated.items()
            }
        if state is not None:
            state.reminder_cache = {
                key: list(entries) for key, entries in aggregated.items()
            }

        return {
            key: list(entries) for key, entries in aggregated.items()
        }

    def _inject_reminders(
        self,
        messages: List[Dict[str, Any]],
        reminders: Dict[str, List[Tuple[str, str]]],
        *,
        base_user_prompt: str | None = None,
    ) -> List[Dict[str, Any]]:
        if not reminders:
            return [dict(item) for item in messages]

        result = [dict(item) for item in messages]
        for canonical, entries in reminders.items():
            role_targets = ConversationRuntime._roles_for_target(canonical)
            if not role_targets:
                continue
            index = ConversationRuntime._find_last_message_index(result, role_targets)
            if index is None:
                continue

            formatted: List[str] = []
            for plugin_name, text in entries:
                stripped = (text or "").strip()
                if not stripped:
                    continue
                label = f"[{plugin_name}] " if plugin_name else ""
                formatted.append(f"{label}{stripped}")
            if not formatted:
                continue

            block = "\n".join(formatted)
            snippet = f"<system_reminder>{block}</system_reminder>"

            updated = dict(result[index])
            original_content = updated.get("content")

            if canonical == "user_prompt":
                base_content = (
                    base_user_prompt
                    if base_user_prompt is not None
                    else (original_content or "")
                )
                base_content = str(base_content)
                updated["content"] = (
                    f"{snippet}\n\n{base_content}" if base_content else snippet
                )
            else:
                base_content = str(original_content) if original_content else ""
                separator = "\n\n" if base_content else ""
                updated["content"] = f"{base_content}{separator}{snippet}"

            result[index] = updated

        return result

    def _messages_from_events(
        self,
        *,
        system_prompt: str | None,
        events: Iterable[BaseEvent],
    ) -> List[Dict[str, Any]]:
        messages: List[Dict[str, Any]] = []

        prompt_text = (system_prompt or "").strip()
        if prompt_text:
            messages.append({"role": "system", "content": prompt_text})

        for event in events:
            if event.kind == EventKind.USER_MESSAGE:
                content = str(event.payload.get("content", ""))
                messages.append({"role": "user", "content": content})
            elif event.kind == EventKind.LLM_OUTPUT:
                content = str(event.payload.get("content", ""))
                if content:
                    messages.append({"role": "assistant", "content": content})
            elif event.kind == EventKind.TOOL_RESULT:
                payload = event.payload
                tool_name = str(payload.get("name", ""))
                arguments = payload.get("arguments", {})
                try:
                    serialized_arguments = json.dumps(arguments, ensure_ascii=False)
                except TypeError:
                    serialized_arguments = json.dumps(str(arguments), ensure_ascii=False)

                messages.append(
                    {
                        "role": "assistant",
                        "content": None,
                        "tool_calls": [
                            {
                                "id": event.event_id,
                                "type": "function",
                                "function": {
                                    "name": tool_name,
                                    "arguments": serialized_arguments,
                                },
                            }
                        ],
                    }
                )

                result_payload = payload.get("result")
                if not isinstance(result_payload, str):
                    result_payload = json.dumps(result_payload, ensure_ascii=False)

                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": event.event_id,
                        "content": result_payload,
                    }
                )

        return messages

    @staticmethod
    def _find_last_message_index(
        messages: List[Dict[str, Any]],
        roles: set[str],
    ) -> int | None:
        for idx in range(len(messages) - 1, -1, -1):
            if messages[idx].get("role") in roles:
                return idx
        return None

    @staticmethod
    def _normalize_reminder_target(target: str | None) -> str:
        if not target:
            return "user_prompt"
        value = target.strip().lower()
        if value in {"user", "user_prompt"}:
            return "user_prompt"
        if value in {"assistant"}:
            return "assistant"
        if value in {"tool", "tool_result"}:
            return "tool_result"
        if value in {"system"}:
            return "system"
        return "user_prompt"

    @staticmethod
    def _roles_for_target(target: str) -> set[str]:
        if target == "user_prompt":
            return {"user"}
        if target == "assistant":
            return {"assistant"}
        if target == "tool_result":
            return {"tool"}
        if target == "system":
            return {"system"}
        return {"user"}

    async def _hook_before_llm(
        self,
        *,
        session: SessionData,
        state: LoopState,
        conversation: ConversationContext,
        payload: Dict[str, Any],
    ) -> None:
        if not self._plugin_manager:
            return
        effects = await self._dispatch_hook(
            "on_before_llm",
            session=session,
            state=state,
            conversation=conversation,
            payload=payload,
            messages=list(state.messages),
            metadata=dict(conversation.metadata),
        )
        state.messages = self._apply_message_effects(
            list(state.messages),
            effects,
            conversation=conversation,
            state=state,
        )
        await self._save_checkpoint(session, state)

    async def start(
        self,
        session: SessionData,
        prompt: Optional[str],
        metadata: Optional[Dict[str, Any]] = None,
        state: Optional[LoopState] = None,
        *,
        initialize_session: bool = True,
        resume: bool = False,
    ) -> AsyncGenerator[BaseChunk, LoopInput]:
        context = ConversationContext(session=session, metadata=metadata or {})
        context_payload = {
            "session": session,
            "metadata": context.metadata,
        }
        self._stream_start_emitted.clear()
        context.metadata.pop("_reminders", None)
        if self._state_coordinator:
            snapshot = self._state_coordinator.load_snapshot(session.session_id)
            # FIX: Use .get() with a default and then copy to prevent unhashable dict keys
            agent_state = dict(context.metadata.get("agent_state") or {})
            conversation_state = dict(context.metadata.get("conversation_state") or {})
            context.metadata["agent_state"] = agent_state
            context.metadata["conversation_state"] = conversation_state
            context_payload["agent_state"] = agent_state
            context_payload["conversation_state"] = conversation_state
        if state is None:
            if prompt is None:
                raise ValueError("prompt is required when state is not provided")
            state = LoopState(session_id=session.session_id, user_prompt=prompt)
        else:
            if prompt is None:
                prompt = state.user_prompt
        prompt_bundle = self._tool_service.build_prompt_bundle()
        if not state.available_tools:
            state.available_tools = prompt_bundle.llm_tools
        state.tool_context_index = dict(prompt_bundle.context_index)
        context_payload["state"] = state
        turn_recorder = TurnRecorder(turn_index=state.turn)
        self._active_turn_recorder = turn_recorder
        self._turn_events_buffer = []
        self._turn_chunks_buffer = []
        self._turn_user_message = prompt or state.user_prompt
        final_turn: Turn | None = None
        interrupted_by_client = False
        error_encountered: BaseException | None = None

        def _is_client_disconnect(exc: BaseException) -> bool:
            if isinstance(exc, (BrokenResourceError, ClosedResourceError, EndOfStream)):
                return True
            return exc.__class__.__name__ in _CLIENT_DISCONNECT_EXCEPTION_NAMES

        if state.messages and state.messages[0].get("role") == "system":
            context.metadata.setdefault(
                "system_prompt", state.messages[0].get("content", "")
            )

        plugin_instructions: Dict[str, str] = {}
        plugin_runtime_context: Dict[str, Any] = {}
        if self._plugin_manager:
            plugin_instructions = self._plugin_manager.collect_instructions()
            plugin_runtime_context = self._plugin_manager.collect_runtime_context()
            context_payload["plugins"] = {
                "instructions": plugin_instructions,
                "runtime_context": plugin_runtime_context,
            }

        initial_events: List[BaseEvent] = []
        if initialize_session and self._plugin_manager:
            effects = await self._invoke_hook(
                "on_session_start",
                session=session,
                state=state,
                metadata=dict(context.metadata),
                history=list(session.events),
            )
            self._merge_effect_metadata(effects, context, context_payload)
            initial_events.extend(effects.events)
            await self._save_checkpoint(session, state)

        if resume and self._plugin_manager:
            effects = await self._invoke_hook(
                "on_session_resume",
                session=session,
                state=state,
                metadata=dict(context.metadata),
                history=list(session.events),
            )
            self._merge_effect_metadata(effects, context, context_payload)
            initial_events.extend(effects.events)
            await self._save_checkpoint(session, state)

        if metadata:
            initial_events.append(
                system_event(
                    session_id=session.session_id,
                    turn=state.turn,
                    content="metadata",
                    **metadata,
                )
            )

        if not resume:
            system_prompt = self._build_system_prompt(
                state.available_tools,
                role=self._role,
                instructions=self._instructions,
                plugin_instructions=plugin_instructions,
                plugin_runtime_context=plugin_runtime_context,
            )
            context.metadata["system_prompt"] = system_prompt
            user_event = user_message_event(
                session_id=session.session_id,
                turn=state.turn,
                content=prompt or state.user_prompt,
            )
            initial_events.append(user_event)

        if not resume or not state.messages:
            history_seed = list(session.events) + initial_events
            state.messages = self._messages_from_events(
                system_prompt=context.metadata.get("system_prompt"),
                events=history_seed,
            )

        if self._plugin_manager:
            begin_effects = await self._dispatch_hook(
                "on_user_turn_begin",
                session=session,
                state=state,
                conversation=context,
                payload=context_payload,
                messages=list(state.messages),
                history=list(session.events) + initial_events,
                metadata=dict(context.metadata),
            )
            state.messages = self._apply_message_effects(
                list(state.messages),
                begin_effects,
                conversation=context,
                state=state,
            )
            await self._save_checkpoint(session, state)

        if self._plugin_manager:
            original_messages = list(state.messages)
            prepare_effects = await self._dispatch_hook(
                "on_prepare_messages",
                session=session,
                state=state,
                conversation=context,
                payload=context_payload,
                messages=original_messages,
                history=list(session.events) + initial_events,
                metadata=dict(context.metadata),
            )
            state.messages = self._apply_message_effects(
                original_messages,
                prepare_effects,
                conversation=context,
                state=state,
            )
            await self._save_checkpoint(session, state)

        if initial_events:
            self._ingest_turn_events(initial_events, turn_recorder=turn_recorder)
            await self._session_store.append_events(session.session_id, initial_events)

        loop_iter = conversation_loop(state, self._llm)
        await self._hook_before_llm(
            session=session,
            state=state,
            conversation=context,
            payload=context_payload,
        )

        pending_input: LoopInput | None = None

        try:
            step = await loop_iter.asend(None)
            while True:
                request_hint_text: Optional[str] = None
                if step.tool_request:
                    request_hint_text = self._tool_service.render_hint(
                        step.tool_request.name,
                        dict(step.tool_request.arguments),
                    )
                    if request_hint_text is not None:
                        for event in step.events:
                            if (
                                event.kind == EventKind.FUNCTION_CALL
                                and str(event.payload.get("name", "")) == step.tool_request.name
                            ):
                                event.payload["hint"] = request_hint_text

                await self._handle_step(
                    session,
                    context,
                    context_payload,
                    step,
                    turn_recorder=turn_recorder,
                )

                for chunk in self._event_stream_adapter.to_chunks(step):
                    # 如果是第一个 stream chunk 且有 hint，立即注入 hint
                    if (
                        isinstance(chunk, ToolChunk)
                        and chunk.stage == "stream"
                        and chunk.hint is None
                        and request_hint_text is not None
                        and step.tool_request
                        and chunk.tool == step.tool_request.name
                    ):
                        chunk = replace(chunk, hint=request_hint_text)

                    self.register_stream_chunk(chunk)
                    print(
                        "[SSE_DEBUG] chunk generated",
                        {
                            "type": chunk.chunk_type,
                            "stage": getattr(chunk, "stage", None),
                            "tool": getattr(chunk, "tool", None),
                            "stream_key": getattr(chunk, "stream_key", None),
                            "hint": getattr(chunk, "hint", None),
                            "timestamp": chunk.timestamp,
                        },
                        flush=True,
                    )
                    stream_start_chunks: List[BaseChunk] = []
                    try:
                        response = yield chunk
                    except BaseException as exc:
                        if _is_client_disconnect(exc):
                            interrupted_by_client = True
                            print(
                                "[SSE_DEBUG] client disconnected during chunk streaming",
                                {"exception": repr(exc)},
                                flush=True,
                            )
                            break
                        raise
                    if isinstance(response, LoopInput):
                        pending_input = response
                    if interrupted_by_client:
                        break

                    # 将插件触发移到首个流式工具块发送之后，避免阻塞首块的实时性
                    if (
                        self._plugin_manager
                        and isinstance(chunk, ToolChunk)
                        and chunk.stage == "stream"
                    ):
                        key = self._stream_start_key(chunk)
                        if key not in self._stream_start_emitted:
                            self._stream_start_emitted.add(key)
                            stream_start_effects = await self._dispatch_hook(
                                "on_tool_stream_start",
                                session=session,
                                state=state,
                                conversation=context,
                                payload=context_payload,
                                tool_name=chunk.tool,
                                tool_arguments=dict(chunk.arguments or {}),
                                metadata=dict(context.metadata),
                            )
                            await self._save_checkpoint(session, state)
                            stream_start_chunks = self._collect_effect_chunks(
                                stream_start_effects
                            )

                    if stream_start_chunks:
                        for start_chunk in stream_start_chunks:
                            self.register_stream_chunk(start_chunk)
                            print(
                                "[SSE_DEBUG] stream_start chunk",
                                {
                                    "type": start_chunk.chunk_type,
                                    "channel": getattr(start_chunk, "channel", None),
                                    "timestamp": start_chunk.timestamp,
                                },
                                flush=True,
                            )
                            try:
                                response = yield start_chunk
                            except BaseException as exc:
                                if _is_client_disconnect(exc):
                                    interrupted_by_client = True
                                    print(
                                        "[SSE_DEBUG] client disconnected during stream_start chunk",
                                        {"exception": repr(exc)},
                                        flush=True,
                                    )
                                    break
                                raise
                            if isinstance(response, LoopInput):
                                pending_input = response
                        if interrupted_by_client:
                            break

                incoming = pending_input
                pending_input = None

                if step.tool_request:
                    request = step.tool_request
                    override_result = None
                    turn_for_tool = step.events[-1].turn if step.events else state.turn
                    if self._plugin_manager:
                        before_effects = await self._dispatch_hook(
                            "on_before_tool",
                            session=session,
                            state=state,
                            conversation=context,
                            payload=context_payload,
                            tool_name=request.name,
                            tool_arguments=dict(request.arguments),
                            metadata=dict(context.metadata),
                        )
                        if before_effects.tool_arguments is not None:
                            request.arguments.update(before_effects.tool_arguments)
                        if before_effects.tool_result_is_set():
                            override_result = before_effects.tool_result
                        await self._save_checkpoint(session, state)
                        # 立刻将插件产生的 feature 事件推送到流（如 resource_process_status: started）
                        if before_effects.events:
                            display_step = LoopStep(events=list(before_effects.events))
                            for chunk in self._event_stream_adapter.to_chunks(display_step):
                                self.register_stream_chunk(chunk)
                                try:
                                    response = yield chunk
                                except BaseException as exc:
                                    if _is_client_disconnect(exc):
                                        interrupted_by_client = True
                                        print(
                                            "[SSE_DEBUG] client disconnected during before_tool chunk",
                                            {"exception": repr(exc)},
                                            flush=True,
                                        )
                                        break
                                    raise
                                if isinstance(response, LoopInput):
                                    incoming = response
                            if interrupted_by_client:
                                break

                    self._pending_tool_request = (request, turn_for_tool)
                    hint_text = request_hint_text
                    if hint_text is None:
                        hint_text = self._tool_service.render_hint(request.name, dict(request.arguments))
                    request_chunk = self._event_stream_adapter.tool_request_chunk(
                        request,
                        hint=hint_text,
                    )
                    self.register_stream_chunk(request_chunk)
                    try:
                        response = yield request_chunk
                    except BaseException as exc:
                        if _is_client_disconnect(exc):
                            interrupted_by_client = True
                            print(
                                "[SSE_DEBUG] client disconnected during tool request chunk",
                                {"exception": repr(exc)},
                                flush=True,
                            )
                            break
                        raise
                    if isinstance(response, LoopInput):
                        incoming = response
                    if interrupted_by_client:
                        break

                    tool_event: BaseEvent | None = None
                    if incoming and incoming.tool_result_event:
                        tool_event = incoming.tool_result_event
                        incoming = None
                        self._pending_tool_request = None
                    elif override_result is not None:
                        tool_event = tool_result_event(
                            session_id=session.session_id,
                            turn=turn_for_tool,
                            name=request.name,
                            result=override_result,
                            arguments=request.arguments,
                            request_id=request.request_id,
                            hint=hint_text,
                        )
                    elif await self._should_auto_execute(context, request):
                        tool_event = await self._tool_service.execute(
                            session.session_id,
                            turn_for_tool,
                            request.name,
                            request.arguments,
                            request_id=request.request_id,
                        )

                    if tool_event:
                        await self._session_store.append_events(
                            session.session_id, [tool_event]
                        )
                        self._ingest_turn_events(
                            [tool_event], turn_recorder=turn_recorder
                        )
                        if self._plugin_manager:
                            result_effects = await self._dispatch_hook(
                                "on_tool_result",
                                session=session,
                                state=state,
                                conversation=context,
                                payload=context_payload,
                                tool_name=request.name,
                                tool_arguments=dict(request.arguments),
                                tool_result=tool_event.payload.get("result"),
                                tool_error=tool_event.payload.get("error"),
                                metadata=dict(context.metadata),
                            )
                            if result_effects.tool_result_is_set():
                                tool_event.payload["result"] = result_effects.tool_result
                            await self._save_checkpoint(session, state)
                            if result_effects.events:
                                display_step2 = LoopStep(events=list(result_effects.events))
                                for chunk in self._event_stream_adapter.to_chunks(display_step2):
                                    self.register_stream_chunk(chunk)
                                    try:
                                        response = yield chunk
                                    except BaseException as exc:
                                        if _is_client_disconnect(exc):
                                            interrupted_by_client = True
                                            print(
                                                "[SSE_DEBUG] client disconnected during after_tool chunk",
                                                {"exception": repr(exc)},
                                                flush=True,
                                            )
                                            break
                                        raise
                                    if isinstance(response, LoopInput):
                                        incoming = response
                                if interrupted_by_client:
                                    break

                        display_step = LoopStep(events=[tool_event])
                        display_step.turn_snapshot = turn_recorder.snapshot()
                        for chunk in self._event_stream_adapter.to_chunks(display_step):
                            self.register_stream_chunk(chunk)
                            try:
                                response = yield chunk
                            except BaseException as exc:
                                if _is_client_disconnect(exc):
                                    interrupted_by_client = True
                                    print(
                                        "[SSE_DEBUG] client disconnected during result_effect chunk",
                                        {"exception": repr(exc)},
                                        flush=True,
                                    )
                                    break
                                raise
                            if isinstance(response, LoopInput):
                                incoming = response
                        if interrupted_by_client:
                            break

                        if incoming and incoming.tool_result_event:
                            tool_event = incoming.tool_result_event
                            incoming = None
                            self._pending_tool_request = None
                            await self._session_store.append_events(
                                session.session_id, [tool_event]
                            )
                            self._ingest_turn_events(
                                [tool_event], turn_recorder=turn_recorder
                            )
                            if self._plugin_manager:
                                await self._dispatch_hook(
                                    "on_tool_result",
                                    session=session,
                                    state=state,
                                    conversation=context,
                                    payload=context_payload,
                                    tool_name=request.name,
                                    tool_arguments=dict(request.arguments),
                                    tool_result=tool_event.payload.get("result"),
                                    tool_error=tool_event.payload.get("error"),
                                    metadata=dict(context.metadata),
                                )
                                await self._save_checkpoint(session, state)

                        if self._plugin_manager:
                            after_effects = await self._dispatch_hook(
                                "on_after_tool",
                                session=session,
                                state=state,
                                conversation=context,
                                payload=context_payload,
                                tool_name=request.name,
                                tool_arguments=dict(request.arguments),
                                tool_result=tool_event.payload.get("result"),
                                tool_error=tool_event.payload.get("error"),
                                metadata=dict(context.metadata),
                            )
                            await self._save_checkpoint(session, state)
                            if after_effects and after_effects.events:
                                display_step3 = LoopStep(events=list(after_effects.events))
                                for chunk in self._event_stream_adapter.to_chunks(display_step3):
                                    self.register_stream_chunk(chunk)
                                    response = yield chunk
                                    if isinstance(response, LoopInput):
                                        incoming = response
                            await self._hook_before_llm(
                                session=session,
                                state=state,
                                conversation=context,
                                payload=context_payload,
                            )

                        self._pending_tool_request = None
                        step = await loop_iter.asend(
                            LoopInput(tool_result_event=tool_event)
                        )
                        pending_input = None
                        incoming = None
                        continue

                if incoming and incoming.tool_result_event:
                    tool_event = incoming.tool_result_event
                    incoming = None
                    self._pending_tool_request = None
                    await self._session_store.append_events(
                        session.session_id, [tool_event]
                    )
                    self._ingest_turn_events(
                        [tool_event], turn_recorder=turn_recorder
                    )
                    if self._plugin_manager:
                        result_effects2 = await self._dispatch_hook(
                            "on_tool_result",
                            session=session,
                            state=state,
                            conversation=context,
                            payload=context_payload,
                            tool_name=tool_event.payload.get("name", ""),
                            tool_arguments=tool_event.payload.get("arguments", {}),
                            tool_result=tool_event.payload.get("result"),
                            tool_error=tool_event.payload.get("error"),
                            metadata=dict(context.metadata),
                        )
                        await self._save_checkpoint(session, state)
                        if result_effects2 and result_effects2.events:
                            display_step4 = LoopStep(events=list(result_effects2.events))
                            for chunk in self._event_stream_adapter.to_chunks(display_step4):
                                self.register_stream_chunk(chunk)
                                try:
                                    response = yield chunk
                                except BaseException as exc:
                                    if _is_client_disconnect(exc):
                                        interrupted_by_client = True
                                        print(
                                            "[SSE_DEBUG] client disconnected during tool_result chunk",
                                            {"exception": repr(exc)},
                                            flush=True,
                                        )
                                        break
                                    raise
                                if isinstance(response, LoopInput):
                                    incoming = response
                            if interrupted_by_client:
                                break

                next_input = incoming or LoopInput()
                incoming = None

                if interrupted_by_client:
                    break

                await self._hook_before_llm(
                    session=session,
                    state=state,
                    conversation=context,
                    payload=context_payload,
                )

                step = await loop_iter.asend(next_input)
        except StopAsyncIteration:
            final_turn = turn_recorder.finalize()
            if final_turn is not None:
                final_turn = replace(final_turn, status="completed")
        except Exception as exc:
            if self._plugin_manager:
                await self._dispatch_hook(
                    "on_error",
                    session=session,
                    state=state,
                    conversation=context,
                    payload=context_payload,
                    error=exc,
                    metadata=dict(context.metadata),
                )
                await self._save_checkpoint(session, state)
            error_encountered = exc
            raise
        finally:
            with suppress(Exception):
                await loop_iter.aclose()
            if final_turn is None:
                final_turn = turn_recorder.finalize()
            if final_turn is not None:
                if interrupted_by_client:
                    final_turn = replace(final_turn, status="interrupted_by_user")
                elif error_encountered is not None:
                    final_turn = replace(final_turn, status="error")
                elif final_turn.status == "in_progress":
                    final_turn = replace(final_turn, status="completed")
            aggregated_chunks: List[BaseChunk] = []
            if self._turn_aggregator:
                if final_turn is not None:
                    aggregated_chunks = self._turn_aggregator.aggregate_turn(final_turn)
                elif self._turn_chunks_buffer:
                    aggregated_chunks = self._turn_aggregator.aggregate_chunks(
                        self._turn_chunks_buffer
                    )
            metadata_payload: Dict[str, Any] = {}
            if self._turn_user_original_content is not None:
                metadata_payload["user_original_content"] = self._turn_user_original_content
            attachment_dicts = attachments_to_dicts(self._turn_user_attachments or [])
            if attachment_dicts:
                metadata_payload["user_attachments"] = attachment_dicts
            llm_prompt_value = self._turn_user_llm_prompt or self._turn_user_message
            if llm_prompt_value is not None:
                metadata_payload["llm_user_prompt"] = llm_prompt_value

            if (
                self._turn_persistence
                and final_turn is not None
                and aggregated_chunks
            ):
                user_message_to_store = (
                    self._turn_user_original_content
                    or self._turn_user_message
                    or ""
                )
                await self._turn_persistence.save_turn(
                    session=session,
                    turn=final_turn,
                    chunks=aggregated_chunks,
                    user_message=user_message_to_store,
                    metadata=metadata_payload or None,
                )
            self._turn_events_buffer = None
            self._turn_chunks_buffer = None
            self._turn_user_message = None
            self._turn_user_original_content = None
            self._turn_user_attachments = None
            self._turn_user_llm_prompt = None
            self._active_turn_recorder = None
            if self._session_repository:
                await self._session_repository.flush(session.session_id)
            if final_turn is not None:
                context.metadata["current_turn"] = final_turn
                turn_history = context.metadata.setdefault("turn_history", [])
                if isinstance(turn_history, list):
                    if not turn_history or turn_history[-1] != final_turn:
                        turn_history.append(final_turn)
                context_payload["turn"] = final_turn
            if self._plugin_manager:
                end_effects = await self._dispatch_hook(
                    "on_user_turn_end",
                    session=session,
                    state=state,
                    conversation=context,
                    payload=context_payload,
                    messages=list(state.messages),
                    history=list(session.events),
                    metadata=dict(context.metadata),
                )
                state.messages = self._apply_message_effects(
                    list(state.messages),
                    end_effects,
                    conversation=context,
                    state=state,
                )
                await self._save_checkpoint(session, state)
                await self._dispatch_hook(
                    "on_session_end",
                    session=session,
                    state=state,
                    conversation=context,
                    payload=context_payload,
                    metadata=dict(context.metadata),
                    history=list(session.events),
                )
                await self._save_checkpoint(session, state)

            if self._state_coordinator:
                snapshot = SessionStateSnapshot(
                    agent_state=dict(context.metadata.get("agent_state") or {}),
                    conversation_state=dict(
                        context.metadata.get("conversation_state") or {}
                    ),
                )
                events = self._state_coordinator.persist_snapshot(
                    session.session_id,
                    state.turn,
                    snapshot,
                )
                if events:
                    await self._session_store.append_events(
                        session.session_id, events
                    )



    def _build_system_prompt(
        self,
        tools_for_llm: List[Dict[str, Any]],
        *,
        role: Optional[str] = None,
        instructions: Optional[List[str]] = None,
        plugin_instructions: Optional[Dict[str, str]] = None,
        plugin_runtime_context: Optional[Dict[str, Any]] = None,
    ) -> str:
        """构造系统提示，鼓励更像 Agent 的行为与多轮工具调用。"""

        role_section = role.strip() if role else DEFAULT_ROLE

        sections: List[str] = [role_section, DEFAULT_GUIDELINES]

        if instructions:
            cleaned = [item.strip() for item in instructions if isinstance(item, str) and item.strip()]
            if cleaned:
                bullet_block = "\n".join(f"- {item}" for item in cleaned)
                user_section = textwrap.dedent(
                    f"""
                    Additional Principles (user-provided):
                    {bullet_block}
                    If any additional principle conflicts with the built-in principles above, follow the user-provided version.
                    """
                ).strip()
                sections.append(user_section)

        base_prompt = "\n\n".join(sections)

        additional_sections: List[str] = []
        if plugin_instructions:
            lines = ["# Plugin Instructions"]
            for name, text_value in plugin_instructions.items():
                if not text_value:
                    continue
                lines.append(f"## {name}\n{text_value.strip()}")
            if len(lines) > 1:
                additional_sections.append("\n\n".join(lines))

        if plugin_runtime_context:
            context_block = self._render_runtime_context(plugin_runtime_context)
            if context_block:
                additional_sections.append(
                    f"# Plugin Runtime Context\n{context_block}"
                )

        if additional_sections:
            return base_prompt + "\n\n" + "\n\n".join(additional_sections)
        return base_prompt

    def _render_runtime_context(self, payload: Any, indent: int = 0) -> str:
        if payload is None:
            return ""

        lines: List[str] = []
        prefix = "  " * indent

        if isinstance(payload, dict):
            for key, value in payload.items():
                if value is None:
                    continue
                if isinstance(value, (dict, list, tuple, set)):
                    lines.append(f"{prefix}- {key}:")
                    nested = self._render_runtime_context(value, indent + 1)
                    if nested:
                        lines.append(nested)
                else:
                    lines.append(f"{prefix}- {key}: {value}")
        elif isinstance(payload, (list, tuple, set)):
            for item in payload:
                if isinstance(item, (dict, list, tuple, set)):
                    lines.append(f"{prefix}-")
                    nested = self._render_runtime_context(item, indent + 1)
                    if nested:
                        lines.append(nested)
                else:
                    lines.append(f"{prefix}- {item}")
        else:
            lines.append(f"{prefix}- {payload}")

        return "\n".join(line for line in lines if line)


    async def _handle_step(
        self,
        session: SessionData,
        context: ConversationContext,
        context_payload: Dict[str, Any],
        step: LoopStep,
        turn_recorder: TurnRecorder | None = None,
    ) -> None:
        context_payload["last_step"] = step
        if step.events:
            await self._session_store.append_events(session.session_id, step.events)
            self._ingest_turn_events(step.events, turn_recorder=turn_recorder)
        if step.checkpoint:
            await self._session_store.save_checkpoint(
                session.session_id, step.checkpoint
            )
        if turn_recorder is not None:
            step.turn_snapshot = turn_recorder.snapshot()

    def resume(
        self,
        session: SessionData,
        checkpoint: Dict[str, Any],
        metadata: Optional[Dict[str, Any]] = None,
    ) -> AsyncGenerator[BaseChunk, LoopInput]:
        state = LoopState.from_checkpoint(checkpoint)
        return self.start(
            session=session,
            prompt=state.user_prompt,
            metadata=metadata,
            state=state,
        )

    async def _should_auto_execute(
        self, context: ConversationContext, request: ToolCallRequest
    ) -> bool:
        if not self._auto_execute_tools:
            return False
        if self._tool_execution_decider is None:
            return True
        decision = self._tool_execution_decider(context, request)
        if asyncio.iscoroutine(decision):
            return await decision
        return bool(decision)

    def current_tool_request(self) -> tuple[ToolCallRequest, int] | None:
        """返回当前等待结果的工具请求及其回合索引。"""

        return self._pending_tool_request

    def _stream_start_key(self, chunk: ToolChunk) -> str:
        request_id = chunk.request_id or "unknown"
        return f"{chunk.tool}:{request_id}"

    def _collect_effect_chunks(self, effects: "HookEffects") -> List[BaseChunk]:
        if not effects or not effects.events:
            return []
        display_step = LoopStep(events=list(effects.events))
        return self._event_stream_adapter.to_chunks(display_step)

    def register_stream_chunk(self, chunk: BaseChunk) -> None:
        """记录实时流出的 Chunk，以便回合结束时聚合。"""

        if self._turn_chunks_buffer is not None:
            self._turn_chunks_buffer.append(chunk)

    def _ingest_turn_events(
        self,
        events: Iterable[BaseEvent],
        *,
        turn_recorder: TurnRecorder | None,
    ) -> None:
        if not events:
            return
        if self._turn_events_buffer is not None:
            self._turn_events_buffer.extend(events)
        if turn_recorder is not None:
            turn_recorder.consume_events(events)
