"""
Agent 上下文管理系统

这个模块实现了 AgentContext 类，用于管理 Agent 的所有可变状态信息，
包括当前查询、对话历史、会话状态、Feature 数据等。
"""

from dataclasses import dataclass, field
from typing import List, Dict, Any, Optional, TYPE_CHECKING
from enum import Enum
import time

# if TYPE_CHECKING:
#     from .types import (
#         StructuredMessage as Message,
#         StructuredTurn as Turn,
#         BaseComponent,
#         StructuredActionComponent as ActionComponent,
#         StructuredObservationComponent as ObservationComponent,
#     )
#     from .tools import ToolRegistry
#     from .prompting import PromptBuilder


class SubContextStatus(Enum):
    """SubContext 执行状态"""

    PENDING = "pending"  # 等待执行
    RUNNING = "running"  # 正在执行
    COMPLETED = "completed"  # 成功完成
    FAILED = "failed"  # 执行失败
    TIMEOUT = "timeout"  # 执行超时


@dataclass
class SubContextResult:
    """SubContext 执行结果"""

    status: SubContextStatus
    payload: Any = None  # 成功时是最终答案
    error_message: Optional[str] = None  # 失败时的错误信息
    execution_time: float = 0.0  # 执行时间（秒）
    turn_count: int = 0  # 执行的轮次数


@dataclass
class AgentSubContext:
    """Agent 子上下文，用于任务委托和隔离执行"""

    name: str  # 专家名称
    task: str  # 具体任务描述
    instruction: str  # 专家指令
    role: str  # 专家角色
    features: List[str]  # 启用的 Feature 列表

    # 执行控制
    created_at: float = field(default_factory=time.time)
    parent_session_id: str = ""
    max_turns: int = 10  # 最大轮次限制
    timeout: float = 300.0  # 超时时间（秒）

    # 执行状态
    current_turn: int = 0
    status: SubContextStatus = SubContextStatus.PENDING

    # 结果存储
    intermediate_results: List[Any] = field(default_factory=list)
    final_result: Optional[SubContextResult] = None


def _get_base_component_class():
    from .types import BaseComponent

    return BaseComponent


def _get_action_component_class():
    from .types import ActionComponent

    return ActionComponent


def _get_observation_component_class():
    from .types import ObservationComponent

    return ObservationComponent


