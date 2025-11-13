"""
Plan & Execution Feature

智能计划与执行功能：
1. 让LLM主动管理计划的创建和修改
2. 通过runtime_context提供计划状态可视化
3. 自动推进计划执行流程
4. 智能管理计划生命周期
"""

import time
from typing import Dict, Any, List, Optional, AsyncGenerator, Union
from dataclasses import dataclass, asdict
from enum import Enum
from my_act.base_feature import BaseFeature
from my_act.types import ThoughtChunk


class StepStatus(Enum):
    """步骤状态枚举"""

    PENDING = "pending"  # 待执行
    ACTIVE = "active"  # 正在执行
    COMPLETED = "completed"  # 已完成
    SKIPPED = "skipped"  # 已跳过


@dataclass
class PlanStep:
    """计划步骤"""

    title: str
    description: str
    status: StepStatus = StepStatus.PENDING

    started_at: Optional[float] = None
    completed_at: Optional[float] = None
    notes: str = ""  # 执行备注


@dataclass
class ExecutionPlan:
    """执行计划"""

    title: str
    description: str
    steps: List[PlanStep]
    created_at: float
    current_step_index: int = 0
    completed_at: Optional[float] = None

    @property
    def current_step(self) -> Optional[PlanStep]:
        """获取当前步骤"""
        if 0 <= self.current_step_index < len(self.steps):
            return self.steps[self.current_step_index]
        return None

    @property
    def is_completed(self) -> bool:
        """检查计划是否完成"""
        return all(
            step.status in [StepStatus.COMPLETED, StepStatus.SKIPPED]
            for step in self.steps
        )

    @property
    def progress_percentage(self) -> float:
        """计算完成百分比"""
        if not self.steps:
            return 100.0
        completed_count = sum(
            1
            for step in self.steps
            if step.status in [StepStatus.COMPLETED, StepStatus.SKIPPED]
        )
        return (completed_count / len(self.steps)) * 100


