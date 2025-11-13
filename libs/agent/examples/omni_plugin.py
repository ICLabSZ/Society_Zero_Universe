"""全功能示例插件，覆盖生命周期、钩子与持久化能力。"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Dict, Optional

from libs.agent.src.events import system_event
from libs.agent.src.plugins import (
    BasePlugin,
    PluginHookContext,
    PluginLifecycleContext,
    PluginToolCallContext,
    plugin_tool,
)


def _utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


async def _capture_context_builder(_base_ctx) -> Dict[str, Any]:
    return {"requested_at": _utc_iso()}


class OmniPlugin(BasePlugin):
    """提供较完整能力覆盖的示例插件。"""

    def __init__(self) -> None:
        super().__init__("omni")

    # ------------------------------------------------------------------
    # 基础配置
    # ------------------------------------------------------------------
    @property
    def instruction(self) -> str:
        return (
            "你接入了 Omni 扩展能力：可以使用 capture_fact 记录事实、"
            "summarize_facts 汇总事实；请在回复中引用这些数据。"
        )

    @property
    def runtime_context(self) -> Dict[str, Any]:
        return {
            "plugin": self.name,
            "tools": ["capture_fact", "summarize_facts"],
            "capabilities": {
                "memory": "记录会话内事实与标签",
                "analytics": "统计用户轮次并提供摘要",
                "hooks": [
                    "prepare_messages",
                    "before_llm",
                    "before_tool",
                    "tool_result",
                    "after_tool",
                    "user_turn_begin",
                    "user_turn_end",
                ],
            },
        }

    # ------------------------------------------------------------------
    # 生命周期钩子
    # ------------------------------------------------------------------
    async def on_plugin_load(self, context: PluginLifecycleContext):
        count = await context.state.agent.load("load_count") or 0
        await context.state.agent.save("load_count", count + 1)
        yield context.stream(
            f"Omni 插件已加载（第 {count + 1} 次）", channel="omni-lifecycle"
        )

    async def on_plugin_unload(self, context: PluginLifecycleContext):
        reason = context.reason or "unknown"
        await context.state.agent.save("last_unload", reason)
        yield context.stream(f"Omni 已卸载: {reason}", channel="omni-lifecycle")

    async def on_plugin_resume(self, context: PluginLifecycleContext):
        await context.state.agent.save("last_resume", _utc_iso())
        yield context.stream("Omni 已恢复", channel="omni-lifecycle")

    async def on_plugin_shutdown(self, context: PluginLifecycleContext):
        await context.state.agent.save("shutdown", True)
        yield context.stream("Omni 已关闭", channel="omni-lifecycle")

    # ------------------------------------------------------------------
    # 会话/轮次钩子
    # ------------------------------------------------------------------
    async def on_session_start(self, context: PluginHookContext):
        if await context.state.session.load("facts") is None:
            await context.state.session.save("facts", [])
        await context.state.session.save("turn_count", 0)
        context.with_metadata(omni_session="active")
        context.with_metadata(omni_session_started=_utc_iso())
        yield context.stream("初始化事实仓库", channel="omni-session")
        context.emit_event(
            system_event(
                context.session_id,
                context.turn,
                "[Omni] 已初始化会话状态",
                plugin=self.name,
            )
        )

    async def on_session_end(self, context: PluginHookContext):
        await context.state.session.save("closed_at", _utc_iso())
        yield context.stream("会话已结束", channel="omni-session")

    async def on_user_turn_begin(self, context: PluginHookContext):
        turn = await context.state.session.load("turn_count") or 0
        turn += 1
        await context.state.session.save("turn_count", turn)
        current = context.current_turn
        if current is not None:
            summary = json.dumps({"turn": turn, "user": current.instruction[:40]})
            yield context.stream(f"用户轮次 {turn}: {summary}", channel="omni-turn")

        # 默认禁用系统提醒示例，避免在真实对话中造成干扰，保留接口说明即可。
        # reminder_text = "\n".join(
        #     [
        #         f"[Omni] 当前记录的事实数: {max(0, turn - 1)}",
        #         "若要更新事实，请调用 capture_fact；如需摘要，调用 summarize_facts。",
        #     ]
        # )
        # yield context.add_reminder(reminder_text, target="user_prompt")

    async def on_user_turn_end(self, context: PluginHookContext):
        context.yield_context(
            "omni",
            {
                "turn_completed": context.turn,
                "facts": len(await context.state.session.load("facts") or []),
            },
        )

    async def on_prepare_messages(self, context: PluginHookContext):
        total_turns = len(context.history_turns) + (1 if context.current_turn else 0)
        if total_turns > 4:
            yield context.stream(
                f"Omni: 限制上下文为最近 {4} 轮", channel="omni-debug"
            )
            context.limit_history(4)

    async def on_before_llm(self, context: PluginHookContext):
        context.with_metadata(omni_last_prompt=_utc_iso())
        yield context.stream("准备发送给 LLM", channel="omni-debug")

    async def on_error(self, context: PluginHookContext):
        if context.error is not None:
            yield context.stream(
                f"Omni 捕获异常: {context.error}", channel="omni-error"
            )

    # ------------------------------------------------------------------
    # 工具钩子
    # ------------------------------------------------------------------
    async def on_before_tool(self, context: PluginHookContext):
        args = dict(context.tool_arguments or {})
        if context.tool_name == "capture_fact" and not args.get("category"):
            args["category"] = "general"
            context.override_tool_arguments(args)
        yield context.stream(
            f"准备调用 {context.tool_name}", channel="omni-tool"
        )

    async def on_tool_result(self, context: PluginHookContext):
        if context.tool_name == "capture_fact" and isinstance(context.tool_result, dict):
            patched = dict(context.tool_result)
            patched["ack"] = True
            context.override_tool_result(patched)
        elif context.tool_name == "summarize_facts" and isinstance(context.tool_result, dict):
            patched = dict(context.tool_result)
            patched.setdefault("metadata", {})["handled_by"] = self.name
            context.override_tool_result(patched)

    async def on_after_tool(self, context: PluginHookContext):
        await context.state.turn.save("last_tool", context.tool_name)
        context.yield_context(
            "omni",
            {"last_tool": context.tool_name, "turn": context.turn},
        )

    # ------------------------------------------------------------------
    # 工具上下文
    # ------------------------------------------------------------------
    async def build_tool_context(
        self,
        base_context,
        *,
        tool_name: str,
        descriptor,
        extras: Optional[Dict[str, Any]] = None,
    ) -> PluginToolCallContext:
        ctx = await super().build_tool_context(
            base_context,
            tool_name=tool_name,
            descriptor=descriptor,
            extras=extras,
        )
        counter = await self.state.session(base_context.session_id).load("tool_counter") or 0
        await self.state.session(base_context.session_id).save("tool_counter", counter + 1)
        return ctx.with_extras(tool_invocation=counter + 1)

    # ------------------------------------------------------------------
    # 插件工具
    # ------------------------------------------------------------------
    @plugin_tool(
        description="记录一条事实，附带可选分类",
        tags=("memory", "omni"),
        context_builder=_capture_context_builder,
    )
    async def capture_fact(
        self,
        fact: str,
        category: Optional[str] = None,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Dict[str, Any]:
        if ctx is None:
            raise RuntimeError("Omni capture_fact 需要上下文")

        records: List[Dict[str, Any]] = await ctx.state.session.load("facts") or []
        entry = {
            "fact": fact,
            "category": category or "general",
            "turn": ctx.turn,
            "session": ctx.session_id,
            "extras": dict(ctx.extras),
        }
        records.append(entry)
        await ctx.state.session.save("facts", records)
        await ctx.state.turn.save("captured", entry)
        return {
            "stored": entry,
            "total": len(records),
            "categories": sorted({item["category"] for item in records}),
        }

    @plugin_tool(description="汇总事实，可以按分类过滤", tags=("memory", "omni"))
    async def summarize_facts(
        self,
        category: Optional[str] = None,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Dict[str, Any]:
        if ctx is None:
            raise RuntimeError("Omni summarize_facts 需要上下文")

        records: List[Dict[str, Any]] = await ctx.state.session.load("facts") or []
        if category:
            filtered = [item for item in records if item["category"] == category]
        else:
            filtered = list(records)
        return {
            "count": len(filtered),
            "total": len(records),
            "category": category,
            "facts": filtered,
        }


__all__ = ["OmniPlugin"]
