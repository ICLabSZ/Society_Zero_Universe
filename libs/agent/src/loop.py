"""核心对话循环实现。"""

from __future__ import annotations

import json
import asyncio
import codecs
import re
from dataclasses import dataclass, field
from copy import deepcopy
from pathlib import Path
from typing import Any, AsyncGenerator, Dict, List, Optional, Tuple
import time

import json_repair

import litellm

from .events import (
    BaseEvent,
    LoopInput,
    LoopStep,
    ToolCallRequest,
    tool_request_from_dict,
    tool_request_to_dict,
    function_call_event,
    function_call_stream_event,
    llm_output_event,
    llm_thinking_event,
)

_STREAM_DEBUG_PREFIX = "[stream-args-debug]"


def _normalize_stream_entries(tool_name: str, entries: Any) -> List[Dict[str, Any]]:
    normalized: List[Dict[str, Any]] = []
    if not entries:
        return normalized

    for item in entries:
        if isinstance(item, dict):
            field_name = item.get("field") or item.get("name")
            if isinstance(field_name, str) and field_name:
                copy = dict(item)
                copy["field"] = field_name
                normalized.append(copy)
            else:
                print(
                    f"{_STREAM_DEBUG_PREFIX} tool={tool_name} descriptor missing field: {item!r}"
                )
        elif isinstance(item, str):
            normalized.append({"field": item})
        else:
            print(
                f"{_STREAM_DEBUG_PREFIX} tool={tool_name} unsupported descriptor type: {item!r}"
            )

    return normalized


def _normalize_stream_argument_map(raw: Dict[str, Any]) -> Dict[str, List[Dict[str, Any]]]:
    if not raw:
        return {}

    normalized: Dict[str, List[Dict[str, Any]]] = {}
    for key, value in raw.items():
        tool_name = str(key)
        normalized[tool_name] = _normalize_stream_entries(tool_name, value or [])
    return normalized


@dataclass(slots=True)
class LoopState:
    session_id: str
    user_prompt: str
    turn: int = 1
    messages: List[Dict[str, Any]] = field(default_factory=list)
    available_tools: List[Dict[str, Any]] = field(default_factory=list)
    pending_tool_calls: List[ToolCallRequest] = field(default_factory=list)
    tool_stream_arguments: Dict[str, List[Dict[str, Any]]] = field(default_factory=dict)
    tool_context_index: Dict[str, Dict[str, Any]] = field(default_factory=dict)
    reminder_cache: Dict[str, List[Tuple[str, str]]] = field(default_factory=dict)

    def __post_init__(self) -> None:
        self.tool_stream_arguments = _normalize_stream_argument_map(self.tool_stream_arguments)
        context_index = dict(self.tool_context_index)
        sanitized_tools: List[Dict[str, Any]] = []
        for entry in self.available_tools or []:
            if not isinstance(entry, dict):
                continue
            cleaned_entry = dict(entry)
            fn_payload = cleaned_entry.get("function")
            if isinstance(fn_payload, dict):
                fn_payload = dict(fn_payload)
                tool_name = fn_payload.get("name")
                if "x-context" in fn_payload:
                    x_ctx = fn_payload.pop("x-context", None)
                    if isinstance(x_ctx, dict) and isinstance(tool_name, str):
                        context_index.setdefault(
                            tool_name,
                            {
                                "parameter": x_ctx.get("parameter"),
                                "type": x_ctx.get("type"),
                                "required": x_ctx.get("required"),
                            },
                        )
                cleaned_entry["function"] = fn_payload
            sanitized_tools.append(cleaned_entry)
        self.available_tools = sanitized_tools
        self.tool_context_index = context_index

    def to_checkpoint(self) -> Dict[str, Any]:
        return {
            "session_id": self.session_id,
            "user_prompt": self.user_prompt,
            "turn": self.turn,
            "messages": list(self.messages),
            "available_tools": list(self.available_tools),
            "pending_tool_calls": [tool_request_to_dict(req) for req in self.pending_tool_calls],
            "tool_stream_arguments": {
                key: [dict(item) if isinstance(item, dict) else {"field": str(item)} for item in entries]
                for key, entries in self.tool_stream_arguments.items()
            },
            "tool_context_index": {
                key: dict(value) for key, value in self.tool_context_index.items()
            },
            "reminder_cache": {
                key: [list(entry) for entry in entries]
                for key, entries in self.reminder_cache.items()
            },
        }

    @classmethod
    def from_checkpoint(cls, data: Dict[str, Any]) -> "LoopState":
        return cls(
            session_id=data["session_id"],
            user_prompt=data.get("user_prompt", ""),
            turn=data.get("turn", 1),
            messages=list(data.get("messages", [])),
            available_tools=list(data.get("available_tools", [])),
            pending_tool_calls=[
                tool_request_from_dict(item)
                for item in data.get("pending_tool_calls", [])
            ],
            tool_stream_arguments=_normalize_stream_argument_map(
                data.get("tool_stream_arguments", {})
            ),
            tool_context_index=dict(data.get("tool_context_index", {}) or {}),
            reminder_cache=
            {
                key: [tuple(entry) for entry in entries]
                for key, entries in (data.get("reminder_cache", {}) or {}).items()
            },
        )


