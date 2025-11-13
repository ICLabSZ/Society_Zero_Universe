"""Agent 管理器 - 基于新版 libs.agent 框架。"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import shutil
import sys
from pathlib import Path
from typing import Any, AsyncGenerator, Dict, List, Optional

project_root = Path(__file__).resolve().parent.parent
if str(project_root) not in sys.path:
    sys.path.insert(0, str(project_root))

from libs.agent.src.loop import LiteLLMService
from libs.agent.src.plugins.state import FileStateBackend

from core.prompts import SOCIETY0_RESEARCHER_ROLE, SOCIETY0_INSTRUCTIONS
from core.conversation_manager import ConversationManager
from core.space_manager import SpaceManager
from core.plugins.interactive_plugin import InteractivePlugin
from core.plugins.asset_listing_renderer import AssetsMarkdownRenderer
from core.plugins.resource_plugin import ResourcePlugin
from core.plugins import GuidedWorkflowPlugin
from core.space_plugin import SpacePlugin
from core.services.environments_service import EnvironmentsService
from core.services.agent_sets_service import AgentSetsService
from core.services.logics_service import LogicsService
from core.services.schedules_service import SchedulesService
from core.services.schedule_context_service import ScheduleContextService
from core.services.schedule_overview_service import ScheduleOverviewService
from core.services.experiment_notebook_service import ExperimentNotebookService
from core.services.model_configuration_service import ModelConfigurationService
from core.services.experiment_data_analysis_service import (
    ExperimentDataAnalyzer,
    ObservationDataLoader,
)

from libs.agent.src.agent import Agent
from libs.agent.src.session import JsonFileSessionStore
from libs.agent.src.session_repository import SessionRepository
from libs.agent.src.state_coordinator import StateCoordinator
from libs.agent.src.chunks import BaseChunk, PluginChunk
from libs.agent.src.turn_aggregator import TurnAggregator
from libs.agent.src.caches import LRUCache
from libs.agent.src.user_attachments import AttachmentFactory, UserAttachment
from libs.agent.src.plugins.tool_call_compression import ToolCallCompressionPlugin

from core.turn_persistence import ConversationTurnPersister

logger = logging.getLogger(__name__)


class AgentManager:
    """负责为每个项目组装并管理 Agent 实例。"""

    def __init__(
        self,
        *,
        space_manager: SpaceManager,
        env_registry: Any | None = None,
        model_config_service: ModelConfigurationService,
    ) -> None:
        self._space_manager = space_manager
        self._agents: Dict[str, Agent] = {}
        self._agent_locks: Dict[str, asyncio.Lock] = {}
        self._session_mappings: Dict[str, Dict[str, str]] = {}
        self._session_stores: Dict[str, JsonFileSessionStore] = {}
        self._session_repositories: Dict[str, SessionRepository] = {}
        self._state_coordinators: Dict[str, StateCoordinator] = {}
        self._interactive_plugins: Dict[str, InteractivePlugin] = {}
        self._guided_workflow_plugins: Dict[str, "GuidedWorkflowPlugin"] = {}
        self._agent_sets_services: Dict[str, AgentSetsService] = {}
        self._logics_services: Dict[str, LogicsService] = {}
        self._resource_locks: Dict[str, asyncio.Lock] = {}
        self._pending_reminders: Dict[str, List[str]] = {}
        self._checkpoint_cache_size = self._resolve_cache_size(
            "AGENT_CHECKPOINT_CACHE_SIZE",
            default=128,
        )
        self._session_cache_size = self._resolve_cache_size(
            "AGENT_SESSION_CACHE_SIZE",
            default=64,
        )
        # 环境资产服务单例缓存
        self._environment_assets_services: Dict[str, Any] = {}
        # 调度资产与上下文服务单例缓存
        self._schedules_services: Dict[str, SchedulesService] = {}
        self._schedule_context_services: Dict[str, ScheduleContextService] = {}
        self._schedule_overview_services: Dict[str, ScheduleOverviewService] = {}
        self._experiment_notebook_services: Dict[str, ExperimentNotebookService] = {}
        # 注入只读环境注册表（用于验证 config）
        self._env_registry = env_registry
        self._model_config_service = model_config_service
        self._readonly_env_service: Optional[EnvironmentsService] = None
        registry_state = (
            f"{len(getattr(env_registry, 'items', {}))} 条环境类型"
            if getattr(env_registry, "items", None)
            else "无可用环境类型"
        )
        print(
            f"[AgentManager] 初始化完成，接收 SpaceManager={type(space_manager).__name__}，"
            f"环境注册表: {registry_state}",
            flush=True,
        )

    @staticmethod
    def _resolve_cache_size(env_var: str, *, default: int) -> Optional[int]:
        raw = os.getenv(env_var)
        if raw is None:
            return default
        value_str = raw.strip()
        if not value_str or value_str.lower() in {"none", "unbounded", "infinite"}:
            return None
        try:
            value = int(value_str)
        except ValueError:
            logger.warning("环境变量 %s=%s 非法，使用默认值 %s", env_var, raw, default)
            return default
        if value <= 0:
            logger.warning(
                "环境变量 %s=%s 非法（需为正整数或 None），使用默认值 %s",
                env_var,
                raw,
                default,
            )
            return default
        return value

    # ------------------------------------------------------------------
    # Agent 装配
    # ------------------------------------------------------------------
    async def get_or_create_agent(self, project_id: str) -> Agent:
        if project_id in self._agents:
            return self._agents[project_id]

        lock = self._agent_locks.setdefault(project_id, asyncio.Lock())
        async with lock:
            if project_id in self._agents:
                return self._agents[project_id]

            agent = await self._build_agent(project_id)
            self._agents[project_id] = agent
            return agent

    async def _build_agent(self, project_id: str) -> Agent:
        space = await self._space_manager.get_space(project_id)
        work_root = space.workspace_root
        work_root.mkdir(parents=True, exist_ok=True)

        session_cache = LRUCache(self._session_cache_size)
        session_store = JsonFileSessionStore(
            work_root / "sessions",
            session_cache=session_cache,
        )
        checkpoint_cache = LRUCache(self._checkpoint_cache_size)
        session_repository = SessionRepository(
            session_store,
            checkpoint_cache=checkpoint_cache,
        )
        state_root = work_root / "state"
        state_coordinator = StateCoordinator.from_root(state_root)

        plugin_state_root = work_root / "plugin_states"
        plugin_state_backend = FileStateBackend(base_dir=plugin_state_root)

        agent_sets_service = await self.get_agent_sets_service(project_id)
        logics_service = await self.get_logics_service(project_id)
        space = await self._space_manager.get_space(project_id)
        observation_loader = ObservationDataLoader(space)
        experiment_data_analyzer = ExperimentDataAnalyzer(observation_loader)
        space_plugin = SpacePlugin(
            project_id,
            space,
            experiment_data_analyzer=experiment_data_analyzer,
        )
        envs_readonly = self._get_readonly_env_service()

        env_assets_service = await self.get_environment_assets_service(project_id)
        schedules_service = await self.get_schedules_service(project_id)
        schedule_context_service = await self.get_schedule_context_service(project_id)
        assets_renderer = AssetsMarkdownRenderer()

        resource_plugin = ResourcePlugin(
            project_id,
            space,
            self._space_manager,
            agent_sets_service,
            logics_service,
            envs_readonly,
            env_assets_service,
            schedules_service,
            schedule_context_service,
            self._model_config_service,
            assets_renderer,
        )
        interactive_plugin = InteractivePlugin(project_id)
        guided_workflow_plugin = GuidedWorkflowPlugin(
            workflows_path=project_root / "core" / "plugins" / "workflows",
            interactive_plugin=interactive_plugin,
        )
        tool_call_compression_plugin = ToolCallCompressionPlugin(preserve_recent_turns=1)
        pending = self._pending_reminders.pop(project_id, [])
        if pending:
            await interactive_plugin.extend_reminders(pending)
        turn_persister = ConversationTurnPersister()
        turn_aggregator = TurnAggregator()

        role_prompt = SOCIETY0_RESEARCHER_ROLE
        instructions = SOCIETY0_INSTRUCTIONS

        llm = LiteLLMService(
            # base_url="http://172.31.198.110:30000/v1",
            # api_key="empty",
            # model="qwen3-30b",

            # base_url="https://cloud.infini-ai.com/maas/v1",
            # api_key="sk-mgaxjx2vt3yantar",
            # model="glm-4.6",

            # base_url="https://api-inference.modelscope.cn/v1",
            # api_key="ms-b5948a3d-4c66-44eb-8bc1-fdf3e5c34479",
            # model="Qwen/Qwen3-235B-A22B",
            # extra_body={
            #     "enable_thinking": False
            # }

            # base_url="https://api.siliconflow.cn/v1/",
            # api_key="sk-vhzerlbzweeltitrunokhxxphckzfeyfzmzvbrjhoexzflcr",
            # model="zai-org/GLM-4.6",
            # extra_body={
            #     "enable_thinking": False
            # }

          # base_url="https://api.agicto.cn/v1",
            # api_key="sk-RIjCybqWxNiKB53kcrpqWghzKnlKwBB2H7XwPkutFXiz5c4K",
            # model="deepseek-v3.1",
            # extra_body={
            #     "enable_thinking": False
            # },
            # supports_strict_mode=False,  # DeepSeek API 不支持 strict mode
            base_url="https://api.uniapi.io/v1",
            api_key="sk-PmAuvydpEyWjrCh_J7PHykLLlHooBnN1pfRXagEjR-wFx8NyM6y5L0cGGJk",
            model="deepseek-v3.1",
            extra_body={
                "enable_thinking": False
            },
            supports_strict_mode=False,  # DeepSeek API 不支持 strict mode

        )

        agent = Agent(
            session_store=session_store,
            session_repository=session_repository,
            plugins=[
                space_plugin,
                resource_plugin,
                interactive_plugin,
                guided_workflow_plugin,
                tool_call_compression_plugin,
            ],
            state_coordinator=state_coordinator,
            llm_service=llm,
            role=role_prompt,
            instructions=instructions,
            turn_persistence=turn_persister,
            turn_aggregator=turn_aggregator,
            plugin_state_backend=plugin_state_backend,
        )

        # 说明：SpacePlugin 已在 on_setup 中声明流式字段（仅字符串），此处不再设置以避免时序问题。

        self._session_stores[project_id] = session_store
        self._session_repositories[project_id] = session_repository
        self._state_coordinators[project_id] = state_coordinator
        self._session_mappings.setdefault(project_id, self._load_session_mapping(project_id))
        self._interactive_plugins[project_id] = interactive_plugin
        self._guided_workflow_plugins[project_id] = guided_workflow_plugin
        return agent

    async def enqueue_interactive_reminder(self, project_id: str, reminder: str) -> None:
        """注入任意提醒文本到交互插件（通用能力）。"""
        await self._enqueue_interactive_reminder(project_id, reminder)

    async def get_guided_workflow_plugin(
        self, project_id: str
    ) -> Optional["GuidedWorkflowPlugin"]:
        """获取指定项目的 GuidedWorkflowPlugin 实例。"""
        # 确保 Agent 已创建
        await self.get_or_create_agent(project_id)
        return self._guided_workflow_plugins.get(project_id)

    async def get_agent_groups_service(self, project_id: str) -> AgentSetsService:
        """向后兼容旧接口名。"""
        return await self.get_agent_sets_service(project_id)

    async def get_agent_sets_service(self, project_id: str) -> AgentSetsService:
        """获取共享的 AgentSetsService，确保单例化。"""
        existing = self._agent_sets_services.get(project_id)
        if existing is not None:
            return existing

        lock = self._resource_locks.setdefault(project_id, asyncio.Lock())
        async with lock:
            existing = self._agent_sets_services.get(project_id)
            if existing is not None:
                return existing

            space = await self._space_manager.get_space(project_id)
            service = AgentSetsService(space.workspace_root)
            self._agent_sets_services[project_id] = service
            return service

    async def get_logics_service(self, project_id: str) -> LogicsService:
        """获取共享的 LogicsService，确保单例化。"""
        existing = self._logics_services.get(project_id)
        if existing is not None:
            return existing

        lock = self._resource_locks.setdefault(project_id, asyncio.Lock())
        async with lock:
            existing = self._logics_services.get(project_id)
            if existing is not None:
                return existing

            space = await self._space_manager.get_space(project_id)
            service = LogicsService(space.workspace_root)
            self._logics_services[project_id] = service
        return service

    async def get_schedules_service(self, project_id: str) -> SchedulesService:
        """获取共享的 SchedulesService，确保单例化。"""
        existing = self._schedules_services.get(project_id)
        if existing is not None:
            return existing

        # 预先获取依赖，避免进入锁后再请求相同资源导致死锁
        logics_service = await self.get_logics_service(project_id)
        envs_readonly = self._get_readonly_env_service()
        agent_sets_service = await self.get_agent_sets_service(project_id)
        environment_assets_service = await self.get_environment_assets_service(project_id)

        lock = self._resource_locks.setdefault(project_id, asyncio.Lock())
        async with lock:
            existing = self._schedules_services.get(project_id)
            if existing is not None:
                return existing

            space = await self._space_manager.get_space(project_id)
            service = SchedulesService(
                space.workspace_root,
                logics_service=logics_service,
                environments_service=envs_readonly,
                agent_sets_service=agent_sets_service,
                environment_assets_service=environment_assets_service,
            )
            self._schedules_services[project_id] = service
            return service

    async def get_schedule_context_service(self, project_id: str) -> ScheduleContextService:
        """获取共享的 ScheduleContextService，确保单例化。"""
        existing = self._schedule_context_services.get(project_id)
        if existing is not None:
            return existing

        # 先获取依赖的 LogicsService，避免持有锁时再次请求同一锁导致死锁
        logics_service = await self.get_logics_service(project_id)

        lock = self._resource_locks.setdefault(project_id, asyncio.Lock())
        async with lock:
            existing = self._schedule_context_services.get(project_id)
            if existing is not None:
                return existing

            envs_readonly = self._get_readonly_env_service()
            service = ScheduleContextService(logics_service, envs_readonly)
            self._schedule_context_services[project_id] = service
            return service

    async def get_schedule_overview_service(self, project_id: str) -> ScheduleOverviewService:
        """获取 ScheduleOverviewService，按项目单例。"""
        existing = self._schedule_overview_services.get(project_id)
        if existing is not None:
            return existing

        schedules_service = await self.get_schedules_service(project_id)
        agent_sets_service = await self.get_agent_sets_service(project_id)
        envs_readonly = self._get_readonly_env_service()
        env_assets_service = await self.get_environment_assets_service(project_id)
        logics_service = await self.get_logics_service(project_id)
        context_service = await self.get_schedule_context_service(project_id)

        lock = self._resource_locks.setdefault(project_id, asyncio.Lock())
        async with lock:
            existing = self._schedule_overview_services.get(project_id)
            if existing is not None:
                return existing

            service = ScheduleOverviewService(
                schedules_service=schedules_service,
                agent_sets_service=agent_sets_service,
                environments_service=envs_readonly,
                environment_assets_service=env_assets_service,
                logics_service=logics_service,
                schedule_context_service=context_service,
            )
            self._schedule_overview_services[project_id] = service
            return service

    async def get_experiment_notebook_service(self, project_id: str) -> ExperimentNotebookService:
        """获取 ExperimentNotebookService，按项目单例。"""
        existing = self._experiment_notebook_services.get(project_id)
        if existing is not None:
            return existing

        lock = self._resource_locks.setdefault(project_id, asyncio.Lock())
        async with lock:
            existing = self._experiment_notebook_services.get(project_id)
            if existing is not None:
                return existing

            service = ExperimentNotebookService()
            self._experiment_notebook_services[project_id] = service
            return service

    async def get_environment_assets_service(self, project_id: str):
        """获取共享的 EnvironmentAssetsService，确保单例化。"""
        existing = self._environment_assets_services.get(project_id)
        if existing is not None:
            return existing

        if self._env_registry is None:
            # 兜底：构建空注册表，避免硬失败（创建会因未知类型而被拒绝）
            try:
                from simengine.env_discovery import EnvRegistry  # type: ignore
                registry = EnvRegistry(items={})
            except Exception:  # pragma: no cover
                registry = type("_Empty", (), {"items": {}})()  # type: ignore
        else:
            registry = self._env_registry

        from core.services.environment_assets_service import EnvironmentAssetsService

        lock = self._resource_locks.setdefault(project_id, asyncio.Lock())
        async with lock:
            existing = self._environment_assets_services.get(project_id)
            if existing is not None:
                return existing
            space = await self._space_manager.get_space(project_id)
            service = EnvironmentAssetsService(space.workspace_root, registry)
            self._environment_assets_services[project_id] = service
            return service

    def _get_readonly_env_service(self) -> EnvironmentsService:
        """懒加载只读环境服务，复用组合根注入的注册表。"""

        if self._readonly_env_service is not None:
            return self._readonly_env_service

        if self._env_registry is not None:
            self._readonly_env_service = EnvironmentsService(self._env_registry)
            return self._readonly_env_service

        try:
            from simengine.env_discovery import EnvRegistry  # type: ignore

            self._readonly_env_service = EnvironmentsService(EnvRegistry(items={}))  # type: ignore[arg-type]
        except Exception:  # pragma: no cover
            self._readonly_env_service = EnvironmentsService(type("_Empty", (), {"items": {}})())  # type: ignore[arg-type]

        return self._readonly_env_service

    def _parse_attachments(
        self, attachments: Optional[List[Dict[str, Any]]]
    ) -> List[UserAttachment]:
        """解析附件负载。"""
        if not attachments:
            return []
        return AttachmentFactory.from_iterable(attachments)

    async def _enqueue_interactive_reminder(self, project_id: str, reminder: str) -> None:
        """确保提醒被缓存或立即注入。"""

        plugin = self._interactive_plugins.get(project_id)
        if plugin is not None:
            await plugin.add_reminder(reminder)
            return

        lock = self._resource_locks.setdefault(project_id, asyncio.Lock())
        async with lock:
            plugin = self._interactive_plugins.get(project_id)
            if plugin is not None:
                await plugin.add_reminder(reminder)
            else:
                self._pending_reminders.setdefault(project_id, []).append(reminder)

    # ------------------------------------------------------------------
    # 会话管理
    # ------------------------------------------------------------------
    async def stream_chat(
        self,
        project_id: str,
        message: str,
        attachments: Optional[List[Dict[str, Any]]] = None,
    ) -> AsyncGenerator[Dict[str, Any], None]:
        conversation_id = await ConversationManager.create_conversation(project_id)
        yield {
            "type": "conversation_created",
            "conversation_id": conversation_id,
            "project_id": project_id,
        }

        async for payload in self.chat_with_conversation(
            project_id, conversation_id, message, attachments=attachments
        ):
            yield payload

    async def chat_with_conversation(
        self,
        project_id: str,
        conversation_id: str,
        message: str,
        attachments: Optional[List[Dict[str, Any]]] = None,
    ) -> AsyncGenerator[Dict[str, Any], None]:
        try:
            session = await self._ensure_chat_session(project_id, conversation_id)
            parsed_attachments = self._parse_attachments(attachments)
            stream = await session.stream_chat(
                message,
                attachments=parsed_attachments,
            )
            async for chunk in stream:
                payload = self._chunk_to_dict(chunk)
                if payload is None:
                    continue
                yield payload
        except Exception as exc:  # pragma: no cover - 兜底错误处理
            logger.error("处理聊天时发生异常", exc_info=True)
            yield {"type": "error", "error": str(exc)}

    async def _ensure_chat_session(self, project_id: str, conversation_id: str):
        agent = await self.get_or_create_agent(project_id)
        mapping = self._session_mappings.setdefault(
            project_id, self._load_session_mapping(project_id)
        )
        session_id = mapping.get(conversation_id)
        metadata = {"project_id": project_id, "conversation_id": conversation_id}

        if session_id:
            session = await agent.resume_session(session_id, metadata=metadata)
        else:
            session = await agent.start_session(metadata=metadata)
            mapping[conversation_id] = session.session_id
            self._save_session_mapping(project_id, mapping)

        return session

    async def get_or_create_session_id(self, project_id: str, conversation_id: str) -> str:
        """返回现有 session_id，若不存在则创建新的会话。"""
        session = await self._ensure_chat_session(project_id, conversation_id)
        return session.session_id

    # ------------------------------------------------------------------
    # 对话历史
    # ------------------------------------------------------------------
    async def get_conversation_messages(
        self, project_id: str, conversation_id: str
    ) -> Dict[str, Any]:
        """获取对话历史,包含 turns 和 plugin_session_states"""
        # 1. 加载 turns
        turns = await ConversationManager.load_conversation_turns(
            project_id, conversation_id
        )

        # 2. 获取 session_id
        mapping = self._session_mappings.get(project_id, {})
        session_id = mapping.get(conversation_id)

        # 3. 收集 Plugin 的 session 级状态
        plugin_states: Dict[str, Any] = {}
        if session_id and project_id in self._agents:
            agent = self._agents[project_id]
            if agent.plugin_manager:
                plugin_states = await agent.plugin_manager.collect_session_states(session_id)

        return {
            "turns": turns,
            "plugin_session_states": plugin_states,
        }

    async def delete_conversation(self, project_id: str, conversation_id: str) -> bool:
        mapping = self._session_mappings.setdefault(
            project_id, self._load_session_mapping(project_id)
        )
        session_id = mapping.pop(conversation_id, None)
        self._save_session_mapping(project_id, mapping)
        await self._clear_plugin_session_state(project_id, session_id)
        await self._delete_session_artifacts(project_id, session_id)
        removed = await ConversationManager.delete_conversation(project_id, conversation_id)
        return removed

    async def clear_conversation(
        self, project_id: str, conversation_id: Optional[str] = None
    ) -> bool:
        mapping = self._session_mappings.setdefault(
            project_id, self._load_session_mapping(project_id)
        )

        if conversation_id:
            session_id = mapping.get(conversation_id)
            if session_id:
                await self._clear_plugin_session_state(project_id, session_id)
                await self._delete_session_artifacts(project_id, session_id)
                mapping.pop(conversation_id, None)
                self._save_session_mapping(project_id, mapping)
            await ConversationManager.clear_conversation_content(project_id, conversation_id)
            return True

        # 清空全部会话
        for session_id in mapping.values():
            await self._clear_plugin_session_state(project_id, session_id)
            await self._delete_session_artifacts(project_id, session_id)
        mapping.clear()
        self._save_session_mapping(project_id, mapping)
        return True

    async def create_conversation(
        self, project_id: str, name: Optional[str] = None
    ) -> str:
        return await ConversationManager.create_conversation(project_id, name)

    async def get_project_conversations(self, project_id: str) -> List[Dict[str, Any]]:
        return await ConversationManager.get_project_conversations(project_id)

    async def enqueue_reminder(self, project_id: str, reminder: str) -> None:
        """为指定项目的 InteractivePlugin 排队一个提醒。"""

        plugin = self._interactive_plugins.get(project_id)
        if plugin is not None:
            await plugin.add_reminder(reminder)
            return

        bucket = self._pending_reminders.setdefault(project_id, [])
        bucket.append(reminder)

    async def shutdown(self) -> None:
        """在停机前尝试落盘所有脏检查点。"""

        repositories = list(self._session_repositories.items())
        if repositories:
            logger.info("AgentManager 正在刷新会话缓存: %s", [pid for pid, _ in repositories])
            for project_id, repository in repositories:
                try:
                    await repository.flush_all()
                except Exception:  # pragma: no cover - 仅在异常路径记录
                    logger.exception("刷新项目 %s 的会话缓存失败", project_id)

        if self._space_manager:
            try:
                await self._space_manager.shutdown()
            except Exception:  # pragma: no cover - 防御
                logger.exception("关闭 SpaceManager 时出错")

        logger.info("AgentManager 已完成关闭流程")

    # ------------------------------------------------------------------
    # 统计与通用操作
    # ------------------------------------------------------------------
    async def remove_agent(self, project_id: str) -> None:
        agent = self._agents.pop(project_id, None)
        if agent is None:
            return
        self._session_stores.pop(project_id, None)
        repository = self._session_repositories.pop(project_id, None)
        if repository is not None:
            await repository.flush_all()
        self._state_coordinators.pop(project_id, None)
        self._interactive_plugins.pop(project_id, None)
        self._pending_reminders.pop(project_id, None)
        mapping = self._session_mappings.pop(project_id, {})
        for session_id in mapping.values():
            await self._clear_plugin_session_state(project_id, session_id)
            await self._delete_session_artifacts(project_id, session_id)
        logger.info("已移除项目 %s 的 Agent 实例", project_id)

    def get_stats(self) -> Dict[str, Any]:
        return {
            "active_agents": len(self._agents),
            "projects": list(self._agents.keys()),
        }

    # ------------------------------------------------------------------
    # Chunk 及对话持久化辅助
    # ------------------------------------------------------------------
    def _chunk_to_dict(self, chunk: Any) -> Optional[Dict[str, Any]]:
        if isinstance(chunk, dict):
            return chunk
        if isinstance(chunk, PluginChunk):
            if chunk.channel == "ui_event":
                raw_content = chunk.content if isinstance(chunk.content, dict) else {"payload": chunk.content}
                event_payload: Dict[str, Any] = dict(raw_content or {})
                event_payload.setdefault("type", "ui_event")
                event_payload.setdefault("name", "ui_event")
                event_payload.setdefault("payload", {})
                event_payload.setdefault("finish", chunk.finish)
                event_payload.setdefault("timestamp", chunk.timestamp)
                if chunk.metadata:
                    metadata = dict(chunk.metadata)
                    if metadata:
                        event_payload.setdefault("metadata", metadata)
                return event_payload
            return chunk.to_dict()
        if isinstance(chunk, BaseChunk):
            return chunk.to_dict()
        if hasattr(chunk, "to_dict"):
            try:
                return chunk.to_dict()
            except Exception:  # pragma: no cover
                logger.exception("chunk 转换失败: %s", chunk)
                return {"type": "error", "message": "chunk conversion failed"}
        logger.debug("忽略未知 chunk 类型: %s", type(chunk))
        return None

    # ------------------------------------------------------------------
    # Session 映射与清理
    # ------------------------------------------------------------------
    def _session_index_path(self, project_id: str) -> Path:
        work_root = Path("data/projects") / project_id
        work_root.mkdir(parents=True, exist_ok=True)
        return work_root / "session_index.json"

    def _load_session_mapping(self, project_id: str) -> Dict[str, str]:
        path = self._session_index_path(project_id)
        if not path.exists():
            return {}
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:  # pragma: no cover
            logger.warning("读取 session 映射失败: %s", exc)
            return {}

    def _save_session_mapping(self, project_id: str, mapping: Dict[str, str]) -> None:
        path = self._session_index_path(project_id)
        path.write_text(json.dumps(mapping, ensure_ascii=False, indent=2), encoding="utf-8")

    async def _delete_session_artifacts(self, project_id: str, session_id: Optional[str]) -> None:
        if not session_id:
            return
        store = self._session_stores.get(project_id)
        if not store:
            return
        store.invalidate_cache(session_id)
        repository = self._session_repositories.get(project_id)
        if repository:
            await repository.invalidate(session_id)

        root_path = Path(store._root)  # type: ignore[attr-defined]
        legacy_file = root_path / f"{session_id}.json"
        if legacy_file.exists():
            legacy_file.unlink()

        session_dir = root_path / session_id
        if session_dir.exists():
            shutil.rmtree(session_dir, ignore_errors=True)

    async def _clear_plugin_session_state(self, project_id: str, session_id: Optional[str]) -> None:
        if not session_id:
            return
        if project_id not in self._agents:
            return
        plugin = self._guided_workflow_plugins.get(project_id)
        if plugin is None:
            return
        try:
            await plugin.clear_session_state(session_id)
        except Exception:  # pragma: no cover - 避免清理失败影响主流程
            logger.exception("清理项目 %s 会话 %s 的插件状态失败", project_id, session_id)