@dataclass
class AgentContext:
    """Agent 上下文，包含所有可变的状态信息

    这个类管理 Agent 运行时的所有状态信息，包括：
    - 当前查询信息
    - 对话历史
    - 当前会话状态
    - Feature 专用数据存储
    - 系统提示词构建器等
    """

    # 当前查询信息
    current_query: str = ""
    modified_query: str = ""

    # 对话历史 - 使用延迟初始化避免循环导入

    # Turn 管理 - 新的核心数据结构
    turns: List[Any] = field(default_factory=list)  # 已完成的 Turns 历史
    current_turn: Optional[Any] = None  # 当前进行中的 Turn

    # 当前会话状态（保留兼容性）
    current_assistant_turns: List[Any] = field(default_factory=list)  # 保留兼容性
    current_component: Optional[Any] = None

    # 最近的 Action 和 Observation
    last_action_component: Optional[Any] = None
    last_observation_component: Optional[Any] = None

    # 工具注册表引用
    tool_registry: Optional[Any] = None

    # LLM 客户端引用
    llm_client: Optional[Any] = None

    # Feature 列表引用
    features: List[Any] = field(default_factory=list)

    # 系统提示词构建器
    prompt_builder: Optional[Any] = None

    # 会话元数据
    session_id: str = ""
    turn_count: int = 0
    action_count: int = 0

    # 项目和对话标识
    project_id: Optional[str] = None
    conversation_id: Optional[str] = None

    # 动态数据存储（供 Feature 使用）
    feature_data: Dict[str, Any] = field(default_factory=dict)

    # 🔧 新增：分层状态存储系统
    # Agent级状态：跨对话持久化，如全局设置、用户偏好等
    agent_state: Dict[str, Any] = field(default_factory=dict)
    # Conversation级状态：单对话内持久化，如记忆压缩、情景记录等
    conversation_state: Dict[str, Any] = field(default_factory=dict)

    # Conversation状态管理器：用于访问对话级状态
    conversation_state_manager: Optional[Any] = None

    # SubContext 支持
    sub_context: Optional[AgentSubContext] = None

    def __post_init__(self):
        """初始化后处理"""
        if not self.session_id:
            self.session_id = f"session_{int(time.time())}"

        if not self.modified_query and self.current_query:
            self.modified_query = self.current_query

    def get_feature_data(self, feature_name: str) -> Dict[str, Any]:
        """获取指定 Feature 的数据

        Args:
            feature_name: Feature 名称

        Returns:
            Dict[str, Any]: Feature 的数据字典
        """
        if feature_name not in self.feature_data:
            self.feature_data[feature_name] = {}
        return self.feature_data[feature_name]

    def set_feature_data(self, feature_name: str, data: Dict[str, Any]) -> None:
        """设置指定 Feature 的数据

        Args:
            feature_name: Feature 名称
            data: 要设置的数据字典
        """
        self.feature_data[feature_name] = data

    def update_feature_data(self, feature_name: str, updates: Dict[str, Any]) -> None:
        """更新指定 Feature 的数据

        Args:
            feature_name: Feature 名称
            updates: 要更新的数据字典
        """
        if feature_name not in self.feature_data:
            self.feature_data[feature_name] = {}
        self.feature_data[feature_name].update(updates)

    def clear_feature_data(self, feature_name: str) -> None:
        """清空指定 Feature 的数据

        Args:
            feature_name: Feature 名称
        """
        if feature_name in self.feature_data:
            del self.feature_data[feature_name]

    # 🔧 新增：分层状态管理方法
    def get_agent_state(self, feature_name: str, key: str = None) -> Any:
        """获取Agent级状态数据

        Args:
            feature_name: Feature名称
            key: 可选的具体键名

        Returns:
            状态数据
        """
        if feature_name not in self.agent_state:
            self.agent_state[feature_name] = {}

        if key is None:
            return self.agent_state[feature_name]
        return self.agent_state[feature_name].get(key)

    def set_agent_state(self, feature_name: str, key: str, value: Any) -> None:
        """设置Agent级状态数据

        Args:
            feature_name: Feature名称
            key: 数据键名
            value: 数据值
        """
        if feature_name not in self.agent_state:
            self.agent_state[feature_name] = {}
        self.agent_state[feature_name][key] = value

    def get_conversation_state(self, feature_name: str, key: str = None) -> Any:
        """获取Conversation级状态数据

        Args:
            feature_name: Feature名称
            key: 可选的具体键名

        Returns:
            状态数据
        """
        if feature_name not in self.conversation_state:
            self.conversation_state[feature_name] = {}

        if key is None:
            return self.conversation_state[feature_name]
        return self.conversation_state[feature_name].get(key)

    def set_conversation_state(self, feature_name: str, key: str, value: Any) -> None:
        """设置Conversation级状态数据

        Args:
            feature_name: Feature名称
            key: 数据键名
            value: 数据值
        """
        if feature_name not in self.conversation_state:
            self.conversation_state[feature_name] = {}
        self.conversation_state[feature_name][key] = value

    def has_feature_data(self, feature_name: str, key: Optional[str] = None) -> bool:
        """检查是否存在指定 Feature 的数据

        Args:
            feature_name: Feature 名称
            key: 可选的数据键名

        Returns:
            bool: 如果存在返回 True，否则返回 False
        """
        if feature_name not in self.feature_data:
            return False

        if key is None:
            return True

        return key in self.feature_data[feature_name]

    def increment_turn_count(self) -> int:
        """增加回合计数

        Returns:
            int: 新的回合计数
        """
        self.turn_count += 1
        return self.turn_count

    def increment_action_count(self) -> int:
        """增加动作计数

        Returns:
            int: 新的动作计数
        """
        self.action_count += 1
        return self.action_count

    def reset_counts(self) -> None:
        """重置计数器"""
        self.turn_count = 0
        self.action_count = 0

    def get_current_turn_count(self) -> int:
        """获取当前助手回合数量

        Returns:
            int: 当前助手回合数量
        """
        return len(self.current_assistant_turns)

    def add_assistant_turn(self, turn: Any) -> None:
        """添加助手回合

        Args:
            turn: 要添加的回合
        """
        self.current_assistant_turns.append(turn)

    def clear_assistant_turns(self) -> None:
        """清空当前助手回合"""
        self.current_assistant_turns.clear()

    def get_all_turns(self) -> List[Any]:
        """获取所有 turns（历史 + 当前）"""
        all_turns = self.turns.copy()
        if self.current_turn is not None:
            all_turns.append(self.current_turn)
        return all_turns

    def finish_current_turn(self) -> None:
        """完成当前 turn，将其移动到历史中"""
        if self.current_turn is not None:
            self.turns.append(self.current_turn)
            self.current_turn = None

    def get_context_summary(self) -> Dict[str, Any]:
        """获取上下文摘要信息

        Returns:
            Dict[str, Any]: 上下文摘要
        """
        return {
            "session_id": self.session_id,
            "turn_count": self.turn_count,
            "action_count": self.action_count,
            "assistant_turn_count": len(self.current_assistant_turns),
            "feature_count": len(self.features),
            "feature_data_keys": list(self.feature_data.keys()),
            "has_current_query": bool(self.current_query),
            "has_tool_registry": self.tool_registry is not None,
            "has_prompt_builder": self.prompt_builder is not None,
            "has_current_turn": self.current_turn is not None,
            "has_current_component": self.current_component is not None,
            "has_last_action": self.last_action_component is not None,
            "has_last_observation": self.last_observation_component is not None,
        }

    def copy(self) -> "AgentContext":
        """创建上下文的副本

        Returns:
            AgentContext: 上下文副本
        """
        # 创建新实例
        new_context = AgentContext(
            current_query=self.current_query,
            modified_query=self.modified_query,
            turns=self.turns.copy(),  # 新增：复制 turns 列表
            current_assistant_turns=self.current_assistant_turns.copy(),
            current_turn=self.current_turn,
            current_component=self.current_component,
            last_action_component=self.last_action_component,
            last_observation_component=self.last_observation_component,
            tool_registry=self.tool_registry,
            features=self.features.copy(),
            prompt_builder=self.prompt_builder,
            session_id=self.session_id,
            turn_count=self.turn_count,
            action_count=self.action_count,
            feature_data=self.feature_data.copy(),
            sub_context=self.sub_context,  # SubContext 引用传递
        )

        return new_context

    def __repr__(self) -> str:
        """字符串表示"""
        return (
            f"AgentContext(session_id='{self.session_id}', "
            f"turns={self.turn_count}, actions={self.action_count}, "
            f"features={len(self.features)})"
        )
