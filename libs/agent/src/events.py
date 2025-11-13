"""统一的事件与循环数据结构。"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import UTC, datetime
from enum import Enum
from typing import Any, Dict, Optional, TYPE_CHECKING
from uuid import uuid4

if TYPE_CHECKING:  # pragma: no cover
    from .turns import Turn

ISO8601 = "%Y-%m-%dT%H:%M:%S.%fZ"


def now_iso() -> str:
    return datetime.now(tz=UTC).strftime(ISO8601)


class EventKind(str, Enum):
    USER_MESSAGE = "user_message"
    LLM_THINKING = "llm_thinking"
    LLM_OUTPUT = "llm_output"
    FUNCTION_CALL = "function_call"
    FUNCTION_CALL_STREAM = "function_call_stream"
    TOOL_RESULT = "tool_result"
    SYSTEM = "system"
    FEATURE = "feature"
    AGENT_STATE = "agent_state"
    CONVERSATION_STATE = "conversation_state"


@dataclass(slots=True)
class BaseEvent:
    """所有事件的公共形态。"""

    kind: EventKind
    session_id: str
    turn: int
    payload: Dict[str, Any] = field(default_factory=dict)
    event_id: str = field(default_factory=lambda: str(uuid4()))
    timestamp: str = field(default_factory=now_iso)

    def to_frontend_dict(self) -> Dict[str, Any]:
        """将事件转换为前端需要的字典结构。"""

        return {
            "type": "event",
            "event_kind": self.kind.value,
            "session_id": self.session_id,
            "turn": self.turn,
            "payload": dict(self.payload),
            "event_id": self.event_id,
            "timestamp": self.timestamp,
        }


def user_message_event(session_id: str, turn: int, content: str, **extra: Any) -> BaseEvent:
    event = BaseEvent(
        kind=EventKind.USER_MESSAGE,
        session_id=session_id,
        turn=turn,
        payload={"content": content, **extra},
    )
    return event


def llm_thinking_event(session_id: str, turn: int, content: str) -> BaseEvent:
    return BaseEvent(
        kind=EventKind.LLM_THINKING,
        session_id=session_id,
        turn=turn,
        payload={"content": content},
    )


def llm_output_event(session_id: str, turn: int, content: str) -> BaseEvent:
    return BaseEvent(
        kind=EventKind.LLM_OUTPUT,
        session_id=session_id,
        turn=turn,
        payload={"content": content},
    )


def function_call_event(
    session_id: str,
    turn: int,
    name: str,
    arguments: Dict[str, Any],
    *,
    request_id: Optional[str] = None,
) -> BaseEvent:
    payload = {"name": name, "arguments": arguments}
    if request_id is not None:
        payload["request_id"] = request_id
    return BaseEvent(
        kind=EventKind.FUNCTION_CALL,
        session_id=session_id,
        turn=turn,
        payload=payload,
    )


def function_call_stream_event(
    session_id: str,
    turn: int,
    *,
    name: str | None,
    index: int,
    stage: str,
    field: str | None = None,
    value: Any | None = None,
    delta: str | None = None,
    arguments: Dict[str, Any] | None = None,
    request_id: Optional[str] = None,
) -> BaseEvent:
    payload: Dict[str, Any] = {
        "name": name,
        "index": index,
        "stage": stage,
    }
    if request_id is not None:
        payload["request_id"] = request_id
    if field is not None:
        payload["field"] = field
    if value is not None:
        payload["value"] = value
    if delta is not None:
        payload["delta"] = delta
    if arguments is not None:
        payload["arguments"] = arguments
    return BaseEvent(
        kind=EventKind.FUNCTION_CALL_STREAM,
        session_id=session_id,
        turn=turn,
        payload=payload,
    )


def tool_result_event(
    session_id: str,
    turn: int,
    name: str,
    result: Any,
    arguments: Dict[str, Any],
    *,
    request_id: Optional[str] = None,
    error: Any | None = None,
    hint: Optional[str] = None,
) -> BaseEvent:
    payload = {
        "name": name,
        "result": result,
        "arguments": arguments,
        "request_id": request_id,
        "error": error,
    }
    if hint is not None:
        payload["hint"] = hint
    return BaseEvent(
        kind=EventKind.TOOL_RESULT,
        session_id=session_id,
        turn=turn,
        payload=payload,
    )


def system_event(session_id: str, turn: int, content: str, **extra: Any) -> BaseEvent:
    return BaseEvent(
        kind=EventKind.SYSTEM,
        session_id=session_id,
        turn=turn,
        payload={"content": content, **extra},
    )


def feature_event(session_id: str, turn: int, channel: str, content: Any, metadata: Optional[Dict[str, Any]] = None) -> BaseEvent:
    return BaseEvent(
        kind=EventKind.FEATURE,
        session_id=session_id,
        turn=turn,
        payload={
            "channel": channel,
            "content": content,
            "metadata": metadata or {},
        },
    )


def agent_state_event(session_id: str, turn: int, state: Dict[str, Any]) -> BaseEvent:
    """记录 Agent 级状态快照。"""

    return BaseEvent(
        kind=EventKind.AGENT_STATE,
        session_id=session_id,
        turn=turn,
        payload={"state": state},
    )


def conversation_state_event(session_id: str, turn: int, state: Dict[str, Any]) -> BaseEvent:
    """记录对话级状态快照。"""

    return BaseEvent(
        kind=EventKind.CONVERSATION_STATE,
        session_id=session_id,
        turn=turn,
        payload={"state": state},
    )


@dataclass(slots=True)
class ToolCallRequest:
    name: str
    arguments: Dict[str, Any]
    request_id: Optional[str] = None


def tool_request_to_dict(request: ToolCallRequest) -> Dict[str, Any]:
    payload = {"name": request.name, "arguments": request.arguments}
    if request.request_id is not None:
        payload["request_id"] = request.request_id
    return payload


def tool_request_from_dict(payload: Dict[str, Any]) -> ToolCallRequest:
    return ToolCallRequest(
        name=str(payload.get("name", "")),
        arguments=dict(payload.get("arguments", {})),
        request_id=str(payload["request_id"]) if payload.get("request_id") is not None else None,
    )


@dataclass(slots=True)
class LoopStep:
    events: list[BaseEvent] = field(default_factory=list)
    stream_buffer: list[str] = field(default_factory=list)
    tool_request: Optional[ToolCallRequest] = None
    checkpoint: Optional[Dict[str, Any]] = None
    turn_snapshot: Optional["Turn"] = None


@dataclass(slots=True)
class LoopInput:
    tool_result_event: Optional[BaseEvent] = None
    user_response: Optional[str] = None
    metadata: Dict[str, Any] = field(default_factory=dict)