class PlanExecutionFeature(BaseFeature):
    """智能计划与执行Feature"""

    def __init__(self):
        super().__init__("plan_execution")
        self.current_plan: Optional[ExecutionPlan] = None
        self.completed_plans: List[ExecutionPlan] = []
        self._auto_advance: bool = True  # 是否自动推进到下一步

    async def _setup(self, context) -> None:
        """初始化Feature"""
        from my_act.types import Tool

        # 创建计划工具
        create_plan_tool = Tool(
            name="create_plan",
            description="Create a new execution plan with multiple steps. Use this for complex tasks that need to be broken down.",
            params={
                "type": "object",
                "properties": {
                    "title": {
                        "type": "string",
                        "description": "Clear, concise plan title",
                    },
                    "description": {
                        "type": "string",
                        "description": "Detailed plan description and objectives",
                    },
                    "steps": {
                        "type": "array",
                        "description": "List of execution steps in order",
                        "items": {
                            "type": "object",
                            "properties": {
                                "title": {
                                    "type": "string",
                                    "description": "Step title (concise action)",
                                },
                                "description": {
                                    "type": "string",
                                    "description": "Detailed step description and requirements",
                                },
                            },
                            "required": ["title", "description"],
                        },
                        "minItems": 1,
                    },
                },
                "required": ["title", "description", "steps"],
            },
            func=self._create_plan,
        )

        # 更新步骤状态工具
        update_step_tool = Tool(
            name="update_step_status",
            description="Update the status of a specific step in the current plan",
            params={
                "type": "object",
                "properties": {
                    "step_index": {
                        "type": "integer",
                        "description": "Step index to update (0-based)",
                        "minimum": 0,
                    },
                    "status": {
                        "type": "string",
                        "enum": ["active", "completed", "skipped"],
                        "description": "New status for the step",
                    },
                    "notes": {
                        "type": "string",
                        "description": "Optional notes about the step execution",
                        "default": "",
                    },
                },
                "required": ["step_index", "status"],
            },
            func=self._update_step_status,
        )

        # 修改计划工具
        modify_plan_tool = Tool(
            name="modify_plan",
            description="Modify the current plan by adding, removing, or updating steps",
            params={
                "type": "object",
                "properties": {
                    "action": {
                        "type": "string",
                        "enum": [
                            "add_step",
                            "remove_step",
                            "update_step",
                            "reorder_steps",
                        ],
                        "description": "Type of modification to perform",
                    },
                    "step_index": {
                        "type": "integer",
                        "description": "Target step index (for remove/update operations)",
                        "minimum": 0,
                    },
                    "step_data": {
                        "type": "object",
                        "properties": {
                            "title": {"type": "string"},
                            "description": {"type": "string"},
                        },
                        "description": "Step data for add/update operations",
                    },
                    "new_order": {
                        "type": "array",
                        "items": {"type": "integer"},
                        "description": "New step order (array of indices for reorder operation)",
                    },
                },
                "required": ["action"],
            },
            func=self._modify_plan,
        )

        self.register_tools([create_plan_tool, update_step_tool, modify_plan_tool])

    def get_instruction(self) -> str:
        """返回Feature指令"""
        return """## Plan & Execution System

You have access to an intelligent plan execution system for managing complex, multi-step tasks.

### When to Use:
- Complex tasks that require multiple steps
- Tasks that benefit from structured planning
- Long-running processes that need tracking

### Available Tools:
- `create_plan`: Create a new execution plan with multiple steps
- `update_step_status`: Mark steps as active, completed, or skipped
- `modify_plan`: Add, remove, update, or reorder plan steps

### Best Practices:
1. **Focus on Current Plan**: If there's an active plan, prioritize completing it before creating new ones
2. **Step-by-Step Execution**: Work through steps sequentially, updating status as you progress
3. **Adaptive Planning**: Use modify_plan to adjust the plan as requirements change
4. **Clear Communication**: Update step status and add notes to track progress

### Step Status Flow:
- `pending` → `active` → `completed` (normal flow)
- `pending` → `skipped` (if step becomes unnecessary)

The system will automatically advance to the next step when appropriate."""

    def get_runtime_context(self) -> Dict[str, Any]:
        """返回运行时上下文"""
        if not self.current_plan:
            return {}

        # 生成计划进度显示
        plan_display = []
        for i, step in enumerate(self.current_plan.steps):
            # 根据步骤状态选择图标
            if step.status == StepStatus.COMPLETED:
                icon = "✅"
            elif step.status == StepStatus.ACTIVE:
                icon = "🔄"
            elif step.status == StepStatus.SKIPPED:
                icon = "⏭️"
            else:  # PENDING
                icon = "⏸️"

            plan_display.append(f"{icon} {i+1}. {step.title}")

        # 获取当前步骤信息
        current_step_info = ""
        if self.current_plan.current_step:
            current_step_info = f"{self.current_plan.current_step.title}"
            if self.current_plan.current_step.description:
                current_step_info += f" - {self.current_plan.current_step.description}"

        return {
            "active_plan_title": self.current_plan.title,
            "plan_description": self.current_plan.description,
            "plan_progress": f"{self.current_plan.progress_percentage:.1f}% complete",
            "plan_steps": "\n".join(plan_display),
            "current_step": current_step_info,
            "total_steps": len(self.current_plan.steps),
            "completed_steps": sum(
                1
                for step in self.current_plan.steps
                if step.status in [StepStatus.COMPLETED, StepStatus.SKIPPED]
            ),
        }

    async def _create_plan(
        self, title: str, description: str, steps: List[Dict[str, str]], **kwargs
    ) -> str:
        """创建执行计划"""
        # 如果有当前计划且未完成，先缓存
        if self.current_plan and not self.current_plan.is_completed:
            self.completed_plans.append(self.current_plan)

        # 创建新计划步骤
        plan_steps = [
            PlanStep(title=step["title"], description=step["description"])
            for step in steps
        ]

        # 创建新计划
        self.current_plan = ExecutionPlan(
            title=title,
            description=description,
            steps=plan_steps,
            created_at=time.time(),
        )

        # 自动激活第一个步骤
        if plan_steps:
            plan_steps[0].status = StepStatus.ACTIVE
            plan_steps[0].started_at = time.time()

        return f"✅ Created plan '{title}' with {len(steps)} steps. First step '{plan_steps[0].title}' is now active."

    async def _update_step_status(
        self, step_index: int, status: str, notes: str = "", **kwargs
    ) -> str:
        """更新步骤状态"""
        if not self.current_plan:
            return "❌ No active plan to update."

        if not (0 <= step_index < len(self.current_plan.steps)):
            return f"❌ Invalid step index {step_index}. Plan has {len(self.current_plan.steps)} steps."

        step = self.current_plan.steps[step_index]
        old_status = step.status.value

        # 更新步骤状态
        try:
            new_status = StepStatus(status)
            step.status = new_status

            # 更新时间戳
            current_time = time.time()
            if new_status == StepStatus.ACTIVE and not step.started_at:
                step.started_at = current_time
            elif new_status in [StepStatus.COMPLETED, StepStatus.SKIPPED]:
                step.completed_at = current_time

            # 更新备注
            if notes:
                step.notes = notes

        except ValueError:
            return f"❌ Invalid status '{status}'. Valid statuses: active, completed, skipped"

        # 自动推进逻辑
        result_message = (
            f"✅ Step {step_index + 1} '{step.title}' status: {old_status} → {status}"
        )

        if (
            new_status in [StepStatus.COMPLETED, StepStatus.SKIPPED]
            and self._auto_advance
        ):
            # 尝试激活下一个待执行的步骤
            next_step_activated = self._auto_advance_to_next_step()
            if next_step_activated:
                result_message += (
                    f"\n🔄 Auto-advanced to next step: '{next_step_activated}'"
                )

        # 检查计划是否完成
        if self.current_plan.is_completed:
            self.current_plan.completed_at = current_time
            self.completed_plans.append(self.current_plan)
            self.current_plan = None
            result_message += "\n🎉 Plan completed and archived!"

        return result_message

    async def _modify_plan(self, action: str, **kwargs) -> str:
        """修改计划"""
        if not self.current_plan:
            return "❌ No active plan to modify."

        if action == "add_step":
            step_data = kwargs.get("step_data", {})
            if (
                not step_data
                or "title" not in step_data
                or "description" not in step_data
            ):
                return "❌ Missing step_data with title and description for add_step action."

            new_step = PlanStep(
                title=step_data["title"], description=step_data["description"]
            )
            self.current_plan.steps.append(new_step)
            return f"✅ Added new step: '{new_step.title}'"

        elif action == "remove_step":
            step_index = kwargs.get("step_index")
            if step_index is None or not (
                0 <= step_index < len(self.current_plan.steps)
            ):
                return f"❌ Invalid step_index for remove_step action."

            removed_step = self.current_plan.steps.pop(step_index)
            # 调整当前步骤索引
            if step_index <= self.current_plan.current_step_index:
                self.current_plan.current_step_index = max(
                    0, self.current_plan.current_step_index - 1
                )
            return f"✅ Removed step: '{removed_step.title}'"

        elif action == "update_step":
            step_index = kwargs.get("step_index")
            step_data = kwargs.get("step_data", {})
            if step_index is None or not (
                0 <= step_index < len(self.current_plan.steps)
            ):
                return f"❌ Invalid step_index for update_step action."

            step = self.current_plan.steps[step_index]
            if "title" in step_data:
                step.title = step_data["title"]
            if "description" in step_data:
                step.description = step_data["description"]
            return f"✅ Updated step {step_index + 1}: '{step.title}'"

        elif action == "reorder_steps":
            new_order = kwargs.get("new_order", [])
            if not new_order or len(new_order) != len(self.current_plan.steps):
                return f"❌ Invalid new_order for reorder_steps action. Must contain all step indices."

            try:
                reordered_steps = [self.current_plan.steps[i] for i in new_order]
                self.current_plan.steps = reordered_steps
                return "✅ Steps reordered successfully"
            except IndexError:
                return "❌ Invalid indices in new_order."

        else:
            return f"❌ Unknown action '{action}'. Valid actions: add_step, remove_step, update_step, reorder_steps"

    def _auto_advance_to_next_step(self) -> Optional[str]:
        """自动推进到下一个待执行步骤"""
        if not self.current_plan:
            return None

        # 查找下一个待执行的步骤
        for i, step in enumerate(self.current_plan.steps):
            if step.status == StepStatus.PENDING:
                step.status = StepStatus.ACTIVE
                step.started_at = time.time()
                self.current_plan.current_step_index = i
                return step.title

        return None

    async def on_turn_finished(self, agent_context):
        """Turn 完成后的钩子 - 用于自动管理计划状态"""
        if not self.current_plan:
            return

        # 检查是否有计划完成的迹象
        # 这里可以添加更智能的逻辑来检测步骤完成

        # 如果计划已完成，清理运行时上下文
        if self.current_plan.is_completed:
            plan_title = self.current_plan.title  # 保存标题，因为计划会被清理
            yield ThoughtChunk(text=f"[Plan] 计划 '{plan_title}' 已完成并归档")

    def get_plan_summary(self) -> Dict[str, Any]:
        """获取计划摘要信息"""
        if not self.current_plan:
            return {"has_active_plan": False}

        return {
            "has_active_plan": True,
            "plan_title": self.current_plan.title,
            "progress_percentage": self.current_plan.progress_percentage,
            "current_step_title": (
                self.current_plan.current_step.title
                if self.current_plan.current_step
                else ""
            ),
            "total_steps": len(self.current_plan.steps),
            "completed_steps": sum(
                1
                for step in self.current_plan.steps
                if step.status in [StepStatus.COMPLETED, StepStatus.SKIPPED]
            ),
            "is_completed": self.current_plan.is_completed,
        }
