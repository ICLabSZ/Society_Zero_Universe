"""工具调用历史压缩插件实现。"""

from __future__ import annotations

import json
from dataclasses import replace
from typing import Any, List, Sequence, Tuple

from .base import BasePlugin
from .context import PluginHookContext
from ..turns import ResponseKind, Turn, TurnResponse


class ToolCallCompressionPlugin(BasePlugin):
    """在发送消息给模型前压缩历史工具调用内容。"""

    def __init__(
        self,
        *,
        max_arguments_length: int = 500,
        max_result_length: int = 1000,
        preserve_recent_turns: int = 3,
        name: str = "tool_call_compression",
    ) -> None:
        super().__init__(name)
        self._max_arguments_length = max_arguments_length
        self._max_result_length = max_result_length
        self._preserve_recent_turns = max(0, preserve_recent_turns)

    async def on_prepare_messages(self, context: PluginHookContext):
        history_turns = list(context.history_turns)
        if not history_turns:
            return

        compressible, protected = self._split_history_turns(history_turns)
        if not compressible:
            return

        compressed_turns: List[Turn] = []
        mutated = False
        for turn in compressible:
            compressed = self._compress_turn(turn)
            if compressed is not turn:
                mutated = True
            compressed_turns.append(compressed)

        if not mutated:
            return

        new_history: List[Turn] = compressed_turns + list(protected)
        context.replace_history_turns(tuple(new_history))

    def _split_history_turns(self, turns: Sequence[Turn]) -> Tuple[List[Turn], List[Turn]]:
        if self._preserve_recent_turns <= 0:
            return list(turns), []
        total = len(turns)
        if total <= self._preserve_recent_turns:
            return [], list(turns)
        boundary = total - self._preserve_recent_turns
        return list(turns[:boundary]), list(turns[boundary:])

    def _compress_turn(self, turn: Turn) -> Turn:
        new_responses: List[TurnResponse] = []
        changed = False

        for response in turn.responses:
            if response.kind == ResponseKind.TOOL_CALL:
                compressed = self._compress_tool_call_response(response)
            elif response.kind == ResponseKind.TOOL_RESULT:
                compressed = self._compress_tool_result_response(response)
            else:
                compressed = response

            if compressed is not response:
                changed = True
            new_responses.append(compressed)

        if not changed:
            return turn

        return replace(turn, responses=tuple(new_responses))

    def _compress_tool_call_response(self, response: TurnResponse) -> TurnResponse:
        compressed_arguments = self._compress_arguments(response.arguments)
        if compressed_arguments is response.arguments:
            return response
        return replace(response, arguments=compressed_arguments)

    def _compress_tool_result_response(self, response: TurnResponse) -> TurnResponse:
        compressed_arguments = self._compress_arguments(response.arguments)
        compressed_content = self._compress_content(response.content, self._max_result_length)

        if compressed_arguments is response.arguments and compressed_content is response.content:
            return response

        return replace(response, arguments=compressed_arguments, content=compressed_content)

    def _compress_arguments(self, arguments: Any) -> Any:
        if not arguments:
            return arguments

        serialized = self._stringify(arguments)
        truncated = self._truncate(serialized, self._max_arguments_length)
        if truncated == serialized:
            return arguments
        return {"__compressed__": truncated}

    def _compress_content(self, content: Any, limit: int) -> Any:
        if isinstance(content, str):
            truncated = self._truncate(content, limit)
            return truncated

        serialized = self._stringify(content)
        truncated = self._truncate(serialized, limit)
        if truncated == serialized:
            return content
        return truncated

    def _truncate(self, text: str, limit: int) -> str:
        if limit <= 0:
            return "[TRUNCATED]"
        if len(text) <= limit:
            return text
        return text[:limit] + "[TRUNCATED]"

    def _stringify(self, value: Any) -> str:
        if isinstance(value, str):
            return value
        try:
            return json.dumps(value, ensure_ascii=False)
        except TypeError:
            return str(value)