class LLMService:
    async def stream_chat(
        self, *, messages: List[Dict[str, Any]], tools: List[Dict[str, Any]]
    ) -> AsyncGenerator[Dict[str, Any], None]:
        raise NotImplementedError


class LiteLLMService(LLMService):
    def __init__(
        self,
        base_url: str,
        model: str,
        api_key: str = "",
        provider: str = "openai",
        extra_body: Dict[str, Any] | None = None,
        payload_dump_path: str | Path | None = None,
        supports_strict_mode: bool = True,
    ) -> None:
        self._base_url = base_url
        self._model = model
        self._api_key = api_key
        self._provider = provider
        self._extra_body = dict(extra_body or {})
        self._payload_dump_path = (
            Path(payload_dump_path)
            if payload_dump_path is not None
            else Path("data/debug/llm_last_payload.json")
        )
        self._supports_strict_mode = supports_strict_mode
        # print
        print("LiteLLMService 配置",base_url, model, api_key, provider, f"strict_mode={supports_strict_mode}")

    async def stream_chat(
        self, *, messages: List[Dict[str, Any]], tools: List[Dict[str, Any]]
    ) -> AsyncGenerator[Dict[str, Any], None]:
        safe_tools = self._sanitize_tools_for_llm(tools)
        # 兼容 litellm 的参数命名（api_base / base_url）
        kwargs = dict(
            model=self._provider+"/"+self._model,
            messages=messages,
            stream=True,
            api_base=self._base_url,
            base_url=self._base_url,  # 兼容旧版本
            api_key=self._api_key,
        )
        if self._extra_body:
            kwargs['extra_body'] = self._extra_body
        if safe_tools:
            kwargs["tools"] = safe_tools

        sanitized_kwargs = {
            key: deepcopy(value)
            for key, value in kwargs.items()
            if key not in {"messages", "tools", "api_key"}
        }
        await self._dump_request_payload(messages, safe_tools, sanitized_kwargs)

        stream = await litellm.acompletion(**kwargs)
        async for chunk in stream:  # type: ignore[attr-defined]
            # 统一提取为字典，便于后续处理与调试
            if hasattr(chunk, "model_dump"):
                payload = chunk.model_dump()
            elif hasattr(chunk, "dict"):
                payload = chunk.dict()
            else:
                payload = chunk

            yield payload

    async def _dump_request_payload(
        self,
        messages: List[Dict[str, Any]],
        tools: List[Dict[str, Any]],
        kwargs: Dict[str, Any],
    ) -> None:
        if self._payload_dump_path is None:
            return
        try:
            payload = {
                "timestamp": time.time(),
                "provider": self._provider,
                "model": self._model,
                "base_url": self._base_url,
                "messages": deepcopy(messages),
                "tools": deepcopy(tools),
                "extra_body": deepcopy(self._extra_body),
                "request_kwargs": deepcopy(kwargs),
            }
            self._payload_dump_path.parent.mkdir(parents=True, exist_ok=True)
            with self._payload_dump_path.open("w", encoding="utf-8") as f:
                json.dump(payload, f, ensure_ascii=False, indent=2)
        except Exception:
            return

        # try:
        #     await asyncio.to_thread(self._write_payload_dump, payload)
        # except Exception:
        #     pass

    # def _write_payload_dump(self, payload: Dict[str, Any]) -> None:
    #     try:
    #         self._payload_dump_path.parent.mkdir(parents=True, exist_ok=True)
    #         with self._payload_dump_path.open("w", encoding="utf-8") as f:
    #             json.dump(payload, f, ensure_ascii=False, indent=2)
    #     except Exception:
    #         pass

    def _sanitize_tools_for_llm(self, tools: List[Dict[str, Any]] | None) -> List[Dict[str, Any]]:
        """移除自定义扩展字段和不支持的特性，避免污染 LLM 请求。"""

        sanitized: List[Dict[str, Any]] = []
        for entry in tools or []:
            if not isinstance(entry, dict):
                continue
            cleaned_entry = dict(entry)
            fn_payload = cleaned_entry.get("function")
            if isinstance(fn_payload, dict):
                cleaned_payload = {
                    key: value
                    for key, value in fn_payload.items()
                    if key != "x-context"
                }

                # 如果 API 不支持 strict mode，移除 strict 字段
                if not self._supports_strict_mode and "strict" in cleaned_payload:
                    cleaned_payload.pop("strict")

                cleaned_entry["function"] = cleaned_payload
            sanitized.append(cleaned_entry)
        return sanitized


