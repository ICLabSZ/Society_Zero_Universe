"""GuidedWorkflowPlugin - 基于 YAML 的引导式工作流插件。"""

from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence

import yaml

from libs.agent.src.plugins import (
    BasePlugin,
    PluginHookContext,
    PluginSetupContext,
    PluginToolCallContext,
    plugin_tool,
)


@dataclass(slots=True)
class ActionButton:
    text: str
    message: str
    description: Optional[str] = None

    def to_dict(self) -> Dict[str, str]:
        payload: Dict[str, str] = {"text": self.text, "message": self.message}
        if self.description:
            payload["description"] = self.description
        return payload


@dataclass(slots=True)
class AutoTransition:
    keywords: List[str]
    next_state: str

    def matches(self, text: str) -> bool:
        lowered = text.lower()
        return any(keyword.lower() in lowered for keyword in self.keywords)


@dataclass(slots=True)
class WorkflowStateConfig:
    state_id: str
    display_name: str
    prompt: str
    initial: bool = False
    action_button: Optional[ActionButton] = None
    auto_transition: Optional[AutoTransition] = None


@dataclass(slots=True)
class WorkflowConfig:
    id: str  # 机器标识符，用于工具调用
    name: str  # 用户友好的显示名称
    description: str
    states: List[WorkflowStateConfig] = field(default_factory=list)

    def initial_state(self) -> WorkflowStateConfig:
        for state in self.states:
            if state.initial:
                return state
        if not self.states:
            raise ValueError(f"工作流 {self.name} (ID: {self.id}) 未定义任何状态")
        return self.states[0]

    def state_ids(self) -> List[str]:
        return [state.state_id for state in self.states]

    def get_state(self, identifier: str) -> Optional[WorkflowStateConfig]:
        target = identifier.lower()
        for state in self.states:
            if state.state_id.lower() == target or state.display_name.lower() == target:
                return state
        return None

    def next_state(self, current_id: str) -> Optional[WorkflowStateConfig]:
        ids = self.state_ids()
        if current_id not in ids:
            return None
        index = ids.index(current_id)
        if index + 1 < len(self.states):
            return self.states[index + 1]
        return None


@dataclass(slots=True)
class WorkflowSessionState:
    workflow_id: Optional[str]
    workflow_name: str
    state_id: str
    history: List[str] = field(default_factory=list)
    last_transition_turn: Optional[int] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "workflow_id": self.workflow_id,
            "workflow_name": self.workflow_name,
            "state_id": self.state_id,
            "history": list(self.history),
            "last_transition_turn": self.last_transition_turn,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "WorkflowSessionState":
        return cls(
            workflow_id=data.get("workflow_id"),
            workflow_name=str(data.get("workflow_name", "")),
            state_id=str(data.get("state_id", "")),
            history=list(data.get("history", []) or []),
            last_transition_turn=data.get("last_transition_turn"),
        )


