"""
Agent核心类定义

实现了统一状态架构下的Agent类层次结构，包括：
- Agent基类：支持代理机制的智能Agent容器
- 集成了代理状态访问、依赖注入和事务管理

v3.0 新增功能：
- get_llm_visible_state: 获取 LLM 推理时可见的状态字段
- 支持基于 schema 的权限控制
"""

from typing import Dict, Any, List, Optional, Union, TYPE_CHECKING, Callable, Awaitable
import logging
import copy

# Import proxy system for state management
from ..state_proxy import DictProxy, AccessContext
from ..async_utils import invoke_maybe_async
from ..logging import AgentEvent, LogField, summarize_text

if TYPE_CHECKING:
    from .memory import Memory
    from .agent_loop import ActionSet, execute_action_loop
    from ..core_data import World

logger = logging.getLogger(__name__)


class Agent:
    """
    Agent基类：支持代理机制的智能Agent容器

    新的统一架构下，Agent不再直接持有状态数据，而是通过World获取
    代理对象来访问状态。这样做的好处：
    1. 所有状态修改都被自动记录
    2. 支持事务机制和回滚
    3. 实现完整的状态变更追踪

    Agent提供的接口：
    - state: 返回状态代理对象（DictProxy）
    - properties: 返回属性代理对象（DictProxy）
    - reminders: 返回提醒列表（暂时不代理）
    - memory: 返回记忆系统对象
    """

    def __init__(self, agent_id: str, world: 'World'):
        """
        初始化Agent

        Args:
            agent_id: Agent的唯一标识符
            world: World对象引用，用于获取真实数据和创建代理
        """
        self._id = agent_id
        self._world = world

        # 验证agent数据存在
        if agent_id not in world.agents_data:
            raise KeyError(f"Agent '{agent_id}' not found in world data")

        logger.debug(f"Created Agent proxy for '{agent_id}'")

    @property
    def id(self) -> str:
        """Agent ID（只读）"""
        return self._id

    @property
    def type(self) -> str:
        """Agent的社会类型"""
        return self._world.agents_data[self._id]["type"]

    @property
    def archetype(self) -> str:
        """Agent的执行架构类型"""
        return self._world.agents_data[self._id]["archetype"]

    @property
    def state(self) -> DictProxy:
        """
        获取Agent状态的代理对象

        Returns:
            DictProxy对象，所有修改都会被自动记录
        """
        return self._world.create_agent_state_proxy(self._id, "state")

    @property
    def properties(self) -> DictProxy:
        """
        获取Agent属性的代理对象

        Returns:
            DictProxy对象，所有修改都会被自动记录
        """
        return self._world.create_agent_state_proxy(self._id, "properties")

    @property
    def reminders(self) -> List[str]:
        """
        获取Agent提醒列表

        注意：目前返回原始列表，未来可能需要代理化
        """
        return self._world.agents_data[self._id]["reminders"]

    def add_reminder(self, reminder: str):
        """添加提醒"""
        self._world.agents_data[self._id]["reminders"].append(reminder)

    def clear_reminders(self):
        """清空提醒"""
        self._world.agents_data[self._id]["reminders"].clear()

    def get_raw_data(self) -> Dict[str, Any]:
        """
        获取原始数据（仅用于调试和特殊情况）

        Returns:
            Agent的原始数据字典
        """
        return self._world.agents_data[self._id]

    # =========================================================================
    # v3.0: 新增方法 - 权限控制和可见性过滤
    # =========================================================================

    def get_state_for_context(self, caller_type: str, caller_id: str) -> DictProxy:
        """
        为特定执行上下文提供受限的 state 访问

        这个方法由 World 或 SimEngine 在执行 behavior/action 时调用，
        创建一个带权限控制的 DictProxy。

        Args:
            caller_type: 调用者类型 ('agent_behavior', 'agent_action', 'env_rule', etc.)
            caller_id: 调用者标识符（behavior/action/rule 的名称）

        Returns:
            带权限控制的 DictProxy
        """
        # 获取合并后的 state schema
        merged_schema = self._world.get_merged_agent_state_schema(self.type)

        # 创建访问上下文
        access_context = AccessContext(
            caller_type=caller_type,
            caller_id=caller_id,
            state_schema=merged_schema
        )

        # 创建带权限控制的 DictProxy
        return DictProxy(
            target_dict=self._world.agents_data[self._id]["state"],
            event_recorder=self._world._create_event_recorder(),
            context_provider=self._world._create_context_provider(),
            path=("agents", self._id, "state"),
            access_context=access_context
        )

    def get_llm_visible_state(self) -> Dict[str, Any]:
        """
        获取 LLM 推理时可见的状态字段

        根据 state schema 中的 agent_visible 字段过滤状态，
        只返回那些 agent_visible=True 的字段。

        这个方法用于构建 LLM 的提示词。

        Returns:
            过滤后的状态字典（只包含可见字段）
        """
        # 获取合并后的 state schema
        merged_schema = self._world.get_merged_agent_state_schema(self.type)

        # 过滤出 agent_visible=True 的字段
        visible_state = {}
        properties = merged_schema.get('properties', {})
        current_state = self._world.agents_data[self._id].get("state", {})

        for field_name, field_schema in properties.items():
            # 默认可见（向后兼容）
            is_visible = field_schema.get('agent_visible', True)

            if is_visible and field_name in current_state:
                visible_state[field_name] = current_state[field_name]

        return visible_state

    def get_state_schema_info(self) -> Dict[str, Any]:
        """
        获取当前 Agent 的 state schema 信息（用于调试和文档生成）

        Returns:
            包含 schema 信息的字典，包括每个字段的访问控制元数据
        """
        merged_schema = self._world.get_merged_agent_state_schema(self.type)

        # 格式化为更友好的结构
        fields_info = {}
        properties = merged_schema.get('properties', {})

        for field_name, field_schema in properties.items():
            fields_info[field_name] = {
                "type": field_schema.get("type", "unknown"),
                "description": field_schema.get("description", ""),
                "agent_visible": field_schema.get("agent_visible", True),
                "agent_editable": field_schema.get("agent_editable", True),
                "env_managed": field_schema.get("env_managed", False),
                "current_value": self._world.agents_data[self._id].get("state", {}).get(field_name)
            }

        return {
            "agent_type": self.type,
            "fields": fields_info,
            "total_fields": len(fields_info),
            "visible_fields": sum(1 for f in fields_info.values() if f["agent_visible"]),
            "editable_fields": sum(1 for f in fields_info.values() if f["agent_editable"]),
            "env_managed_fields": sum(1 for f in fields_info.values() if f["env_managed"])
        }

    async def call_behavior(self, behavior_name: str, **kwargs) -> Any:
        """在当前 Agent 的上下文中，调用一个注册在案的 behavior。

        这为实现 Agent 行为的连锁反应提供了基础。
        注意：为避免无限递归，需在 SimEngine 或调用层设计熔断机制。

        Args:
            behavior_name: 要调用的 behavior 名称
            **kwargs: 传递给 behavior 的额外参数

        Returns:
            behavior 执行的返回值

        Raises:
            ValueError: 如果 behavior 未找到
            RuntimeError: 如果 logic provider 未初始化
        """
        # 1. 通过 self._world 获取 LogicProvider (FunctionRegistry)
        logic_provider = self._world.get_logic_provider()

        # 2. 查找 behavior 函数
        if behavior_name not in logic_provider.behaviors:
            raise ValueError(f"Behavior '{behavior_name}' not found in registry")

        behavior_info = logic_provider.behaviors[behavior_name]
        behavior_func = behavior_info['function']

        # 3. 准备参数并调用
        # 核心：将 self (Agent 实例) 和当前 env 作为约定参数传入
        current_env = self._world.get_environment()

        logger.debug(f"Agent {self.id} calling behavior '{behavior_name}' with kwargs: {list(kwargs.keys())}")

        return await invoke_maybe_async(behavior_func, self, current_env, **kwargs)

    async def call_action(self, action_name: str, **kwargs) -> Any:
        """在当前 Agent 的上下文中，调用一个注册在案的 action。

        Args:
            action_name: 要调用的 action 名称
            **kwargs: 传递给 action 的额外参数

        Returns:
            action 执行的返回值

        Raises:
            ValueError: 如果 action 未找到
            RuntimeError: 如果 logic provider 未初始化
        """
        # 1. 通过 self._world 获取 LogicProvider (FunctionRegistry)
        logic_provider = self._world.get_logic_provider()

        # 2. 查找 action 函数
        # 注意: actions 可能在 agent_actions 或 env_actions 中
        action_func = None
        action_info = None

        if action_name in logic_provider.agent_actions:
            action_info = logic_provider.agent_actions[action_name]
            action_func = action_info['function']
        elif hasattr(logic_provider, 'env_actions') and action_name in logic_provider.env_actions:
            action_info = logic_provider.env_actions[action_name]
            action_func = action_info['function']

        if not action_func:
            raise ValueError(f"Action '{action_name}' not found in registry")

        # 3. 准备参数并调用
        # 核心：将 self (Agent 实例) 和当前 env 作为约定参数传入
        current_env = self._world.get_environment()

        logger.debug(f"Agent {self.id} calling action '{action_name}' with kwargs: {list(kwargs.keys())}")

        return await invoke_maybe_async(action_func, self, current_env, **kwargs)

    def __repr__(self) -> str:
        return f"Agent(id='{self.id}', type='{self.type}', archetype='{self.archetype}')"

    def __str__(self) -> str:
        return f"Agent({self.id})"


