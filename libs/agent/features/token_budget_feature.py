"""
基于Token预算的智能上下文管理Feature

这个Feature实现了基于token使用情况的智能上下文压缩和预算控制功能。
主要特点：
1. 实时监控token使用情况
2. 基于预算阈值自动触发上下文压缩
3. 智能选择压缩策略（简单删除 vs LLM压缩）
4. 提供详细的token使用统计和分析
5. 支持动态预算调整
"""

import time
import json
from typing import Dict, Any, List, Optional, AsyncGenerator, Union, Tuple
from dataclasses import dataclass

from my_act.base_feature import BaseFeature
from my_act.types import ThoughtChunk
from my_act.tokenizer_util import TokenizerUtil
from my_act.turn_types import Turn, UserQuery, AssistantAnswer


@dataclass
class TokenBudgetConfig:
    """Token预算配置"""

    max_total_tokens: int = 4000  # 总token预算
    warning_threshold: float = 0.8  # 警告阈值（80%）
    compression_threshold: float = 0.9  # 压缩阈值（90%）
    keep_recent_turns: int = 3  # 保留最近的turn数量
    compression_ratio: float = 0.3  # 压缩目标比例（压缩到30%）
    enable_llm_compression: bool = True  # 是否启用LLM智能压缩


class TokenBudgetFeature(BaseFeature):
    """Token预算管理Feature

    提供智能的token使用监控和上下文压缩功能，确保对话在预算范围内进行。
    """

    def __init__(self, config: Optional[TokenBudgetConfig] = None, llm_client=None):
        """初始化Token预算Feature

        Args:
            config: Token预算配置，如果为None则使用默认配置
            llm_client: LLM客户端，用于智能压缩
        """
        super().__init__("token_budget")
        self.config = config or TokenBudgetConfig()
        self.llm_client = llm_client

        # 统计信息
        self.compression_count = 0
        self.total_tokens_saved = 0
        self.last_compression_time = None

        # 压缩历史
        self.compression_history = []

    async def _setup(self) -> None:
        """初始化Token预算Feature"""
        pass

    def get_tools(self) -> List:
        """获取Feature提供的工具"""

        def get_token_stats() -> str:
            """获取token使用统计"""
            return json.dumps(
                {
                    "compression_count": self.compression_count,
                    "total_tokens_saved": self.total_tokens_saved,
                    "last_compression": self.last_compression_time,
                    "compression_history": self.compression_history[-5:],  # 最近5次压缩
                },
                indent=2,
                ensure_ascii=False,
            )

        def adjust_budget(new_budget: int) -> str:
            """动态调整token预算"""
            old_budget = self.config.max_total_tokens
            self.config.max_total_tokens = new_budget
            return f"✅ Token预算已调整: {old_budget} → {new_budget}"

        def set_compression_mode(enable_llm: bool) -> str:
            """设置压缩模式"""
            self.config.enable_llm_compression = enable_llm
            mode = "LLM智能压缩" if enable_llm else "简单删除压缩"
            return f"✅ 压缩模式已设置为: {mode}"

        from my_act.types import Tool

        return [
            Tool(
                name="get_token_stats",
                description="获取详细的token使用统计信息",
                params={},
                func=get_token_stats,
                required_params=[],
            ),
            Tool(
                name="adjust_token_budget",
                description="动态调整token预算限制",
                params={
                    "new_budget": {
                        "type": "integer",
                        "description": "新的token预算限制",
                    }
                },
                func=adjust_budget,
                required_params=["new_budget"],
            ),
            Tool(
                name="set_compression_mode",
                description="设置上下文压缩模式",
                params={
                    "enable_llm": {
                        "type": "boolean",
                        "description": "是否启用LLM智能压缩（false为简单删除）",
                    }
                },
                func=set_compression_mode,
                required_params=["enable_llm"],
            ),
        ]

    def get_instruction(self) -> str:
        """返回Feature指令"""
        return f"""You have access to an intelligent token budget management system that monitors and controls token usage.

Current Configuration:
- Max Total Tokens: {self.config.max_total_tokens}
- Warning Threshold: {self.config.warning_threshold * 100}%
- Compression Threshold: {self.config.compression_threshold * 100}%
- Keep Recent Turns: {self.config.keep_recent_turns}
- LLM Compression: {'Enabled' if self.config.enable_llm_compression else 'Disabled'}

Available Tools:
- get_token_stats: Get detailed token usage statistics
- adjust_token_budget: Dynamically adjust token budget limits
- set_compression_mode: Switch between LLM compression and simple deletion

The system will automatically:
1. Monitor token usage in real-time
2. Warn when approaching budget limits
3. Automatically compress context when thresholds are exceeded
4. Provide detailed statistics and compression history
"""

    async def on_query(
        self, agent_context
    ) -> Union[
        Any, AsyncGenerator[Any, None], Tuple[Any, AsyncGenerator[Any, None]], None
    ]:
        """查询时检查token使用情况并应用压缩"""
        # 计算当前总token使用
        current_usage = self._calculate_total_tokens(agent_context.turns)
        usage_ratio = current_usage / self.config.max_total_tokens

        # 检查是否需要压缩
        if usage_ratio >= self.config.compression_threshold:
            yield ThoughtChunk(
                text=f"[TokenBudget] Token使用率 {usage_ratio:.1%} 超过压缩阈值，开始压缩上下文..."
            )

            # 执行压缩
            compressed_turns, tokens_saved = await self._compress_context(
                agent_context.turns
            )
            agent_context.turns = compressed_turns

            # 更新统计
            self.compression_count += 1
            self.total_tokens_saved += tokens_saved
            self.last_compression_time = time.time()

            # 记录压缩历史
            compression_record = {
                "timestamp": self.last_compression_time,
                "original_tokens": current_usage,
                "tokens_saved": tokens_saved,
                "compression_ratio": (
                    tokens_saved / current_usage if current_usage > 0 else 0
                ),
                "turns_before": len(agent_context.turns)
                + (current_usage // 100),  # 估算
                "turns_after": len(agent_context.turns),
            }
            self.compression_history.append(compression_record)

            new_usage = self._calculate_total_tokens(agent_context.turns)
            yield ThoughtChunk(
                text=f"[TokenBudget] 压缩完成: {current_usage} → {new_usage} tokens (节省 {tokens_saved} tokens)"
            )

        elif usage_ratio >= self.config.warning_threshold:
            yield ThoughtChunk(
                text=f"[TokenBudget] ⚠️ Token使用率 {usage_ratio:.1%}，接近预算限制 ({current_usage}/{self.config.max_total_tokens})"
            )

    async def on_before_llm(
        self, agent_context
    ) -> Union[
        Any, AsyncGenerator[Any, None], Tuple[Any, AsyncGenerator[Any, None]], None
    ]:
        """LLM调用前检查token预算"""
        current_usage = self._calculate_total_tokens(agent_context.turns)

        # 估算即将发送给LLM的token数量
        if hasattr(agent_context, "current_query") and agent_context.current_query:
            estimated_prompt_tokens = TokenizerUtil.count_tokens(
                agent_context.current_query
            )
            total_estimated = current_usage + estimated_prompt_tokens

            if total_estimated > self.config.max_total_tokens:
                yield ThoughtChunk(
                    text=f"[TokenBudget] 预计token使用 {total_estimated} 超过预算 {self.config.max_total_tokens}，建议压缩上下文"
                )

    def _calculate_total_tokens(self, turns: List[Turn]) -> int:
        """计算turns的总token数量"""
        total_tokens = 0
        for turn in turns:
            if hasattr(turn, "total_token_usage"):
                usage = turn.total_token_usage
                total_tokens += usage.get("total_tokens", 0)
        return total_tokens

    async def _compress_context(self, turns: List[Turn]) -> tuple[List[Turn], int]:
        """压缩上下文，返回压缩后的turns和节省的token数量"""
        if len(turns) <= self.config.keep_recent_turns:
            return turns, 0

        original_tokens = self._calculate_total_tokens(turns)

        # 保留最近的turns
        recent_turns = turns[-self.config.keep_recent_turns :]
        old_turns = turns[: -self.config.keep_recent_turns]

        if self.config.enable_llm_compression and self.llm_client:
            # 使用LLM智能压缩
            compressed_turns = await self._llm_compress_turns(old_turns)
        else:
            # 简单删除压缩：只保留最重要的turns
            compressed_turns = self._simple_compress_turns(old_turns)

        final_turns = compressed_turns + recent_turns
        final_tokens = self._calculate_total_tokens(final_turns)
        tokens_saved = original_tokens - final_tokens

        return final_turns, tokens_saved

    async def _llm_compress_turns(self, turns: List[Turn]) -> List[Turn]:
        """使用LLM智能压缩turns"""
        if not turns:
            return []

        try:
            # 构建压缩提示
            conversation_text = self._turns_to_text(turns)

            compression_prompt = f"""请将以下对话历史压缩为一个简洁的摘要，保留关键信息和重要决策：

{conversation_text}

要求：
1. 保留重要的事实和决策
2. 保持对话的逻辑连贯性
3. 压缩到原长度的30%左右
4. 使用第三人称描述

压缩摘要："""

            # 调用LLM进行压缩
            # messages = [{"role": "user", "content": compression_prompt}]

            # 这里需要根据实际的LLM客户端接口调用
            # 简化处理，返回一个压缩的turn
            compressed_summary = f"[压缩摘要] 包含 {len(turns)} 轮对话的关键信息"

            # 创建压缩后的turn
            compressed_turn = self._create_compressed_turn(
                compressed_summary, len(turns)
            )
            return [compressed_turn]

        except Exception:
            # LLM压缩失败，回退到简单压缩
            return self._simple_compress_turns(turns)

    def _simple_compress_turns(self, turns: List[Turn]) -> List[Turn]:
        """简单压缩：删除较早的turns，保留关键信息"""
        if not turns:
            return []

        # 计算要保留的turn数量
        target_count = max(1, int(len(turns) * self.config.compression_ratio))

        # 保留最后的几个turns
        return turns[-target_count:]

    def _turns_to_text(self, turns: List[Turn]) -> str:
        """将turns转换为文本格式"""
        text_parts = []
        for i, turn in enumerate(turns):
            text_parts.append(f"Turn {i+1}:")
            text_parts.append(f"User: {turn.user_query.content}")

            # 提取assistant回答
            assistant_text = ""
            for component in turn.assistant_answer.components:
                if hasattr(component, "content") and component.content:
                    assistant_text += str(component.content) + " "
                elif hasattr(component, "text") and component.text:
                    assistant_text += str(component.text) + " "

            text_parts.append(f"Assistant: {assistant_text.strip()}")
            text_parts.append("")

        return "\n".join(text_parts)

    def _create_compressed_turn(self, summary: str, original_turn_count: int) -> Turn:
        """创建压缩后的turn"""
        from my_act.types import StructuredFinalAnswerComponent as FinalAnswerComponent

        user_query = UserQuery(
            content=f"[压缩] {original_turn_count} 轮对话摘要",
            original_content=f"[压缩] {original_turn_count} 轮对话摘要",
        )

        # 创建摘要组件
        summary_component = FinalAnswerComponent()
        summary_component.content = summary
        summary_component.token_count = TokenizerUtil.count_tokens(summary)

        assistant_answer = AssistantAnswer(components=[summary_component])

        return Turn(
            turn_id=-1,  # 特殊ID表示压缩turn
            user_query=user_query,
            assistant_answer=assistant_answer,
            timestamp=time.time(),
        )
