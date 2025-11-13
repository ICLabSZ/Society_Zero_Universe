"""Turn 聚合工具，负责生成易于持久化的块列表。"""

from __future__ import annotations

from dataclasses import replace
from typing import Iterable, List, Sequence

from .chunks import BaseChunk, PluginChunk, SystemChunk, TextChunk, ToolChunk
from .events import BaseEvent, EventKind
from .turns import ResponseKind, Turn


class TurnAggregator:
    """将事件或 Turn 转换为紧凑的 Chunk 序列。"""

    def aggregate_events(self, events: Sequence[BaseEvent]) -> List[BaseEvent]:
        """对事件流进行简单归并，避免重复的 LLM 思考事件。"""

        merged: List[BaseEvent] = []
        buffered: BaseEvent | None = None

        for event in events:
            if event.kind == EventKind.LLM_THINKING:
                text = str(event.payload.get("content", ""))
                if not text:
                    continue
                if buffered is None:
                    buffered = BaseEvent(
                        kind=event.kind,
                        session_id=event.session_id,
                        turn=event.turn,
                        payload={"content": text},
                    )
                else:
                    buffered.payload["content"] += text
                continue

            if buffered is not None:
                merged.append(buffered)
                buffered = None

            merged.append(event)

        if buffered is not None:
            merged.append(buffered)

        return merged

    def aggregate_chunks(self, chunks: Iterable[BaseChunk]) -> List[BaseChunk]:
        """将已有 Chunk 流压缩为更精简的序列。"""

        aggregated: List[BaseChunk] = []
        text_buffer: List[str] = []

        def flush_text() -> None:
            if not text_buffer:
                return
            aggregated.append(TextChunk(content="".join(text_buffer), finish=True))
            text_buffer.clear()

        for chunk in chunks:
            if isinstance(chunk, TextChunk):
                text_buffer.append(chunk.content)
                continue

            flush_text()
            aggregated.append(replace(chunk))

        flush_text()
        return aggregated

    def aggregate_turn(self, turn: Turn) -> List[BaseChunk]:
        """根据 Turn 汇总信息生成最终持久化用的 Chunk 列表。"""

        aggregated: List[BaseChunk] = []
        text_buffer: List[str] = []

        def flush_text() -> None:
            if not text_buffer:
                return
            aggregated.append(TextChunk(content="".join(text_buffer), finish=True))
            text_buffer.clear()

        for response in turn.responses:
            if response.kind == ResponseKind.ASSISTANT:
                text_buffer.append(str(response.content))
                continue

            if response.kind == ResponseKind.TOOL_CALL:
                flush_text()
                aggregated.append(
                    ToolChunk(
                        tool=str(response.name or ""),
                        stage="request",
                        arguments=dict(response.arguments or {}),
                        request_id=response.request_id,
                        hint=response.hint,
                        finish=False,
                    )
                )
                continue

            if response.kind == ResponseKind.TOOL_RESULT:
                flush_text()
                aggregated.append(
                    ToolChunk(
                        tool=str(response.name or ""),
                        stage="result",
                        arguments=dict(response.arguments or {}),
                        result=response.content,
                        error=response.error if response.error is not None else None,
                        request_id=response.request_id,
                        hint=response.hint,
                        finish=True,
                    )
                )
                continue

            if response.kind == ResponseKind.FEATURE:
                flush_text()
                payload = response.content if isinstance(response.content, dict) else {"content": response.content}
                aggregated.append(
                    PluginChunk(
                        channel=str(payload.get("channel", "feature")),
                        content=str(payload.get("content", "")),
                        metadata={k: v for k, v in payload.items() if k not in {"channel", "content"}},
                        finish=True,
                    )
                )
                continue

            if response.kind == ResponseKind.SYSTEM:
                flush_text()
                aggregated.append(
                    SystemChunk(
                        content=str(response.content),
                        metadata=dict(response.arguments or {}),
                        finish=True,
                    )
                )
                continue

        flush_text()
        return aggregated


__all__ = ["TurnAggregator"]
