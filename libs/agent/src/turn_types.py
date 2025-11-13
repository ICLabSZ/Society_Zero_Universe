"""
Turn 相关的数据结构定义
"""

from dataclasses import dataclass, field, asdict
from typing import List, Dict, Any, Optional
import time
from .types import ChunkType
from .user_attachments import (
    AttachmentFactory,
    UserAttachment,
    attachments_to_dicts,
    render_user_prompt,
)


@dataclass
class TokenCalculationConfig:
    """Token计算配置"""

    include_system_tokens: bool = True  # 是否包含system prompt token
    include_feature_instructions: bool = True  # 是否包含Feature指令token
    include_context_tokens: bool = True  # 是否包含上下文token
    include_user_input_tokens: bool = True  # 是否包含用户输入token


@dataclass
class PayloadChunk:
    """用于传递非核心流程数据的通用Chunk

    支持语法：PayloadChunk("token_usage", turn_index=0, turn_input_tokens=100, ...)
    第一个参数是payload类型，剩余的命名参数都设置为payload字典
    """

    chunk_type: ChunkType = ChunkType.PAYLOAD
    payload_type: str = ""
    payload: Dict[str, Any] = field(default_factory=dict)
    timestamp: float = field(default_factory=lambda: time.time())

    def __init__(self, payload_type: str, **kwargs):
        """创建PayloadChunk实例

        Args:
            payload_type: payload类型（如"token_usage"）
            **kwargs: 所有其他参数都会放入payload字典中
        """
        self.chunk_type = ChunkType.PAYLOAD
        self.payload_type = payload_type
        self.payload = kwargs
        self.timestamp = time.time()

    def to_frontend_dict(self) -> Dict[str, Any]:
        """序列化 payload 块。"""

        data = {"type": self.payload_type, "timestamp": self.timestamp}
        data.update(self.payload)
        return data


@dataclass
class LLMCallMetrics:
    """单次LLM调用的详细指标

    Token分类说明：
    - prompt_tokens: 发送给LLM的总输入tokens（包含system prompt + 历史 + 当前输入）
    - completion_tokens: LLM生成的输出tokens
    - total_tokens: prompt_tokens + completion_tokens（实际LLM调用成本）
    - system_prompt_tokens: 系统提示词占用的tokens（从prompt_tokens中分离出来）
    - user_tokens: 纯用户查询的tokens（当前用户输入）
    - agent_tokens: 助手响应的tokens（当前AI输出）
    - history_tokens: 历史对话的tokens（prompt中除了system和当前用户输入的部分）
    """

    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    call_timestamp: float = field(default_factory=time.time)

    # Extended token breakdown for better compression control
    system_prompt_tokens: int = 0  # System prompt tokens (part of prompt_tokens)
    user_tokens: int = 0           # Current user query tokens
    agent_tokens: int = 0          # Current assistant response tokens
    history_tokens: int = 0        # Historical conversation tokens

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass
class UserQuery:
    """用户查询"""

    content: str
    original_content: str
    token_count: Optional[int] = None  # 用户输入的token数量
    timestamp: float = field(default_factory=time.time)
    metadata: Dict[str, Any] = field(default_factory=dict)
    attachments: List[UserAttachment] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        data = asdict(self)
        data["attachments"] = attachments_to_dicts(self.attachments)
        return data

    def get_content_with_attachments(self) -> str:
        """生成包含附件信息的最终提示内容。"""
        return render_user_prompt(self.content, self.attachments)

    @classmethod
    def from_dict(cls, payload: Dict[str, Any]) -> "UserQuery":
        attachments_payload = payload.get("attachments") or []
        attachments = AttachmentFactory.from_iterable(attachments_payload)
        return cls(
            content=payload.get("content", ""),
            original_content=payload.get("original_content", payload.get("content", "")),
            token_count=payload.get("token_count"),
            timestamp=payload.get("timestamp", time.time()),
            metadata=dict(payload.get("metadata", {})),
            attachments=attachments,
        )


