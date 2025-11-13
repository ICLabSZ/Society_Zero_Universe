"""
SubContext Feature - 配置文件驱动的轻量级任务委托框架

这个模块实现了 SubContext 功能，允许主 Agent 将特定任务委托给
临时的、隔离的、由配置文件驱动的执行环境。

核心特性：
- 配置即专家：通过 YAML 文件定义专家能力
- 依赖声明：专家声明所需能力，运行时动态提供
- 上下文感知：Feature 可以感知 SubContext 环境
- 异步并行：支持同时执行多个任务并聚合结果
"""

import asyncio
import yaml
import uuid
import time
import logging
from pathlib import Path
from typing import Dict, List, Any, Optional, AsyncGenerator, Union
from dataclasses import dataclass

from my_act.base_feature import BaseFeature
from my_act.agent_context import (
    AgentContext,
    AgentSubContext,
    SubContextResult,
    SubContextStatus,
)
from my_act.types import Tool, ThoughtChunk


# 自定义异常用于子 Agent 通信
class TaskCompletedException(Exception):
    """当任务成功完成时抛出，用于传递结果并终止循环"""

    def __init__(self, result: Any, summary: str = ""):
        self.result = result
        self.summary = summary
        super().__init__(f"Task completed: {summary}")


class TaskSuspendedException(Exception):
    """当需要主 Agent 澄清时抛出，用于挂起任务"""

    def __init__(self, question: str, context: Dict[str, Any] = None):
        self.question = question
        self.context = context or {}
        super().__init__(f"Task suspended: {question}")


from my_act.tools import ToolRegistry


@dataclass
class AsyncTaskInfo:
    """异步任务信息"""

    task_id: str
    expert: str
    task: str
    features: List[str]
    created_at: float
    status: SubContextStatus
    result: Optional[SubContextResult] = None
    future: Optional[asyncio.Task] = None


