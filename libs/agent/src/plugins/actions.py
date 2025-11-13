"""内部使用的 Hook 动作与流式输出结构。"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Sequence, Tuple

from ..events import BaseEvent
from ..turns import Turn


@dataclass(slots=True)
class YieldChunk:
    """插件向前端输出的流式片段。"""

    content: Any
    channel: str = "plugin"
    is_stream: bool = True
    plugin: Optional[str] = None


@dataclass(slots=True)
class ReminderAction:
    plugin: str
    text: str
    target: str


@dataclass(slots=True)
class HistoryLimitAction:
    plugin: str
    turns: int


@dataclass(slots=True)
class HistoryReplacementAction:
    plugin: str
    turns: Tuple[Turn, ...]
    original_message_count: int


@dataclass(slots=True)
class MetadataAction:
    plugin: str
    data: Dict[str, Any]


@dataclass(slots=True)
class PluginContextAction:
    plugin: str
    key: str
    value: Any


@dataclass(slots=True)
class ToolArgumentsAction:
    plugin: str
    arguments: Dict[str, Any]


@dataclass(slots=True)
class ToolResultAction:
    plugin: str
    result: Any


@dataclass(slots=True)
class EventAction:
    plugin: str
    event: BaseEvent


@dataclass(slots=True)
class HookActionCollector:
    """收集单个 Hook 执行过程中产生的动作。"""

    plugin: str
    reminders: List[ReminderAction] = field(default_factory=list)
    metadata_updates: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    context_updates: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    events: List[EventAction] = field(default_factory=list)
    history_limit: Optional[HistoryLimitAction] = None
    history_replacement: Optional[HistoryReplacementAction] = None
    tool_arguments: Optional[ToolArgumentsAction] = None
    tool_result: Optional[ToolResultAction] = None
    yield_chunks: List[YieldChunk] = field(default_factory=list)
    stream_started: bool = False

    def add_reminder(self, plugin: str, text: str, target: str) -> None:
        self.reminders.append(ReminderAction(plugin=plugin, text=text, target=target))

    def update_metadata(self, plugin: str, data: Dict[str, Any]) -> None:
        bucket = self.metadata_updates.setdefault(plugin, {})
        bucket.update(data)

    def update_plugin_context(self, plugin: str, key: str, value: Any) -> None:
        bucket = self.context_updates.setdefault(plugin, {})
        bucket[key] = value

    def add_event(self, plugin: str, event: BaseEvent) -> None:
        self.events.append(EventAction(plugin=plugin, event=event))

    def set_history_limit(self, plugin: str, turns: int) -> None:
        self.history_limit = HistoryLimitAction(plugin=plugin, turns=max(0, int(turns)))

    def replace_history_turns(
        self,
        plugin: str,
        turns: Sequence[Turn],
        original_message_count: int,
    ) -> None:
        self.history_replacement = HistoryReplacementAction(
            plugin=plugin,
            turns=tuple(turns),
            original_message_count=max(0, int(original_message_count)),
        )

    def set_tool_arguments(self, plugin: str, arguments: Dict[str, Any]) -> None:
        self.tool_arguments = ToolArgumentsAction(plugin=plugin, arguments=arguments)

    def set_tool_result(self, plugin: str, result: Any) -> None:
        self.tool_result = ToolResultAction(plugin=plugin, result=result)

    def add_chunk(self, chunk: YieldChunk) -> None:
        self.yield_chunks.append(chunk)

    def mark_stream_started(self) -> None:
        self.stream_started = True
