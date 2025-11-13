"""事件到结构化输出的转换工具。"""

from __future__ import annotations

from typing import Iterable, List, Optional

from .events import BaseEvent, EventKind, LoopStep, ToolCallRequest
from .chunks import (
    BaseChunk,
    TextChunk,
    ToolChunk,
    PayloadChunk,
    PluginChunk,
    SystemChunk,
)


class EventStreamAdapter:
    """将底层事件转换为对外暴露的结构化块。"""

    def to_chunks(self, step: LoopStep) -> List[BaseChunk]:
        chunks: List[BaseChunk] = []

        for event in step.events:
            chunks.extend(self._event_to_chunks(event))

        # 关闭高频的 turn 快照输出，避免产生大量无意义 payload
        # 如果未来需要，可以在特定阶段（例如 TOOL_RESULT）再择机发送
        # if step.turn_snapshot is not None:
        #     chunks.append(self._turn_snapshot_chunk(step.turn_snapshot))

        return chunks

    def _turn_snapshot_chunk(self, turn: object) -> PayloadChunk:
        payload: dict[str, object]
        if hasattr(turn, "to_dict") and callable(getattr(turn, "to_dict")):
            try:
                payload = {"turn": turn.to_dict()}  # type: ignore[assignment]
            except Exception:
                payload = {"turn": str(turn)}
        else:
            payload = {"turn": str(turn)}

        return PayloadChunk(name="turn_snapshot", payload=payload, finish=True)

    def tool_request_chunk(self, request: ToolCallRequest, *, hint: Optional[str] = None) -> ToolChunk:
        return ToolChunk(
            tool=request.name,
            stage="request",
            arguments=dict(request.arguments),
            request_id=request.request_id,
            hint=hint,
            finish=False,
        )

    def _event_to_chunks(self, event: BaseEvent) -> List[BaseChunk]:
        kind = event.kind
        payload = event.payload
        if kind == EventKind.LLM_THINKING:
            content = str(payload.get("content", ""))
            if content:
                return [TextChunk(content=content, finish=False)]
            return []
        if kind == EventKind.LLM_OUTPUT:
            # 最终块不再需要发送完整内容，只发送一个 finish=True 的空块作为结束标志
            # 前端通过累加 LLM_THINKING 块已获得完整内容
            return [TextChunk(content="", finish=True)]
        if kind == EventKind.FUNCTION_CALL:
            name = str(payload.get("name", ""))
            arguments = dict(payload.get("arguments", {}))
            request_id = payload.get("request_id")
            # 会在 runtime 中再发送正式的 request chunk，此处不重复输出
            return []
        if kind == EventKind.FUNCTION_CALL_STREAM:
            request_id = payload.get("request_id")
            if request_id is None and payload.get("index") is not None:
                request_id = str(payload.get("index"))
            raw_stage = str(payload.get("stage", "stream"))
            # 二层流式仅在 stream_start/stream_delta 阶段出现，其余阶段视作普通字段
            is_stream_argument = raw_stage in {"stream_start", "stream_delta"}
            # 为避免与随后 runtime 显式发送的 request 冲突，这里将 announce 归为 stream
            stage = "stream" if raw_stage in {"announce", "field_complete", "stream_start", "stream_delta"} else "stream"
            stream_key = payload.get("field")
            chunk = ToolChunk(
                tool=str(payload.get("name", "")),
                stage=stage,
                arguments=dict(payload.get("arguments", {})) if payload.get("arguments") else {},
                stream_key=stream_key,
                stream_delta=payload.get("delta"),
                content=str(payload.get("value", "")) if payload.get("value") is not None else None,
                request_id=str(request_id) if request_id is not None else None,
                is_stream_argument=is_stream_argument,
                finish=False,
            )
            return [chunk]
        if kind == EventKind.TOOL_RESULT:
            name = str(payload.get("name", ""))
            result = payload.get("result")
            arguments = dict(payload.get("arguments", {}))
            request_id = payload.get("request_id")
            error = payload.get("error")
            hint = payload.get("hint")
            # result 阶段去除 arguments 以减少重复与带宽占用（请求阶段已完整输出）
            return [
                ToolChunk(
                    tool=name,
                    stage="result",
                    arguments={},
                    result=result,
                    error=error if error is not None else None,
                    request_id=str(request_id) if request_id is not None else None,
                    hint=str(hint) if hint is not None else None,
                    finish=True,
                )
            ]
        if kind == EventKind.FEATURE:
            return [
                PluginChunk(
                    channel=str(payload.get("channel", "feature")),
                    content=payload.get("content"),
                    metadata=dict(payload.get("metadata", {})),
                    finish=True,
                )
            ]
        if kind == EventKind.SYSTEM:
            content = str(payload.get("content", ""))
            metadata = {k: v for k, v in payload.items() if k != "content"}
            return [SystemChunk(content=content, metadata=metadata, finish=True)]
        if kind == EventKind.AGENT_STATE:
            return [
                PayloadChunk(
                    name="agent_state",
                    payload={"state": payload.get("state", {})},
                    finish=True,
                )
            ]
        if kind == EventKind.CONVERSATION_STATE:
            return [
                PayloadChunk(
                    name="conversation_state",
                    payload={"state": payload.get("state", {})},
                    finish=True,
                )
            ]
        if kind == EventKind.USER_MESSAGE:
            return [
                PayloadChunk(
                    name="user_message",
                    payload={"content": payload.get("content", "")},
                    finish=True,
                )
            ]
        return [
            PayloadChunk(
                name="event",
                payload={"kind": str(kind), "payload": dict(payload)},
                finish=True,
            )
        ]


__all__ = ["EventStreamAdapter"]