async def conversation_loop(
    state: LoopState, llm: LLMService
) -> AsyncGenerator[LoopStep, LoopInput]:
    while True:
        if state.pending_tool_calls:
            request = state.pending_tool_calls.pop(0)
            step = LoopStep(
                events=[
                    function_call_event(
                        session_id=state.session_id,
                        turn=state.turn,
                        name=request.name,
                        arguments=request.arguments,
                        request_id=request.request_id,
                    )
                ],
                tool_request=request,
                checkpoint=state.to_checkpoint(),
            )
            incoming = yield step
            incoming = incoming or LoopInput()
            while not incoming.tool_result_event:
                incoming = yield LoopStep()
                incoming = incoming or LoopInput()

            tool_event = incoming.tool_result_event
            tool_payload = tool_event.payload
            error_details = tool_payload.get("error")

            content_for_llm: str
            if error_details:
                error_str = json.dumps(error_details, ensure_ascii=False)
                hint = (
                    f"{error_str}\n\n"
                    "[System Instruction]: Analyze this error. If it is safe to ignore, proceed. "
                    "Otherwise, try to fix the problem by correcting your next steps. "
                    "If you fail after multiple attempts, you MUST inform the user that you have encountered a problem (use non-technical language) "
                    "and either suggest a different approach or ask for instructions."
                )
                content_for_llm = hint
            else:
                result_payload = tool_payload.get("result")
                if not isinstance(result_payload, str):
                    content_for_llm = json.dumps(result_payload, ensure_ascii=False)
                else:
                    content_for_llm = result_payload

            state.messages.append(
                {
                    "role": "assistant",
                    "content": None,
                    "tool_calls": [
                        {
                            "id": request.request_id or tool_event.event_id,
                            "type": "function",
                            "function": {
                                "name": request.name,
                                "arguments": json.dumps(request.arguments, ensure_ascii=False),
                            },
                        }
                    ],
                }
            )
            state.messages.append(
                {
                    "role": "tool",
                    "tool_call_id": request.request_id or tool_event.event_id,
                    "content": content_for_llm,
                }
            )
            continue

        if not state.messages:
            state.messages.append({"role": "user", "content": state.user_prompt})

        content_buffer: List[str] = []
        tool_call_states: Dict[int, _ToolCallState] = {}

        # 构建工具参数名映射，便于在增量解析时识别各字段完成时机
        def _build_param_metadata() -> Tuple[Dict[str, List[str]], Dict[str, Dict[str, Any]]]:
            names_map: Dict[str, List[str]] = {}
            schema_map: Dict[str, Dict[str, Any]] = {}
            for entry in state.available_tools or []:
                try:
                    if not isinstance(entry, dict):
                        continue
                    fn = entry.get("function") or {}
                    name = fn.get("name")
                    parameters = fn.get("parameters") or {}
                    properties = parameters.get("properties") or {}
                    if isinstance(name, str) and isinstance(properties, dict):
                        names_map[name] = [str(k) for k in properties.keys()]
                        schema_map[name] = {
                            str(key): value for key, value in properties.items() if isinstance(value, dict)
                        }
                except Exception:
                    continue
            return names_map, schema_map

        param_map, param_schema_map = _build_param_metadata()

        async for chunk in llm.stream_chat(
            messages=state.messages, tools=state.available_tools
        ):
            choice = chunk["choices"][0]
            delta = choice.get("delta", {})

            events: List[BaseEvent] = []
            stream_buffer: List[str] = []

            if delta.get("content"):
                piece = delta["content"]
                content_buffer.append(piece)
                events.append(
                    llm_thinking_event(
                        session_id=state.session_id,
                        turn=state.turn,
                        content=piece,
                    )
                )
                stream_buffer.append(piece)

            if delta.get("tool_calls"):
                for tool_delta in delta["tool_calls"]:
                    index = tool_delta.get("index", 0)
                    state_obj = tool_call_states.setdefault(
                        index,
                        _ToolCallState(
                            session_id=state.session_id,
                            turn=state.turn,
                            index=index,
                            stream_map=state.tool_stream_arguments,
                            param_names_map=param_map,
                            param_schema_map=param_schema_map,
                        ),
                    )
                    events.extend(state_obj.consume_delta(tool_delta))

            finish_reason = choice.get("finish_reason")

            if events or stream_buffer:
                step = LoopStep(stream_buffer=stream_buffer, events=events)
                incoming = yield step
                if incoming and incoming.tool_result_event:
                    pass

            if finish_reason == "tool_calls":
                final_events: List[BaseEvent] = []
                requests: List[ToolCallRequest] = []

                for idx in sorted(tool_call_states.keys()):
                    call_state = tool_call_states[idx]
                    finalize_events, arguments = call_state.finalize()
                    final_events.extend(finalize_events)
                    requests.append(
                        ToolCallRequest(
                            name=str(call_state.name or ""),
                            arguments=arguments,
                            request_id=call_state.request_id,
                        )
                    )

                tool_call_states.clear()

                if final_events:
                    step = LoopStep(events=final_events)
                    incoming = yield step
                    if incoming and incoming.tool_result_event:
                        pass

                state.pending_tool_calls.extend(requests)
                break

            if finish_reason == "stop":
                full_content = "".join(content_buffer)
                if full_content:
                    state.messages.append({"role": "assistant", "content": full_content})
                    final_step = LoopStep(
                        stream_buffer=[],
                        events=[
                            llm_output_event(
                                session_id=state.session_id,
                                turn=state.turn,
                                content=full_content,
                            )
                        ],
                        checkpoint=state.to_checkpoint(),
                    )
                    yield final_step
                return
        else:
            raise RuntimeError("LLM stream terminated unexpectedly")

        if state.pending_tool_calls:
            continue


