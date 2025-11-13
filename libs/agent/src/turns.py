"""Turn 数据模型与事件转换工具。"""

from __future__ import annotations

import json
from dataclasses import dataclass, field, fields, is_dataclass
from enum import Enum
from typing import Any, Dict, Iterable, List, Literal, Optional, Sequence

from .events import BaseEvent, EventKind


class ResponseKind(str, Enum):
    ASSISTANT = "assistant"
    TOOL_CALL = "tool_call"
    TOOL_RESULT = "tool_result"
    FEATURE = "feature"
    SYSTEM = "system"


@dataclass(frozen=True)
class TurnResponse:
    kind: ResponseKind
    content: Any
    name: Optional[str] = None
    arguments: Optional[dict[str, Any]] = None
    request_id: Optional[str] = None
    error: Any | None = None
    hint: Optional[str] = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "kind": self.kind.value,
            "content": _serialize_value(self.content),
            "name": self.name,
            "arguments": _serialize_value(self.arguments) if self.arguments is not None else None,
            "request_id": self.request_id,
            "error": _serialize_value(self.error) if self.error is not None else None,
            "hint": self.hint,
        }


@dataclass(frozen=True)
class Turn:
    index: int
    instruction: str
    responses: tuple[TurnResponse, ...] = tuple()
    metadata: dict[str, Any] = field(default_factory=dict)
    status: Literal["completed", "in_progress", "interrupted_by_user", "error"] = "in_progress"

    def to_dict(self) -> dict[str, Any]:
        return {
            "index": self.index,
            "instruction": self.instruction,
            "responses": [response.to_dict() for response in self.responses],
            "metadata": _serialize_value(self.metadata),
            "status": self.status,
        }


class TurnBuilder:
    """用于渐进式构建 turn 的工具。"""

    def __init__(self, instruction: str, *, index: int) -> None:
        self._instruction = instruction
        self._index = index
        self._responses: List[TurnResponse] = []
        self._metadata: dict[str, Any] = {}

    @property
    def instruction(self) -> str:
        return self._instruction

    @instruction.setter
    def instruction(self, value: str) -> None:
        self._instruction = value

    def add_assistant(self, content: str) -> None:
        if not content:
            return
        self._responses.append(
            TurnResponse(kind=ResponseKind.ASSISTANT, content=content)
        )

    def add_tool_call(
        self,
        name: str,
        arguments: dict[str, Any],
        *,
        request_id: Optional[str] = None,
        hint: Optional[str] = None,
    ) -> None:
        self._responses.append(
            TurnResponse(
                kind=ResponseKind.TOOL_CALL,
                content="tool_call",
                name=name,
                arguments=dict(arguments),
                request_id=request_id,
                hint=hint,
            )
        )

    def add_tool_result(
        self,
        name: str,
        result: Any,
        arguments: Optional[dict[str, Any]] = None,
        *,
        request_id: Optional[str] = None,
        error: Any | None = None,
        hint: Optional[str] = None,
    ) -> None:
        self._responses.append(
            TurnResponse(
                kind=ResponseKind.TOOL_RESULT,
                content=result,
                name=name,
                arguments=dict(arguments or {}),
                request_id=request_id,
                error=error,
                hint=hint,
            )
        )

    def add_system(self, content: str) -> None:
        if not content:
            return
        self._responses.append(
            TurnResponse(kind=ResponseKind.SYSTEM, content=content)
        )

    def add_feature(self, content: Any) -> None:
        self._responses.append(
            TurnResponse(kind=ResponseKind.FEATURE, content=content)
        )

    def snapshot(self) -> Turn:
        return Turn(
            index=self._index,
            instruction=self._instruction,
            responses=tuple(self._responses),
            metadata=dict(self._metadata),
        )

    def finalize(self) -> Turn:
        return self.snapshot()

    def consume_event(self, event: BaseEvent) -> None:
        if event.kind == EventKind.LLM_OUTPUT:
            content = str(event.payload.get("content", ""))
            self.add_assistant(content)
        elif event.kind == EventKind.SYSTEM:
            content = str(event.payload.get("content", ""))
            self.add_system(content)
        elif event.kind == EventKind.TOOL_RESULT:
            payload = event.payload
            self.add_tool_result(
                name=str(payload.get("name", "")),
                result=payload.get("result"),
                arguments=dict(payload.get("arguments", {})),
                request_id=str(payload.get("request_id")) if payload.get("request_id") is not None else None,
                error=payload.get("error"),
                hint=str(payload.get("hint")) if payload.get("hint") is not None else None,
            )
        elif event.kind == EventKind.FEATURE:
            self.add_feature(dict(event.payload))
        elif event.kind == EventKind.FUNCTION_CALL:
            payload = event.payload
            self.add_tool_call(
                name=str(payload.get("name", "")),
                arguments=dict(payload.get("arguments", {})),
                request_id=str(payload.get("request_id")) if payload.get("request_id") is not None else None,
                hint=str(payload.get("hint")) if payload.get("hint") is not None else None,
            )
        # 其他事件暂不纳入 turn 视角


