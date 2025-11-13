"""Turn 录制工具。"""

from __future__ import annotations

from typing import Iterable, Optional

from .events import BaseEvent, EventKind
from .turns import Turn, TurnBuilder


class TurnRecorder:
    """将事件流聚合成结构化的 Turn。"""

    def __init__(self, turn_index: int) -> None:
        self._turn_index = turn_index
        self._builder: TurnBuilder | None = None
        self._finalized = False
        self._final_turn: Turn | None = None

    def consume_events(self, events: Iterable[BaseEvent]) -> None:
        for event in events:
            if event.kind == EventKind.USER_MESSAGE:
                content = str(event.payload.get("content", ""))
                if self._builder is None:
                    self._builder = TurnBuilder(instruction=content, index=self._turn_index)
                else:
                    self._builder.instruction = content
                continue

            if self._builder is None:
                continue

            if event.kind in {
                EventKind.LLM_OUTPUT,
                EventKind.SYSTEM,
                EventKind.TOOL_RESULT,
                EventKind.FEATURE,
                EventKind.FUNCTION_CALL,
            }:
                self._builder.consume_event(event)

    def snapshot(self) -> Optional[Turn]:
        if self._builder is None:
            return None
        return self._builder.snapshot()

    def finalize(self) -> Optional[Turn]:
        if self._finalized:
            return self._final_turn
        if self._builder is None:
            self._finalized = True
            self._final_turn = None
            return None
        self._final_turn = self._builder.finalize()
        self._finalized = True
        return self._final_turn
