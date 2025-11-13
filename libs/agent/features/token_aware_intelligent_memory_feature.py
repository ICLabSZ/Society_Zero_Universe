"""
基于Token的智能记忆Feature

这个Feature继承了IntelligentMemoryFeature的所有功能，并增强了基于token使用量的智能压缩能力。
主要改进：
1. 基于token数量而非turn数量触发压缩
2. 动态计算压缩范围以达到目标token减少量
3. 提供token使用倒计时和节省统计
4. 保持原有的滚动压缩和情景提取机制
"""

import time
import json
from typing import Dict, Any, List, AsyncGenerator
from dataclasses import dataclass, asdict, field

from .intelligent_memory_feature import (
    IntelligentMemoryFeature,
    ConversationMemoryState,
)
from my_act.types import StructuredThoughtChunk
from my_act.tokenizer_util import TokenizerUtil
from my_act.turn_types import PayloadChunk


@dataclass
class TurnUsageRecord:
    """单轮Token使用记录"""

    turn_index: int
    user_input_tokens: int  # 纯用户输入tokens（不含system prompt）
    ai_output_tokens: int  # AI输出tokens
    system_prompt_tokens: int  # system prompt tokens
    timestamp: float

    @property
    def total_conversation_tokens(self) -> int:
        """对话内容tokens（不含system prompt）"""
        return self.user_input_tokens + self.ai_output_tokens

    @property
    def total_tokens(self) -> int:
        """总tokens（含system prompt）"""
        return (
            self.user_input_tokens + self.ai_output_tokens + self.system_prompt_tokens
        )


