"""根据 Hook 执行结果汇总动作。"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Sequence, Tuple

from ..events import BaseEvent
from ..turns import Turn
from .actions import (
    HookActionCollector,
    ReminderAction,
    YieldChunk,
)
from .manager import HookExecution


_NO_RESULT = object()


@dataclass(slots=True)
class HookEffects:
    events: List[BaseEvent] = field(default_factory=list)
    chunks: List[YieldChunk] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)
    reminders: List[ReminderAction] = field(default_factory=list)
    history_limit: Optional[int] = None
    history_turns: Optional[Tuple[Turn, ...]] = None
    history_message_count: Optional[int] = None
    tool_arguments: Optional[Dict[str, Any]] = None
    tool_result: Any = _NO_RESULT
    context_updates: Dict[str, Dict[str, Any]] = field(default_factory=dict)

    def tool_result_is_set(self) -> bool:
        return self.tool_result is not _NO_RESULT


def build_effects(executions: Sequence[HookExecution]) -> HookEffects:
    effects = HookEffects()

    for execution in executions:
        collector: HookActionCollector = execution.collector

        # 元数据
        for data in collector.metadata_updates.values():
            effects.metadata.update(data)

        # 插件上下文
        for plugin, payload in collector.context_updates.items():
            bucket = effects.context_updates.setdefault(plugin, {})
            bucket.update(payload)

        # 提醒/事件/流
        effects.reminders.extend(collector.reminders)
        effects.events.extend(action.event for action in collector.events)
        effects.chunks.extend(execution.chunks)

        if collector.history_limit is not None:
            effects.history_limit = collector.history_limit.turns
        if collector.history_replacement is not None:
            effects.history_turns = collector.history_replacement.turns
            effects.history_message_count = collector.history_replacement.original_message_count
        if collector.tool_arguments is not None:
            effects.tool_arguments = dict(collector.tool_arguments.arguments)
        if collector.tool_result is not None:
            effects.tool_result = collector.tool_result.result

    return effects


__all__ = ["HookEffects", "build_effects"]