@dataclass
class AssistantAnswer:
    """助手回答"""

    components: List[Any] = field(default_factory=list)
    final_content: str = ""
    timestamp: float = field(default_factory=time.time)
    metadata: Dict[str, Any] = field(default_factory=dict)

    def get_final_content(self) -> str:
        if self.final_content:
            return self.final_content
        content_parts = []
        for component in self.components:
            if hasattr(component, "content"):
                content_parts.append(component.content)
            elif hasattr(component, "text"):
                content_parts.append(component.text)
        self.final_content = "\n".join(content_parts) if content_parts else ""
        return self.final_content

    def invalidate_cache(self):
        self.final_content = ""

    def to_dict(self) -> Dict[str, Any]:
        return {
            "components": [c.to_dict() for c in self.components],
            "final_content": self.get_final_content(),
            "timestamp": self.timestamp,
            "metadata": self.metadata,
        }


@dataclass
class Turn:
    """一个完整的对话回合"""

    turn_id: int
    user_query: UserQuery
    assistant_answer: AssistantAnswer
    timestamp: float = field(default_factory=time.time)
    metadata: Dict[str, Any] = field(default_factory=dict)
    llm_calls: List[LLMCallMetrics] = field(default_factory=list)  # LLM调用记录

    def to_dict(self) -> Dict[str, Any]:
        return {
            "turn_id": self.turn_id,
            "user_query": self.user_query.to_dict(),
            "assistant_answer": self.assistant_answer.to_dict(),
            "timestamp": self.timestamp,
            "metadata": self.metadata,
            "llm_calls": [call.to_dict() for call in self.llm_calls],
        }

    @property
    def total_token_usage(self) -> Dict[str, int]:
        """计算Turn的对话占用情况（用于压缩判断）

        返回详细的token分类，用于精确的压缩控制：
        - total_tokens: 对话占用总量（用户消息 + 助手回答）
        - user_agent_tokens: 纯用户查询+助手响应tokens（用于压缩阈值判断）
        - user_tokens: 用户消息占用
        - agent_tokens: 助手回答占用
        - history_tokens: 历史对话占用（从最后一次LLM调用获取）
        - system_prompt_tokens: 系统提示词占用（从最后一次LLM调用获取）
        """
        from .tokenizer_util import TokenizerUtil

        # 计算用户消息占用
        user_tokens = TokenizerUtil.count_tokens(self.user_query.content) if self.user_query.content else 0

        # 计算助手回答占用（所有Component的token数之和）
        agent_tokens = 0
        for component in self.assistant_answer.components:
            if hasattr(component, "token_count") and component.token_count is not None:
                agent_tokens += component.token_count
            else:
                # 如果Component没有token_count，动态计算
                if hasattr(component, "content") and component.content:
                    agent_tokens += TokenizerUtil.count_tokens(component.content)
                elif hasattr(component, "raw_content") and component.raw_content:
                    agent_tokens += TokenizerUtil.count_tokens(component.raw_content)
                elif hasattr(component, "result"):
                    agent_tokens += TokenizerUtil.count_tokens(str(component.result))

        # 从最后一次LLM调用获取系统和历史token（这些是固定开销）
        system_prompt_tokens = 0
        history_tokens = 0
        if self.llm_calls:
            last_call = self.llm_calls[-1]
            system_prompt_tokens = getattr(last_call, 'system_prompt_tokens', 0)
            history_tokens = getattr(last_call, 'history_tokens', 0)

        # 对话占用总量 = 用户消息 + 助手回答
        total_tokens = user_tokens + agent_tokens

        # 计算API消耗（用于成本统计）
        api_input_tokens = sum(call.prompt_tokens for call in self.llm_calls)
        api_output_tokens = sum(call.completion_tokens for call in self.llm_calls)
        api_total_tokens = api_input_tokens + api_output_tokens

        return {
            # 核心分类（用于压缩逻辑）- 基于对话占用
            "total_tokens": total_tokens,                    # 对话占用总量
            "system_prompt_tokens": system_prompt_tokens,    # 系统提示词占用
            "user_tokens": user_tokens,                      # 用户消息占用
            "agent_tokens": agent_tokens,                    # 助手回答占用
            "history_tokens": history_tokens,                # 历史对话占用
            "user_agent_tokens": user_tokens + agent_tokens, # 用户+助手占用（压缩阈值依据）

            # API消耗分类（用于成本统计）
            "api_input_tokens": api_input_tokens,            # API输入消耗
            "api_output_tokens": api_output_tokens,          # API输出消耗
            "api_total_tokens": api_total_tokens,            # API总消耗

            # 传统别名（向后兼容）
            "input_tokens": api_input_tokens,                # 别名
            "output_tokens": api_output_tokens,              # 别名
            "prompt_tokens": api_input_tokens,               # 别名
            "completion_tokens": api_output_tokens,          # 别名
        }

    @property
    def component_token_breakdown(self) -> Dict[str, int]:
        """按组件类型分解token使用情况"""
        breakdown = {}
        for component in self.assistant_answer.components:
            if hasattr(component, "token_count") and component.token_count is not None:
                comp_type = component.component_type.value
                breakdown[comp_type] = (
                    breakdown.get(comp_type, 0) + component.token_count
                )
        return breakdown

    def add_llm_call_metrics(self, metrics: LLMCallMetrics) -> None:
        """添加LLM调用指标"""
        self.llm_calls.append(metrics)

    def to_messages(self) -> List[Dict[str, Any]]:
        messages = []
        if self.user_query.content:
            content = self.user_query.get_content_with_attachments()
            messages.append({"role": "user", "content": content})
        assistant_content = self._build_structured_assistant_content()
        if assistant_content:
            messages.append({"role": "assistant", "content": assistant_content})
        return messages

    def _build_structured_assistant_content(self) -> str:
        content_parts = []
        for component in self.assistant_answer.components:
            formatted_content = self._format_component(component)
            if formatted_content:
                content_parts.append(formatted_content)
        return "".join(content_parts) if content_parts else ""

    def _format_component(self, component) -> str:
        if component.component_type.value == "thought":
            content = getattr(component, "content", "")
            return f"<thought>{content}</thought>" if content else ""
        elif component.component_type.value == "action":
            raw_content = getattr(component, "raw_content", "")
            if raw_content.strip():
                return raw_content
            tool_name = getattr(component, "tool_name", "")
            params = getattr(component, "params", {})
            if tool_name and params:
                import json

                params_json = json.dumps(params, ensure_ascii=False)
                return f'<action tool="{tool_name}">{params_json}</action>'
            elif tool_name:
                return f'<action tool="{tool_name}"></action>'
            return ""
        elif component.component_type.value == "observation":
            tool_name = getattr(component, "tool_name", "")
            result = getattr(component, "result", "")
            if tool_name and result:
                return f"<observation>{tool_name}: {result}</observation>"
            else:
                return f"<observation>{result}</observation>"
        elif component.component_type.value == "final_answer":
            return getattr(component, "content", "")
        elif component.component_type.value == "error":
            content = getattr(component, "content", "")
            return f"<error>{content}</error>" if content else ""
        if hasattr(component, "content"):
            return component.content
        elif hasattr(component, "text"):
            return component.text
        elif hasattr(component, "raw_content"):
            return component.raw_content
        return ""

    def is_complete(self) -> bool:
        return bool(self.user_query.content) and bool(
            self.assistant_answer.get_final_content()
        )


def create_turn(
    turn_id: int,
    user_content: str,
    original_content: str | None = None,
    attachments: Optional[List[UserAttachment]] = None,
) -> Turn:
    # 计算用户输入的token数量
    from .tokenizer_util import TokenizerUtil

    token_count = TokenizerUtil.count_tokens(user_content)

    user_query = UserQuery(
        content=user_content,
        original_content=original_content or user_content,
        token_count=token_count,
        attachments=list(attachments or []),
    )
    assistant_answer = AssistantAnswer()
    return Turn(
        turn_id=turn_id, user_query=user_query, assistant_answer=assistant_answer
    )