class GuidedWorkflowPlugin(BasePlugin):
    """将 YAML 定义的工作流注入系统提示词，引导 Agent 与用户协作。"""

    _SESSION_STATE_KEY = "guided_workflow:session_state"

    def __init__(
        self,
        *,
        workflows_path: Path,
        interactive_plugin: Optional["InteractivePlugin"] = None
    ) -> None:
        super().__init__("guided_workflow")
        self._workflows_path = Path(workflows_path)
        self._workflows: Dict[str, WorkflowConfig] = {}
        self._lock = asyncio.Lock()
        self._interactive_plugin = interactive_plugin

    # ------------------------------------------------------------------
    # Prompt 配置
    # ------------------------------------------------------------------
    @property
    def instruction(self) -> str:
        if not self._workflows:
            return ""
        lines = [
            "## 👥 引导式工作流",
            "当用户需要从零开始构建复杂资产时，主动调用 `start_workflow` 工具来协助他们完成整个流程。",
            "可用工作流：",
        ]
        for workflow in self._workflows.values():
            lines.append(f"- {workflow.name}: {workflow.description}")
        lines.append(
            "完成每个阶段后，根据当前步骤的提示继续对话，必要时调用 `workflow_next` 切换到下一个状态。"
        )
        return "\n".join(lines)

    @property
    def runtime_context(self) -> Dict[str, Any]:
        """返回空上下文,状态通过持久化层管理"""
        return {}

    # ------------------------------------------------------------------
    # 生命周期钩子
    # ------------------------------------------------------------------
    async def on_setup(self, context: PluginSetupContext) -> None:
        await self._load_workflows()

    async def get_ui_state_snapshot(self, session_id: str) -> Optional[Dict[str, Any]]:
        """获取供前端 UI 渲染的状态快照 (被 PluginManager.collect_session_states 调用)"""
        return await self._build_workflow_payload(session_id, context=None)

    async def on_user_turn_begin(self, context: PluginHookContext):
        payload = await self._maybe_auto_transition(context)
        if payload:
            context.runtime.update("guided_workflow", payload)
            yield context.stream(payload, channel="workflow", is_stream=False)
        if False:  # pragma: no cover
            yield

    async def on_after_tool(self, context: PluginHookContext):
        tool_name = context.tool.name or ""
        if tool_name not in {"start_workflow", "workflow_next"}:
            if False:  # pragma: no cover
                yield
            return
        session_payload = await self._build_workflow_payload(context.session_id, context=context)
        if session_payload is None:
            if False:  # pragma: no cover
                yield
            return
        context.runtime.update("guided_workflow", session_payload)
        yield context.stream(session_payload, channel="workflow", is_stream=False)

    # ------------------------------------------------------------------
    # 工具实现
    # ------------------------------------------------------------------
    @plugin_tool(
        description="启动指定的引导式工作流。使用工作流 ID（如 create_experiment_workflow）或显示名称。",
        tags=("workflow",),
    )
    async def start_workflow(
        self,
        workflow_name: str,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> str:
        if ctx is None:
            raise RuntimeError("start_workflow 必须在插件上下文中调用")
        try:
            async with self._lock:
                workflow = self._resolve_workflow(workflow_name)
                initial_state = workflow.initial_state()
                session_state = WorkflowSessionState(
                    workflow_id=workflow.id,
                    workflow_name=workflow.name,
                    state_id=initial_state.state_id,
                    history=[initial_state.state_id],
                    last_transition_turn=ctx.turn,
                )
                await ctx.state.session.save(self._SESSION_STATE_KEY, session_state.to_dict())
        except (ValueError, RuntimeError) as exc:
            return f"❌ {exc}"
        return self._format_tool_response(workflow, initial_state, "工作流已启动")

    @plugin_tool(
        description="切换工作流状态；state 为空时自动进入下一个阶段。",
        tags=("workflow",),
    )
    async def workflow_next(
        self,
        state: Optional[str] = None,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> str:
        if ctx is None:
            raise RuntimeError("workflow_next 必须在插件上下文中调用")
        try:
            async with self._lock:
                session_state = await self._load_session_state(ctx.session_id, ctx.state.session)
                if session_state is None:
                    return "❌ 当前会话尚未激活任何工作流，请先调用 start_workflow。"
                workflow = self._resolve_session_workflow(session_state)
                target_state = self._resolve_target_state(workflow, session_state.state_id, state)
                session_state.state_id = target_state.state_id
                if not session_state.history or session_state.history[-1] != target_state.state_id:
                    session_state.history.append(target_state.state_id)
                session_state.last_transition_turn = ctx.turn
                await ctx.state.session.save(self._SESSION_STATE_KEY, session_state.to_dict())
        except (ValueError, RuntimeError) as exc:
            return f"❌ {exc}"
        return self._format_tool_response(workflow, target_state, "工作流已更新")

    # ------------------------------------------------------------------
    # 内部工具
    # ------------------------------------------------------------------
    async def _load_workflows(self) -> None:
        if not self._workflows_path.exists():
            return
        workflows: Dict[str, WorkflowConfig] = {}
        for file_path in sorted(self._workflows_path.glob("*.y*ml")):
            config = self._parse_workflow_file(file_path)
            workflows[config.id] = config  # 使用 ID 作为字典 key
        self._workflows = workflows

    def _parse_workflow_file(self, file_path: Path) -> WorkflowConfig:
        raw = file_path.read_text(encoding="utf-8")
        data = yaml.safe_load(raw) or {}
        # 优先使用 id 作为机器标识符，fallback 到 name
        workflow_id = str(data.get("id") or data.get("name") or file_path.stem)
        # name 作为用户友好的显示名称
        display_name = str(data.get("name") or workflow_id)
        description = str(data.get("description") or "")
        states_data = data.get("states") or []

        states: List[WorkflowStateConfig] = []
        for index, raw_state in enumerate(states_data):
            state = self._parse_state(raw_state, fallback_index=index + 1)
            states.append(state)

        return WorkflowConfig(
            id=workflow_id,
            name=display_name,
            description=description,
            states=states
        )

    def _parse_state(self, raw_state: Dict[str, Any], *, fallback_index: int) -> WorkflowStateConfig:
        raw_id = raw_state.get("id") or raw_state.get("state_id") or raw_state.get("name")
        if not raw_id:
            raw_id = f"STATE_{fallback_index}"
        state_id = str(raw_id).strip()
        display = raw_state.get("name") if raw_state.get("id") else raw_state.get("display_name")
        display_name = str(display or raw_state.get("title") or raw_state.get("label") or state_id)
        prompt = str(raw_state.get("prompt") or "").strip()

        action_button: Optional[ActionButton] = None
        action_data = raw_state.get("action_button")
        if isinstance(action_data, dict):
            text = action_data.get("text")
            message = action_data.get("message")
            if text and message:
                action_button = ActionButton(
                    text=str(text),
                    message=str(message),
                    description=action_data.get("description"),
                )

        auto_transition: Optional[AutoTransition] = None
        auto_data = raw_state.get("auto_transition")
        if isinstance(auto_data, dict):
            keywords = auto_data.get("keywords")
            next_state = auto_data.get("next_state")
            if isinstance(keywords, Sequence) and next_state:
                keyword_list = [str(item) for item in keywords if item]
                if keyword_list:
                    auto_transition = AutoTransition(
                        keywords=keyword_list,
                        next_state=str(next_state),
                    )

        return WorkflowStateConfig(
            state_id=state_id,
            display_name=display_name,
            prompt=prompt,
            initial=bool(raw_state.get("initial", False)),
            action_button=action_button,
            auto_transition=auto_transition,
        )

    def _resolve_workflow(self, workflow_identifier: str) -> WorkflowConfig:
        """通过 ID 或名称查找工作流。"""
        normalized = workflow_identifier.strip().lower()
        for workflow in self._workflows.values():
            # 优先匹配 ID，其次匹配显示名称
            if workflow.id.lower() == normalized or workflow.name.lower() == normalized:
                return workflow
        available = ", ".join(f"{w.name} (ID: {w.id})" for w in self._workflows.values()) or "无可用工作流"
        raise ValueError(f"未找到工作流 {workflow_identifier}，可用工作流：{available}")

    def _resolve_session_workflow(self, session_state: WorkflowSessionState) -> WorkflowConfig:
        identifier = session_state.workflow_id or session_state.workflow_name
        workflow = self._resolve_workflow(identifier)
        # 同步最新的 ID/名称，兼容旧数据
        if session_state.workflow_id != workflow.id:
            session_state.workflow_id = workflow.id
        if session_state.workflow_name != workflow.name:
            session_state.workflow_name = workflow.name
        return workflow

    async def _load_session_state(
        self,
        session_id: str,
        accessor,
    ) -> Optional[WorkflowSessionState]:
        data = await accessor.load(self._SESSION_STATE_KEY)
        if isinstance(data, dict) and data.get("workflow_name") and data.get("state_id"):
            return WorkflowSessionState.from_dict(data)
        return None

    def _resolve_target_state(
        self,
        workflow: WorkflowConfig,
        current_state_id: str,
        target_identifier: Optional[str],
    ) -> WorkflowStateConfig:
        if target_identifier:
            target_state = workflow.get_state(target_identifier)
            if target_state is None:
                options = ", ".join(workflow.state_ids())
                raise ValueError(f"状态 {target_identifier} 不存在。可用状态：{options}")
            return target_state
        next_state = workflow.next_state(current_state_id)
        if next_state is None:
            raise ValueError("当前已处于最后一个状态，无法自动前进。")
        return next_state

    async def _build_workflow_payload(
        self,
        session_id: str,
        *,
        context: Optional[PluginHookContext] = None,
    ) -> Optional[Dict[str, Any]]:
        """从持久化层构建工作流 payload (供前端使用)"""
        accessor = context.state.session if context else self.state.session(session_id)
        session_state = await self._load_session_state(session_id, accessor)
        if session_state is None:
            return None

        workflow = self._resolve_session_workflow(session_state)

        state_config = workflow.get_state(session_state.state_id)
        if state_config is None:
            return None

        payload: Dict[str, Any] = {
            "session_id": session_id,
            "workflowId": workflow.id,
            "workflowName": workflow.name,
            "workflow": workflow.name,  # 保留兼容性
            "description": workflow.description,
            "current_state": {
                "id": state_config.state_id,
                "name": state_config.display_name,
            },
            "history": list(session_state.history),
            "instructions": state_config.prompt,
            "all_states": [
                {"id": s.state_id, "name": s.display_name}
                for s in workflow.states
            ],
        }
        if state_config.action_button:
            payload["action_button"] = state_config.action_button.to_dict()

        return payload

    def _format_tool_response(
        self,
        workflow: WorkflowConfig,
        state: WorkflowStateConfig,
        headline: str,
    ) -> str:
        all_state_ids_str = ", ".join(workflow.state_ids())
        segments = [
            f"### {headline}",
            f"- 工作流: {workflow.name}",
            f"- 当前步骤: [{state.state_id}] {state.display_name}",
            f"- 所有可用步骤: [{all_state_ids_str}]",
            "",
            state.prompt.strip(),
        ]
        if state.action_button:
            btn = state.action_button.to_dict()
            segments.append("")
            segments.append(
                f"建议的下一步：{btn['text']}（发送消息：{btn['message']}）"
            )
        return "\n".join(segment for segment in segments if segment)

    async def _maybe_auto_transition(self, context: PluginHookContext) -> Optional[Dict[str, Any]]:
        async with self._lock:
            session_state = await self._load_session_state(context.session_id, context.state.session)
            if session_state is None:
                return None
            workflow = self._resolve_session_workflow(session_state)
            current_state = workflow.get_state(session_state.state_id)
            if current_state is None or current_state.auto_transition is None:
                return None
            if session_state.last_transition_turn == context.turn:
                return None
            message = self._extract_latest_user_message(context.messages or tuple())
            if not message or not current_state.auto_transition.matches(message):
                return None
            target_state = self._resolve_target_state(workflow, current_state.state_id, current_state.auto_transition.next_state)
            session_state.state_id = target_state.state_id
            if not session_state.history or session_state.history[-1] != target_state.state_id:
                session_state.history.append(target_state.state_id)
            session_state.last_transition_turn = context.turn
            await context.state.session.save(self._SESSION_STATE_KEY, session_state.to_dict())
        return await self._build_workflow_payload(context.session_id, context=context)

    @staticmethod
    def _extract_latest_user_message(messages: Iterable[Dict[str, Any]]) -> str:
        user_messages = [
            item.get("content", "")
            for item in messages
            if isinstance(item, dict) and item.get("role") == "user"
        ]
        if not user_messages:
            return ""
        last = user_messages[-1]
        if isinstance(last, str):
            return last
        if isinstance(last, list):
            # 针对复合内容格式（如 OpenAI 的富消息）
            combined: List[str] = []
            for segment in last:
                if isinstance(segment, dict):
                    value = segment.get("text") or segment.get("content")
                    if value:
                        combined.append(str(value))
                elif isinstance(segment, str):
                    combined.append(segment)
            return "\n".join(combined)
        if isinstance(last, dict):
            return str(last.get("text") or last.get("content") or "")
        return str(last)

    # ------------------------------------------------------------------
    # UI 触发接口
    # ------------------------------------------------------------------
    async def trigger_next_state_from_ui(
        self,
        session_id: str,
        target_state: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        从 UI 触发工作流状态转换（不需要 Agent 调用工具）。

        返回新状态的完整 payload，供 API 端点直接返回给前端。
        """
        async with self._lock:
            # 1. 加载会话状态
            accessor = self.state.session(session_id)
            session_state = await self._load_session_state(session_id, accessor)
            if session_state is None:
                raise ValueError("当前会话尚未激活任何工作流")

            # 2. 获取工作流配置
            workflow = self._resolve_session_workflow(session_state)

            # 3. 解析目标状态
            target_state_config = self._resolve_target_state(
                workflow,
                session_state.state_id,
                target_state,
            )

            # 4. 更新会话状态
            session_state.state_id = target_state_config.state_id
            if not session_state.history or session_state.history[-1] != target_state_config.state_id:
                session_state.history.append(target_state_config.state_id)
            session_state.last_transition_turn = None  # UI 触发无 turn 概念

            await accessor.save(self._SESSION_STATE_KEY, session_state.to_dict())

            # 6. 注入 Reminder（如果 InteractivePlugin 可用）
            if self._interactive_plugin is not None:
                reminder = self._build_ui_transition_reminder(
                    workflow,
                    target_state_config,
                )
                await self._interactive_plugin.add_reminder(reminder)

            # 7. 返回新状态 payload
            return await self._build_workflow_payload(session_id)

    async def clear_session_state(self, session_id: str) -> None:
        """删除指定会话的工作流状态"""
        async with self._lock:
            accessor = self.state.session(session_id)
            await accessor.delete(self._SESSION_STATE_KEY)

    def _build_ui_transition_reminder(
        self,
        workflow: WorkflowConfig,
        state: WorkflowStateConfig,
    ) -> str:
        """构造 UI 触发状态转换时的 Reminder 文本。"""
        lines = [
            "<context>",
            "### 🔄 工作流状态更新（用户通过 UI 触发）",
            "",
            f"用户已通过界面按钮确认进入下一步。当前工作流状态已更新：",
            "",
            f"- 工作流: **{workflow.name}**",
            f"- 当前阶段: **[{state.state_id}] {state.display_name}**",
            "",
            "**你的任务**:",
            state.prompt.strip(),
            "",
            "</context>",
        ]
        return "\n".join(lines)

    # ------------------------------------------------------------------
    # 调试辅助
    # ------------------------------------------------------------------
    def dump_state(self) -> str:
        snapshot = {"workflows": list(self._workflows.keys())}
        return json.dumps(snapshot, ensure_ascii=False, indent=2)