class _ToolCallState:
    def __init__(
        self,
        *,
        session_id: str,
        turn: int,
        index: int,
        stream_map: Dict[str, List[Any]],
        param_names_map: Dict[str, List[str]] | None = None,
        param_schema_map: Dict[str, Dict[str, Any]] | None = None,
    ) -> None:
        self._session_id = session_id
        self._turn = turn
        self._index = index
        self._stream_map = stream_map
        self._param_names_map = param_names_map or {}
        self._param_schema_map = param_schema_map or {}

        self.name: Optional[str] = None
        self._request_id: Optional[str] = None
        self._stream_fields: set[str] = set()
        self._stream_descriptors: List[Dict[str, Any]] = []
        self._watch_fields: set[str] = set()
        self._raw_arguments: str = ""
        self._last_snapshot: Dict[str, Any] = {}
        self._stream_lengths: Dict[str, int] = {}
        self._announced_stream_fields: set[str] = set()
        self._announced_fields: set[str] = set()
        self._final_arguments: Dict[str, Any] = {}
        self._current_param_schemas: Dict[str, Any] = {}

    def consume_delta(self, tool_delta: Dict[str, Any]) -> List[BaseEvent]:
        events: List[BaseEvent] = []
        fn_delta = tool_delta.get("function", {})

        call_id = tool_delta.get("id")
        if call_id and call_id != self._request_id:
            self._request_id = str(call_id)

        if "name" in fn_delta:
            name = fn_delta.get("name")
            if name and name != self.name:
                self.name = name
                self._configure_stream_fields(name)
                print(
                    "[TOOL_DELTA] announce",
                    {
                        "tool": self.name,
                        "index": self._index,
                        "time": time.time(),
                    },
                    flush=True,
                )
                events.append(
                    function_call_stream_event(
                        self._session_id,
                        self._turn,
                        name=self.name,
                        index=self._index,
                        stage="announce",
                        request_id=self.request_id,
                    )
                )

            arguments_delta = fn_delta.get("arguments")
        if arguments_delta:
            print(
                "[TOOL_DELTA] arguments",
                {
                    "tool": self.name,
                    "index": self._index,
                    "delta_len": len(arguments_delta),
                    "delta_snippet": arguments_delta[:120],
                    "time": time.time(),
                },
                flush=True,
            )
            self._raw_arguments += arguments_delta
            snapshot = self._parse_arguments()
            if snapshot is not None:
                print(
                    "[TOOL_DELTA] snapshot",
                    {
                        "tool": self.name,
                        "fields": list(snapshot.keys()),
                        "time": time.time(),
                    },
                    flush=True,
                )
                events.extend(self._build_stream_events(snapshot))
                self._last_snapshot = snapshot

        return events

    def _configure_stream_fields(self, tool_name: str) -> None:
        descriptors = _normalize_stream_entries(
            tool_name, self._stream_map.get(tool_name, [])
        )
        if descriptors and descriptors != self._stream_map.get(tool_name):
            print(
                f"{_STREAM_DEBUG_PREFIX} tool={tool_name} descriptors normalized: {descriptors}"
            )
        self._stream_descriptors = descriptors
        self._stream_fields = {
            item["field"]
            for item in descriptors
            if isinstance(item.get("field"), str)
        }
        if not self._stream_fields and descriptors:
            print(
                f"{_STREAM_DEBUG_PREFIX} tool={tool_name} descriptors available but no valid field names"
            )
        # 记录该工具的全部已知参数名，用于非字符串类型（数组/对象）在增量时的早期完成检测
        try:
            self._watch_fields = set(self._param_names_map.get(tool_name, []) or [])
        except Exception:
            self._watch_fields = set()
        self._current_param_schemas = dict(self._param_schema_map.get(tool_name, {}) or {})

    def finalize(self) -> Tuple[List[BaseEvent], Dict[str, Any]]:
        snapshot = self._parse_arguments(final=True)
        if snapshot is None:
            snapshot = dict(self._last_snapshot)
        snapshot = self._coerce_structured_fields(snapshot)
        events: List[BaseEvent] = []

        if snapshot:
            events.extend(self._build_stream_events(snapshot))
            for field, value in snapshot.items():
                if field not in self._announced_fields:
                    events.append(
                        function_call_stream_event(
                            self._session_id,
                            self._turn,
                            name=self.name,
                            index=self._index,
                            stage="field_complete",
                            field=field,
                            value=value,
                            request_id=self.request_id,
                        )
                    )
                    self._announced_fields.add(field)

        self._final_arguments = snapshot or {}
        self._last_snapshot = dict(self._final_arguments)
        return events, self._final_arguments

    def _build_stream_events(self, snapshot: Dict[str, Any]) -> List[BaseEvent]:
        events: List[BaseEvent] = []

        for field in self._stream_fields:
            if field not in snapshot or not isinstance(snapshot[field], str):
                continue
            value = snapshot[field]
            if field not in self._announced_stream_fields:
                events.append(
                    function_call_stream_event(
                        self._session_id,
                        self._turn,
                        name=self.name,
                        index=self._index,
                        stage="stream_start",
                        field=field,
                        arguments={},  # 流式阶段不传递累积值，减少带宽占用
                        request_id=self.request_id,
                    )
                )
                self._announced_stream_fields.add(field)

            prev_len = self._stream_lengths.get(field, 0)
            if len(value) > prev_len:
                delta = value[prev_len:]
                if delta:
                    events.append(
                        function_call_stream_event(
                            self._session_id,
                            self._turn,
                            name=self.name,
                            index=self._index,
                            stage="stream_delta",
                            field=field,
                            delta=delta,
                            value=value,
                            arguments={},  # 流式阶段只传递 delta，不传递累积值
                            request_id=self.request_id,
                        )
                    )
                self._stream_lengths[field] = len(value)

        for field, value in snapshot.items():
            if field in self._stream_fields:
                continue
            if field not in self._announced_fields:
                events.append(
                    function_call_stream_event(
                        self._session_id,
                        self._turn,
                        name=self.name,
                        index=self._index,
                        stage="field_complete",
                        field=field,
                        value=value,
                        arguments={field: value},
                        request_id=self.request_id,
                    )
                )
                self._announced_fields.add(field)

        return events

    def _parse_arguments(self, *, final: bool = False) -> Optional[Dict[str, Any]]:
        """
        更加流式友好的参数解析：
        - 非最终态时优先返回部分字段快照，避免对未闭合 JSON 做全量解析（阻塞事件循环）。
        - 最终态时优先使用 json_repair 解析完整 JSON，必要时再回退到标准 json。
        """
        if not self._raw_arguments:
            return self._last_snapshot if final else None

        text = self._raw_arguments

        # 非最终态：尝试生成局部快照，避免对未闭合 JSON 做全量解析
        if not final:
            partial = self._partial_stream_snapshot()
            if partial:
                return partial
            # 返回上一次可用快照，等待更多增量
            return self._last_snapshot or None

        # 最终态：优先使用 json_repair 进行鲁棒解析，必要时退回标准 json 解析
        try:
            obj = json_repair.loads(text)
            if isinstance(obj, dict):
                return obj
        except Exception:
            try:
                obj = json.loads(text)
                if isinstance(obj, dict):
                    return obj
            except Exception:
                pass

        # 最终态但依然解析失败，退回最后快照
        return self._last_snapshot or {}

    def _partial_stream_snapshot(self) -> Dict[str, Any]:
        if not self._stream_fields or not self._raw_arguments:
            # 即便没有声明 stream_fields，也尝试对已知参数做早期完成检测
            if not self._raw_arguments or not self._watch_fields:
                return {}
            # 否则继续执行下方 watch_fields 提取

        snapshot = dict(self._last_snapshot)
        updated = False

        # 1) 对字符串类型字段做字符增量提取（如 name/description）
        for field in self._stream_fields:
            value = _extract_partial_json_string(self._raw_arguments, field)
            if value is not None:
                snapshot[field] = value
                updated = True

        # 2) 对其他字段（数组/对象/常量）做平衡提取：当值片段在当前文本中语法闭合时，直接解析为完整值
        for field in (self._watch_fields - self._stream_fields):
            if field in snapshot:
                continue
            ok, parsed = _extract_balanced_json_value(self._raw_arguments, field)
            if ok:
                snapshot[field] = parsed
                updated = True

        if not updated:
            return {}
        return self._coerce_structured_fields(snapshot)

    @property
    def request_id(self) -> str:
        """返回本次工具调用的 request_id，若缺失则退化为索引。"""

        if self._request_id is not None:
            return self._request_id
        return str(self._index)

    def _coerce_structured_fields(self, snapshot: Dict[str, Any]) -> Dict[str, Any]:
        if not snapshot or not self._current_param_schemas:
            return snapshot
        coerced: Dict[str, Any] = dict(snapshot)
        for field, value in snapshot.items():
            if not isinstance(value, str):
                continue
            schema = self._current_param_schemas.get(field) or {}
            if not self._schema_expects_structure(schema):
                continue
            parsed = self._try_parse_structured_value(value)
            if isinstance(parsed, (dict, list)):
                coerced[field] = parsed
        return coerced

    @staticmethod
    def _schema_expects_structure(schema: Dict[str, Any]) -> bool:
        schema_type = schema.get("type")
        if isinstance(schema_type, str):
            schema_types = [schema_type]
        elif isinstance(schema_type, list):
            schema_types = [str(item) for item in schema_type]
        else:
            schema_types = []
        if any(t in {"array", "object"} for t in schema_types):
            return True
        if "properties" in schema or "items" in schema:
            return True
        return False

    @staticmethod
    def _try_parse_structured_value(raw: str) -> Any:
        text = raw.strip()
        if not text:
            return raw
        try:
            parsed = json_repair.loads(text)
        except Exception:
            try:
                parsed = json.loads(text)
            except Exception:
                return raw
        return parsed


