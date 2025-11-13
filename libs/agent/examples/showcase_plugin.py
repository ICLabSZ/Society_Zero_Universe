"""示例插件，展示插件系统的关键能力。"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from libs.agent.src.plugins import (
    BasePlugin,
    PluginHookContext,
    PluginLifecycleContext,
    PluginToolCallContext,
    plugin_tool,
)


def _iso_now() -> str:
    return datetime.now(timezone.utc).isoformat()


async def _remember_context_builder(_base_context) -> Dict[str, Any]:
    """为记忆工具注入额外上下文信息。"""

    return {"requested_at": _iso_now()}


class ShowcasePlugin(BasePlugin):
    """覆盖常见钩子、工具和状态使用的示例插件。"""

    def __init__(self) -> None:
        super().__init__("showcase")

    # ------------------------------------------------------------------
    # 基础配置
    # ------------------------------------------------------------------
    @property
    def instruction(self) -> str:
        return (
            "你具备 Showcase 插件提供的记忆与调试能力："
            "需要记录关键信息时请调用 remember_note；"
            "需要回顾时调用 list_notes。"
        )

    @property
    def runtime_context(self) -> Dict[str, Any]:
        return {
            "plugin": self.name,
            "tools": ["remember_note", "list_notes"],
            "features": {
                "memory": "为当前会话持久化重要信息",
                "analysis": "在消息进入 LLM 前注入摘要提示",
            },
        }

    # ------------------------------------------------------------------
    # 生命周期钩子
    # ------------------------------------------------------------------
    async def on_plugin_load(
        self, context: PluginLifecycleContext
    ):
        await context.state.agent.save("loaded_at", _iso_now())
        yield context.stream("Showcase 插件已加载", channel="showcase")

    async def on_session_start(self, context: PluginHookContext):
        existing = await context.state.session.load("notes")
        if existing is None:
            await context.state.session.save("notes", [])
        await context.state.session.save("tool_calls", 0)
        context.with_metadata(showcase_plugin="active")
        context.yield_context(
            "showcase",
            {
                "status": "ready",
                "notes": len(existing or []),
            },
        )
        yield context.stream("已为本轮会话初始化 Showcase 笔记本", channel="showcase")

    # ------------------------------------------------------------------
    # 对话阶段钩子
    # ------------------------------------------------------------------
    async def on_prepare_messages(self, context: PluginHookContext):
        note_entries: List[Dict[str, Any]] = await context.state.session.load("notes") or []
        note_count = len(note_entries)
        total_turns = len(context.history_turns) + (1 if context.current_turn else 0)
        if total_turns > 3:
            yield context.stream(
                f"Showcase: 历史轮次超出阈值，截取最近 {3} 轮",
                channel="showcase",
            )
            context.limit_history(3)

        # 频繁向用户插入系统提醒会打断输入体验，默认关闭该示例，仅保留接口演示。
        # reminder_lines = [
        #     f"Showcase 记事本：当前已记录 {note_count} 条笔记。",
        #     "如需新增，请调用 remember_note；如需查看，请调用 list_notes。",
        # ]
        # yield context.add_reminder("\n".join(reminder_lines), target="user_prompt")

    async def on_before_llm(self, context: PluginHookContext):
        context.with_metadata(last_prompt_at=_iso_now())

    # ------------------------------------------------------------------
    # 工具钩子
    # ------------------------------------------------------------------
    async def on_before_tool(self, context: PluginHookContext):
        tool_name = context.tool_name or ""
        counter = await context.state.session.load("tool_calls") or 0
        counter += 1
        await context.state.session.save("tool_calls", counter)
        yield context.stream(
            f"Showcase: 准备调用工具 {tool_name}（第 {counter} 次）",
            channel="showcase",
        )

        if tool_name == "list_notes":
            args = dict(context.tool_arguments or {})
            limit = args.get("limit", 0)
            if limit is None or limit <= 0:
                args["limit"] = 5
                context.override_tool_arguments(args)

    async def on_tool_result(self, context: PluginHookContext):
        tool_name = context.tool_name or ""
        result = context.tool_result
        if tool_name == "remember_note" and isinstance(result, dict):
            patched = dict(result)
            note = patched.get("note")
            if isinstance(note, str) and len(note) > 60:
                patched["note_preview"] = note[:60] + "…"
            patched["handled_by"] = self.name
            context.override_tool_result(patched)
        elif tool_name == "list_notes" and isinstance(result, dict):
            patched = dict(result)
            patched.setdefault("metadata", {})
            patched["metadata"]["handled_by"] = self.name
            context.override_tool_result(patched)

    async def on_after_tool(self, context: PluginHookContext):
        notes = await context.state.session.load("notes") or []
        context.yield_context(
            "showcase",
            {
                "last_tool": context.tool_name,
                "notes": len(notes),
            },
        )

    async def on_error(self, context: PluginHookContext):
        if context.error is not None:
            yield context.stream(
                f"Showcase 捕获异常: {context.error}", channel="showcase-error"
            )

    # ------------------------------------------------------------------
    # 工具实现
    # ------------------------------------------------------------------
    async def build_tool_context(
        self,
        base_context,
        *,
        tool_name: str,
        descriptor,
        extras: Optional[Dict[str, Any]] = None,
    ) -> PluginToolCallContext:
        context = await super().build_tool_context(
            base_context,
            tool_name=tool_name,
            descriptor=descriptor,
            extras=extras,
        )
        notes = await self.state.session(base_context.session_id).load("notes") or []
        return context.with_extras(previous_notes=len(notes))

    @plugin_tool(
        description="记录笔记并返回总览",
        tags=("memory", "showcase"),
        context_builder=_remember_context_builder,
    )
    async def remember_note(
        self,
        note: str,
        importance: int = 3,
        tags: Optional[List[str]] = None,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Dict[str, Any]:
        if ctx is None:
            raise RuntimeError("Showcase remember_note 需要插件上下文")

        stored: List[Dict[str, Any]] = await ctx.state.session.load("notes") or []
        entry = {
            "note": note,
            "importance": int(importance),
            "tags": list(tags or []),
            "turn": ctx.turn,
            "session": ctx.session_id,
            "extras": dict(ctx.extras),
        }
        stored.append(entry)
        await ctx.state.session.save("notes", stored)
        await ctx.state.turn.save("last_entry", entry)

        return {
            "note": note,
            "total_notes": len(stored),
            "stored_tags": entry["tags"],
            "available_plugins": ctx.extras.get("available_plugins"),
            "previous_notes": ctx.extras.get("previous_notes"),
        }

    @plugin_tool(description="列出最近记录的笔记", tags=("memory", "showcase"))
    async def list_notes(
        self,
        limit: int = 5,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Dict[str, Any]:
        if ctx is None:
            raise RuntimeError("Showcase list_notes 需要插件上下文")

        stored: List[Dict[str, Any]] = await ctx.state.session.load("notes") or []
        subset = stored[-limit:] if limit > 0 else stored
        return {
            "notes": subset,
            "total": len(stored),
            "limit": limit,
            "turn": ctx.turn,
        }


__all__ = ["ShowcasePlugin"]
