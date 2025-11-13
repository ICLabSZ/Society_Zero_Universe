"""插件基础类定义。"""

from __future__ import annotations

import inspect
from dataclasses import dataclass, field
from typing import (
    Any,
    AsyncIterator,
    Awaitable,
    Callable,
    Dict,
    Iterable,
    List,
    Optional,
    TYPE_CHECKING,
)

from ..tool_service import BaseToolCallContext, ToolService, build_tool_from_callable
from .context import PluginHookContext, PluginLifecycleContext, PluginToolCallContext
from .state import PluginStateHandle
from .decorators import PluginToolDescriptor

if TYPE_CHECKING:  # pragma: no cover
    from .manager import PluginManager


@dataclass(slots=True)
class PluginSetupContext:
    """插件初始化时提供的上下文。"""

    plugin_manager: "PluginManager"
    tool_service: ToolService
    metadata: Dict[str, Any] = field(default_factory=dict)
    state_handle: Optional[PluginStateHandle] = None


class BasePlugin:
    """插件基类，封装工具注册与生命周期钩子。"""

    def __init__(self, name: str) -> None:
        self._name = name
        self._manager: Optional["PluginManager"] = None
        self._tool_service: Optional[ToolService] = None
        self._registered_tool_attrs: set[str] = set()
        self._setup_completed = False
        self._state_handle: Optional[PluginStateHandle] = None

    # ------------------------------------------------------------------
    # 基本属性
    # ------------------------------------------------------------------
    @property
    def name(self) -> str:
        return self._name

    @property
    def instruction(self) -> str:
        """返回系统提示词片段。"""

        return ""

    @property
    def runtime_context(self) -> Dict[str, Any]:
        """返回运行时上下文信息。"""

        return {}

    @property
    def mcp_config(self) -> Dict[str, Any]:  # 预留字段
        getter = getattr(self, "get_mcp_config", None)
        if callable(getter):
            value = getter()
            if isinstance(value, dict):
                return value
        return {}

    @property
    def plugin_manager(self) -> "PluginManager":
        if self._manager is None:
            raise RuntimeError("plugin has not been initialized")
        return self._manager

    @property
    def tool_service(self) -> ToolService:
        if self._tool_service is None:
            raise RuntimeError("plugin has not been initialized")
        return self._tool_service

    @property
    def state(self) -> PluginStateHandle:
        if self._state_handle is None:
            raise RuntimeError("plugin has no state handle configured")
        return self._state_handle

    # ------------------------------------------------------------------
    # 初始化流程
    # ------------------------------------------------------------------
    async def setup(self, context: PluginSetupContext) -> None:
        if self._setup_completed:
            return
        self._manager = context.plugin_manager
        self._tool_service = context.tool_service
        if context.state_handle is not None:
            self._state_handle = context.state_handle
        await self.on_setup(context)
        await self._register_decorated_tools(context)
        mcp_configs = self.mcp_config
        if mcp_configs:
            await context.tool_service.register_mcp_configs(
                owner=self.name,
                configs=mcp_configs,
            )
        self._setup_completed = True

    async def on_setup(self, context: PluginSetupContext) -> None:
        """子类可覆盖的初始化钩子。"""

    # ------------------------------------------------------------------
    # 工具注册
    # ------------------------------------------------------------------
    def _iter_decorated_tools(self) -> Iterable[tuple[str, Any, PluginToolDescriptor]]:
        for attr_name in dir(self):
            if attr_name in self._registered_tool_attrs:
                continue
            attr = getattr(self, attr_name)
            descriptor = getattr(attr, "__plugin_tool__", None)
            if descriptor is None:
                continue
            yield attr_name, attr, descriptor

    async def _register_decorated_tools(self, context: PluginSetupContext) -> None:
        for attr_name, bound_callable, descriptor in self._iter_decorated_tools():
            tool_name = descriptor.name or bound_callable.__name__
            description = descriptor.description or (inspect.getdoc(bound_callable) or "")
            tags = set(descriptor.tags)
            tags.add(f"plugin:{self.name}")
            stream_args = list(descriptor.stream_arguments)
            hint = descriptor.hint

            context_factory = self._make_context_factory(
                tool_name=tool_name,
                descriptor=descriptor,
            )

            tool_spec = build_tool_from_callable(
                bound_callable,
                name=tool_name,
                description=description,
                tags=list(tags),
                stream_arguments=stream_args,
                strict=descriptor.strict,
                context_factory=context_factory,
                hint=hint,
            )
            context.tool_service.register(tool_spec)
            self._registered_tool_attrs.add(attr_name)

    def _make_context_factory(
        self,
        *,
        tool_name: str,
        descriptor: PluginToolDescriptor,
    ) -> Callable[[BaseToolCallContext], Awaitable[BaseToolCallContext] | BaseToolCallContext]:
        async def factory(base_context: BaseToolCallContext) -> BaseToolCallContext:
            extras: Dict[str, Any] = {}
            builder = descriptor.context_builder
            if builder is not None:
                maybe = builder(base_context)
                if inspect.isawaitable(maybe):
                    maybe = await maybe  # type: ignore[assignment]
                extras = dict(maybe or {})
            return await self.build_tool_context(
                base_context,
                tool_name=tool_name,
                descriptor=descriptor,
                extras=extras,
            )

        return factory

    async def build_tool_context(
        self,
        base_context: BaseToolCallContext,
        *,
        tool_name: str,
        descriptor: PluginToolDescriptor,
        extras: Optional[Dict[str, Any]] = None,
    ) -> PluginToolCallContext:
        """构建插件工具调用上下文，子类可覆盖。"""

        runtime_extras: Dict[str, Any] = {
            "plugin_name": self.name,
            "tool_name": tool_name,
            "available_plugins": self.plugin_manager.plugin_names,
        }
        if extras:
            runtime_extras.update(extras)
        return PluginToolCallContext(
            base=base_context,
            plugin=self,
            plugin_manager=self.plugin_manager,
            extras=runtime_extras,
        )

    # ------------------------------------------------------------------
    # 生命周期钩子
    # ------------------------------------------------------------------
    # ------------------------------------------------------------------
    # Hook helpers
    # ------------------------------------------------------------------

    # 生命周期 & 运行期钩子（默认仅提供流式输出）

    async def on_plugin_load(self, context: PluginLifecycleContext) -> AsyncIterator[Any]:
        if False:
            yield  # pragma: no cover

    async def on_plugin_unload(self, context: PluginLifecycleContext) -> AsyncIterator[Any]:
        if False:
            yield  # pragma: no cover

    async def on_plugin_resume(self, context: PluginLifecycleContext) -> AsyncIterator[Any]:
        if False:
            yield  # pragma: no cover

    async def on_plugin_shutdown(self, context: PluginLifecycleContext) -> AsyncIterator[Any]:
        if False:
            yield  # pragma: no cover

    async def on_session_start(self, context: PluginHookContext) -> AsyncIterator[Any]:
        if False:
            yield  # pragma: no cover

    async def on_session_resume(self, context: PluginHookContext) -> AsyncIterator[Any]:
        if False:
            yield  # pragma: no cover

    async def on_session_end(self, context: PluginHookContext) -> AsyncIterator[Any]:
        if False:
            yield  # pragma: no cover

    async def on_user_turn_begin(self, context: PluginHookContext) -> AsyncIterator[Any]:
        if False:
            yield  # pragma: no cover

    async def on_user_turn_end(self, context: PluginHookContext) -> AsyncIterator[Any]:
        if False:
            yield  # pragma: no cover

    async def on_prepare_messages(self, context: PluginHookContext) -> AsyncIterator[Any]:
        if False:
            yield  # pragma: no cover

    async def on_before_llm(self, context: PluginHookContext) -> AsyncIterator[Any]:
        if False:
            yield  # pragma: no cover

    async def on_llm_delta(self, context: PluginHookContext) -> AsyncIterator[HookCommand]:
        if False:
            yield  # pragma: no cover

    async def on_llm_complete(self, context: PluginHookContext) -> AsyncIterator[HookCommand]:
        if False:
            yield  # pragma: no cover

    async def on_tool_stream_start(self, context: PluginHookContext) -> AsyncIterator[Any]:
        if False:
            yield  # pragma: no cover

    async def on_before_tool(self, context: PluginHookContext) -> AsyncIterator[HookCommand]:
        if False:
            yield  # pragma: no cover

    async def on_tool_result(self, context: PluginHookContext) -> AsyncIterator[HookCommand]:
        if False:
            yield  # pragma: no cover

    async def on_after_tool(self, context: PluginHookContext) -> AsyncIterator[HookCommand]:
        if False:
            yield  # pragma: no cover

    async def on_before_response(self, context: PluginHookContext) -> AsyncIterator[HookCommand]:
        if False:
            yield  # pragma: no cover

    async def on_error(self, context: PluginHookContext) -> AsyncIterator[HookCommand]:
        if False:
            yield  # pragma: no cover
