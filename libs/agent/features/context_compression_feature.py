"""
基于新 Turn 系统的上下文压缩 Feature

这个 Feature 实现了智能的对话历史压缩功能，当对话超过指定轮次时，
会使用 LLM 将较早的 turns 压缩为摘要，保持上下文的关键信息同时减少token使用。

主要功能：
1. 监控 turns 数量，当超过阈值时触发压缩
2. 使用 LLM 将多个 turns 压缩为一个摘要 turn
3. 保留最近的重要 turns
4. 自动更新 agent_context.turns
"""

import time
from typing import Dict, Any, List, Optional

from my_act.base_feature import BaseFeature
from my_act.types import ThoughtChunk


class ContextCompressionFeature(BaseFeature):
    """基于新 Turn 系统的上下文压缩 Feature

    当 turns 数量超过阈值时，使用 LLM 自动压缩早期 turns，
    保持重要信息的同时减少上下文长度。
    """

    def __init__(
        self, max_turns: int = 8, keep_recent: int = 3, llm_client: Optional[Any] = None
    ):
        """初始化上下文压缩 Feature。

        Args:
            max_turns: 触发压缩的最大 turns 数量
            keep_recent: 保留的最近 turns 数量
            llm_client: 可选的 LLM 客户端，如果不提供则从 AgentContext 获取
        """
        super().__init__("context_compression")
        self.max_turns = max_turns
        self.keep_recent = keep_recent
        self.compression_count = 0
        self._llm_client = llm_client

        # Feature 内部状态：维护单一的累积压缩记录
        self._current_compression: Optional[Dict[str, Any]] = None  # 当前的累积压缩记录
        self._compression_history = []  # 历史压缩记录（可选保留）
        self._last_session_turn_count = 0  # 上次处理的 Session turns 数量

    async def _setup(self) -> None:
        """初始化压缩 Feature"""
        pass

    async def on_query(self, agent_context):
        """查询时应用压缩状态

        根据当前的累积压缩记录，将 AgentContext.turns 转换为压缩后的版本
        """
        if not self._current_compression:
            # 没有压缩记录，不需要处理
            return

        # 应用压缩：用累积压缩的 turn 替换对应的原始 turns
        compressed_turns = self._apply_compression_to_turns(agent_context.turns)
        agent_context.turns = compressed_turns

        compressed_range = self._current_compression["compressed_range"]
        yield ThoughtChunk(
            text=f"[Compression] 应用累积压缩: 索引 {compressed_range} → 压缩摘要"
        )

        # async def output():

        # return output()

    def get_instruction(self) -> str:
        """返回 Feature 指令"""
        return f"""You have access to an intelligent context compression system that automatically manages conversation history.

The system monitors turns count and compresses older turns when exceeding {self.max_turns} turns, keeping the most recent {self.keep_recent} turns intact.

Current settings: max_turns={self.max_turns}, keep_recent={self.keep_recent}"""

    def get_runtime_context(self) -> Dict[str, Any]:
        """返回运行时上下文"""
        return {
            "max_turns": self.max_turns,
            "keep_recent": self.keep_recent,
            "compression_count": self.compression_count,
            "has_compression": self._current_compression is not None,
            "compression_history": len(self._compression_history),
            "last_session_turn_count": self._last_session_turn_count,
        }

    async def on_turn_finished(self, agent_context):
        """Turn 完成后检查是否需要新的压缩

        核心设计思想：
        1. 记录精确的压缩索引范围 [start_idx, end_idx]
        2. 只在满足条件时创建新的压缩记录
        3. 不直接修改 AgentContext.turns（留给 on_query 处理）
        4. SubContext 感知：在 SubContext 中不执行压缩
        """
        # 检查是否在 SubContext 中
        if agent_context.sub_context:
            # 在 SubContext 中，不执行压缩操作
            return

        # 手动完成当前 turn，将其移动到历史中
        if agent_context.current_turn is not None:
            agent_context.finish_current_turn()

        current_session_turns = len(agent_context.turns)

        # 检查是否需要新的压缩
        if current_session_turns <= self.max_turns:
            self._last_session_turn_count = current_session_turns
            return

        # 检查是否有新的 turns 需要压缩
        if current_session_turns <= self._last_session_turn_count:
            # 没有新的 turns，不需要处理
            return

        # 计算需要压缩的范围
        # 策略：累积压缩 - 将现有压缩 + 新的 turns 合并为一个新的压缩

        # 计算当前未压缩的 turns 范围
        if self._current_compression:
            # 已有压缩，计算从压缩结束后的 turns
            compressed_end = self._current_compression["compressed_range"][1]
            uncompressed_start = compressed_end + 1
        else:
            # 没有压缩，从头开始
            uncompressed_start = 0

        uncompressed_count = current_session_turns - uncompressed_start

        if uncompressed_count > self.max_turns:
            # 需要累积压缩
            compress_count = uncompressed_count - self.keep_recent
            new_compress_end = uncompressed_start + compress_count - 1

            # 创建累积压缩记录
            await self._create_cumulative_compression(
                agent_context.turns, new_compress_end
            )

            self._last_session_turn_count = current_session_turns

            # 返回压缩信息
            if self._current_compression:
                compressed_range = self._current_compression["compressed_range"]
                yield ThoughtChunk(
                    text=f"[Compression] 累积压缩更新: 索引 [0:{compressed_range[1]+1}] → 新的压缩摘要"
                )
            # async def output():

            return

        self._last_session_turn_count = current_session_turns
        return

    async def _create_cumulative_compression(
        self, full_turns: List[Any], new_end_idx: int
    ) -> None:
        """创建或更新累积压缩记录

        Args:
            full_turns: 完整的 turns 列表
            new_end_idx: 新的压缩结束索引（包含）
        """
        # 提取要压缩的所有 turns（从0到new_end_idx）
        turns_to_compress = full_turns[0 : new_end_idx + 1]

        # 如果已有压缩，需要合并
        if self._current_compression:
            # 保存旧的压缩到历史记录
            self._compression_history.append(self._current_compression.copy())

            # 生成新的累积压缩摘要（包含之前的压缩内容）
            new_turns_count = (
                new_end_idx + 1 - self._current_compression["compressed_range"][1] - 1
            )
            compressed_summary = f"[累积压缩] 原压缩内容 + {new_turns_count} 轮新对话 (总计 {new_end_idx + 1} 轮)"
        else:
            # 首次压缩
            compressed_summary = f"[首次压缩] 包含 {len(turns_to_compress)} 轮对话 (索引 0-{new_end_idx})"

        # 创建压缩的 turn
        compressed_turn = self._create_compressed_turn(
            compressed_summary, len(turns_to_compress)
        )

        # 更新当前压缩记录
        self._current_compression = {
            "compressed_turn": compressed_turn,
            "compressed_range": [0, new_end_idx],  # 总是从0开始
            "summary": compressed_summary,
            "timestamp": time.time(),
            "original_turn_count": len(turns_to_compress),
        }

        self.compression_count += 1

    def _apply_compression_to_turns(self, full_turns: List[Any]) -> List[Any]:
        """根据当前累积压缩记录将完整的 turns 转换为压缩版本

        Args:
            full_turns: 完整的 turns 列表

        Returns:
            应用压缩后的 turns 列表
        """
        if not self._current_compression:
            return full_turns

        # 获取压缩范围
        compressed_range = self._current_compression["compressed_range"]
        compressed_turn = self._current_compression["compressed_turn"]

        # 构建结果：压缩turn + 剩余的未压缩turns
        result_turns = [compressed_turn]

        # 添加压缩范围之后的 turns
        remaining_start = compressed_range[1] + 1
        if remaining_start < len(full_turns):
            result_turns.extend(full_turns[remaining_start:])

        return result_turns

    def _simple_compress_turns(self, turns: List[Any]) -> List[Any]:
        """简单压缩策略：只保留最近的 turns"""
        if len(turns) <= self.keep_recent:
            return turns

        # 简单而有效的策略：只保留最近的 turns
        return turns[-self.keep_recent :]

    async def _llm_compress_turns(self, turns: List[Any], llm_client: Any) -> List[Any]:
        """使用 LLM 智能压缩 turns"""
        if len(turns) <= self.keep_recent:
            return turns

        # 分离要压缩的 turns 和要保留的 turns
        turns_to_compress = turns[: -self.keep_recent]
        turns_to_keep = turns[-self.keep_recent :]

        if not turns_to_compress:
            return turns

        try:
            # 生成压缩摘要
            compressed_summary = await self._generate_compression_summary(
                turns_to_compress, llm_client
            )

            # 创建压缩后的 turn
            compressed_turn = self._create_compressed_turn(
                compressed_summary, len(turns_to_compress)
            )

            # 返回压缩后的 turn + 保留的 turns
            return [compressed_turn] + turns_to_keep

        except Exception as e:
            # 如果 LLM 压缩失败，回退到简单压缩
            print(f"LLM 压缩失败，回退到简单压缩: {e}")
            return self._simple_compress_turns(turns)

    async def _generate_compression_summary(
        self, turns: List[Any], llm_client: Any
    ) -> str:
        """使用 LLM 生成压缩摘要"""
        # 构建对话内容
        conversation_content = []
        for i, turn in enumerate(turns):
            if hasattr(turn, "user_query") and hasattr(turn, "assistant_answer"):
                user_content = turn.user_query.content
                assistant_content = turn.assistant_answer.get_final_content()
                conversation_content.append(f"轮次 {i+1}:")
                conversation_content.append(f"用户: {user_content}")
                conversation_content.append(f"助手: {assistant_content}")
                conversation_content.append("")

        conversation_text = "\n".join(conversation_content)

        # 压缩提示词
        compression_prompt = f"""请将以下对话内容压缩为一个简洁的摘要，保留关键信息和重要细节：

{conversation_text}

请生成一个简洁但信息完整的摘要，包含：
1. 用户的主要问题和需求
2. 助手提供的关键信息和解决方案
3. 重要的事实和数据

摘要应该简洁明了，但包含足够的信息以便后续对话能够理解上下文。"""

        # 调用 LLM - 使用智能选择方法，根据性能自动选择最优方式
        messages = [{"role": "user", "content": compression_prompt}]

        # 使用智能选择，优先流式（因为测试显示流式更快）
        summary = await llm_client.chat(messages, temperature=0.1)

        return summary.strip()

    def _create_compressed_turn(self, summary: str, original_turn_count: int) -> Any:
        """创建压缩后的 turn"""
        from my_act.turn_types import Turn, UserQuery, AssistantAnswer
        from my_act.types import StructuredFinalAnswerComponent, ComponentStatus

        # 创建压缩后的用户查询
        compressed_user_query = UserQuery(
            content=f"[压缩摘要 - 原始 {original_turn_count} 轮对话]",
            original_content=f"[压缩摘要 - 原始 {original_turn_count} 轮对话]",
        )

        # 创建包含压缩摘要的 FinalAnswerComponent
        summary_component = StructuredFinalAnswerComponent(content=summary)
        summary_component.status = ComponentStatus.COMPLETE
        summary_component.end_time = time.time()

        # 创建压缩后的助手回答，包含 component
        compressed_assistant_answer = AssistantAnswer()
        compressed_assistant_answer.components = [summary_component]
        # 不设置 final_content，让它从 components 构建

        # 创建压缩后的 turn
        compressed_turn = Turn(
            turn_id=0,  # 压缩 turn 的 ID
            user_query=compressed_user_query,
            assistant_answer=compressed_assistant_answer,
            timestamp=time.time(),
        )

        return compressed_turn

    # def _is_important_turn(self, turn) -> bool:
    #     """判断 turn 是否重要"""
    #     if not hasattr(turn, "assistant_answer"):
    #         return False

    #     # 长内容的 turn 比较重要
    #     final_content = turn.assistant_answer.get_final_content()
    #     if len(final_content) > 200:
    #         return True

    #     # 包含多个组件的 turn 比较重要
    #     if len(turn.assistant_answer.components) > 1:
    #         return True

    #     # 用户查询包含重要关键词
    #     if hasattr(turn, "user_query"):
    #         important_keywords = [
    #             "重要",
    #             "important",
    #             "记住",
    #             "remember",
    #             "保存",
    #             "save",
    #         ]
    #         query_content = turn.user_query.content.lower()
    #         if any(keyword in query_content for keyword in important_keywords):
    #             return True

    #     return False