class SubContextFeature(BaseFeature):
    """SubContext 集成 Feature

    提供任务委托和专家执行功能，支持：
    - 同步任务委托
    - 异步并行任务执行
    - 专家配置管理
    - 结果聚合和等待
    """

    def __init__(
        self, config_paths: List[str] = None, main_feature_manager=None, llm_client=None
    ):
        """初始化 SubContext Feature

        Args:
            config_paths: 专家配置文件路径列表
            main_feature_manager: 主 Agent 的 Feature 管理器
            llm_client: LLM 客户端（可选）
        """
        super().__init__("sub_context")
        self._config_paths = config_paths or ["subcontexts/"]
        self._main_feature_manager = main_feature_manager
        self._llm_client = llm_client
        self._experts: Dict[str, Dict[str, Any]] = {}
        self._logger = logging.getLogger(__name__)

        # 异步任务管理
        self._async_tasks: Dict[str, AsyncTaskInfo] = {}
        self._completed_tasks: Dict[str, AsyncTaskInfo] = {}

    async def _setup(self, context) -> None:
        """初始化 SubContext Feature"""
        # 加载专家配置
        await self._load_configs()

        # 注册工具
        self._register_tools()

        self._logger.info(
            f"SubContext Feature initialized with {len(self._experts)} experts"
        )

    async def _load_configs(self) -> None:
        """加载专家配置文件"""
        self._experts = {}

        for config_path in self._config_paths:
            path = Path(config_path)

            if path.is_file() and path.suffix in [".yaml", ".yml"]:
                # 单个文件
                await self._load_config_file(path)
            elif path.is_dir():
                # 目录，加载所有 yaml 文件
                for yaml_file in path.glob("*.yaml"):
                    await self._load_config_file(yaml_file)
                for yml_file in path.glob("*.yml"):
                    await self._load_config_file(yml_file)
            else:
                self._logger.warning(f"Config path not found: {config_path}")

    async def _load_config_file(self, file_path: Path) -> None:
        """加载单个配置文件"""
        try:
            with open(file_path, "r", encoding="utf-8") as f:
                configs = yaml.safe_load(f)

            if isinstance(configs, list):
                for config in configs:
                    if isinstance(config, dict) and "name" in config:
                        self._experts[config["name"]] = config
                        self._logger.debug(f"Loaded expert: {config['name']}")
            elif isinstance(configs, dict) and "name" in configs:
                self._experts[configs["name"]] = configs
                self._logger.debug(f"Loaded expert: {configs['name']}")

        except Exception as e:
            self._logger.error(f"Failed to load config file {file_path}: {e}")

    def _register_tools(self) -> None:
        """注册 SubContext 工具"""
        # 同步任务委托工具
        delegate_tool = Tool(
            name="delegate_task",
            description="将任务委托给专门的专家执行。专家会在隔离环境中使用指定的功能来完成任务。",
            params={
                "type": "object",
                "properties": {
                    "expert": {"type": "string", "description": "要使用的专家名称"},
                    "task": {"type": "string", "description": "要委托的具体任务描述"},
                    "features": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "为专家启用的功能列表（从主Agent继承）",
                        "default": [],
                    },
                },
                "required": ["expert", "task"],
            },
            func=self._delegate_task,
        )

        # 异步任务委托工具
        delegate_async_tool = Tool(
            name="delegate_task_async",
            description="异步委托任务给专家执行，立即返回任务ID。可以同时执行多个任务。",
            params={
                "type": "object",
                "properties": {
                    "expert": {"type": "string", "description": "要使用的专家名称"},
                    "task": {"type": "string", "description": "要委托的具体任务描述"},
                    "features": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "为专家启用的功能列表",
                        "default": [],
                    },
                },
                "required": ["expert", "task"],
            },
            func=self._delegate_task_async,
        )

        # 等待所有任务完成工具
        wait_all_tool = Tool(
            name="wait_all_tasks",
            description="等待当前所有异步任务完成，并返回聚合的结果。用于收集并行任务的所有结果。",
            params={
                "type": "object",
                "properties": {
                    "timeout": {
                        "type": "number",
                        "description": "等待超时时间（秒），默认600秒",
                        "default": 600,
                    }
                },
            },
            func=self._wait_all_tasks,
        )

        # 查询任务状态工具
        get_task_status_tool = Tool(
            name="get_task_status",
            description="查询特定异步任务的状态和结果。",
            params={
                "type": "object",
                "properties": {"task_id": {"type": "string", "description": "任务ID"}},
                "required": ["task_id"],
            },
            func=self._get_task_status,
        )

        # 清理已完成任务工具
        clear_completed_tool = Tool(
            name="clear_completed_tasks",
            description="手动清理已完成任务的历史记录，释放内存。",
            params={
                "type": "object",
                "properties": {},
            },
            func=self._clear_completed_tasks,
        )

        # 列出专家工具
        list_experts_tool = Tool(
            name="list_experts",
            description="列出所有可用的专家及其能力描述。",
            params={"type": "object", "properties": {}},
            func=self._list_experts,
        )

        # 注册所有工具
        self.tool_manager.register_tools(
            [
                delegate_tool,
                delegate_async_tool,
                wait_all_tool,
                get_task_status_tool,
                clear_completed_tool,
                list_experts_tool,
            ]
        )

    def get_instruction(self) -> str:
        """返回 SubContext Feature 的指令"""
        return """## SubContext 任务委托系统

你可以将复杂或专业的任务委托给专门的专家来执行。每个专家都在隔离的环境中运行，拥有专业的指令和精确的工具集。

### 可用工具：
- `delegate_task`: 同步委托任务，等待完成后返回结果
- `delegate_task_async`: 异步委托任务，立即返回任务ID，可并行执行多个任务
- `wait_all_tasks`: 等待所有异步任务完成并聚合结果
- `get_task_status`: 查询特定任务的状态
- `list_experts`: 查看所有可用专家

### 使用建议：
1. 对于需要专业知识的任务（如代码分析、研究报告），使用专家委托
2. 对于可以并行执行的独立任务，使用异步委托提高效率
3. 为专家选择合适的功能（features），避免不必要的能力
4. 使用 wait_all_tasks 来收集并行任务的所有结果"""

    def get_runtime_context(self) -> Dict[str, Any]:
        """返回运行时上下文"""
        if not self._experts:
            return {}

        expert_list = []
        for name, config in self._experts.items():
            desc = config.get("description", "")
            expert_list.append(f"- {name}: {desc}")

        # 获取可用的 Feature 列表
        available_features = []
        if self._main_feature_manager:
            for feature in self._main_feature_manager.get_active_features():
                available_features.append(feature.name)

        context = {
            "available_experts": f"可用专家 ({len(self._experts)} 个):\n"
            + "\n".join(expert_list),
            "available_features": f"可用功能模块 ({len(available_features)} 个): {', '.join(available_features)}\n注意：委托任务时，features 参数应该从这个列表中选择，不要使用不存在的功能名称。",
        }

        # 添加异步任务状态
        if self._async_tasks:
            running_tasks = [
                task_id
                for task_id, task in self._async_tasks.items()
                if task.status == SubContextStatus.RUNNING
            ]
            if running_tasks:
                context["running_async_tasks"] = (
                    f"正在运行的异步任务: {', '.join(running_tasks)}"
                )

        return context

    async def _delegate_task(
        self, expert: str, task: str, features: List[str] = None, **kwargs
    ) -> str:
        """同步任务委托"""
        if features is None:
            features = []

        try:
            result = await self._execute_in_isolation(expert, task, features)

            if result.status == SubContextStatus.COMPLETED:
                return f"✅ 任务完成\n\n{result.payload}"
            elif result.status == SubContextStatus.FAILED:
                return f"❌ 任务失败: {result.error_message}"
            elif result.status == SubContextStatus.TIMEOUT:
                return f"⏰ 任务超时: 执行时间超过限制"
            else:
                return f"⚠️ 任务状态异常: {result.status.value}"

        except Exception as e:
            self._logger.error(f"Task delegation failed: {e}")
            return f"❌ 委托失败: {str(e)}"

    async def _delegate_task_async(
        self, expert: str, task: str, features: List[str] = None, **kwargs
    ) -> str:
        """异步任务委托"""
        if features is None:
            features = []

        task_id = f"task_{uuid.uuid4().hex[:8]}"

        try:
            # 创建异步任务
            task_info = AsyncTaskInfo(
                task_id=task_id,
                expert=expert,
                task=task,
                features=features,
                created_at=time.time(),
                status=SubContextStatus.PENDING,
            )

            # 启动异步执行
            future = asyncio.create_task(
                self._execute_in_isolation(expert, task, features)
            )
            task_info.future = future
            task_info.status = SubContextStatus.RUNNING

            self._async_tasks[task_id] = task_info

            self._logger.info(f"Started async task {task_id} with expert {expert}")
            return f"🚀 异步任务已启动\n任务ID: {task_id}\n专家: {expert}\n任务: {task}"

        except Exception as e:
            self._logger.error(f"Async task creation failed: {e}")
            return f"❌ 异步任务创建失败: {str(e)}"

    async def _wait_all_tasks(self, timeout: float = 600, **kwargs) -> str:
        """等待所有异步任务完成并聚合结果"""
        if not self._async_tasks:
            return "ℹ️ 没有正在运行的异步任务"

        try:
            # 收集所有未完成的任务
            pending_futures = []
            task_id_map = {}

            for task_id, task_info in self._async_tasks.items():
                if task_info.future and not task_info.future.done():
                    pending_futures.append(task_info.future)
                    task_id_map[task_info.future] = task_id

            if not pending_futures:
                # 所有任务都已完成，直接返回结果
                return self._aggregate_completed_tasks()

            # 等待所有任务完成
            self._logger.info(
                f"Waiting for {len(pending_futures)} async tasks to complete"
            )

            done, pending = await asyncio.wait(
                pending_futures, timeout=timeout, return_when=asyncio.ALL_COMPLETED
            )

            # 处理完成的任务
            for future in done:
                task_id = task_id_map[future]
                task_info = self._async_tasks[task_id]

                try:
                    result = await future
                    task_info.result = result
                    task_info.status = result.status
                except Exception as e:
                    task_info.result = SubContextResult(
                        status=SubContextStatus.FAILED, error_message=str(e)
                    )
                    task_info.status = SubContextStatus.FAILED

                # 移动到已完成任务
                self._completed_tasks[task_id] = task_info
                del self._async_tasks[task_id]

            # 处理超时的任务
            for future in pending:
                task_id = task_id_map[future]
                task_info = self._async_tasks[task_id]
                future.cancel()

                task_info.result = SubContextResult(
                    status=SubContextStatus.TIMEOUT,
                    error_message="Task execution timeout",
                )
                task_info.status = SubContextStatus.TIMEOUT

                self._completed_tasks[task_id] = task_info
                del self._async_tasks[task_id]

            return self._aggregate_completed_tasks()

        except Exception as e:
            self._logger.error(f"Wait all tasks failed: {e}")
            return f"❌ 等待任务失败: {str(e)}"

    def _aggregate_completed_tasks(self) -> str:
        """聚合已完成任务的结果"""
        if not self._completed_tasks:
            return "ℹ️ 没有已完成的任务"

        results = []
        results.append(f"📊 任务执行汇总 (共 {len(self._completed_tasks)} 个任务)")
        results.append("=" * 50)

        success_count = 0
        failed_count = 0
        timeout_count = 0

        for task_id, task_info in self._completed_tasks.items():
            status_icon = {
                SubContextStatus.COMPLETED: "✅",
                SubContextStatus.FAILED: "❌",
                SubContextStatus.TIMEOUT: "⏰",
            }.get(task_info.status, "❓")

            results.append(f"\n{status_icon} 任务 {task_id}")
            results.append(f"   专家: {task_info.expert}")
            results.append(f"   任务: {task_info.task}")
            results.append(f"   状态: {task_info.status.value}")

            if task_info.result:
                if task_info.status == SubContextStatus.COMPLETED:
                    success_count += 1
                    results.append(f"   结果: {task_info.result.payload}")
                elif task_info.status == SubContextStatus.FAILED:
                    failed_count += 1
                    results.append(f"   错误: {task_info.result.error_message}")
                elif task_info.status == SubContextStatus.TIMEOUT:
                    timeout_count += 1
                    results.append(f"   超时: {task_info.result.error_message}")

        # 添加统计信息
        results.append(f"\n📈 执行统计:")
        results.append(f"   成功: {success_count}")
        results.append(f"   失败: {failed_count}")
        results.append(f"   超时: {timeout_count}")

        # 不再自动清理已完成的任务，保留历史记录
        # 用户可以通过 clear_completed_tasks 工具手动清理

        return "\n".join(results)

    async def _clear_completed_tasks(self, **kwargs) -> str:
        """手动清理已完成任务历史"""
        count = len(self._completed_tasks)
        self._completed_tasks.clear()
        return f"✅ 已清理 {count} 个已完成任务的历史记录"

    async def _get_task_status(self, task_id: str, **kwargs) -> str:
        """查询任务状态"""
        # 检查正在运行的任务
        if task_id in self._async_tasks:
            task_info = self._async_tasks[task_id]
            return f"📋 任务状态\n任务ID: {task_id}\n专家: {task_info.expert}\n状态: {task_info.status.value}\n创建时间: {time.ctime(task_info.created_at)}"

        # 检查已完成的任务
        if task_id in self._completed_tasks:
            task_info = self._completed_tasks[task_id]
            status_text = f"📋 任务状态\n任务ID: {task_id}\n专家: {task_info.expert}\n状态: {task_info.status.value}\n创建时间: {time.ctime(task_info.created_at)}"

            if task_info.result:
                if task_info.status == SubContextStatus.COMPLETED:
                    status_text += f"\n结果: {task_info.result.payload}"
                elif task_info.status == SubContextStatus.FAILED:
                    status_text += f"\n错误: {task_info.result.error_message}"
                elif task_info.status == SubContextStatus.TIMEOUT:
                    status_text += f"\n超时: {task_info.result.error_message}"

            return status_text

        return f"❌ 任务 {task_id} 不存在"

    async def _list_experts(self, **kwargs) -> str:
        """列出所有可用专家"""
        if not self._experts:
            return "ℹ️ 没有可用的专家"

        results = []
        results.append(f"👥 可用专家列表 (共 {len(self._experts)} 个)")
        results.append("=" * 50)

        for name, config in self._experts.items():
            results.append(f"\n🎯 {name}")
            results.append(f"   描述: {config.get('description', '无描述')}")

            capabilities = config.get("capabilities", {})
            if capabilities:
                required = capabilities.get("required_features", [])
                optional = capabilities.get("optional_features", [])
                excluded = capabilities.get("excluded_features", [])

                if required:
                    results.append(f"   必需功能: {', '.join(required)}")
                if optional:
                    results.append(f"   可选功能: {', '.join(optional)}")
                if excluded:
                    results.append(f"   排除功能: {', '.join(excluded)}")

            constraints = config.get("constraints", {})
            if constraints:
                max_turns = constraints.get("max_turns", 10)
                timeout = constraints.get("timeout", 300)
                results.append(f"   限制: 最大{max_turns}轮, 超时{timeout}秒")

        return "\n".join(results)

    async def _execute_in_isolation(
        self, expert: str, task: str, features: List[str]
    ) -> SubContextResult:
        """在隔离环境中执行任务 - 使用子 Agent 方案"""
        start_time = time.time()

        try:
            # 1. 验证专家配置
            if expert not in self._experts:
                return SubContextResult(
                    status=SubContextStatus.FAILED,
                    error_message=f"Expert '{expert}' not found",
                    execution_time=time.time() - start_time,
                )

            expert_config = self._experts[expert]

            # 2. 验证和过滤 Feature
            validated_features = self._validate_and_filter_features(
                expert_config, features
            )

            # 3. 构建子 Agent 的 Feature 集合
            sub_agent_features = []
            if self._main_feature_manager:
                for feature_name in validated_features:
                    feature = self._main_feature_manager.get_feature(feature_name)
                    if feature and feature.is_initialized():
                        sub_agent_features.append(feature)

            # 4. 添加子 Agent 专用工具（用于与主 Agent 通信）
            sub_agent_features.append(
                self._create_sub_agent_communication_feature(expert_config, task)
            )

            # 5. 创建子 Agent
            from my_act.agent import Agent

            constraints = expert_config.get("constraints", {})
            sub_agent = Agent(
                llm_client=self._llm_client,
                features=sub_agent_features,
                role=expert_config.get("role", "专业助手"),
            )

            # 6. 初始化子 Agent
            await sub_agent.initialize()

            # 7. 启动子 Agent 会话并执行任务
            session = await sub_agent.start_session()

            # 8. 设置超时和轮次限制
            max_turns = constraints.get("max_turns", 10)
            timeout = constraints.get("timeout", 300.0)

            result = await asyncio.wait_for(
                self._execute_sub_agent_task(session, task, max_turns), timeout=timeout
            )

            execution_time = time.time() - start_time
            return SubContextResult(
                status=SubContextStatus.COMPLETED,
                payload=result,
                execution_time=execution_time,
                turn_count=len(session._turns.copy()),
            )

        except asyncio.TimeoutError:
            return SubContextResult(
                status=SubContextStatus.TIMEOUT,
                error_message="Task execution timeout",
                execution_time=time.time() - start_time,
            )
        except Exception as e:
            self._logger.error(f"Isolated execution failed: {e}")
            return SubContextResult(
                status=SubContextStatus.FAILED,
                error_message=str(e),
                execution_time=time.time() - start_time,
            )

    def _validate_and_filter_features(
        self, expert_config: Dict[str, Any], requested_features: List[str]
    ) -> List[str]:
        """验证和过滤 Feature 列表

        简化的配置语义：
        - required_features: 任务执行的硬性依赖，必须满足
        - excluded_features: 无论主 Agent 是否请求，都明令禁止使用的 Feature
        """
        capabilities = expert_config.get("capabilities", {})
        required_features = capabilities.get("required_features", [])
        excluded_features = capabilities.get("excluded_features", [])

        # 1. 开始于必需功能
        final_features = list(required_features)

        # 2. 添加请求的功能（排除被禁止的）
        for feature in requested_features:
            if feature not in excluded_features and feature not in final_features:
                final_features.append(feature)

        # 3. 验证必需的 Feature 是否可用
        if self._main_feature_manager:
            available_features = []
            for feature_name in final_features:
                feature = self._main_feature_manager.get_feature(feature_name)
                if feature and feature.is_initialized():
                    available_features.append(feature_name)
                else:
                    self._logger.warning(
                        f"Feature '{feature_name}' not available for expert '{expert_config.get('name', 'unknown')}'"
                    )

            final_features = available_features

        return final_features

    def _create_sub_agent_communication_feature(
        self, expert_config: Dict[str, Any], task: str
    ):
        """创建子 Agent 通信 Feature"""
        from my_act.base_feature import BaseFeature
        from my_act.types import Tool

        class SubAgentCommunicationFeature(BaseFeature):
            def __init__(self, parent_feature, expert_config, task):
                super().__init__("sub_agent_communication")
                self.parent_feature = parent_feature
                self.expert_config = expert_config
                self.task = task

            async def _setup(self):
                # 任务完成工具
                complete_task_tool = Tool(
                    name="complete_task",
                    description="标记当前任务已完成，并提供最终结果",
                    params={
                        "type": "object",
                        "properties": {
                            "result": {
                                "type": "string",
                                "description": "任务的最终结果或答案",
                            },
                            "summary": {
                                "type": "string",
                                "description": "任务执行的简要总结（可选）",
                                "default": "",
                            },
                        },
                        "required": ["result"],
                    },
                    func=self._complete_task,
                )

                # 请求主 Agent 信息工具
                request_info_tool = Tool(
                    name="request_main_agent_info",
                    description="向主 Agent 请求额外信息或澄清",
                    params={
                        "type": "object",
                        "properties": {
                            "question": {
                                "type": "string",
                                "description": "要向主 Agent 询问的问题",
                            }
                        },
                        "required": ["question"],
                    },
                    func=self._request_info,
                )

                self.tool_manager.register_tools(
                    [complete_task_tool, request_info_tool]
                )

            async def _complete_task(self, result: str, summary: str = "", **kwargs):
                """标记任务完成 - 使用异常机制"""
                raise TaskCompletedException(result, summary)

            async def _request_info(self, question: str, **kwargs):
                """请求主 Agent 信息 - 使用异常机制挂起任务"""
                raise TaskSuspendedException(question)

            def get_instruction(self) -> str:
                """返回专家指令作为系统提示词的一部分"""
                instruction = self.expert_config.get("instruction", "")
                role = self.expert_config.get("role", "")
                constraints = self.expert_config.get("constraints", {})

                return f"""## 专家身份
你是 {role}

## 专家指令
{instruction}

## 当前任务
{self.task}

## 重要提醒
1. 你是一个专门的子 Agent，专注于完成指定的任务
2. 最大执行轮次：{constraints.get('max_turns', 10)}
3. 当任务完成时，请使用 complete_task 工具标记完成并提供结果
4. 如果需要主 Agent 的额外信息，可以使用 request_main_agent_info 工具
5. 保持专业和高效，专注于任务目标

请开始执行任务。"""

        return SubAgentCommunicationFeature(self, expert_config, task)

    def _build_sub_agent_system_prompt(
        self, expert_config: Dict[str, Any], task: str
    ) -> str:
        """构建子 Agent 的系统提示词"""
        instruction = expert_config.get("instruction", "")
        role = expert_config.get("role", "")
        constraints = expert_config.get("constraints", {})

        system_prompt = f"""你是 {role}

专家指令：
{instruction}

当前任务：
{task}

重要提醒：
1. 你是一个专门的子 Agent，专注于完成指定的任务
2. 最大执行轮次：{constraints.get('max_turns', 10)}
3. 当任务完成时，请使用 complete_task 工具标记完成并提供结果
4. 如果需要主 Agent 的额外信息，可以使用 request_main_agent_info 工具
5. 保持专业和高效，专注于任务目标

请开始执行任务。"""

        return system_prompt

    async def _execute_sub_agent_task(self, session, task: str, max_turns: int) -> str:
        """执行子 Agent 任务，支持异常通信机制"""
        from my_act.types import StructuredFinalAnswerChunk, StructuredObservationChunk

        final_answer_parts = []
        turn_count = 0

        try:
            # 发送任务给子 Agent
            async for chunk in session.stream_chat(task):
                # 只收集 FinalAnswerChunk 的内容
                if isinstance(chunk, StructuredFinalAnswerChunk):
                    final_answer_parts.append(chunk.text)

                # 检查工具执行结果中是否有任务完成标记（向后兼容）
                elif isinstance(chunk, StructuredObservationChunk):
                    if "TASK_COMPLETED:" in str(chunk.result):
                        # 提取完成标记后的结果
                        completed_marker = "TASK_COMPLETED:"
                        result_text = str(chunk.result)
                        if completed_marker in result_text:
                            final_result = result_text.split(completed_marker, 1)[
                                1
                            ].strip()
                            return final_result
                    # 如果没有 TASK_COMPLETED 标记，但是观察结果很短且看起来像最终答案，也可以返回
                    elif len(str(chunk.result)) < 500 and (
                        "任务完成" in str(chunk.result)
                        or "分析完成" in str(chunk.result)
                    ):
                        return str(chunk.result)

                # 检查轮次限制
                turn_count = len(session.get_turns_history())
                if turn_count >= max_turns:
                    break

        except TaskCompletedException as e:
            # 任务成功完成
            return e.result
        except TaskSuspendedException as e:
            # 任务需要挂起（暂时返回问题，未来可以实现真正的挂起机制）
            return f"任务已挂起，需要澄清：{e.question}"

        # 返回收集到的最终答案
        if final_answer_parts:
            return "".join(final_answer_parts)

        # 如果没有最终答案，返回提示信息
        return "子 Agent 执行完成，但未生成明确的最终答案。"

    # ==================== 旧的 ReAct 实现（已被子 Agent 方案替代） ====================
    # 以下方法保留用于向后兼容，但推荐使用上面的子 Agent 方案

    async def _run_isolated_react_loop(
        self, isolated_context: AgentContext, expert_config: Dict[str, Any]
    ) -> str:
        """运行隔离的 ReAct 循环"""
        if not self._llm_client:
            raise ValueError("LLM client is required for isolated execution")

        # 构建专家的系统提示词
        system_prompt = self._build_expert_system_prompt(
            isolated_context, expert_config
        )

        # 获取可用工具
        available_tools = []
        if isolated_context.tool_registry:
            available_tools = isolated_context.tool_registry.get_all_tools()

        max_turns = isolated_context.sub_context.max_turns
        timeout = isolated_context.sub_context.timeout

        # 执行带超时的 ReAct 循环
        try:
            result = await asyncio.wait_for(
                self._execute_react_turns(
                    isolated_context, system_prompt, available_tools, max_turns
                ),
                timeout=timeout,
            )
            return result
        except asyncio.TimeoutError:
            raise asyncio.TimeoutError(f"Task execution exceeded {timeout} seconds")

    def _build_expert_system_prompt(
        self, isolated_context: AgentContext, expert_config: Dict[str, Any]
    ) -> str:
        """构建专家的系统提示词"""
        instruction = expert_config.get("instruction", "")
        role = expert_config.get("role", "")

        # 获取工具信息
        tool_descriptions = []
        if isolated_context.tool_registry:
            tools = isolated_context.tool_registry.get_all_tools()
            for tool in tools:
                tool_descriptions.append(f"- {tool.name}: {tool.description}")

        tools_text = "\n".join(tool_descriptions) if tool_descriptions else "无可用工具"

        # 构建系统提示词
        system_prompt = f"""你是 {role}

任务指令：
{instruction}

当前任务：
{isolated_context.sub_context.task}

可用工具：
{tools_text}

重要提醒：
1. 你在一个隔离的执行环境中运行
2. 专注于完成指定的任务，不要偏离主题
3. 最大执行轮次：{isolated_context.sub_context.max_turns}
4. 当任务完成时，请明确说明"任务完成"并提供最终答案
5. 如果遇到无法解决的问题，请说明原因并提供已完成的部分

请开始执行任务。"""

        return system_prompt

    async def _execute_react_turns(
        self,
        isolated_context: AgentContext,
        system_prompt: str,
        available_tools: List,
        max_turns: int,
    ) -> str:
        """执行 ReAct 循环的核心逻辑 - 使用文本解析而不是 function calling"""
        from my_act.parser import StreamingParser
        from my_act.types import StructuredActionChunk, StructuredErrorChunk

        # 构建初始消息
        messages = [{"role": "system", "content": system_prompt}]

        # 添加用户的初始任务
        messages.append({"role": "user", "content": isolated_context.sub_context.task})

        for turn in range(max_turns):
            isolated_context.turn_count = turn + 1

            try:
                # 调用 LLM（不传递 tools 参数）
                response = await self._llm_client.chat(messages)

                # 添加助手响应到消息历史
                messages.append({"role": "assistant", "content": response})

                # 使用解析器解析响应中的工具调用
                parser = StreamingParser(isolated_context.tool_registry)
                action_found = False

                async for chunk in parser.process_chunk(response):
                    if isinstance(chunk, StructuredActionChunk):
                        action_found = True
                        # 执行工具调用
                        tool_result = await self._execute_tool_call_from_chunk(
                            isolated_context, chunk
                        )

                        # 添加工具结果到消息历史
                        messages.append(
                            {"role": "user", "content": f"[Tool Result]: {tool_result}"}
                        )
                        break
                    elif isinstance(chunk, StructuredErrorChunk):
                        # 工具调用解析错误
                        messages.append(
                            {"role": "user", "content": f"[Error]: {chunk.content}"}
                        )
                        break

                # 如果没有工具调用，检查是否表示任务完成
                if not action_found:
                    if self._is_task_completed(response):
                        return response

            except Exception as e:
                self._logger.error(f"Error in ReAct turn {turn + 1}: {e}")
                return f"执行过程中出现错误: {str(e)}"

        # 达到最大轮次
        return "达到最大执行轮次，任务可能未完全完成。"

    async def _execute_tool_call_from_chunk(
        self, isolated_context: AgentContext, action_chunk
    ) -> str:
        """从 ActionChunk 执行工具调用"""
        try:
            if isolated_context.tool_registry:
                tool = isolated_context.tool_registry.get_tool(action_chunk.tool_name)
                if tool:
                    # 执行工具
                    if asyncio.iscoroutinefunction(tool.func):
                        result = await tool.func(**action_chunk.params)
                    else:
                        result = tool.func(**action_chunk.params)
                    return str(result)
                else:
                    return f"工具 '{action_chunk.tool_name}' 不存在"
            else:
                return "没有可用的工具注册表"
        except Exception as e:
            return f"工具执行错误: {str(e)}"

    async def _execute_tool_call(
        self, isolated_context: AgentContext, tool_call
    ) -> str:
        """执行工具调用"""
        try:
            if isolated_context.tool_registry:
                tool = isolated_context.tool_registry.get_tool(tool_call.function.name)
                if tool:
                    import json

                    args = json.loads(tool_call.function.arguments)
                    result = await tool.func(**args)
                    return str(result)
                else:
                    return f"工具 '{tool_call.function.name}' 不存在"
            else:
                return "没有可用的工具注册表"
        except Exception as e:
            return f"工具执行错误: {str(e)}"

    def _is_task_completed(self, response: str) -> bool:
        """检查响应是否表示任务完成"""
        completion_indicators = [
            "任务完成",
            "task completed",
            "完成了",
            "已完成",
            "finished",
            "done",
            "结束",
            "final answer",
        ]

        response_lower = response.lower()
        return any(indicator in response_lower for indicator in completion_indicators)
