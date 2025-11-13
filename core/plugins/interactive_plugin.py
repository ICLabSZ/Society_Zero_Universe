#!/usr/bin/env python
# -*- coding: utf-8 -*-

from __future__ import annotations

import asyncio
from collections import deque
from dataclasses import dataclass, field
from typing import (
    TYPE_CHECKING,
    Any,
    AsyncGenerator,
    Deque,
    Iterable,
    List,
    Optional,
    Sequence,
)

from libs.agent.src.plugins import BasePlugin

if TYPE_CHECKING:  # pragma: no cover
    from libs.agent.src.runtime import ConversationContext
    from libs.agent.src.plugins.context import PluginHookContext


@dataclass(slots=True)
class LogicParameterContext:
    """用于描述 Logic 函数的参数信息。"""

    name: str
    type: str = "Any"
    optional: bool = False
    default: Optional[Any] = None
    description: Optional[str] = None


@dataclass(slots=True)
class LogicFunctionContext:
    """构造提醒时的函数元数据。"""

    func_name: str
    logic_kind: str
    name: str
    description: Optional[str] = None
    docstring: Optional[str] = None
    tags: Sequence[str] = field(default_factory=list)
    parameters: Sequence[LogicParameterContext] = field(default_factory=list)
    target_env_type: Optional[Sequence[str]] = None
    target_agent_type: Optional[Sequence[str]] = None
    is_async: bool = False


@dataclass(slots=True)
class LogicModuleContext:
    """描述待注入提醒的 Logic 模块。"""

    module_name: str
    display_name: str
    description: str = ""
    tags: Sequence[str] = field(default_factory=list)
    author: Optional[str] = None
    version: Optional[str] = None
    functions: Sequence[LogicFunctionContext] = field(default_factory=list)
    code: str = ""


class InteractivePlugin(BasePlugin):
    """
    Provides feedback for user interactions, such as file uploads, UI status changes, etc.

    This information is injected through the reminders mechanism, allowing the Agent to perceive changes in non-chat inputs.
    """

    def __init__(self, project_id: str) -> None:
        super().__init__("interactive")
        self._project_id = project_id
        self._reminders: Deque[str] = deque()
        self._lock = asyncio.Lock()

    async def add_reminder(self, reminder: str) -> None:
        """
        Adds a one-time reminder that will be injected at the beginning of the next round of conversation.
        """
        async with self._lock:
            self._reminders.append(reminder)

    async def extend_reminders(self, reminders: Iterable[str]) -> None:
        """Seed multiple reminders, typically used when the plugin is created after events happened."""
        async with self._lock:
            for reminder in reminders:
                self._reminders.append(reminder)

    async def get_reminders(self) -> AsyncGenerator[str, None]:
        """
        Returns all accumulated reminders and clears the list after returning.

        保留该接口，方便未来需要直接读取提醒时使用。
        """
        async with self._lock:
            buffered: List[str] = list(self._reminders)
            self._reminders.clear()
        for reminder in buffered:
            yield reminder

    async def on_user_turn_begin(self, context: "PluginHookContext"):
        async with self._lock:
            pending: List[str] = list(self._reminders)
            self._reminders.clear()
        for reminder in pending:
            context.add_reminder(reminder)

    def bind(self, context: ConversationContext, state_backend) -> None:
        super().bind(context, state_backend)

    # ------------------------------
    # Logic 上下文注入辅助
    # ------------------------------

    @staticmethod
    def build_logic_context_reminder(context: LogicModuleContext) -> str:
        """将 Logic 模块上下文格式化为提醒文本。"""

        def _unique_sequence(items: Optional[Sequence[str]]) -> List[str]:
            if not items:
                return []
            seen = set()
            result: List[str] = []
            for item in items:
                if not item:
                    continue
                text = str(item).strip()
                if text and text not in seen:
                    seen.add(text)
                    result.append(text)
            return result

        def _format_targets(values: Optional[Sequence[str]], label: str) -> Optional[str]:
            normalized = _unique_sequence(values)
            if not normalized:
                return None
            return f"  - {label}: {', '.join(normalized)}"

        def _format_parameters(params: Sequence[LogicParameterContext]) -> List[str]:
            if not params:
                return ["  - 参数表: 无显式参数（可能仅依赖注入或上下文变量）"]
            lines = ["  - 参数表:", "    | 参数 | 类型 | 可选 | 默认值 | 说明 |", "    | --- | --- | --- | --- | --- |"]
            for item in params:
                default_text = "-" if item.default is None else str(item.default)
                desc_text = item.description.strip() if item.description else ""
                lines.append(
                    "    | `{name}` | `{type}` | {optional} | {default} | {desc} |".format(
                        name=item.name,
                        type=item.type or "Any",
                        optional="是" if item.optional else "否",
                        default=default_text,
                        desc=desc_text,
                    )
                )
            return lines

        header: List[str] = [
            "<context>",
            f"### Logic 模块聚焦：{context.display_name}",
            "",
            f"- 模块名: `{context.module_name}`",
        ]
        if context.description:
            header.append(f"- 描述: {context.description.strip()}")
        tags = _unique_sequence(context.tags)
        if tags:
            header.append("- 标签: " + ", ".join(tags))
        if context.author:
            header.append(f"- 作者: {context.author}")
        if context.version:
            header.append(f"- 版本: {context.version}")

        body: List[str] = []
        if context.functions:
            body.append("")
            body.append("#### 函数清单")
            for fn in context.functions:
                async_text = " (async)" if fn.is_async else ""
                tags_suffix = " — 标签: " + ", ".join(_unique_sequence(fn.tags)) if fn.tags else ""
                body.append(
                    f"- **{fn.name}** [`{fn.logic_kind}`{async_text}] — 定义 `{fn.func_name}`{tags_suffix}"
                )
                if fn.description:
                    body.append(f"  - 描述: {fn.description.strip()}")
                env_line = _format_targets(fn.target_env_type, "适用环境")
                if env_line:
                    body.append(env_line)
                agent_line = _format_targets(fn.target_agent_type, "适用 Agent 类型")
                if agent_line:
                    body.append(agent_line)
                body.extend(_format_parameters(fn.parameters))
                if fn.docstring:
                    body.append("  - Docstring 摘要: " + fn.docstring.strip())
        else:
            body.append("")
            body.append(
                "> 当前模块尚未定义 `@logic.rule` 或 `@logic.behavior` 函数。"
            )

        # 控制源码内联长度，避免过长上下文污染提示词
        MAX_INLINE_CODE_CHARS = 4000
        code_text = context.code or ""
        should_inline_code = len(code_text) <= MAX_INLINE_CODE_CHARS
        if should_inline_code and code_text.strip():
            code_section = [
                "",
                "#### 源码",
                "```python",
                code_text.rstrip(),
                "```",
            ]
        else:
            code_section = [
                "",
                "> 代码较长或暂不内联。请使用 `get_asset_detail(kind='logics', name=...)` 获取完整源码与元数据；",
                "> 如需修改，请先生成 unified diff 并调用 `diff_asset(module_name=..., diff='...')`。",
            ]

        guidance = [
            "",
            "**提示:** 你可以让 AI 解释当前逻辑，或提出修改需求。必要时请生成 unified diff 并调用 `diff_asset(module_name=..., diff='...')` 完成更新。",
            "",
            "</context>",
        ]

        return "\n".join(header + body + code_section + guidance)