class LLMAgent(Agent):
    """
    基于LLM的智能Agent，具有完整认知架构

    扩展基础Agent以支持：
    - 记忆系统
    - 指令执行
    - 动作循环
    - 认知架构集成
    """

    def __init__(self, agent_id: str, world: 'World'):
        """
        初始化LLMAgent

        Args:
            agent_id: Agent的唯一标识符
            world: World对象引用
        """
        super().__init__(agent_id, world)

        # 验证这是一个LLM agent
        if self.archetype != "llm":
            logger.warning(f"Creating LLMAgent for non-LLM archetype: {self.archetype}")

        # 认知组件（延迟初始化）
        self._memory: Optional['Memory'] = None
        self._persona: Optional[Dict[str, Any]] = None
        self._llm_call: Optional[Callable] = None
        self._actionset: Optional['ActionSet'] = None
        self._default_reasoning_stages: Optional[List[Dict[str, Any]]] = None

        logger.debug(f"Created LLMAgent for '{agent_id}'")

    @property
    def memory(self) -> 'Memory':
        """
        获取记忆系统（延迟初始化）

        Returns:
            Memory对象
        """
        if self._memory is None:
            # 通过World获取或创建Memory
            # 这里需要依赖注入机制
            raise NotImplementedError("Memory system integration pending")

        return self._memory

    def initialize_cognitive_system(self,
                                  persona: str,
                                  memory: 'Memory',
                                  llm_call: Callable,
                                  actionset: Optional['ActionSet'] = None,
                                  reasoning_stages: Optional[List[Dict[str, Any]]] = None):
        """
        初始化认知系统

        Args:
            persona: Agent的人格设定字符串
            memory: 记忆系统对象
            llm_call: LLM调用函数
            actionset: 动作集合（可选）
            reasoning_stages: 默认推理阶段配置（可选）
        """
        self._persona = persona  # self._persona 现在是一个字符串
        self._memory = memory
        self._llm_call = llm_call
        self._actionset = actionset
        self._default_reasoning_stages = reasoning_stages

        logger.debug(f"Initialized cognitive system for Agent '{self.id}'")

    def _enhance_output_schema(self, original_schema: Dict[str, Any]) -> Dict[str, Any]:
        """
        增强 output_schema，自动添加 required 字段

        Args:
            original_schema: 原始的 output_schema

        Returns:
            增强后的 schema，自动添加了 required 字段（仅顶层）
        """
        enhanced_schema = copy.deepcopy(original_schema)

        # 自动添加 required 字段（仅顶层）
        if "properties" in enhanced_schema and "required" not in enhanced_schema:
            properties = enhanced_schema["properties"]
            if isinstance(properties, dict) and properties:
                enhanced_schema["required"] = list(properties.keys())

        return enhanced_schema

    async def _call_with_strict_retry(self, effective_llm_call: Callable, request: Dict[str, Any]) -> Dict[str, Any]:
        """
        尝试 strict 模式，失败时简单重试

        Args:
            effective_llm_call: LLM 调用函数
            request: LLM 请求参数

        Returns:
            LLM 响应结果
        """
        # 第一次尝试：启用 strict
        try:
            enhanced_request = copy.deepcopy(request)
            # 为 finish_instruction 工具添加 strict: true
            for tool in enhanced_request.get("tools", []):
                if tool.get("function", {}).get("name") == "finish_instruction":
                    tool["function"]["parameters"]["strict"] = True
                    break

            return await effective_llm_call(enhanced_request)
        except Exception as e:
            # 简单重试：不使用 strict
            logger.info(f"Strict mode failed, retrying without strict: {e}")
            return await effective_llm_call(request)

    async def instruct(self,
                      instruction: str,
                      context: Optional[Dict[str, Any]] = None,
                      current_step: Optional[int] = None,
                      action_tags: Optional[List[str]] = None,
                      retrieve_memory: bool = True,
                      save_memory: bool = True,
                      output_schema: Optional[Dict[str, Any]] = None,
                      reasoning_stages: Optional[List[Dict[str, Any]]] = None,
                      llm_call_override: Optional[Callable[[Dict[str, Any]], Awaitable[Dict[str, Any]]]] = None) -> Dict[str, Any]:
        """
        完整的指令执行方法 - LLMAgent的"大脑中枢"

        实现完整的认知流程：
        1. 处理提醒
        2. 召回记忆
        3. 组装提示词
        4. 筛选ActionSet
        5. 调用推理引擎
        6. 处理结果并写入记忆

        Args:
            instruction: 指令文本
            context: 上下文信息（包含fov_results等）
            current_step: 当前步骤
            action_tags: 用于筛选可用动作的标签
            retrieve_memory: 是否读取/检索记忆
            save_memory: 是否写入/存储记忆
            output_schema: 强制结构化输出的schema
            reasoning_stages: 覆盖默认的推理阶段配置

        Returns:
            指令执行结果
        """
        effective_llm_call = llm_call_override or self._llm_call
        if not effective_llm_call:
            raise RuntimeError(f"LLM call function not initialized for Agent '{self.id}'")

        context = context or {}
        current_step = current_step or 0

        # 1. 处理提醒 - 检查并清空提醒列表
        reminders_text = ""
        if self.reminders:
            reminders_text = "\\n".join([f"- {reminder}" for reminder in self.reminders])
            self.clear_reminders()
            logger.debug(f"Agent {self.id} processed {len(self.reminders)} reminders")

        # 2. 调用记忆系统（检索）
        memory_text = ""
        memory_results: List[str] = []
        if retrieve_memory and self._memory:
            try:
                memory_results = await self._memory.retrieve(
                    query=instruction,
                    top_k=10,
                    current_step=current_step
                ) or []
                if memory_results:
                    memory_text = "\\n".join([f"- {mem}" for mem in memory_results])
                    # 记忆系统监控
                    print(f"🧠 Agent {self.id} Memory Retrieval:")
                    print(f"   Query: {instruction[:50]}...")
                    print(f"   Retrieved {len(memory_results)} memories")
                    for i, mem in enumerate(memory_results[:3], 1):  # 显示前3条
                        print(f"   {i}. {mem[:80]}...")
                    logger.debug(f"Agent {self.id} retrieved {len(memory_results)} memories")

                summary = summarize_text(memory_text)
                self._log(
                    "INFO",
                    AgentEvent.MEMORY_READ,
                    **{
                        LogField.STEP.value: current_step,
                        LogField.MEMORY_QUERY.value: instruction,
                        LogField.MEMORY_RESULTS_COUNT.value: len(memory_results),
                        LogField.MEMORY_RESULT_PREVIEW.value: summary["preview"],
                    },
                )
                if summary["truncated"]:
                    self._log(
                        "DEBUG",
                        AgentEvent.MEMORY_READ,
                        **{
                            LogField.STEP.value: current_step,
                            LogField.MEMORY_QUERY.value: instruction,
                            LogField.MEMORY_RESULT_FULL.value: summary["full"],
                        },
                    )
            except Exception as e:
                logger.warning(f"Memory retrieval failed for agent {self.id}: {e}")
                self._log(
                    "WARNING",
                    AgentEvent.MEMORY_READ,
                    **{
                        LogField.STEP.value: current_step,
                        LogField.MEMORY_QUERY.value: instruction,
                        LogField.ERROR.value: str(e),
                    },
                )

        # 3. 组装提示词
        # System Prompt: 基于persona和state
        system_prompt = self._build_system_prompt()

        # User Prompt: 按照"提醒 -> 记忆 -> FoV 结果 -> 核心任务"的顺序
        user_prompt_parts = []

        if reminders_text:
            user_prompt_parts.append(f"## 提醒\\n{reminders_text}")

        if memory_text:
            user_prompt_parts.append(f"## 相关记忆\\n{memory_text}")

        if context.get("fov_results"):
            fov_text = self._format_fov_results(context["fov_results"])
            user_prompt_parts.append(f"## 视野信息\\n{fov_text}")

        user_prompt_parts.append(f"## 任务\\n{instruction}")

        user_prompt = "\\n\\n".join(user_prompt_parts)

        # 4. 筛选ActionSet
        available_actionset = None
        if self._actionset and action_tags:
            # 注释掉详细的调试信息
            # print(f"--- [DEBUG] Filtering ActionSet. Full list: {list(self._actionset.actions.keys())}")
            # print(f"Filtering with tags: {action_tags}")
            # for action_name, action_info in self._actionset.actions.items():
            #     print(f"  Action '{action_name}': tags={action_info.get('tags', [])}")

            available_actionset = self._actionset.filter_by_tags(action_tags=action_tags)

            # 注释掉筛选后的调试信息
            # print(f"After filtering: {list(available_actionset.actions.keys()) if available_actionset else 'None'}")

            logger.debug(f"Agent {self.id} filtered actions: {len(available_actionset.actions)} available")
        elif self._actionset:
            available_actionset = self._actionset
            # print(f"--- [DEBUG] No action_tags provided, using full ActionSet: {list(available_actionset.actions.keys())}")

        # 注释掉详细的调试信息
        # print(f"--- [DEBUG] Agent {self.id} ---")
        # if available_actionset:
        #     print(f"ActionSet passed to loop: {list(available_actionset.actions.keys())}")
        #     print(f"OpenAI Schema: {available_actionset.get_openai_actions_schema()}")
        # else:
        #     print("ActionSet is None!")

        # 5. 调用推理引擎 (execute_action_loop)
        try:
            from .agent_loop import execute_action_loop, ActionSet, DEFAULT_REASONING_STAGES

            # 决定使用哪个推理阶段配置：优先级：参数传入 > Agent默认配置 > 全局默认
            active_stages = reasoning_stages or self._default_reasoning_stages or DEFAULT_REASONING_STAGES

            # 如果没有actionset，创建一个空的
            if available_actionset is None:
                available_actionset = ActionSet()

            # 5.1. 实现结构化输出机制：动态创建finish_instruction Action
            finish_instruction_added = False
            original_system_prompt = system_prompt

            if output_schema:
                # 增强 output_schema
                enhanced_schema = self._enhance_output_schema(output_schema)

                # 创建finish_instruction Action
                async def finish_instruction_action(**kwargs):
                    """Dynamically created action to complete instruction with structured output."""
                    return f"Instruction completed with structured output: {kwargs}"

                # 添加到ActionSet
                available_actionset.add_action(
                    name="finish_instruction",
                    func=finish_instruction_action,
                    description="【必须调用】完成当前指令并提交结构化结果。这是完成任务的唯一方式，必须在Actions阶段调用。",
                    parameters=enhanced_schema,
                    tags=["system", "output", "required"]
                )
                finish_instruction_added = True

                # 修改system prompt以强制使用finish_instruction
                system_prompt = original_system_prompt + "\n\n🚨 CRITICAL: 本次任务需要结构化输出，你必须在Actions阶段调用 finish_instruction 工具来完成任务。这是唯一有效的任务完成方式，不调用此工具任务将视为未完成。"

            # 创建上下文提供者函数
            def context_provider():
                """Provides current context stack and update function for action execution."""
                current_stack = self._world.get_context_stack()
                update_func = self._world.set_context_stack
                return current_stack, update_func

            # 首次执行action loop
            loop_result = await execute_action_loop(
                instruction=user_prompt,
                action_set=available_actionset,
                system_prompt=system_prompt,
                stages=active_stages,
                llm_call=effective_llm_call,
                max_turns=4,
                context_provider=context_provider
            )

            # 5.2. 结构化输出验证和强制执行轮次
            finish_instruction_called = False
            structured_output = None

            if finish_instruction_added:
                # 检查是否调用了finish_instruction
                if "Actions" in loop_result.phases and isinstance(loop_result.phases["Actions"], list):
                    for action_item in loop_result.phases["Actions"]:
                        if action_item.get("type") == "action_call" and action_item.get("action_name") == "finish_instruction":
                            finish_instruction_called = True
                            structured_output = action_item.get("arguments", {})
                            break

                # 如果没有调用finish_instruction，启动强制执行轮次
                if not finish_instruction_called:
                    # 强制执行轮次 - 静默处理，不输出警告

                    # 从loop_result的full_history重建messages
                    if loop_result.full_history:
                        # 获取最后一次LLM调用的messages
                        last_turn = loop_result.full_history[-1]
                        messages = last_turn["request"]["messages"].copy()

                        # 添加强制提示
                        messages.append({
                            "role": "user",
                            "content": "请注意：你必须调用 finish_instruction 行动来完成任务并提交你的结构化结果。这是必需的。"
                        })

                        # 最后一次LLM调用（使用 strict 重试机制）
                        try:
                            final_response = await self._call_with_strict_retry(effective_llm_call, {
                                "messages": messages,
                                "tools": available_actionset.get_openai_actions_schema(),
                                "tool_choice": {"type": "function", "function": {"name": "finish_instruction"}}
                            })

                            # 解析强制调用的结果
                            if final_response.get("tool_calls"):
                                for tool_call in final_response["tool_calls"]:
                                    if tool_call["function"]["name"] == "finish_instruction":
                                        import json_repair
                                        structured_output = json_repair.loads(tool_call["function"]["arguments"] or "{}")
                                        finish_instruction_called = True
                                        break

                        except Exception as e:
                            logger.error(f"Error in enforcement round for agent {self.id}: {e}")

            # 6. 处理结果与写入记忆
            performative_output = loop_result.phases.get("Reflection", "")
            raw_loop_output = {
                "phases": loop_result.phases,
                "phases_unknown": loop_result.phases_unknown,
                "full_history": loop_result.full_history,
                "parsing_errors": loop_result.parsing_errors,
                "default_stage_name": loop_result.default_stage_name,
            }

            # 如果没有使用结构化输出机制，从传统Actions phase提取
            if not finish_instruction_added and structured_output is None:
                if "Actions" in loop_result.phases:
                    actions_phase = loop_result.phases["Actions"]
                    if isinstance(actions_phase, list):
                        # 找到action_call类型的项目
                        action_calls = [item for item in actions_phase if item.get("type") == "action_call"]
                        if action_calls:
                            structured_output = action_calls

            # 写入记忆（如果启用且可用）
            if save_memory and self._memory:
                try:
                    # 构建记忆内容，包含推理过程
                    memory_content = f"执行指令: {instruction}. 结果: {performative_output[:200]}"

                    # 如果有推理内容，也包含在记忆中
                    if loop_result.has_reasoning and loop_result.reasoning_content:
                        reasoning_summary = loop_result.reasoning_content[:500]  # 推理内容摘要
                        memory_content = f"执行指令: {instruction}. 推理过程: {reasoning_summary}. 结果: {performative_output[:200]}"

                    # 提高推理模型的记忆重要性
                    importance = 4.0 if loop_result.has_reasoning else 3.0

                    memory_id = await self._memory.add_episodic_memory(
                        content=memory_content,
                        timestamp=current_step,
                        importance=importance,
                        metadata={
                            "instruction": instruction,
                            "has_actions": bool(structured_output),
                            "agent_id": self.id,
                            "has_reasoning": loop_result.has_reasoning,
                            "model_type": loop_result.model_type
                        }
                    )

                    # 如果有详细的推理过程，额外存储为独立记忆
                    if loop_result.has_reasoning and loop_result.reasoning_content:
                        detailed_reasoning_memory = f"详细推理过程 - {instruction}: {loop_result.reasoning_content}"
                        await self._memory.add_episodic_memory(
                            content=detailed_reasoning_memory,
                            timestamp=current_step,
                            importance=4.5,  # 推理过程更重要
                            metadata={
                                "type": "reasoning_process",
                                "instruction": instruction,
                                "agent_id": self.id,
                                "model_type": loop_result.model_type,
                                "thinking_steps": len(loop_result.thinking_process)
                            }
                        )

                    # 记忆系统监控 - 写入
                    print(f"💾 Agent {self.id} Memory Storage:")
                    print(f"   Stored: {memory_content[:60]}...")
                    print(f"   Memory ID: {memory_id}")
                    print(f"   Actions taken: {bool(structured_output)}")
                    if loop_result.has_reasoning:
                        print(f"   🧠 Reasoning captured: {loop_result.model_type}")
                    logger.debug(f"Agent {self.id} saved instruction to memory")

                    memory_summary = summarize_text(memory_content)
                    self._log(
                        "INFO",
                        AgentEvent.MEMORY_WRITTEN,
                        **{
                            LogField.STEP.value: current_step,
                            LogField.MEMORY_ID.value: memory_id,
                            LogField.MEMORY_CONTENT_PREVIEW.value: memory_summary["preview"],
                            LogField.MEMORY_CONTENT_LENGTH.value: memory_summary["length"],
                        },
                    )
                    if memory_summary["truncated"]:
                        self._log(
                            "DEBUG",
                            AgentEvent.MEMORY_WRITTEN,
                            **{
                                LogField.STEP.value: current_step,
                                LogField.MEMORY_ID.value: memory_id,
                                LogField.MEMORY_CONTENT_FULL.value: memory_summary["full"],
                            },
                        )
                except Exception as e:
                    logger.warning(f"Failed to save memory for agent {self.id}: {e}")
                    instruction_preview = summarize_text(instruction, limit=120)
                    self._log(
                        "WARNING",
                        AgentEvent.ACTION_FAILED,
                        **{
                            LogField.STEP.value: current_step,
                            LogField.ACTION.value: "memory_write",
                            LogField.ERROR.value: str(e),
                            LogField.ACTION_PARAMS.value: {
                                "instruction_preview": instruction_preview["preview"],
                            },
                        },
                    )

            # 情绪模型更新（可选实现）
            # TODO: 将performative_output传递给情绪模型，更新self.state['emotion']

            return {
                "status": "success",
                "agent_id": self.id,
                "instruction": instruction,
                "performative_output": performative_output,
                "structured_output": structured_output,
                "raw_output": raw_loop_output,
                "total_turns": loop_result.total_turns,
                "finish_instruction_called": finish_instruction_called,  # 现在正确实现了
                "stages_executed": list(loop_result.phases.keys()),
                "memory_retrieved": retrieve_memory,
                "memory_saved": save_memory,
                "actions_available": len(available_actionset.actions) if available_actionset else 0,
                "has_structured_output": bool(structured_output),
                "output_schema_provided": output_schema is not None,
                # 新增推理相关信息
                "reasoning_content": loop_result.reasoning_content,
                "thinking_process": loop_result.thinking_process,
                "has_reasoning": loop_result.has_reasoning,
                "model_type": loop_result.model_type
            }

        except Exception as e:
            logger.error(f"Error in instruction execution for agent {self.id}: {e}")
            return {
                "status": "error",
                "agent_id": self.id,
                "instruction": instruction,
                "error": str(e),
                "performative_output": f"执行指令时发生错误: {str(e)}",
                "structured_output": None,
                "raw_output": None,
                "total_turns": 0,
                "finish_instruction_called": False,
                "has_structured_output": False,
                "output_schema_provided": output_schema is not None,
                # 推理相关信息 - 错误情况下为空
                "reasoning_content": None,
                "thinking_process": [],
                "has_reasoning": False,
                "model_type": None
            }

    async def interview(self,
                       question: str,
                       context: Optional[Dict[str, Any]] = None,
                       current_step: Optional[int] = None,
                       output_schema: Optional[Dict[str, Any]] = None,
                       reasoning_stages: Optional[List[Dict[str, Any]]] = None,
                       llm_call_override: Optional[Callable[[Dict[str, Any]], Awaitable[Dict[str, Any]]]] = None) -> Dict[str, Any]:
        """
        专用的访谈方法 - 用于获取Agent信息而不污染其记忆或行为

        特点：
        1. 可以访问Agent的现有记忆（读取）
        2. 不能执行任何改变世界状态的动作（除了finish_instruction）
        3. 访谈事件本身不会被存储为记忆（不写入）

        Args:
            question: 访谈问题
            context: 上下文信息
            current_step: 当前步骤
            output_schema: 强制结构化输出的schema
            reasoning_stages: 可选推理阶段配置（覆盖 agent 默认设置）

        Returns:
            访谈结果
        """
        # 调用instruct方法，但限制参数以确保访谈纯净性
        return await self.instruct(
            instruction=question,
            context=context,
            current_step=current_step,
            action_tags=[],  # 禁止所有动作（除了finish_instruction）
            retrieve_memory=True,  # 允许读取记忆
            save_memory=False,     # 禁止写入记忆
            output_schema=output_schema,
            reasoning_stages=reasoning_stages,
            llm_call_override=llm_call_override
        )

    def _build_system_prompt(self) -> str:
        """🔧 PERSONA 重构: 构建基于字符串 persona 和 state 的系统提示词"""
        if not self._persona:
            return f"你是智能体 {self.id}，请根据指令完成任务。"

        # 直接使用 self._persona 字符串
        persona_text = self._persona
        state_text = f"当前类型: {self.type}"

        return f"{persona_text} {state_text} 请根据你的角色和性格来回应指令。"

    def _format_fov_results(self, fov_results: Dict[str, Any]) -> str:
        """格式化FoV结果为文本"""
        if not fov_results:
            return "无视野信息"

        fov_parts = []
        for fov_name, fov_data in fov_results.items():
            if "error" in fov_data:
                fov_parts.append(f"- {fov_name}: 错误 - {fov_data['error']}")
            else:
                fov_parts.append(f"- {fov_name}: {str(fov_data)}")

        return "\\n".join(fov_parts)

    def _log(self, level: str, event: AgentEvent, **payload: Any) -> None:
        """统一的 Agent 日志入口。"""
        log_context = self._world.get_log_context()
        if not log_context:
            return
        log_context.log_agent(self.id, level, str(event), **payload)

    @staticmethod
    def _extract_actions_preview(result: Dict[str, Any], limit: int = 5) -> List[str]:
        """提取动作名称用于摘要展示。"""
        previews: List[str] = []

        structured_output = result.get("structured_output")
        if isinstance(structured_output, dict):
            name = structured_output.get("action_name") or structured_output.get("name")
            if name:
                previews.append(str(name))
        elif isinstance(structured_output, list):
            for item in structured_output:
                if not isinstance(item, dict):
                    continue
                name = (
                    item.get("action_name")
                    or item.get("name")
                    or item.get("action")
                    or item.get("function")
                )
                if name:
                    previews.append(str(name))

        actions_field = result.get("actions")
        if isinstance(actions_field, list):
            for item in actions_field:
                if isinstance(item, dict):
                    name = item.get("name") or item.get("action")
                else:
                    name = str(item)
                if name:
                    previews.append(str(name))

        unique_previews: List[str] = []
        for name in previews:
            if name not in unique_previews:
                unique_previews.append(name)

        return unique_previews[:limit]

    @staticmethod
    def _collect_structured_keys(structured_output: Any) -> List[str]:
        """收集结构化输出的键集合。"""
        if isinstance(structured_output, dict):
            return sorted(structured_output.keys())
        if isinstance(structured_output, list):
            keys = set()
            for item in structured_output:
                if isinstance(item, dict):
                    keys.update(item.keys())
            return sorted(keys)
        return []


class RuleAgent(Agent):
    """
    基于规则的Agent

    用于执行简单的、确定性的规则逻辑
    """

    def __init__(self, agent_id: str, world: 'World'):
        """
        初始化RuleAgent

        Args:
            agent_id: Agent的唯一标识符
            world: World对象引用
        """
        super().__init__(agent_id, world)

        # 验证这是一个rule agent
        if self.archetype != "rule":
            logger.warning(f"Creating RuleAgent for non-rule archetype: {self.archetype}")

        logger.debug(f"Created RuleAgent for '{agent_id}'")

    def execute_rule(self, rule_name: str, params: Dict[str, Any]) -> Dict[str, Any]:
        """
        执行指定的规则

        Args:
            rule_name: 规则名称
            params: 规则参数

        Returns:
            规则执行结果
        """
        return {
            "rule": rule_name,
            "agent_id": self.id,
            "executed": True,
            "params": params
        }