@dataclass
class TokenCompressionStats:
    """Token压缩统计信息"""

    total_compressions: int = 0
    total_tokens_saved: int = 0
    compression_history: List[Dict[str, Any]] = field(default_factory=list)
    usage_history: List[TurnUsageRecord] = field(
        default_factory=list
    )  # 每轮真实token使用历史

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class TokenAwareIntelligentMemoryFeature(IntelligentMemoryFeature):
    """基于Token的智能记忆Feature

    继承IntelligentMemoryFeature的所有功能，增强了基于token使用量的智能压缩能力。
    """

    def __init__(
        self,
        token_threshold: int = 3000,  # token触发阈值（设置较小用于测试）
        target_tokens_after_compression: int = 1000,  # 压缩后目标token数
        max_compression_turns: int = 10,  # 最大压缩turn数量（安全限制）
        enable_frontend_rendering: bool = True,  # 是否启用前端token渲染
        **kwargs,
    ):
        """初始化Token感知的智能记忆Feature

        Args:
            token_threshold: 触发压缩的token阈值
            target_tokens_after_compression: 压缩后目标token数
            max_compression_turns: 最大压缩turn数量（防止过度压缩）
            **kwargs: 传递给父类的其他参数
        """
        super().__init__(**kwargs)
        self.token_threshold = token_threshold
        self.target_tokens_after_compression = target_tokens_after_compression
        self.max_compression_turns = max_compression_turns
        self.enable_frontend_rendering = enable_frontend_rendering

        # Token统计信息
        self.compression_stats = TokenCompressionStats()

        # 重写Feature名称以区分
        self.name = "token_aware_intelligent_memory"

        # 压缩统计持久化文件路径
        self.stats_file = self.archive_dir / "compression_stats.json"

        # 🔧 确保archive目录存在
        self.archive_dir.mkdir(parents=True, exist_ok=True)

        # 加载已有的压缩统计数据
        self._load_compression_stats()

    def _load_compression_stats(self):
        """加载压缩统计数据"""
        if self.stats_file.exists():
            try:
                with open(self.stats_file, "r", encoding="utf-8") as f:
                    data = json.load(f)

                # 重建usage_history
                usage_history = []
                for record_data in data.get("usage_history", []):
                    usage_history.append(TurnUsageRecord(**record_data))

                self.compression_stats = TokenCompressionStats(
                    total_compressions=data.get("total_compressions", 0),
                    total_tokens_saved=data.get("total_tokens_saved", 0),
                    compression_history=data.get("compression_history", []),
                    usage_history=usage_history,
                )
                print(
                    f"🔍 [DEBUG] 加载压缩统计: {self.compression_stats.total_compressions}次压缩, {self.compression_stats.total_tokens_saved}tokens节省"
                )
            except Exception as e:
                print(f"⚠️ [WARNING] 加载压缩统计失败: {e}")
                self.compression_stats = TokenCompressionStats()

    def _save_compression_stats(self):
        """保存压缩统计数据"""
        try:
            # 确保目录存在
            self.stats_file.parent.mkdir(parents=True, exist_ok=True)

            # 转换usage_history为可序列化格式
            usage_history_data = []
            for record in self.compression_stats.usage_history:
                usage_history_data.append(
                    {
                        "turn_index": record.turn_index,
                        "user_input_tokens": record.user_input_tokens,
                        "ai_output_tokens": record.ai_output_tokens,
                        "system_prompt_tokens": record.system_prompt_tokens,
                        "timestamp": record.timestamp,
                    }
                )

            data = {
                "total_compressions": self.compression_stats.total_compressions,
                "total_tokens_saved": self.compression_stats.total_tokens_saved,
                "compression_history": self.compression_stats.compression_history,
                "usage_history": usage_history_data,
                "last_saved": time.time(),
            }

            with open(self.stats_file, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)

            print(
                f"🔍 [DEBUG] 保存压缩统计: {self.compression_stats.total_compressions}次压缩, {self.compression_stats.total_tokens_saved}tokens节省"
            )
        except Exception as e:
            print(f"⚠️ [WARNING] 保存压缩统计失败: {e}")

    def get_tools(self) -> List:
        """获取Feature提供的工具"""
        # 获取父类的工具
        parent_tools = super().get_tools()

        # 添加token统计工具
        def get_compression_stats() -> str:
            """获取压缩统计信息"""
            stats = self.compression_stats.to_dict()
            return json.dumps(stats, indent=2, ensure_ascii=False)

        def adjust_token_threshold(new_threshold: int) -> str:
            """动态调整token阈值"""
            old_threshold = self.token_threshold
            self.token_threshold = new_threshold
            return f"✅ Token阈值已调整: {old_threshold} → {new_threshold}"

        from my_act.types import Tool

        # 创建新工具
        token_tools = [
            Tool(
                name="get_memory_compression_stats",
                description="获取智能记忆的token压缩统计信息",
                params={},
                func=get_compression_stats,
                required_params=[],
            ),
            # Tool(
            #     name="adjust_memory_token_threshold",
            #     description="动态调整智能记忆的token压缩阈值",
            #     params={
            #         "new_threshold": {
            #             "type": "integer",
            #             "description": "新的token压缩阈值",
            #         }
            #     },
            #     func=adjust_token_threshold,
            #     required_params=["new_threshold"],
            # ),
        ]

        return parent_tools + token_tools

    def get_instruction(self) -> str:
        """返回Feature指令"""
        base_instruction = super().get_instruction()

        token_instruction = f"""

Token-Aware Memory Management:
- Token Threshold: {self.token_threshold} tokens (triggers compression)
- Target After Compression: {self.target_tokens_after_compression} tokens
- Compression Stats: {self.compression_stats.total_compressions} compressions, {self.compression_stats.total_tokens_saved} tokens saved

Available Tools:
- get_memory_compression_stats: Get detailed token compression statistics
- adjust_memory_token_threshold: Dynamically adjust token compression threshold

The system automatically monitors token usage and compresses context when thresholds are exceeded.
"""

        return base_instruction + token_instruction

    def _record_turn_usage(self, agent_context):
        """记录当前turn的token使用到usage history"""
        print(f"🔍 [DEBUG] _record_turn_usage被调用")

        current_turn = agent_context.current_turn
        if not current_turn:
            # 如果没有current_turn，尝试使用turns列表的最后一个
            if not agent_context.turns:
                print(f"🔍 [DEBUG] 没有turns，跳过记录")
                return
            current_turn = agent_context.turns[-1]
            print(f"🔍 [DEBUG] 使用turns列表的最后一个turn")
        else:
            print(f"🔍 [DEBUG] 使用current_turn")

        if not hasattr(current_turn, "total_token_usage"):
            print(f"🔍 [DEBUG] current_turn没有total_token_usage属性，跳过记录")
            return

        turn_usage = current_turn.total_token_usage
        if not turn_usage:
            print(f"🔍 [DEBUG] turn_usage为空，跳过记录")
            return
        turn_index = len(agent_context.turns)  # 当前turn的索引

        # 估算system prompt tokens（假设占总tokens的20%）
        total_tokens = turn_usage.get("total_tokens", 0)
        estimated_system_prompt_tokens = int(total_tokens * 0.2)

        # 计算用户输入和AI输出tokens
        input_tokens = turn_usage.get("input_tokens", 0)
        output_tokens = turn_usage.get("output_tokens", 0)

        # 用户输入tokens = 总输入tokens - system prompt tokens
        user_input_tokens = max(0, input_tokens - estimated_system_prompt_tokens)
        ai_output_tokens = output_tokens

        # 创建usage record
        usage_record = TurnUsageRecord(
            turn_index=turn_index,
            user_input_tokens=user_input_tokens,
            ai_output_tokens=ai_output_tokens,
            system_prompt_tokens=estimated_system_prompt_tokens,
            timestamp=time.time(),
        )

        # 添加到usage history
        self.compression_stats.usage_history.append(usage_record)

        # 🔧 保存压缩统计数据到文件（包含usage_history更新）
        self._save_compression_stats()

        print(
            f"🔍 [DEBUG] 记录Turn {turn_index} usage: 用户输入={user_input_tokens}, AI输出={ai_output_tokens}, 系统提示={estimated_system_prompt_tokens}"
        )

    def _calculate_uncompressed_tokens(
        self, turns: List[Any], state: ConversationMemoryState, agent_context=None
    ) -> int:
        """计算未压缩turns的总token数量（包含current_turn）"""
        # 🔧 优先使用usage_history计算，因为它更准确
        if self.compression_stats.usage_history:
            total_tokens = 0
            # 计算从compressed_turn_count开始的所有turns的tokens
            for record in self.compression_stats.usage_history:
                if record.turn_index >= state.compressed_turn_count:
                    turn_total = (
                        record.user_input_tokens
                        + record.ai_output_tokens
                        + record.system_prompt_tokens
                    )
                    total_tokens += turn_total

            print(f"🔍 [DEBUG] 基于usage_history计算总tokens: {total_tokens}")
            return total_tokens

        # 回退到原有逻辑（如果usage_history为空）
        uncompressed_turns = turns[state.compressed_turn_count :]
        total_tokens = 0

        for turn in uncompressed_turns:
            if hasattr(turn, "total_token_usage"):
                usage = turn.total_token_usage
                total_tokens += usage.get("total_tokens", 0)

        # 🔧 修复：在on_turn_finished钩子执行时，current_turn还没有被添加到turns列表中
        # 需要从agent_context获取current_turn并包含在计算中
        if agent_context and agent_context.current_turn:
            current_turn = agent_context.current_turn
            if hasattr(current_turn, "total_token_usage"):
                current_usage = current_turn.total_token_usage
                total_tokens += current_usage.get("total_tokens", 0)
                print(
                    f"🔍 [DEBUG] 包含current_turn tokens: {current_usage.get('total_tokens', 0)}"
                )

        print(f"🔍 [DEBUG] 基于turns计算总tokens: {total_tokens}")
        return total_tokens

    def _calculate_uncompressed_conversation_tokens(
        self, turns: List[Any], state: ConversationMemoryState
    ) -> int:
        """计算未压缩turns的对话内容token数量（不含system prompt）"""
        # 基于usage_history计算，如果没有则回退到turns计算
        if self.compression_stats.usage_history:
            conversation_tokens = 0
            for record in self.compression_stats.usage_history:
                if record.turn_index >= state.compressed_turn_count:
                    conversation_tokens += record.total_conversation_tokens
            return conversation_tokens

        # 回退到基于turns的计算（估算）
        uncompressed_turns = turns[state.compressed_turn_count :]
        total_tokens = 0

        for turn in uncompressed_turns:
            if hasattr(turn, "total_token_usage"):
                usage = turn.total_token_usage
                # 估算：假设system prompt占总tokens的20%
                estimated_conversation_tokens = int(usage.get("total_tokens", 0) * 0.8)
                total_tokens += estimated_conversation_tokens

        return total_tokens

    def _should_trigger_compression(
        self, turns: List[Any], state: ConversationMemoryState, agent_context=None
    ) -> bool:
        """判断是否应该触发压缩（基于总token数量）"""
        total_tokens = self._calculate_uncompressed_tokens(turns, state, agent_context)
        print(
            f"🔍 [DEBUG] 压缩检查: 总tokens={total_tokens}, 阈值={self.token_threshold}"
        )
        return total_tokens >= self.token_threshold

    def _calculate_compression_range(
        self, turns: List[Any], state: ConversationMemoryState, agent_context=None
    ) -> int:
        """计算需要压缩多少turns才能达到目标token减少量"""
        uncompressed_turns = turns[state.compressed_turn_count :]
        current_tokens = self._calculate_uncompressed_tokens(
            turns, state, agent_context
        )

        # 计算需要减少的token数量
        target_reduction = current_tokens - self.target_tokens_after_compression

        if target_reduction <= 0:
            return 0

        # 从最旧的未压缩turns开始累加，直到达到目标减少量
        cumulative_tokens = 0
        compression_range = 0

        for i, turn in enumerate(uncompressed_turns):
            if hasattr(turn, "total_token_usage"):
                turn_tokens = turn.total_token_usage.get("total_tokens", 0)
                cumulative_tokens += turn_tokens
                compression_range = i + 1

                # 达到目标减少量或达到最大压缩限制
                if (
                    cumulative_tokens >= target_reduction
                    or compression_range >= self.max_compression_turns
                ):
                    break

        return min(compression_range, len(uncompressed_turns))

    def _calculate_token_savings(
        self, original_turns: List[Any], summary_content: str
    ) -> int:
        """计算压缩节省的token数量"""
        # 计算原始turns的总token数
        original_tokens = 0
        for turn in original_turns:
            if hasattr(turn, "total_token_usage"):
                original_tokens += turn.total_token_usage.get("total_tokens", 0)

        # 计算摘要的token数（包含格式化开销）
        summary_tokens = TokenizerUtil.count_tokens(summary_content, "final_answer")

        return max(0, original_tokens - summary_tokens)

    async def on_turn_finished(self, agent_context) -> AsyncGenerator[Any, None]:
        """每轮对话结束后的处理（基于token触发压缩）"""
        print(
            f"🔍 [DEBUG] on_turn_finished被调用 - conversation_id: {agent_context.conversation_id}"
        )

        # 记录当前turn的token使用到usage history
        self._record_turn_usage(agent_context)

        state = self._get_or_create_state(agent_context.conversation_id)
        turns = agent_context.turns

        if len(turns) <= state.compressed_turn_count:
            return

        # 计算当前未压缩的token数量
        current_tokens = self._calculate_uncompressed_tokens(
            turns, state, agent_context
        )

        # 显示token使用情况
        if current_tokens > 0:
            remaining_tokens = max(0, self.token_threshold - current_tokens)
            usage_ratio = current_tokens / self.token_threshold

            if usage_ratio >= 0.8:  # 接近阈值时显示警告
                yield StructuredThoughtChunk(
                    text=f"[Memory: ⚠️ Token使用 {current_tokens}/{self.token_threshold} ({usage_ratio:.1%}), 距离压缩还需约 {remaining_tokens} tokens]"
                )
            elif usage_ratio >= 0.6:  # 中等使用量时显示提示
                yield StructuredThoughtChunk(
                    text=f"[Memory: Token使用 {current_tokens}/{self.token_threshold}, 距离压缩还需约 {remaining_tokens} tokens]"
                )

        # 检查是否需要触发压缩
        if self._should_trigger_compression(turns, state, agent_context):
            yield StructuredThoughtChunk(
                text=f"[Memory: Token阈值已达到 ({current_tokens} >= {self.token_threshold})，开始智能压缩...]"
            )

            # 计算压缩范围
            compression_range = self._calculate_compression_range(
                turns, state, agent_context
            )

            if compression_range > 0:
                yield StructuredThoughtChunk(
                    text=f"[Memory: 将压缩最旧的 {compression_range} 轮对话，目标减少到 {self.target_tokens_after_compression} tokens]"
                )

                # 执行压缩
                state = self._get_or_create_state(agent_context.conversation_id)
                await self._compress_and_extract_episodes(
                    agent_context, state, agent_context.turns
                )

                # 压缩完成后，发送压缩信息PayloadChunk给前端
                yield PayloadChunk(
                    "memory_compression",
                    compression_count=self.compression_stats.total_compressions,
                    tokens_saved=self.compression_stats.total_tokens_saved,
                    compression_range=compression_range,
                    timestamp=time.time(),
                )
            else:
                yield StructuredThoughtChunk(
                    text="[Memory: 无需压缩，当前token使用已在目标范围内]"
                )

        # 发送Token使用信息给前端
        if self.enable_frontend_rendering and agent_context.turns:
            yield self._create_token_usage_chunk(agent_context)

    async def _compress_and_extract_episodes(
        self, agent_context, state: ConversationMemoryState, turns: List[Any]
    ):
        """压缩并提取情景（重写以添加token统计）"""

        # 确定压缩范围
        start_index = state.compressed_turn_count
        compression_size = self._calculate_compression_range(turns, state)
        end_index = min(start_index + compression_size, len(turns))
        turns_to_process = turns[start_index:end_index]

        if not turns_to_process:
            return

        # 计算压缩前的token数量
        # 🔧 优先使用usage_history计算，因为它更准确
        tokens_before_compression = 0
        if self.compression_stats.usage_history:
            # 计算要压缩的turns的token数量
            # turns_to_process是从state.compressed_turn_count开始的turns
            # 所以要压缩的turn索引是从state.compressed_turn_count开始的
            turns_to_compress_start = state.compressed_turn_count
            turns_to_compress_end = turns_to_compress_start + len(turns_to_process)

            for record in self.compression_stats.usage_history:
                if turns_to_compress_start <= record.turn_index < turns_to_compress_end:
                    turn_total = (
                        record.user_input_tokens
                        + record.ai_output_tokens
                        + record.system_prompt_tokens
                    )
                    tokens_before_compression += turn_total
                    print(
                        f"🔍 [DEBUG] 包含Turn {record.turn_index}: {turn_total} tokens"
                    )
            print(
                f"🔍 [DEBUG] 基于usage_history计算压缩前tokens: {tokens_before_compression}"
            )
        else:
            # 回退到原有逻辑
            tokens_before_compression = sum(
                turn.total_token_usage.get("total_tokens", 0)
                for turn in turns_to_process
            )
            print(f"🔍 [DEBUG] 基于turns计算压缩前tokens: {tokens_before_compression}")

        # 调用父类的压缩方法
        await super()._compress_and_extract_episodes(agent_context, state, turns)

        # 计算压缩后的token节省
        # 🔧 修复：不依赖state.rolling_summary存在，因为第一次压缩时可能为空
        tokens_saved = self._calculate_token_savings(
            turns_to_process, state.rolling_summary or ""
        )

        # 更新统计信息（无论rolling_summary是否存在都要更新）
        self.compression_stats.total_compressions += 1
        self.compression_stats.total_tokens_saved += tokens_saved

        # 记录压缩历史
        compression_record = {
            "timestamp": time.time(),
            "turns_compressed": len(turns_to_process),
            "tokens_before": tokens_before_compression,
            "tokens_saved": tokens_saved,
            "compression_ratio": (
                tokens_saved / tokens_before_compression
                if tokens_before_compression > 0
                else 0
            ),
            "episodes_extracted": len(state.episodes),
        }
        self.compression_stats.compression_history.append(compression_record)

        # 只保留最近10次压缩记录
        if len(self.compression_stats.compression_history) > 10:
            self.compression_stats.compression_history = (
                self.compression_stats.compression_history[-10:]
            )

        # 🔧 保存压缩统计数据到文件
        self._save_compression_stats()

    def _create_token_usage_chunk(self, agent_context) -> PayloadChunk:
        """创建Token使用信息Chunk发送给前端"""
        # 优先使用current_turn，因为在on_turn_finished钩子执行时，
        # 新完成的Turn还在current_turn中，尚未移动到turns列表
        current_turn = agent_context.current_turn
        if not current_turn:
            # 如果没有current_turn，尝试使用turns列表的最后一个
            if not agent_context.turns:
                print(
                    f"🔍 [DEBUG] TokenUsage: 没有current_turn和turns，返回空PayloadChunk"
                )
                return PayloadChunk("token_usage")
            current_turn = agent_context.turns[-1]

        print(
            f"🔍 [DEBUG] TokenUsage: 当前Turn的llm_calls数量: {len(current_turn.llm_calls)}"
        )
        turn_usage = current_turn.total_token_usage
        print(f"🔍 [DEBUG] TokenUsage: turn_usage = {turn_usage}")

        # 基于usage history计算累计token使用（更准确，不受压缩影响）
        cumulative_user_input_tokens = 0
        cumulative_ai_output_tokens = 0
        cumulative_system_prompt_tokens = 0

        if self.compression_stats.usage_history:
            # 使用usage history计算（推荐方式）
            for record in self.compression_stats.usage_history:
                cumulative_user_input_tokens += record.user_input_tokens
                cumulative_ai_output_tokens += record.ai_output_tokens
                cumulative_system_prompt_tokens += record.system_prompt_tokens

            print(
                f"🔍 [DEBUG] 基于usage_history计算累计tokens: 用户输入={cumulative_user_input_tokens}, AI输出={cumulative_ai_output_tokens}, 系统提示={cumulative_system_prompt_tokens}"
            )
        else:
            # 回退到基于turns的计算（兼容性）
            for turn in agent_context.turns:
                usage = turn.total_token_usage
                cumulative_user_input_tokens += usage.get("input_tokens", 0)
                cumulative_ai_output_tokens += usage.get("output_tokens", 0)

            # 累计当前turn的token使用
            cumulative_user_input_tokens += turn_usage.get("input_tokens", 0)
            cumulative_ai_output_tokens += turn_usage.get("output_tokens", 0)

            print(
                f"🔍 [DEBUG] 基于turns计算累计tokens（回退模式）: 输入={cumulative_user_input_tokens}, 输出={cumulative_ai_output_tokens}"
            )

        # 为了前端兼容性，使用原有字段名
        cumulative_input_tokens = (
            cumulative_user_input_tokens + cumulative_system_prompt_tokens
        )
        cumulative_output_tokens = cumulative_ai_output_tokens

        return PayloadChunk(
            "token_usage",
            turn_index=len(agent_context.turns),  # 当前turn的索引（历史turns数量）
            # 传统字段（向后兼容）
            turn_input_tokens=turn_usage.get("input_tokens", 0),
            turn_output_tokens=turn_usage.get("output_tokens", 0),
            cumulative_input_tokens=cumulative_input_tokens,
            cumulative_output_tokens=cumulative_output_tokens,
            cumulative_total_tokens=cumulative_input_tokens + cumulative_output_tokens,
            breakdown=current_turn.component_token_breakdown,
            # 新增：详细token分类（用于精确分析）
            turn_user_agent_tokens=turn_usage.get("user_agent_tokens", 0),
            turn_system_prompt_tokens=turn_usage.get("system_prompt_tokens", 0),
            turn_total_tokens=turn_usage.get("total_tokens", 0),
            # 前端期望的memory_compression字段（显示节省的tokens数量）
            memory_compression=self.compression_stats.total_tokens_saved,
            # 详细的压缩信息（用于调试和扩展）
            memory_compression_info={
                "compressed_turns": self.compression_stats.total_compressions,
                "tokens_saved": self.compression_stats.total_tokens_saved,
                "compression_threshold": self.token_threshold,
                "target_after_compression": self.target_tokens_after_compression,
                "usage_history_count": len(self.compression_stats.usage_history),
            },
            timestamp=time.time(),
        )