def extract_turns(events: Iterable[BaseEvent]) -> List[Turn]:
    """将事件序列解析为 turn 列表。"""

    turns: List[Turn] = []
    builder: Optional[TurnBuilder] = None

    for event in events:
        if event.kind == EventKind.USER_MESSAGE:
            if builder is not None:
                turns.append(builder.finalize())
            instruction = str(event.payload.get("content", ""))
            builder = TurnBuilder(instruction=instruction, index=len(turns) + 1)
            continue

        if builder is None:
            continue
        builder.consume_event(event)

    if builder is not None:
        turns.append(builder.finalize())

    return turns


def _serialize_tool_arguments(arguments: Optional[dict[str, Any]]) -> str:
    if arguments is None:
        return "{}"
    try:
        return json.dumps(arguments, ensure_ascii=False)
    except TypeError:
        return json.dumps(str(arguments), ensure_ascii=False)


def _stringify_tool_result(result: Any) -> str:
    if isinstance(result, str):
        return result
    try:
        return json.dumps(result, ensure_ascii=False)
    except TypeError:
        return str(result)


def turns_to_messages(turns: Sequence[Turn]) -> List[Dict[str, Any]]:
    """将 turn 序列转换为 ChatML 风格的消息列表。"""

    messages: List[Dict[str, Any]] = []

    for turn in turns:
        instruction = (turn.instruction or "").strip()
        if instruction:
            messages.append({"role": "user", "content": instruction})

        call_index = 0
        last_request_id: Optional[str] = None

        for response in turn.responses:
            if response.kind == ResponseKind.ASSISTANT:
                messages.append({
                    "role": "assistant",
                    "content": str(response.content),
                })
                continue

            if response.kind == ResponseKind.TOOL_CALL:
                request_id = response.request_id or f"tool_call_{turn.index}_{call_index}"
                call_index += 1
                last_request_id = request_id
                arguments = _serialize_tool_arguments(response.arguments or {})
                messages.append({
                    "role": "assistant",
                    "content": None,
                    "tool_calls": [
                        {
                            "id": request_id,
                            "type": "function",
                            "function": {
                                "name": str(response.name or ""),
                                "arguments": arguments,
                            },
                        }
                    ],
                })
                continue

            if response.kind == ResponseKind.TOOL_RESULT:
                request_id = response.request_id or last_request_id or f"tool_call_{turn.index}_{call_index}"
                last_request_id = None
                messages.append({
                    "role": "tool",
                    "tool_call_id": request_id,
                    "content": _stringify_tool_result(response.content),
                })
                continue

            if response.kind == ResponseKind.SYSTEM:
                messages.append({
                    "role": "system",
                    "content": str(response.content),
                })
                continue

            # FEATURE 等类型不直接注入消息序列

    return messages


def _serialize_value(value: Any) -> Any:
    if value is None:
        return None
    if isinstance(value, (str, int, float, bool)):
        return value
    if isinstance(value, Enum):
        return value.value  # type: ignore[return-value]
    if isinstance(value, list):
        return [_serialize_value(item) for item in value]
    if isinstance(value, tuple):
        return [_serialize_value(item) for item in value]
    if isinstance(value, set):
        return [_serialize_value(item) for item in sorted(value, key=repr)]
    if isinstance(value, dict):
        return {str(key): _serialize_value(val) for key, val in value.items()}
    if hasattr(value, "to_dict") and callable(value.to_dict):
        try:
            return value.to_dict()
        except Exception:
            return str(value)
    if is_dataclass(value):
        result: dict[str, Any] = {}
        for field_ in fields(value):
            result[field_.name] = _serialize_value(getattr(value, field_.name))
        return result
    return str(value)