def _extract_partial_json_string(raw: str, field: str) -> Optional[str]:
    if not raw:
        return None

    pattern = re.compile(rf'"{re.escape(field)}"\s*:\s*"', re.DOTALL)
    matches = list(pattern.finditer(raw))
    if not matches:
        return None

    match = matches[-1]
    start = match.end()
    i = start
    escaped = False
    while i < len(raw):
        ch = raw[i]
        if escaped:
            escaped = False
        elif ch == "\\":
            escaped = True
        elif ch == '"':
            fragment = raw[start:i]
            return _decode_json_fragment(fragment)
        i += 1

    fragment = raw[start:]
    if not fragment:
        return ""
    return _decode_json_fragment(fragment)


def _decode_json_fragment(fragment: str) -> str:
    candidate = fragment
    try:
        return json.loads(f'"{candidate}"')
    except Exception:
        try:
            return codecs.decode(candidate, "unicode_escape")
        except Exception:
            return candidate


def _extract_balanced_json_value(raw: str, field: str) -> tuple[bool, Any | None]:
    """
    尝试从未闭合的 JSON 文本 raw 中提取指定字段的完整 JSON 值：
    - 仅当该字段值在当前文本内语法上已闭合（括号/引号平衡）时，解析并返回 (True, value)
    - 否则返回 (False, None)
    该方法支持字符串、数组、对象以及原子常量（true/false/null/number）。
    """
    if not raw:
        return (False, None)

    # 找到最后一次出现的 "field":
    pattern = re.compile(rf'"{re.escape(field)}"\s*:\s*', re.DOTALL)
    matches = list(pattern.finditer(raw))
    if not matches:
        return (False, None)
    m = matches[-1]
    i = m.end()

    # 跳过空白
    n = len(raw)
    while i < n and raw[i] in " \t\r\n":
        i += 1
    if i >= n:
        return (False, None)

    ch = raw[i]
    # 处理字符串值
    if ch == '"':
        j = i + 1
        escaped = False
        while j < n:
            c = raw[j]
            if escaped:
                escaped = False
            elif c == "\\":
                escaped = True
            elif c == '"':
                snippet = raw[i:j+1]
                try:
                    return (True, json.loads(snippet))
                except Exception:
                    try:
                        return (True, json_repair.loads(snippet))
                    except Exception:
                        # 宽松兜底：返回原始字符串，不阻塞流式
                        return (True, snippet)
            j += 1
        return (False, None)

    # 处理数组/对象，做括号平衡
    if ch in "[{":
        open_ch = ch
        close_ch = "]" if ch == "[" else "}"
        depth_brace = 0
        depth_bracket = 0
        in_str = False
        escaped = False
        j = i
        while j < n:
            c = raw[j]
            if in_str:
                if escaped:
                    escaped = False
                elif c == "\\":
                    escaped = True
                elif c == '"':
                    in_str = False
            else:
                if c == '"':
                    in_str = True
                elif c == '{':
                    depth_brace += 1
                elif c == '}':
                    depth_brace -= 1
                elif c == '[':
                    depth_bracket += 1
                elif c == ']':
                    depth_bracket -= 1

                if depth_brace < 0 or depth_bracket < 0:
                    return (False, None)

                if c == close_ch and ((open_ch == '{' and depth_brace == 0) or (open_ch == '[' and depth_bracket == 0)):
                    snippet = raw[i:j+1]
                    try:
                        return (True, json.loads(snippet))
                    except Exception:
                        try:
                            return (True, json_repair.loads(snippet))
                        except Exception:
                            return (True, snippet)
            j += 1
        return (False, None)

    # 处理原子：true/false/null/number，读取直到逗号或右花括号（顶层）
    j = i
    while j < n and raw[j] not in ",}":
        j += 1
    token = raw[i:j].strip()
    if not token:
        return (False, None)
    try:
        return (True, json.loads(token))
    except Exception:
        try:
            return (True, json_repair.loads(token))
        except Exception:
            return (True, token)
