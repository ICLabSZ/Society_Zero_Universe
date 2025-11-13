"""插件管理器实现。"""

from __future__ import annotations

import inspect
import logging
from dataclasses import dataclass
from types import MappingProxyType
from typing import Dict, Iterable, List, Optional

from ..tool_service import ToolService
from ..turns import turns_to_messages
from .base import BasePlugin, PluginSetupContext
from .actions import HookActionCollector, YieldChunk
from .context import PluginHookContext, PluginLifecycleContext
from .state import InMemoryStateBackend, PluginStateHandle, StateBackend


@dataclass(slots=True)
class HookExecution:
    plugin: BasePlugin
    collector: HookActionCollector
    chunks: List[YieldChunk]


class PluginManager:
    """负责插件生命周期与钩子调度。"""

    def __init__(
        self,
        root_tool_service: ToolService,
        *,
        state_backend: Optional[StateBackend] = None,
    ) -> None:
        self._root_tool_service = root_tool_service
        self._plugins: Dict[str, BasePlugin] = {}
        self._order: List[str] = []
        self._enabled: Dict[str, bool] = {}
        self._state_backend: StateBackend = state_backend or InMemoryStateBackend()
        self._state_handles: Dict[str, PluginStateHandle] = {}
        self._logger = logging.getLogger(__name__)

    # ------------------------------------------------------------------
    # 注册与查询接口
    # ------------------------------------------------------------------
    async def setup_plugins(self, plugins: Iterable[BasePlugin]) -> List[HookExecution]:
        executions: List[HookExecution] = []
        for plugin in plugins:
            executions.extend(await self._register_plugin(plugin))
        return executions

    async def _register_plugin(self, plugin: BasePlugin) -> List[HookExecution]:
        if plugin.name in self._plugins:
            raise ValueError(f"plugin '{plugin.name}' already exists")
        child_service = self._root_tool_service.create_child(name=plugin.name)
        handle = PluginStateHandle(self._state_backend, plugin.name)
        context = PluginSetupContext(
            plugin_manager=self,
            tool_service=child_service,
            state_handle=handle,
        )
        await plugin.setup(context)
        self._plugins[plugin.name] = plugin
        self._order.append(plugin.name)
        self._enabled[plugin.name] = True
        self._state_handles[plugin.name] = handle
        lifecycle_ctx = PluginLifecycleContext(
            plugin=plugin,
            state=handle.bind(),
            reason="load",
            _collector=HookActionCollector(plugin=plugin.name),
        )
        return await self._invoke_lifecycle(plugin, "on_plugin_load", lifecycle_ctx)

    @property
    def plugins(self) -> List[BasePlugin]:
        return [self._plugins[name] for name in self._order]

    @property
    def plugin_names(self) -> List[str]:
        return list(self._order)

    def get(self, name: str) -> Optional[BasePlugin]:
        return self._plugins.get(name)

    def is_enabled(self, name: str) -> bool:
        return self._enabled.get(name, False)

    async def disable_plugin(self, name: str, reason: str | None = None) -> List[HookExecution]:
        plugin = self._plugins.get(name)
        if not plugin or not self._enabled.get(name, False):
            return []
        self._enabled[name] = False
        handle = self._state_handles[name]
        ctx = PluginLifecycleContext(
            plugin=plugin,
            state=handle.bind(),
            reason=reason or "disable",
            _collector=HookActionCollector(plugin=plugin.name),
        )
        return await self._invoke_lifecycle(plugin, "on_plugin_unload", ctx)

    async def enable_plugin(self, name: str, reason: str | None = None) -> List[HookExecution]:
        plugin = self._plugins.get(name)
        if not plugin or self._enabled.get(name, False):
            return []
        self._enabled[name] = True
        handle = self._state_handles[name]
        ctx = PluginLifecycleContext(
            plugin=plugin,
            state=handle.bind(),
            reason=reason or "resume",
            _collector=HookActionCollector(plugin=plugin.name),
        )
        return await self._invoke_lifecycle(plugin, "on_plugin_resume", ctx)

    async def shutdown(self) -> List[HookExecution]:
        executions: List[HookExecution] = []
        for name in self._order:
            plugin = self._plugins[name]
            handle = self._state_handles[name]
            ctx = PluginLifecycleContext(
                plugin=plugin,
                state=handle.bind(),
                reason="shutdown",
                _collector=HookActionCollector(plugin=plugin.name),
            )
            executions.extend(await self._invoke_lifecycle(plugin, "on_plugin_shutdown", ctx))
        return executions

    # ------------------------------------------------------------------
    # 钩子调度
    # ------------------------------------------------------------------
    async def emit_hook(
        self,
        hook_name: str,
        *,
        session_id: str,
        turn: int,
        **kwargs: object,
    ) -> List[HookExecution]:
        executions: List[HookExecution] = []
        for plugin in self.plugins:
            if not self._enabled.get(plugin.name, False):
                continue
            state_view = self.state_view(plugin.name, session_id=session_id, turn=turn)
            context_kwargs = dict(kwargs)
            raw_messages = context_kwargs.get("messages")
            if raw_messages is not None:
                frozen_messages = []
                for item in raw_messages:
                    clone = dict(item)
                    tool_calls = clone.get("tool_calls")
                    if isinstance(tool_calls, list):
                        clone["tool_calls"] = tuple(tool_calls)
                    frozen_messages.append(MappingProxyType(clone))
                context_kwargs["messages"] = tuple(frozen_messages)
            history_turns = context_kwargs.get("history_turns")
            history_message_count = 0
            if history_turns is not None:
                history_turns_tuple = tuple(history_turns)
                context_kwargs["history_turns"] = history_turns_tuple
                if history_turns_tuple:
                    history_message_count = len(turns_to_messages(history_turns_tuple))
            collector = HookActionCollector(plugin=plugin.name)
            tool_arguments = context_kwargs.get("tool_arguments")
            tool_result = context_kwargs.get("tool_result")
            error = context_kwargs.get("error")
            plugin_context = PluginHookContext(
                session_id=session_id,
                turn=turn,
                state=state_view,
                metadata=dict(context_kwargs.get("metadata", {})),
                history_turns=context_kwargs.get("history_turns", tuple()),
                current_turn=context_kwargs.get("current_turn"),
                tool_name=context_kwargs.get("tool_name"),
                tool_arguments=dict(tool_arguments) if isinstance(tool_arguments, dict) else tool_arguments,
                tool_result=tool_result,
                error=error if isinstance(error, BaseException) else None,
                _collector=collector,
                _plugin_name=plugin.name,
                _messages=context_kwargs.get("messages"),
                _history_events=context_kwargs.get("history"),
                _tool_enabled=context_kwargs.get("tool_name") is not None,
                _history_message_count=history_message_count,
            )
            execution = await self._invoke_plugin_hook(plugin, hook_name, plugin_context)
            if execution is not None:
                executions.append(execution)
        return executions

    # ------------------------------------------------------------------
    # Prompt 相关聚合
    # ------------------------------------------------------------------
    def collect_instructions(self) -> Dict[str, str]:
        return {name: self._plugins[name].instruction for name in self._order if self._plugins[name].instruction}

    def collect_runtime_context(self) -> Dict[str, object]:
        context: Dict[str, object] = {}
        for name in self._order:
            runtime = self._plugins[name].runtime_context
            if runtime:
                context[name] = runtime
        return context

    def state_view(
        self,
        plugin_name: str,
        *,
        session_id: Optional[str] = None,
        turn: Optional[int] = None,
    ) -> PluginStateView:
        handle = self._state_handles.get(plugin_name)
        if handle is None:
            handle = PluginStateHandle(self._state_backend, plugin_name)
            self._state_handles[plugin_name] = handle
        return handle.bind(session_id=session_id, turn=turn)

    async def collect_session_states(self, session_id: str) -> Dict[str, Any]:
        """收集所有启用 Plugin 的 session 级状态 (供前端恢复 UI 使用)"""
        result: Dict[str, Any] = {}
        for plugin in self.plugins:
            if not self._enabled.get(plugin.name, False):
                continue

            # 优先调用 Plugin 的自定义 UI 状态快照方法
            get_ui_snapshot = getattr(plugin, "get_ui_state_snapshot", None)
            if callable(get_ui_snapshot):
                try:
                    ui_state = await get_ui_snapshot(session_id)
                    if ui_state:
                        result[plugin.name] = ui_state
                        continue
                except Exception as exc:
                    self._logger.warning(
                        "Failed to collect UI state from plugin %s: %s",
                        plugin.name,
                        exc,
                    )

            # 回退：返回原始持久化状态
            state_view = self.state_view(plugin.name, session_id=session_id)
            state_data = await state_view.session.list()
            if state_data:
                result[plugin.name] = state_data
        return result

    # ------------------------------------------------------------------
    # 内部执行工具
    # ------------------------------------------------------------------

    async def _invoke_plugin_hook(
        self,
        plugin: BasePlugin,
        hook_name: str,
        context: PluginHookContext,
    ) -> HookExecution | None:
        method = getattr(plugin, hook_name, None)
        if method is None:
            return None
        collector = context._collector
        if collector is None:
            raise RuntimeError("plugin hook context missing collector")
        result = method(context)  # type: ignore[misc]
        try:
            if inspect.isasyncgen(result):
                async for item in result:
                    if item is None:
                        continue
                    chunk = self._normalize_chunk(plugin.name, item)
                    if chunk is not None:
                        collector.add_chunk(chunk)
            elif inspect.isawaitable(result):
                await result
            else:
                # Hook returned synchronous result; treat as no-op
                pass
        except Exception:  # pragma: no cover
            self._logger.exception("plugin %s hook %s failed", plugin.name, hook_name)
        return HookExecution(plugin=plugin, collector=collector, chunks=list(collector.yield_chunks))

    async def _invoke_lifecycle(
        self,
        plugin: BasePlugin,
        hook_name: str,
        context: PluginLifecycleContext,
    ) -> List[HookExecution]:
        method = getattr(plugin, hook_name, None)
        if method is None:
            return []
        collector = context._collector or HookActionCollector(plugin=plugin.name)
        chunks_before = len(collector.yield_chunks)
        result = method(context)  # type: ignore[misc]
        try:
            if inspect.isasyncgen(result):
                async for item in result:
                    if item is None:
                        continue
                    chunk = self._normalize_chunk(plugin.name, item)
                    if chunk is not None:
                        collector.add_chunk(chunk)
            elif inspect.isawaitable(result):
                await result
            else:
                pass
        except Exception:  # pragma: no cover
            self._logger.exception("plugin %s lifecycle hook %s failed", plugin.name, hook_name)
        if len(collector.yield_chunks) == 0 and chunks_before == 0 and not collector.reminders and not collector.events:
            return []
        return [HookExecution(plugin=plugin, collector=collector, chunks=list(collector.yield_chunks))]

    @staticmethod
    def _normalize_chunk(plugin: str, item: object) -> YieldChunk | None:
        if isinstance(item, YieldChunk):
            if item.plugin is None:
                item.plugin = plugin
            return item
        if item is None:
            return None
        if isinstance(item, (str, bytes)):
            content = item.decode() if isinstance(item, bytes) else item
            return YieldChunk(content=content, plugin=plugin)
        if isinstance(item, dict):
            return YieldChunk(content=item, plugin=plugin)
        return YieldChunk(content=str(item), plugin=plugin)
