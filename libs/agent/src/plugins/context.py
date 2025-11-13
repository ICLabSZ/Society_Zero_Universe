"""插件 hook 上下文定义与动作注册接口。"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, Iterable, Mapping, Optional, Sequence, Tuple, TYPE_CHECKING

from ..events import BaseEvent
from ..tool_service import BaseToolCallContext
from ..turns import Turn, turns_to_messages
from .actions import HookActionCollector, YieldChunk
from .state import PluginStateView

if TYPE_CHECKING:  # pragma: no cover
    from .base import BasePlugin
    from .manager import PluginManager


class _TurnActions:
    def __init__(
        self,
        *,
        collector: HookActionCollector,
        plugin: str,
        original_message_count: int,
    ) -> None:
        self._collector = collector
        self._plugin = plugin
        self._original_message_count = original_message_count

    def limit_history(self, turns: int) -> None:
        self._collector.set_history_limit(self._plugin, turns)

    def replace_history(self, turns: Sequence[Turn]) -> None:
        self._collector.replace_history_turns(
            self._plugin,
            tuple(turns),
            self._original_message_count,
        )


class _ReminderActions:
    def __init__(self, *, collector: HookActionCollector, plugin: str) -> None:
        self._collector = collector
        self._plugin = plugin

    def add(self, text: str, *, target: str = "user_prompt") -> None:
        self._collector.add_reminder(self._plugin, text, target)


class _EventActions:
    def __init__(self, *, collector: HookActionCollector, plugin: str) -> None:
        self._collector = collector
        self._plugin = plugin

    def emit(self, event: BaseEvent) -> None:
        self._collector.add_event(self._plugin, event)


class _MetadataActions:
    def __init__(self, *, collector: HookActionCollector, plugin: str) -> None:
        self._collector = collector
        self._plugin = plugin

    def update(self, **values: Any) -> None:
        if values:
            self._collector.update_metadata(self._plugin, values)


class _RuntimeContextActions:
    def __init__(self, *, collector: HookActionCollector, plugin: str) -> None:
        self._collector = collector
        self._plugin = plugin

    def update(self, key: str, value: Any) -> None:
        self._collector.update_plugin_context(self._plugin, key, value)


class _ToolActions:
    def __init__(
        self,
        *,
        collector: HookActionCollector,
        plugin: str,
        enabled: bool,
        tool_name: Optional[str],
    ) -> None:
        self._collector = collector
        self._plugin = plugin
        self._enabled = enabled
        self._tool_name = tool_name

    def _ensure_enabled(self) -> None:
        if not self._enabled:
            raise RuntimeError("tool actions are not available in this hook")

    def override_arguments(self, arguments: Dict[str, Any]) -> None:
        self._ensure_enabled()
        self._collector.set_tool_arguments(self._plugin, dict(arguments))

    def override_result(self, result: Any) -> None:
        self._ensure_enabled()
        self._collector.set_tool_result(self._plugin, result)

    @property
    def name(self) -> Optional[str]:
        return self._tool_name


@dataclass(slots=True, frozen=True)
class PluginHookContext:
    """Hook 执行时的上下文视图，提供针对 turn 的高阶操作。"""

    session_id: str
    turn: int
    state: PluginStateView
    metadata: Dict[str, Any]
    history_turns: Tuple[Turn, ...] = field(default_factory=tuple)
    current_turn: Optional[Turn] = None
    tool_name: Optional[str] = None
    tool_arguments: Optional[Dict[str, Any]] = None
    tool_result: Optional[Any] = None
    error: Optional[BaseException] = None

    _collector: Optional[HookActionCollector] = field(default=None, repr=False)
    _plugin_name: str = field(default="", repr=False)
    _messages: Optional[Tuple[Mapping[str, Any], ...]] = field(default=None, repr=False)
    _history_events: Optional[Iterable[BaseEvent]] = field(default=None, repr=False)
    _tool_enabled: bool = field(default=False, repr=False)
    _history_message_count: int = field(default=0, repr=False)
    turns: _TurnActions = field(init=False, repr=False)
    reminders: _ReminderActions = field(init=False, repr=False)
    events: _EventActions = field(init=False, repr=False)
    metadata_ops: _MetadataActions = field(init=False, repr=False)
    runtime: _RuntimeContextActions = field(init=False, repr=False)
    tool: _ToolActions = field(init=False, repr=False)

    def __post_init__(self) -> None:
        if self._collector is None:
            raise RuntimeError("PluginHookContext requires HookActionCollector")
        if not self._plugin_name:
            raise RuntimeError("PluginHookContext requires plugin name")
        object.__setattr__(
            self,
            "turns",
            _TurnActions(
                collector=self._collector,
                plugin=self._plugin_name,
                original_message_count=self._history_message_count,
            ),
        )
        object.__setattr__(self, "reminders", _ReminderActions(collector=self._collector, plugin=self._plugin_name))
        object.__setattr__(self, "events", _EventActions(collector=self._collector, plugin=self._plugin_name))
        object.__setattr__(self, "metadata_ops", _MetadataActions(collector=self._collector, plugin=self._plugin_name))
        object.__setattr__(self, "runtime", _RuntimeContextActions(collector=self._collector, plugin=self._plugin_name))
        object.__setattr__(self, "tool", _ToolActions(
            collector=self._collector,
            plugin=self._plugin_name,
            enabled=self._tool_enabled,
            tool_name=self.tool_name,
        ))

    @property
    def messages(self) -> Tuple[Mapping[str, Any], ...] | None:
        """提供底层消息的只读快照，供调试使用。"""

        return self._messages

    @property
    def history(self) -> Optional[Iterable[BaseEvent]]:
        return self._history_events

    def stream(self, content: Any, *, channel: str = "plugin", is_stream: bool = True) -> YieldChunk:
        return YieldChunk(content=content, channel=channel, is_stream=is_stream, plugin=self._plugin_name)

    def emit(self, content: Any, *, channel: str = "plugin") -> YieldChunk:
        """与 stream 等价但语义化名称。"""

        return self.stream(content, channel=channel, is_stream=True)

    # 语义化别名，便于插件迁移
    def with_metadata(self, **extra: Any) -> None:
        self.metadata_ops.update(**extra)

    def add_reminder(self, text: str, *, target: str = "user_prompt") -> None:
        self.reminders.add(text, target=target)

    def limit_history(self, turns: int) -> None:
        self.turns.limit_history(turns)

    def replace_history_turns(self, turns: Sequence[Turn]) -> None:
        self.turns.replace_history(tuple(turns))

    def override_tool_arguments(self, arguments: Dict[str, Any]) -> None:
        self.tool.override_arguments(arguments)

    def override_tool_result(self, result: Any) -> None:
        self.tool.override_result(result)

    def yield_context(self, key: str, value: Any) -> None:
        self.runtime.update(key, value)

    def emit_event(self, event: BaseEvent) -> None:
        self.events.emit(event)

    def mark_stream_started(self) -> None:
        if self._collector is None:
            raise RuntimeError("stream state unavailable")
        self._collector.mark_stream_started()


@dataclass(slots=True)
class PluginLifecycleContext:
    plugin: "BasePlugin"
    state: PluginStateView
    reason: str | None = None
    _collector: Optional[HookActionCollector] = field(default=None, repr=False)

    def stream(self, content: Any, *, channel: str = "plugin", is_stream: bool = True) -> YieldChunk:
        if self._collector is None:
            raise RuntimeError("streaming is not available for this lifecycle call")
        return YieldChunk(content=content, channel=channel, is_stream=is_stream, plugin=self.plugin.name)


class PluginToolCallContext(BaseToolCallContext):
    """为插件工具注入额外运行时信息的上下文对象。"""

    __slots__ = ("plugin", "plugin_manager", "extras")

    def __init__(
        self,
        base: BaseToolCallContext,
        *,
        plugin: "BasePlugin",
        plugin_manager: "PluginManager",
        extras: Optional[Dict[str, Any]] = None,
    ) -> None:
        super().__init__(
            session_id=base.session_id,
            turn=base.turn,
            tool_name=base.tool_name,
            arguments=dict(base.arguments),
            root_service=base.root_service,
            owner_service=base.owner_service,
            metadata=dict(base.metadata),
        )
        self.plugin = plugin
        self.plugin_manager = plugin_manager
        self.extras: Dict[str, Any] = dict(extras or {})

    def with_extras(self, **extra: Any) -> "PluginToolCallContext":
        combined = dict(self.extras)
        combined.update(extra)
        return PluginToolCallContext(
            base=self,
            plugin=self.plugin,
            plugin_manager=self.plugin_manager,
            extras=combined,
        )

    @property
    def state(self) -> PluginStateView:
        return self.plugin_manager.state_view(
            self.plugin.name,
            session_id=self.session_id,
            turn=self.turn,
        )
