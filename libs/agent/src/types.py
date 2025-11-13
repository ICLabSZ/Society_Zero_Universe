"""
MyAct 框架的完整类型定义系统

这个模块包含了 MyAct 框架的所有类型定义，包括：
1. 核心工具类型
2. 传统流式输出类型（向后兼容）
3. 新的层次化类型系统（Chunk → Component → Turn → Message）
4. 类型转换和兼容性支持

设计原则：
- 保持向后兼容性
- 支持从传统类型到新类型的平滑迁移
- 提供清晰的类型层次结构
- 支持流式输出和结构化对话历史

类型层次结构：
```
Chunk (流式输出块)
  ↓ 聚合
Component (对话组件)
  ↓ 聚合
Turn (智能体循环)
  ↓ 聚合
Message (对话消息)
```

使用示例：
```python
from my_act.types import (
    Tool,
    NewThoughtChunk, NewActionChunk,
    ThoughtComponent, ActionComponent,
    NewTurn, NewMessage
)

# 创建工具
tool = Tool(
    name="example_tool",
    description="An example tool",
    params={"param1": "string"},
    func=lambda x: f"Result: {x}"
)

# 创建流式块
thought_chunk = NewThoughtChunk(text="I need to think about this...")
action_chunk = NewActionChunk(
    tool_name="example_tool",
    params={"param1": "test"},
    raw_content='<action tool="example_tool">{"param1": "test"}</action>'
)

# 创建组件
thought_component = ThoughtComponent()
thought_component.add_chunk(thought_chunk)
thought_component.mark_complete()

# 创建循环和消息
turn = NewTurn(turn_id=1)
turn.add_component(thought_component)
turn.mark_complete()

message = NewMessage.assistant([turn])
```

版本兼容性：
- 传统类型（Message, ThoughtChunk, Action 等）继续支持
- 新类型使用 Structured 前缀或 New 别名
- 提供双向转换函数确保兼容性
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any, Optional, Union, List, Dict, Literal, Callable
from enum import Enum
import time


# ============================================================================
# 核心工具类型
# ============================================================================


@dataclass
class Tool:
    """工具定义类，用于描述智能体可以使用的工具

    Attributes:
        name: 工具的唯一名称，用于标识和调用
        description: 工具的功能描述，用于 LLM 理解工具用途
        params: 工具参数的 JSON Schema 定义
        func: 工具的实际执行函数
        required_params: 必需参数列表，用于参数验证

    Example:
        ```python
        def add_numbers(a: int, b: int) -> int:
            return a + b

        tool = Tool(
            name="add",
            description="Add two numbers together",
            params={
                "type": "object",
                "properties": {
                    "a": {"type": "integer", "description": "First number"},
                    "b": {"type": "integer", "description": "Second number"}
                },
                "required": ["a", "b"]
            },
            func=add_numbers,
            required_params=["a", "b"]
        )
        ```
    """

    name: str
    description: str
    params: Dict[str, Any]
    func: Callable[..., Any]
    required_params: List[str] = field(default_factory=list)

    def __post_init__(self) -> None:
        """验证工具定义的完整性

        Raises:
            ValueError: 当工具名称为空或函数不可调用时
        """
        if not self.name:
            raise ValueError("Tool name cannot be empty")
        if not callable(self.func):
            raise ValueError("Tool func must be callable")

    def validate_params(self, params: Dict[str, Any]) -> bool:
        """验证参数是否满足工具要求

        Args:
            params: 要验证的参数字典

        Returns:
            bool: 参数是否有效
        """
        for required_param in self.required_params:
            if required_param not in params:
                return False
        return True


# ============================================================================
# 传统流式输出类型（向后兼容 - 仅用于类型转换）
# ============================================================================

# 保留传统类型定义仅用于类型转换和测试兼容性
# 这些类型不应在新代码中直接使用


@dataclass
class Message:
    """传统消息类型，用于对话历史记录（向后兼容）"""

    role: str
    content: str

    def to_dict(self) -> Dict[str, str]:
        """转换为字典格式"""
        return {"role": self.role, "content": self.content}


@dataclass
class ThoughtChunk:
    """传统思考块类型（向后兼容）"""

    text: str

    def __str__(self) -> str:
        return f"ThoughtChunk(text='{self.text[:50]}...')"


@dataclass
class Action:
    """传统工具调用类型（向后兼容）"""

    tool_name: str
    params: Dict[str, Any]
    raw_content: str

    def __str__(self) -> str:
        return f"Action(tool_name='{self.tool_name}', params={self.params})"


@dataclass
class Observation:
    """传统观察结果类型（向后兼容）"""

    tool_name: str
    result: Any

    def __str__(self) -> str:
        return f"Observation(tool_name='{self.tool_name}', result='{str(self.result)[:50]}...')"


@dataclass
class FinalAnswerChunk:
    """传统最终答案块类型（向后兼容）"""

    text: str

    def __str__(self) -> str:
        return f"FinalAnswerChunk(text='{self.text[:50]}...')"


@dataclass
class ErrorMessage:
    """传统错误消息类型（向后兼容）"""

    content: str

    def __str__(self) -> str:
        return f"ErrorMessage(content='{self.content[:50]}...')"


# 传统类型联合，用于向后兼容
LegacyChunk = Union[ThoughtChunk, Action, Observation, FinalAnswerChunk, ErrorMessage]


# ============================================================================
# 新的层次化类型系统
# ============================================================================

# 第一层：Chunk（流式输出块）
# ============================================================================


class ChunkType(Enum):
    """流式输出块的类型枚举

    定义了 MyAct 框架中所有可能的流式输出块类型。
    这些类型对应于 ReAct 循环的不同阶段：

    - THOUGHT: 智能体的思考过程
    - ACTION: 工具调用请求
    - OBSERVATION: 工具执行结果
    - FINAL_ANSWER: 最终回答
    - ERROR: 错误信息
    - PAYLOAD: 非核心流程的数据传递（如token统计、状态信息等）
    """

    THOUGHT = "thought"
    ACTION = "action"
    OBSERVATION = "observation"
    FINAL_ANSWER = "final_answer"
    ERROR = "error"
    PAYLOAD = "payload"

    def __str__(self) -> str:
        return self.value


@dataclass
class StructuredThoughtChunk:
    """新的思考过程文本块"""

    text: str
    chunk_type: ChunkType = field(default=ChunkType.THOUGHT, init=False)
    timestamp: float = field(default_factory=time.time, init=False)
    is_close: bool = False  # 新增：结束标志，用于标记thought块的结束

    def __str__(self) -> str:
        close_flag = " [CLOSE]" if self.is_close else ""
        return f"StructuredThoughtChunk(text='{self.text[:50]}...'{close_flag})"


@dataclass
class StructuredActionChunk:
    """新的工具调用完整信息块 - 支持流式参数传输"""

    tool_name: str
    params: dict
    raw_content: str
    chunk_type: ChunkType = field(default=ChunkType.ACTION, init=False)
    timestamp: float = field(default_factory=time.time, init=False)

    # 新增：流式参数支持
    id: Optional[str] = None  # 流式传输的唯一标识
    stream_param: Optional[str] = None  # 流式参数名 (如 "content")
    content: Optional[str] = None  # 流式内容片段
    end: bool = False  # 流式结束标志
    parse_error: str | None = None

    # 兼容性属性
    is_complete_action: bool = field(default=True, init=False)  # 是否为完整action
    is_correction_signal: bool = field(default=False, init=False)  # 是否为纠偏信号

    def __str__(self) -> str:
        if self.content is not None:
            return f"StructuredActionChunk(id='{self.id}', content='{self.content[:30]}...')"
        return (
            f"StructuredActionChunk(tool_name='{self.tool_name}', params={self.params})"
        )

    def is_streaming_start(self) -> bool:
        """检查是否为流式开始"""
        return (
            self.id is not None
            and self.stream_param is not None
            and self.content is None
            and not self.end
        )

    def is_streaming_data(self) -> bool:
        """检查是否为流式数据"""
        return self.id is not None and self.content is not None and not self.end

    def is_streaming_end(self) -> bool:
        """检查是否为流式结束"""
        return self.id is not None and self.end

    def is_complete(self) -> bool:
        """检查是否为完整的非流式action"""
        return (
            self.tool_name is not None and self.params is not None and self.id is None
        )


@dataclass
class StructuredObservationChunk:
    """新的工具执行结果块"""

    tool_name: str
    result: Any
    chunk_type: ChunkType = field(default=ChunkType.OBSERVATION, init=False)
    timestamp: float = field(default_factory=time.time, init=False)

    def __str__(self) -> str:
        return f"StructuredObservationChunk(tool_name='{self.tool_name}', result='{str(self.result)[:50]}...')"


@dataclass
class StructuredFinalAnswerChunk:
    """新的最终答案文本块"""

    text: str
    chunk_type: ChunkType = field(default=ChunkType.FINAL_ANSWER, init=False)
    timestamp: float = field(default_factory=time.time, init=False)
    is_close: bool = False  # 新增：结束标志，用于标记final_answer块的结束

    def __str__(self) -> str:
        close_flag = " [CLOSE]" if self.is_close else ""
        return f"StructuredFinalAnswerChunk(text='{self.text[:50]}...'{close_flag})"


@dataclass
class StructuredErrorChunk:
    """新的错误信息块"""

    content: str
    error_type: str = "general"
    chunk_type: ChunkType = field(default=ChunkType.ERROR, init=False)
    timestamp: float = field(default_factory=time.time, init=False)

    def __str__(self) -> str:
        return f"StructuredErrorChunk(content='{self.content[:50]}...', error_type='{self.error_type}')"


@dataclass
class CorrectionSignal:
    """纠偏信号 - 用于触发实时纠偏"""

    detected_pattern: str  # 检测到的错误模式
    correction_prefix: str  # 建议的纠偏前缀
    original_content: str = ""  # 原始内容

    def __str__(self) -> str:
        return f"CorrectionSignal(pattern='{self.detected_pattern}', prefix='{self.correction_prefix}')"


# 新的基础 Chunk 类型联合
StructuredChunk = Union[
    StructuredThoughtChunk,
    StructuredActionChunk,
    StructuredObservationChunk,
    StructuredFinalAnswerChunk,
    StructuredErrorChunk,
]


# 第二层：Component（对话组件）
# ============================================================================


class ComponentStatus(Enum):
    """组件状态枚举

    定义了对话组件在其生命周期中的不同状态：

    - PENDING: 组件已创建但尚未开始接收数据
    - STREAMING: 组件正在接收流式数据块
    - COMPLETE: 组件已完成数据接收和处理
    - ERROR: 组件处理过程中发生错误
    """

    PENDING = "pending"  # 等待填充
    STREAMING = "streaming"  # 正在流式填充
    COMPLETE = "complete"  # 已完成
    ERROR = "error"  # 出现错误

    def __str__(self) -> str:
        return self.value


class BaseComponent(ABC):
    """对话组件基类

    对话组件是流式输出块的聚合体，代表对话中的一个逻辑单元。
    每个组件负责收集相关的流式块并维护其状态。

    Attributes:
        component_type: 组件类型，对应 ChunkType
        status: 组件当前状态
        start_time: 组件创建时间
        end_time: 组件完成时间（如果已完成）
        token_count: 组件内容的token数量（包含格式化开销）
    """

    def __init__(self, component_type: ChunkType) -> None:
        """初始化组件

        Args:
            component_type: 组件类型
        """
        self.component_type = component_type
        self.status = ComponentStatus.PENDING
        self.start_time = time.time()
        self.end_time: Optional[float] = None
        self.token_count: Optional[int] = (
            None  # token数量，由ComponentFactory计算并设置
        )

    @abstractmethod
    def add_chunk(self, chunk: StructuredChunk) -> bool:
        """添加流式块到组件

        Args:
            chunk: 要添加的流式块

        Returns:
            bool: 如果组件因此块而完成则返回 True，否则返回 False
        """
        pass

    @abstractmethod
    def to_dict(self) -> Dict[str, Any]:
        """转换为字典格式，用于对话历史

        Returns:
            Dict[str, Any]: 包含组件所有信息的字典
        """
        pass

    def get_duration(self) -> Optional[float]:
        """获取组件处理持续时间

        Returns:
            Optional[float]: 持续时间（秒），如果组件未完成则返回 None
        """
        if self.end_time is None:
            return None
        return self.end_time - self.start_time

    def __str__(self) -> str:
        return f"{self.__class__.__name__}(type={self.component_type.value}, status={self.status.value})"


class StructuredThoughtComponent(BaseComponent):
    """新的思考组件"""

    def __init__(self, content: str = ""):
        super().__init__(ChunkType.THOUGHT)
        self.content = content

    def add_chunk(self, chunk: StructuredChunk) -> bool:
        """添加思考文本块"""
        if not isinstance(chunk, StructuredThoughtChunk):
            return False

        # 【DEBUG】添加调试信息
        # print(f"【ThoughtComponent DEBUG】添加chunk: '{chunk.text[:50]}...'")
        # print(f"【ThoughtComponent DEBUG】当前content长度: {len(self.content)}")
        # print(f"【ThoughtComponent DEBUG】当前content预览: '{self.content[:100]}...'")

        self.content += chunk.text
        self.status = ComponentStatus.STREAMING

        # print(f"【ThoughtComponent DEBUG】添加后content长度: {len(self.content)}")
        # print(f"【ThoughtComponent DEBUG】添加后content预览: '{self.content[:100]}...'")

        return False  # 思考组件需要外部标记完成

    def mark_complete(self):
        """标记思考完成"""
        self.status = ComponentStatus.COMPLETE
        self.end_time = time.time()

    def reset(self) -> None:
        """重置组件状态以供对象池复用"""
        self.content = ""
        self.status = ComponentStatus.STREAMING
        self.start_time = time.time()
        self.end_time = None

    def to_dict(self) -> dict:
        return {
            "type": "thought",
            "content": self.content,
            "status": self.status.value,
            "duration": self.end_time - self.start_time if self.end_time else None,
        }

    @classmethod
    def from_json(cls, data: Dict[str, Any]) -> "StructuredThoughtComponent":
        """从JSON数据重建ThoughtComponent"""
        component = cls(content=data.get("content", ""))
        if data.get("status") == "complete":
            component.status = ComponentStatus.COMPLETE
            component.end_time = component.start_time + data.get("duration", 0)
        return component

    def get_render_data(self) -> Dict[str, Any]:
        """获取前端渲染数据"""
        return {
            "type": "Text",
            "props": {
                "content": self.content,
                "className": "text-gray-500 italic",  # 思考内容样式
                "isThought": True,
            },
        }


class StructuredActionComponent(BaseComponent):
    """新的工具调用组件 - 支持流式参数传输"""

    def __init__(self, tool_name: str = "", params: dict = None, raw_content: str = ""):
        super().__init__(ChunkType.ACTION)
        self.tool_name = tool_name
        self.params = params or {}
        self.raw_content = raw_content

        # 流式支持
        self.action_id: Optional[str] = None
        self.stream_param: Optional[str] = None
        self.streaming_content: str = ""
        self.is_streaming: bool = False
        self.parse_error: str | None = None

    def add_chunk(self, chunk: StructuredChunk) -> bool:
        """添加工具调用块 - 支持流式处理"""
        if not isinstance(chunk, StructuredActionChunk):
            return False

        # 确保Component上记录下来，出错的这个标志
        if not self.parse_error and chunk.parse_error:
            self.parse_error = chunk.raw_content

        # 检查是否为流式开始
        if chunk.is_streaming_start():
            self.tool_name = chunk.tool_name
            self.params = chunk.params.copy()
            self.raw_content = chunk.raw_content
            self.action_id = chunk.id
            self.stream_param = chunk.stream_param
            self.streaming_content = ""
            self.is_streaming = True
            self.status = ComponentStatus.STREAMING
            return False  # 还未完成

        # 检查是否为流式数据
        elif chunk.is_streaming_data():
            if chunk.id == self.action_id and self.is_streaming:
                self.streaming_content += chunk.content or ""
                return False  # 还未完成
            else:
                # ID不匹配或不在流式状态，忽略
                return False

        # 检查是否为流式结束
        elif chunk.is_streaming_end():
            if chunk.id == self.action_id and self.is_streaming:
                # 将流式内容添加到参数中（如果还没有添加的话）
                if self.stream_param and self.stream_param not in self.params:
                    self.params[self.stream_param] = self.streaming_content

                # 重构完整的raw_content，保持正确的工具调用格式
                self._rebuild_raw_content()

                self.is_streaming = False
                self.status = ComponentStatus.COMPLETE
                self.end_time = time.time()
                return True  # 完成
            else:
                # ID不匹配或不在流式状态，忽略
                return False

        # 传统的完整ActionChunk
        elif chunk.is_complete():
            self.tool_name = chunk.tool_name
            self.params = chunk.params
            self.raw_content = chunk.raw_content
            self.status = ComponentStatus.COMPLETE
            self.end_time = time.time()
            return True  # 完成

        return False

    def _rebuild_raw_content(self):
        """重构完整的raw_content，用于流式Action完成后"""
        if not self.tool_name:
            return

        # 构建属性部分
        attrs = [f'tool="{self.tool_name}"']

        # 添加非流式参数作为属性
        for key, value in self.params.items():
            if key != self.stream_param:  # 排除流式参数
                attrs.append(f'{key}="{value}"')

        # 如果有流式参数，添加@标记
        if self.stream_param:
            attrs.append(f"@{self.stream_param}")

        # 构建完整的raw_content
        if self.stream_param and self.stream_param in self.params:
            # 流式格式：<action tool="xxx" @content>streaming_content</action>
            stream_content = self.params[self.stream_param]
            self.raw_content = f"<action {' '.join(attrs)}>{stream_content}</action>"
        else:
            # 非流式格式：<action tool="xxx" param="value"></action>
            self.raw_content = f"<action {' '.join(attrs)}></action>"

    def to_dict(self) -> dict:
        result = {
            "type": "action",
            "tool_name": self.tool_name,
            "params": self.params,
            "raw_content": self.raw_content,
            "status": self.status.value,
        }

        # 添加流式信息
        if self.is_streaming or self.action_id:
            result.update(
                {
                    "action_id": self.action_id,
                    "stream_param": self.stream_param,
                    "streaming_content": self.streaming_content,
                    "is_streaming": self.is_streaming,
                }
            )

        return result


class StructuredObservationComponent(BaseComponent):
    """新的观察结果组件"""

    def __init__(self, tool_name: str = "", result: Any = None):
        super().__init__(ChunkType.OBSERVATION)
        self.tool_name = tool_name
        self.result = result

    def add_chunk(self, chunk: StructuredChunk) -> bool:
        """添加观察结果块"""
        if not isinstance(chunk, StructuredObservationChunk):
            return False

        self.tool_name = chunk.tool_name
        self.result = chunk.result
        self.status = ComponentStatus.COMPLETE
        self.end_time = time.time()
        return True

    def to_dict(self) -> dict:
        return {
            "type": "observation",
            "tool_name": self.tool_name,
            "result": str(self.result),
            "status": self.status.value,
        }


class StructuredFinalAnswerComponent(BaseComponent):
    """新的最终答案组件"""

    def __init__(self, content: str = ""):
        super().__init__(ChunkType.FINAL_ANSWER)
        self.content = content

    def add_chunk(self, chunk: StructuredChunk) -> bool:
        """添加最终答案文本块"""
        if not isinstance(chunk, StructuredFinalAnswerChunk):
            return False

        self.content += chunk.text
        self.status = ComponentStatus.STREAMING
        return False  # 需要外部标记完成

    def mark_complete(self):
        """标记答案完成"""
        self.status = ComponentStatus.COMPLETE
        self.end_time = time.time()

    def to_dict(self) -> dict:
        return {
            "type": "final_answer",
            "content": self.content,
            "status": self.status.value,
            "duration": self.end_time - self.start_time if self.end_time else None,
        }

    @classmethod
    def from_json(cls, data: Dict[str, Any]) -> "StructuredFinalAnswerComponent":
        """从JSON数据重建FinalAnswerComponent"""
        component = cls(content=data.get("content", ""))
        if data.get("status") == "complete":
            component.status = ComponentStatus.COMPLETE
            component.end_time = component.start_time + data.get("duration", 0)
        return component

    def get_render_data(self) -> Dict[str, Any]:
        """获取前端渲染数据"""
        return {
            "type": "Text",
            "props": {"content": self.content, "isFinalAnswer": True},
        }


class StructuredErrorComponent(BaseComponent):
    """新的错误组件"""

    def __init__(self, content: str = "", error_type: str = "general"):
        super().__init__(ChunkType.ERROR)
        self.content = content
        self.error_type = error_type

    def add_chunk(self, chunk: StructuredChunk) -> bool:
        """添加错误块"""
        if not isinstance(chunk, StructuredErrorChunk):
            return False

        self.content = chunk.content
        self.error_type = chunk.error_type
        self.status = ComponentStatus.COMPLETE
        self.end_time = time.time()
        return True

    def to_dict(self) -> dict:
        return {
            "type": "error",
            "content": self.content,
            "error_type": self.error_type,
            "status": self.status.value,
        }


# 组件类型联合
StructuredComponent = Union[
    StructuredThoughtComponent,
    StructuredActionComponent,
    StructuredObservationComponent,
    StructuredFinalAnswerComponent,
    StructuredErrorComponent,
]


# 第三层：Turn（智能体循环）
# ============================================================================


@dataclass
class StructuredTurn:
    """代表智能体的一次完整循环（思考-行动-观察）"""

    turn_id: int
    components: List[BaseComponent] = field(default_factory=list)
    status: ComponentStatus = ComponentStatus.PENDING
    start_time: float = field(default_factory=time.time)
    end_time: Optional[float] = None

    def add_component(self, component: BaseComponent):
        """添加组件到当前循环"""
        self.components.append(component)
        if component.status == ComponentStatus.STREAMING:
            self.status = ComponentStatus.STREAMING

    def mark_complete(self):
        """标记循环完成"""
        self.status = ComponentStatus.COMPLETE
        self.end_time = time.time()

        # 确保所有未完成的组件都被标记为完成
        for component in self.components:
            if component.status == ComponentStatus.STREAMING:
                if hasattr(component, "mark_complete"):
                    component.mark_complete()

    def get_components_by_type(self, component_type: ChunkType) -> List[BaseComponent]:
        """根据类型获取组件"""
        return [c for c in self.components if c.component_type == component_type]

    def has_action(self) -> bool:
        """检查是否包含工具调用"""
        return len(self.get_components_by_type(ChunkType.ACTION)) > 0

    def to_dict(self) -> dict:
        """转换为字典格式"""
        return {
            "turn_id": self.turn_id,
            "components": [c.to_dict() for c in self.components],
            "status": self.status.value,
            "start_time": self.start_time,
            "end_time": self.end_time,
            "duration": self.end_time - self.start_time if self.end_time else None,
            "has_action": self.has_action(),
        }

    def __str__(self) -> str:
        return f"StructuredTurn(id={self.turn_id}, components={len(self.components)}, status={self.status.value})"


# 第四层：Message（对话消息）
# ============================================================================

MessageRole = Literal["system", "user", "assistant"]


@dataclass
class StructuredMessage:
    """新的对话消息类型，兼容 OpenAI 格式并支持层次化结构"""

    role: MessageRole
    content: str
    turns: List[StructuredTurn] = field(default_factory=list)  # 仅 assistant 消息包含
    timestamp: float = field(default_factory=time.time)

    @classmethod
    def system(cls, content: str) -> "StructuredMessage":
        """创建系统消息"""
        return cls(role="system", content=content)

    @classmethod
    def user(cls, content: str) -> "StructuredMessage":
        """创建用户消息"""
        return cls(role="user", content=content)

    @classmethod
    def assistant(cls, turns: List[StructuredTurn] = None) -> "StructuredMessage":
        """创建助手消息"""
        # 从 turns 构建 content
        content_parts = []
        turns = turns or []

        for turn in turns:
            for component in turn.components:
                if component.component_type == ChunkType.THOUGHT:
                    content_parts.append(f"<thought>{component.content}</thought>")
                elif component.component_type == ChunkType.ACTION:
                    content_parts.append(component.raw_content)
                elif component.component_type == ChunkType.OBSERVATION:
                    content_parts.append(
                        f"<observation>{component.result}</observation>"
                    )
                elif component.component_type == ChunkType.FINAL_ANSWER:
                    if any(t.has_action() for t in turns):
                        content_parts.append(
                            f"<final_answer>{component.content}</final_answer>"
                        )
                    else:
                        content_parts.append(component.content)

        content = "".join(content_parts)
        return cls(role="assistant", content=content, turns=turns)

    def to_openai_format(self) -> dict:
        """转换为 OpenAI API 格式"""
        return {"role": self.role, "content": self.content}

    def to_detailed_dict(self) -> dict:
        """转换为详细的字典格式，包含所有结构化信息"""
        result = {
            "role": self.role,
            "content": self.content,
            "timestamp": self.timestamp,
        }

        if self.role == "assistant" and self.turns:
            result["turns"] = [turn.to_dict() for turn in self.turns]
            result["turn_count"] = len(self.turns)
            result["action_count"] = sum(1 for turn in self.turns if turn.has_action())

        return result

    def __str__(self) -> str:
        turn_info = f", turns={len(self.turns)}" if self.turns else ""
        return f"StructuredMessage(role='{self.role}', content='{self.content[:50]}...'{turn_info})"


# ============================================================================
# 类型转换和兼容性支持
# ============================================================================


def convert_legacy_to_structured(legacy_chunk: LegacyChunk) -> StructuredChunk:
    """将传统类型转换为新的结构化类型"""
    if isinstance(legacy_chunk, ThoughtChunk):
        return StructuredThoughtChunk(text=legacy_chunk.text)
    elif isinstance(legacy_chunk, Action):
        return StructuredActionChunk(
            tool_name=legacy_chunk.tool_name,
            params=legacy_chunk.params,
            raw_content=legacy_chunk.raw_content,
        )
    elif isinstance(legacy_chunk, Observation):
        return StructuredObservationChunk(
            tool_name=legacy_chunk.tool_name, result=legacy_chunk.result
        )
    elif isinstance(legacy_chunk, FinalAnswerChunk):
        return StructuredFinalAnswerChunk(text=legacy_chunk.text)
    elif isinstance(legacy_chunk, ErrorMessage):
        return StructuredErrorChunk(content=legacy_chunk.content)
    else:
        raise ValueError(f"Unknown legacy chunk type: {type(legacy_chunk)}")


def convert_structured_to_legacy(structured_chunk: StructuredChunk) -> LegacyChunk:
    """将新的结构化类型转换为传统类型（向后兼容）"""
    if isinstance(structured_chunk, StructuredThoughtChunk):
        return ThoughtChunk(text=structured_chunk.text)
    elif isinstance(structured_chunk, StructuredActionChunk):
        return Action(
            tool_name=structured_chunk.tool_name,
            params=structured_chunk.params,
            raw_content=structured_chunk.raw_content,
        )
    elif isinstance(structured_chunk, StructuredObservationChunk):
        return Observation(
            tool_name=structured_chunk.tool_name, result=structured_chunk.result
        )
    elif isinstance(structured_chunk, StructuredFinalAnswerChunk):
        return FinalAnswerChunk(text=structured_chunk.text)
    elif isinstance(structured_chunk, StructuredErrorChunk):
        return ErrorMessage(content=structured_chunk.content)
    else:
        raise ValueError(f"Unknown structured chunk type: {type(structured_chunk)}")


# ============================================================================
# 类型别名和导出
# ============================================================================

# 为了保持向后兼容性，保留原有的类型别名
# 同时提供新的结构化类型别名

# 传统类型别名（向后兼容 - 已弃用）
# 警告：这些类型已弃用，请使用新的结构化类型
LegacyMessage = Message
LegacyThoughtChunk = ThoughtChunk
LegacyAction = Action
LegacyObservation = Observation
LegacyFinalAnswerChunk = FinalAnswerChunk
LegacyErrorMessage = ErrorMessage

# 新的结构化类型别名
NewMessage = StructuredMessage
NewThoughtChunk = StructuredThoughtChunk
NewActionChunk = StructuredActionChunk
NewObservationChunk = StructuredObservationChunk
NewFinalAnswerChunk = StructuredFinalAnswerChunk
NewErrorChunk = StructuredErrorChunk
NewTurn = StructuredTurn

# 组件类型别名
ThoughtComponent = StructuredThoughtComponent
ActionComponent = StructuredActionComponent
ObservationComponent = StructuredObservationComponent
FinalAnswerComponent = StructuredFinalAnswerComponent
ErrorComponent = StructuredErrorComponent

# 通用类型别名
BaseChunk = StructuredChunk
Turn = StructuredTurn
