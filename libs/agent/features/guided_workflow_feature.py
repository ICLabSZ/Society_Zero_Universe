"""
GuidedWorkflowFeature - 引导式工作流功能

这个模块实现了配置驱动的引导式工作流功能，支持：
- YAML配置文件定义工作流状态和转换
- 双重触发机制：Agent主动触发 + 外部控制触发
- 前端引导按钮：为用户提供明确的操作指引
- 状态持久化：保存工作流进度到项目文件
"""

import yaml
import json
import time
import logging
from pathlib import Path
from typing import Dict, List, Any, Optional, AsyncGenerator
from dataclasses import dataclass, asdict
from enum import Enum

from my_act.base_feature import BaseFeature
from my_act.types import StructuredThoughtChunk, Tool


@dataclass
class ActionButton:
    """前端引导按钮配置"""

    text: str  # 按钮显示文本
    message: str  # 点击后发送的消息
    description: Optional[str] = None  # 按钮说明


@dataclass
class AutoTransition:
    """自动状态转换配置"""

    keywords: List[str]  # 触发关键词
    next_state: str  # 目标状态


@dataclass
class WorkflowState:
    """工作流状态定义"""

    name: str  # 状态名称
    prompt: str  # 状态提示词
    initial: bool = False  # 是否为初始状态
    action_button: Optional[ActionButton] = None  # 引导按钮
    auto_transition: Optional[AutoTransition] = None  # 自动转换


@dataclass
class WorkflowConfig:
    """工作流配置"""

    name: str  # 工作流名称
    description: str  # 工作流描述
    states: List[WorkflowState]  # 状态列表

    @property
    def initial_state(self) -> Optional[str]:
        """获取初始状态名称"""
        for state in self.states:
            if state.initial:
                return state.name
        return self.states[0].name if self.states else None

    def get_state(self, name: str) -> Optional[WorkflowState]:
        """根据名称获取状态"""
        for state in self.states:
            if state.name == name:
                return state
        return None


class WorkflowStateChunk:
    """工作流状态更新块"""

    def __init__(
        self,
        workflow_name: str,
        current_state: str,
        action_button: Optional[ActionButton] = None,
    ):
        self.workflow_name = workflow_name
        self.current_state = current_state
        self.action_button = action_button


class GuidedWorkflowFeature(BaseFeature):
    """引导式工作流功能

    提供配置驱动的工作流引导功能，支持：
    - 从YAML文件加载工作流配置
    - Agent主动触发和外部控制触发
    - 状态转换和进度跟踪
    - 前端引导按钮集成
    """

    def __init__(self, workflows_path: str = "workflows/"):
        super().__init__("guided_workflow")
        self.workflows_path = workflows_path
        self.workflows: Dict[str, WorkflowConfig] = {}
        self._logger = logging.getLogger(__name__)

        # 工作流状态
        self.active_workflow: Optional[str] = None
        self.current_state: Optional[str] = None
        self.workflow_context: Dict[str, Any] = {}
        self.state_history: List[str] = []

    async def _setup(self) -> None:
        """初始化工作流功能"""
        # 加载工作流配置
        await self._load_workflows()

        # 注册工具
        self._register_workflow_tools()

        self._logger.info(
            f"GuidedWorkflowFeature initialized with {len(self.workflows)} workflows"
        )

    async def _load_workflows(self) -> None:
        """加载工作流配置文件"""
        self.workflows = {}
        workflows_dir = Path(self.workflows_path)

        if not workflows_dir.exists():
            self._logger.warning(
                f"Workflows directory not found: {self.workflows_path}"
            )
            return

        # 加载所有YAML配置文件
        for yaml_file in workflows_dir.glob("*.yaml"):
            try:
                await self._load_workflow_file(yaml_file)
            except Exception as e:
                self._logger.error(f"Failed to load workflow file {yaml_file}: {e}")

        for yml_file in workflows_dir.glob("*.yml"):
            try:
                await self._load_workflow_file(yml_file)
            except Exception as e:
                self._logger.error(f"Failed to load workflow file {yml_file}: {e}")

    async def _load_workflow_file(self, file_path: Path) -> None:
        """加载单个工作流配置文件"""
        with open(file_path, "r", encoding="utf-8") as f:
            config_data = yaml.safe_load(f)

        # 解析配置
        workflow_config = self._parse_workflow_config(config_data)
        self.workflows[workflow_config.name] = workflow_config

        self._logger.debug(f"Loaded workflow: {workflow_config.name} from {file_path}")

    def _parse_workflow_config(self, config_data: Dict[str, Any]) -> WorkflowConfig:
        """解析工作流配置数据"""
        states = []
        for state_data in config_data.get("states", []):
            # 解析ActionButton
            action_button = None
            if "action_button" in state_data:
                btn_data = state_data["action_button"]
                action_button = ActionButton(
                    text=btn_data["text"],
                    message=btn_data["message"],
                    description=btn_data.get("description"),
                )

            # 解析AutoTransition
            auto_transition = None
            if "auto_transition" in state_data:
                trans_data = state_data["auto_transition"]
                auto_transition = AutoTransition(
                    keywords=trans_data["keywords"], next_state=trans_data["next_state"]
                )

            state = WorkflowState(
                name=state_data["name"],
                prompt=state_data["prompt"],
                initial=state_data.get("initial", False),
                action_button=action_button,
                auto_transition=auto_transition,
            )
            states.append(state)

        return WorkflowConfig(
            name=config_data["name"],
            description=config_data["description"],
            states=states,
        )

    def _register_workflow_tools(self) -> None:
        """注册工作流相关工具"""
        # 注册统一的工作流启动工具
        workflow_descriptions = []
        for name, config in self.workflows.items():
            workflow_descriptions.append(f"- {name}: {config.description}")

        start_tool = Tool(
            name="start_workflow",
            description=f"启动指定的引导式工作流。可用的工作流：\n"
            + "\n".join(workflow_descriptions),
            params={
                "workflow_name": {
                    "type": "string",
                    "description": f"要启动的工作流名称。可选值：{', '.join(self.workflows.keys())}",
                }
            },
            func=self._start_workflow_sync,
        )
        self.tool_manager.register_tool(start_tool)

        # 注册状态转换工具
        next_tool = Tool(
            name="workflow_next",
            description="转换到工作流的下一个状态",
            params={"state": {"type": "string", "description": "目标状态名称"}},
            func=self._workflow_next_sync,
        )
        self.tool_manager.register_tool(next_tool)

    def _start_workflow_sync(self, workflow_name: str) -> str:
        """同步版本的启动工作流（供工具调用）"""
        return self.activate_workflow(workflow_name)

    def _workflow_next_sync(self, state: str) -> str:
        """同步版本的状态转换（供工具调用）"""
        return self.transition_to_state(state)

    # 核心工作流控制方法

    def activate_workflow(self, name: str) -> str:
        """激活指定的工作流（外部控制接口）"""
        if name not in self.workflows:
            return f"❌ 未找到工作流: {name}"

        workflow = self.workflows[name]
        self.active_workflow = name
        self.current_state = workflow.initial_state
        self.workflow_context = {"started_at": time.time()}
        self.state_history = [self.current_state] if self.current_state else []

        self._logger.info(
            f"Activated workflow: {name}, initial state: {self.current_state}"
        )
        return f"✅ 已启动工作流: {name}"

    def transition_to_state(self, state_name: str) -> str:
        """转换到指定状态"""
        if not self.active_workflow:
            return "❌ 当前没有激活的工作流"

        workflow = self.workflows[self.active_workflow]
        target_state = workflow.get_state(state_name)

        if not target_state:
            available_states = [s.name for s in workflow.states]
            return f"❌ 状态 '{state_name}' 不存在。可用状态: {', '.join(available_states)}"

        old_state = self.current_state
        self.current_state = state_name
        self.state_history.append(state_name)

        self._logger.info(f"Workflow state transition: {old_state} -> {state_name}")
        return f"✅ 已转换到状态: {state_name}"

    def deactivate_workflow(self) -> str:
        """停用当前工作流"""
        if not self.active_workflow:
            return "❌ 当前没有激活的工作流"

        workflow_name = self.active_workflow
        self.active_workflow = None
        self.current_state = None
        self.workflow_context = {}
        self.state_history = []

        self._logger.info(f"Deactivated workflow: {workflow_name}")
        return f"✅ 已停用工作流: {workflow_name}"

    def get_current_workflow_info(self) -> Optional[Dict[str, Any]]:
        """获取当前工作流信息"""
        if not self.active_workflow or not self.current_state:
            return None

        workflow = self.workflows[self.active_workflow]
        current_state_obj = workflow.get_state(self.current_state)

        return {
            "workflow_name": self.active_workflow,
            "current_state": self.current_state,
            "state_prompt": current_state_obj.prompt if current_state_obj else "",
            "action_button": (
                asdict(current_state_obj.action_button)
                if current_state_obj and current_state_obj.action_button
                else None
            ),
            "state_history": self.state_history,
            "context": self.workflow_context,
        }

    # BaseFeature 接口实现

    def get_instruction(self) -> str:
        """返回工作流相关的系统指令"""
        if not self.workflows:
            return ""

        available_workflows = []
        for name, config in self.workflows.items():
            available_workflows.append(f"- {name}: {config.description}")

        instruction = f"""
## 🔄 引导式工作流功能

你可以使用以下工作流来引导用户完成复杂任务：

{chr(10).join(available_workflows)}

当用户表达相关需求时，主动调用对应的 start_[workflow_name] 工具来启动引导流程。
在工作流执行过程中，根据当前状态的提示词来引导对话，并在适当时机调用 workflow_next 工具进行状态转换。
"""
        return instruction

    def get_runtime_context(self) -> Dict[str, Any]:
        """返回当前工作流的运行时上下文"""
        context = {
            "available_workflows": list(self.workflows.keys()),
            "workflow_count": len(self.workflows),
        }

        # 如果有激活的工作流，添加详细信息
        if self.active_workflow and self.current_state:
            workflow_info = self.get_current_workflow_info()
            if workflow_info:
                context.update(
                    {
                        "active_workflow": workflow_info,
                        "current_state_prompt": workflow_info["state_prompt"],
                    }
                )

        return context

    # 钩子方法

    async def before_query(self, agent_context) -> AsyncGenerator:
        """查询前钩子：注入当前工作流状态提示词"""
        if self.active_workflow and self.current_state:
            workflow = self.workflows[self.active_workflow]
            current_state_obj = workflow.get_state(self.current_state)

            if current_state_obj:
                # 发送工作流状态更新
                yield WorkflowStateChunk(
                    workflow_name=self.active_workflow,
                    current_state=self.current_state,
                    action_button=current_state_obj.action_button,
                )

                # 发送思考块，说明当前工作流状态
                yield StructuredThoughtChunk(
                    text=f"当前工作流: {self.active_workflow}, 状态: {self.current_state}"
                )

    async def after_action(self, agent_context, action_result) -> AsyncGenerator:
        """动作后钩子：检查是否需要自动状态转换"""
        if not self.active_workflow or not self.current_state:
            return

        workflow = self.workflows[self.active_workflow]
        current_state_obj = workflow.get_state(self.current_state)

        # 检查自动转换条件
        if current_state_obj and current_state_obj.auto_transition:
            auto_trans = current_state_obj.auto_transition

            # 检查用户输入是否包含触发关键词
            user_input = getattr(agent_context, "current_query", "").lower()
            if any(keyword.lower() in user_input for keyword in auto_trans.keywords):
                # 自动转换状态
                result = self.transition_to_state(auto_trans.next_state)
                yield StructuredThoughtChunk(text=f"自动状态转换: {result}")

                # 发送新状态的工作流更新
                new_state_obj = workflow.get_state(auto_trans.next_state)
                if new_state_obj:
                    yield WorkflowStateChunk(
                        workflow_name=self.active_workflow,
                        current_state=auto_trans.next_state,
                        action_button=new_state_obj.action_button,
                    )

    # 工具方法

    def get_workflow_names(self) -> List[str]:
        """获取所有可用的工作流名称"""
        return list(self.workflows.keys())

    def get_workflow_config(self, name: str) -> Optional[WorkflowConfig]:
        """获取指定工作流的配置"""
        return self.workflows.get(name)

    def is_workflow_active(self) -> bool:
        """检查是否有激活的工作流"""
        return self.active_workflow is not None

    def get_current_state_info(self) -> Optional[WorkflowState]:
        """获取当前状态的详细信息"""
        if not self.active_workflow or not self.current_state:
            return None

        workflow = self.workflows[self.active_workflow]
        return workflow.get_state(self.current_state)

    def save_workflow_state(self, project_id: str) -> bool:
        """保存工作流状态到项目文件"""
        try:
            from pathlib import Path

            project_dir = Path(f"data/projects/{project_id}")
            project_dir.mkdir(parents=True, exist_ok=True)

            state_file = project_dir / "workflow_state.json"

            state_data = {
                "active_workflow": self.active_workflow,
                "current_state": self.current_state,
                "workflow_context": self.workflow_context,
                "state_history": self.state_history,
                "saved_at": time.time(),
            }

            with open(state_file, "w", encoding="utf-8") as f:
                json.dump(state_data, f, indent=2, ensure_ascii=False)

            self._logger.info(f"Saved workflow state for project {project_id}")
            return True

        except Exception as e:
            self._logger.error(f"Failed to save workflow state: {e}")
            return False

    def load_workflow_state(self, project_id: str) -> bool:
        """从项目文件加载工作流状态"""
        try:
            from pathlib import Path

            state_file = Path(f"data/projects/{project_id}/workflow_state.json")

            if not state_file.exists():
                return False

            with open(state_file, "r", encoding="utf-8") as f:
                state_data = json.load(f)

            self.active_workflow = state_data.get("active_workflow")
            self.current_state = state_data.get("current_state")
            self.workflow_context = state_data.get("workflow_context", {})
            self.state_history = state_data.get("state_history", [])

            self._logger.info(f"Loaded workflow state for project {project_id}")
            return True

        except Exception as e:
            self._logger.error(f"Failed to load workflow state: {e}")
            return False
