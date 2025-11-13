"""
基于Token的智能记忆Feature - 重构版本

使用分层token统计架构，基于Turn对象作为单一可信数据源。
主要改进：
1. 统一的数据源和计算逻辑
2. 清晰的三层token统计：LLM成本、内容占用、上下文长度
3. 准确的压缩触发和节省计算
4. 透明的用户数据展示
"""

import time
import json
from pathlib import Path
from typing import Dict, Any, List, AsyncGenerator, Optional

from .intelligent_memory_feature import (
    IntelligentMemoryFeature,
    ConversationMemoryState,
)
from .token_analytics import (
    TokenUsageAnalytics,
    TurnContentUsage,
    LLMCostTracking,
    ContextLengthTracking,
)
from my_act.types import StructuredThoughtChunk
from my_act.tokenizer_util import TokenizerUtil
from my_act.turn_types import PayloadChunk


class TokenAwareIntelligentMemoryFeature(IntelligentMemoryFeature):
    """基于Token的智能记忆Feature - 重构版本

    使用统一的分层token统计架构，解决数据一致性问题。
    """

    def __init__(
        self,
        token_threshold: int = 3000,  # token触发阈值
        target_tokens_after_compression: int = 1000,  # 压缩后目标token数
        max_compression_turns: int = 10,  # 最大压缩turn数量（安全限制）
        enable_frontend_rendering: bool = True,  # 是否启用前端token渲染
        max_observation_tokens: int = 2000,  # 🔧 新增：单个observation的最大token数
        **kwargs,
    ):
        """初始化Token感知的智能记忆Feature

        Args:
            token_threshold: 触发压缩的token阈值（基于上下文长度）
            target_tokens_after_compression: 压缩后目标token数
            max_compression_turns: 最大压缩turn数量（防止过度压缩）
            enable_frontend_rendering: 是否启用前端token渲染
            max_observation_tokens: 单个observation的最大token数（超过会被截断）
            **kwargs: 传递给父类的其他参数
        """
        super().__init__(**kwargs)
        self.token_threshold = token_threshold
        self.target_tokens_after_compression = target_tokens_after_compression
        self.max_compression_turns = max_compression_turns
        self.enable_frontend_rendering = enable_frontend_rendering
        self.max_observation_tokens = max_observation_tokens  # 🔧 新增

        # 🔧 新设计：不再自己管理持久化，使用AgentContext的状态系统
        self.usage_analytics_history: List[TokenUsageAnalytics] = []
        self.total_compressions = 0
        self.total_tokens_saved = 0
        self.compression_history: List[Dict[str, Any]] = []

        # 重写Feature名称以区分
        self.name = "token_aware_intelligent_memory"

    def _load_analytics_from_state(self, agent_context) -> None:
        """从AgentContext状态中加载分析数据"""
        # 使用conversation_state存储单个对话的分析数据
        state_data = agent_context.get_conversation_state(self.name)
        
        if state_data:
            # 恢复usage_analytics_history
            self.usage_analytics_history = []
            for analytics_data in state_data.get("usage_analytics_history", []):
                analytics = TokenUsageAnalytics.from_dict(analytics_data)
                self.usage_analytics_history.append(analytics)

            # 恢复压缩统计
            self.total_compressions = state_data.get("total_compressions", 0)
            self.total_tokens_saved = state_data.get("total_tokens_saved", 0)
            self.compression_history = state_data.get("compression_history", [])

            print(
                f"🔍 [DEBUG] 从状态加载token分析数据: {len(self.usage_analytics_history)}条记录, {self.total_compressions}次压缩, {self.total_tokens_saved}tokens节省"
            )
    
    def _save_analytics_to_state(self, agent_context) -> None:
        """保存分析数据到AgentContext状态"""
        state_data = {
            "usage_analytics_history": [analytics.to_dict() for analytics in self.usage_analytics_history],
            "total_compressions": self.total_compressions,
            "total_tokens_saved": self.total_tokens_saved,
            "compression_history": self.compression_history,
            "last_saved": time.time(),
        }
        
        agent_context.set_conversation_state(self.name, "analytics", state_data)

    def _truncate_long_observations(self, turn) -> int:
        """截断过长的observation内容，返回截断的token数
        
        Args:
            turn: Turn对象，包含assistant_answer.components
            
        Returns:
            截断节省的token数量
        """
        if not hasattr(turn, 'assistant_answer') or not hasattr(turn.assistant_answer, 'components'):
            return 0
            
        total_tokens_saved = 0
        
        for component in turn.assistant_answer.components:
            # 只处理ObservationComponent
            if not hasattr(component, 'component_type') or component.component_type.value != 'observation':
                continue
                
            if not hasattr(component, 'result') or not component.result:
                continue
                
            # 计算当前result的token数
            result_str = str(component.result)
            current_tokens = TokenizerUtil.count_tokens(result_str)
            
            # 如果超过限制，截断并重新计算tokens
            if current_tokens > self.max_observation_tokens:
                print(f"🔧 [OBSERVATION_TRUNCATE] 截断observation: {current_tokens} -> {self.max_observation_tokens} tokens")
                
                # 计算截断位置（保留前80%的字符，为截断说明留空间）
                max_chars = int(len(result_str) * 0.8 * self.max_observation_tokens / current_tokens)
                truncated_content = result_str[:max_chars]
                
                # 添加截断说明
                truncation_note = f"\n\n[内容已截断，原始长度: {len(result_str)} 字符, {current_tokens} tokens，截断后: {len(truncated_content)} 字符]"
                truncated_result = truncated_content + truncation_note
                
                # 更新component的result
                component.result = truncated_result
                
                # 重新计算并更新token数量
                new_tokens = TokenizerUtil.count_tokens(truncated_result)
                tokens_saved = current_tokens - new_tokens
                total_tokens_saved += tokens_saved
                
                # 更新component的token_count（如果存在）
                if hasattr(component, 'token_count'):
                    component.token_count = new_tokens
                    
                print(f"🔧 [OBSERVATION_TRUNCATE] 完成截断，节省 {tokens_saved} tokens")
                
        return total_tokens_saved

    def _load_analytics_data(self):
        """加载token分析数据"""
        if self.analytics_file.exists():
            try:
                with open(self.analytics_file, "r", encoding="utf-8") as f:
                    data = json.load(f)

                # 恢复usage_analytics_history
                self.usage_analytics_history = []
                for analytics_data in data.get("usage_analytics_history", []):
                    analytics = TokenUsageAnalytics.from_dict(analytics_data)
                    self.usage_analytics_history.append(analytics)

                # 恢复压缩统计
                self.total_compressions = data.get("total_compressions", 0)
                self.total_tokens_saved = data.get("total_tokens_saved", 0)
                self.compression_history = data.get("compression_history", [])

                print(
                    f"🔍 [DEBUG] 加载token分析数据: {len(self.usage_analytics_history)}条记录, {self.total_compressions}次压缩, {self.total_tokens_saved}tokens节省"
                )
            except Exception as e:
                print(f"⚠️ [WARNING] 加载token分析数据失败: {e}")
                self._reset_analytics_data()
        else:
            self._reset_analytics_data()

    def _reset_analytics_data(self):
        """重置分析数据"""
        self.usage_analytics_history = []
        self.total_compressions = 0
        self.total_tokens_saved = 0
        self.compression_history = []

    def _save_analytics_data(self):
        """保存token分析数据"""
        try:
            # 确保目录存在
            self.analytics_file.parent.mkdir(parents=True, exist_ok=True)

            data = {
                "usage_analytics_history": [
                    analytics.to_dict() for analytics in self.usage_analytics_history
                ],
                "total_compressions": self.total_compressions,
                "total_tokens_saved": self.total_tokens_saved,
                "compression_history": self.compression_history,
                "last_saved": time.time(),
            }

            with open(self.analytics_file, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)

            print(
                f"🔍 [DEBUG] 保存token分析数据: {len(self.usage_analytics_history)}条记录, {self.total_compressions}次压缩, {self.total_tokens_saved}tokens节省"
            )
        except Exception as e:
            print(f"⚠️ [WARNING] 保存token分析数据失败: {e}")

    def get_tools(self) -> List:
        """获取Feature提供的工具"""
        # 获取父类的工具
        parent_tools = super().get_tools()

        # 添加token统计工具
        def get_compression_stats() -> str:
            """获取压缩统计信息"""
            return self._generate_comprehensive_stats_report()

        def get_detailed_analytics() -> str:
            """获取详细的token分析数据"""
            return self._generate_detailed_analytics_report()

        from my_act.types import Tool

        # 创建新工具
        analytics_tools = [
            Tool(
                name="get_memory_compression_stats",
                description="获取智能记忆的token压缩统计信息",
                params={},
                func=get_compression_stats,
                required_params=[],
            ),
            Tool(
                name="get_detailed_token_analytics",
                description="获取详细的token分析数据，包括LLM成本、内容占用、上下文长度等",
                params={},
                func=get_detailed_analytics,
                required_params=[],
            ),
        ]

        return parent_tools + analytics_tools

    def _analyze_turn_usage(self, turn, conversation_id: str) -> TokenUsageAnalytics:
        """分析Turn的全面token使用情况"""
        # 获取turn索引
        turn_index = len(self.usage_analytics_history)

        # 获取历史内容占用数据
        content_usage_history = [
            analytics.content_usage for analytics in self.usage_analytics_history
        ]

        # 获取压缩状态
        state = self._get_or_create_state(conversation_id)
        summary_content = getattr(state, "rolling_summary", "") or ""

        # 分析当前turn
        analytics = TokenUsageAnalytics.analyze_turn(
            turn=turn,
            turn_index=turn_index,
            content_usage_history=content_usage_history,
            compressed_turn_count=state.compressed_turn_count,
            summary_content=summary_content,
        )

        print(f"🔍 [DEBUG] 分析Turn {turn_index}:")
        print(
            f"  LLM成本: prompt={analytics.llm_cost_tracking.total_prompt_tokens}, completion={analytics.llm_cost_tracking.total_completion_tokens}"
        )
        print(
            f"  内容占用: 用户={analytics.content_usage.user_message_tokens}, AI={analytics.content_usage.ai_response_tokens}"
        )
        print(
            f"  上下文长度: 未压缩={analytics.context_length.uncompressed_content_tokens}, 总计={analytics.context_length.total_context_tokens}"
        )

        return analytics

    def _should_trigger_compression(self, analytics: TokenUsageAnalytics) -> bool:
        """基于上下文长度统计判断是否触发压缩"""
        return analytics.context_length.total_context_tokens >= self.token_threshold

    def _calculate_compression_range(self, analytics: TokenUsageAnalytics) -> int:
        """计算需要压缩的turns数量"""
        current_context_tokens = analytics.context_length.total_context_tokens
        target_reduction = current_context_tokens - self.target_tokens_after_compression

        if target_reduction <= 0:
            return 0

        # 从最旧的未压缩turns开始累加
        compressed_turn_count = analytics.context_length.compressed_turns_count
        uncompressed_analytics = self.usage_analytics_history[compressed_turn_count:]

        cumulative_tokens = 0
        compression_range = 0

        for analytics_record in uncompressed_analytics:
            content_tokens = analytics_record.content_usage.total_content_tokens
            cumulative_tokens += content_tokens
            compression_range += 1

            # 达到目标减少量或达到最大压缩限制
            if (
                cumulative_tokens >= target_reduction
                or compression_range >= self.max_compression_turns
            ):
                break

        return min(compression_range, len(uncompressed_analytics))

    def _calculate_token_savings(
        self, compressed_analytics: List[TokenUsageAnalytics], summary_content: str
    ) -> int:
        """基于analytics数据计算token节省"""
        # 计算原始内容tokens
        original_tokens = sum(
            analytics.content_usage.total_content_tokens
            for analytics in compressed_analytics
        )

        # 计算摘要tokens
        summary_tokens = (
            TokenizerUtil.count_tokens(summary_content) if summary_content else 0
        )

        return max(0, original_tokens - summary_tokens)

    async def on_turn_finished(self, agent_context) -> AsyncGenerator[Any, None]:
        """每轮对话结束后的处理（基于token触发压缩）"""
        print(
            f"🔍 [DEBUG] on_turn_finished被调用 - conversation_id: {agent_context.conversation_id}"
        )

        conversation_id = agent_context.conversation_id
        if not conversation_id:
            return

        # 🔧 1. 首次运行时从状态加载数据
        if not self.usage_analytics_history:
            self._load_analytics_from_state(agent_context)

        # 🔧 2. 在分析之前截断长observation内容
        if agent_context.current_turn:
            tokens_saved = self._truncate_long_observations(agent_context.current_turn)
            if tokens_saved > 0:
                yield StructuredThoughtChunk(
                    text=f"[Memory: 截断长observation内容，节省 {tokens_saved} tokens]"
                )

        # 3. 分析当前turn的token使用情况
        analytics = self._analyze_turn_usage(
            agent_context.current_turn, conversation_id
        )

        # 4. 添加到历史记录
        self.usage_analytics_history.append(analytics)

        # 🔧 5. 保存分析数据到状态（替代原来的文件保存）
        self._save_analytics_to_state(agent_context)

        # 显示token使用情况
        context_length = analytics.context_length
        if context_length.total_context_tokens > 0:
            remaining_tokens = max(
                0, self.token_threshold - context_length.total_context_tokens
            )
            usage_ratio = context_length.total_context_tokens / self.token_threshold

            if usage_ratio >= 0.8:  # 接近阈值时显示警告
                yield StructuredThoughtChunk(
                    text=f"[Memory: ⚠️ 上下文长度 {context_length.total_context_tokens}/{self.token_threshold} ({usage_ratio:.1%}), 距离压缩还需约 {remaining_tokens} tokens]"
                )
            elif usage_ratio >= 0.6:  # 中等使用量时显示提示
                yield StructuredThoughtChunk(
                    text=f"[Memory: 上下文长度 {context_length.total_context_tokens}/{self.token_threshold}, 距离压缩还需约 {remaining_tokens} tokens]"
                )

        # 检查是否需要触发压缩
        if self._should_trigger_compression(analytics):
            yield StructuredThoughtChunk(
                text=f"[Memory: Token阈值已达到 ({context_length.total_context_tokens} >= {self.token_threshold})，开始智能压缩...]"
            )

            # 计算压缩范围
            compression_range = self._calculate_compression_range(analytics)

            if compression_range > 0:
                yield StructuredThoughtChunk(
                    text=f"[Memory: 将压缩最旧的 {compression_range} 轮对话，目标减少到 {self.target_tokens_after_compression} tokens]"
                )

                # 执行压缩
                await self._compress_and_extract_episodes(
                    agent_context, compression_range
                )

                # 压缩完成后，发送压缩信息PayloadChunk给前端
                yield PayloadChunk(
                    "memory_compression",
                    compression_count=self.total_compressions,
                    tokens_saved=self.total_tokens_saved,
                    compression_range=compression_range,
                    timestamp=time.time(),
                )
            else:
                yield StructuredThoughtChunk(
                    text="[Memory: 无需压缩，当前token使用已在目标范围内]"
                )

        # 发送Token使用信息给前端
        if self.enable_frontend_rendering:
            yield self._create_user_display_data(analytics)

    async def _compress_and_extract_episodes(
        self, agent_context, compression_range: int
    ):
        """压缩并提取情景（基于新架构）"""
        conversation_id = agent_context.conversation_id
        state = self._get_or_create_state(conversation_id)

        # 获取要压缩的analytics数据
        start_index = state.compressed_turn_count
        end_index = start_index + compression_range
        analytics_to_compress = self.usage_analytics_history[start_index:end_index]

        if not analytics_to_compress:
            return

        # 计算压缩前的token数量
        tokens_before_compression = sum(
            analytics.content_usage.total_content_tokens
            for analytics in analytics_to_compress
        )

        print(f"🔍 [DEBUG] 压缩前tokens: {tokens_before_compression}")

        # 调用父类的压缩方法（确保包含所有turns，包括current_turn）
        turns = agent_context.turns.copy()

        # 确保current_turn被包含在turns列表中
        if agent_context.current_turn and agent_context.current_turn not in turns:
            turns.append(agent_context.current_turn)
            print(f"🔍 [DEBUG] 添加current_turn到turns列表，总数: {len(turns)}")
        else:
            print(f"🔍 [DEBUG] 使用现有turns列表，总数: {len(turns)}")

        await super()._compress_and_extract_episodes(agent_context, state, turns)

        # 重新获取state（可能被父类方法修改）
        state = self._get_or_create_state(conversation_id)

        # 计算压缩后的token节省
        tokens_saved = self._calculate_token_savings(
            analytics_to_compress, state.rolling_summary or ""
        )

        # 更新压缩统计
        self.total_compressions += 1
        self.total_tokens_saved += tokens_saved

        # 记录压缩历史
        compression_record = {
            "timestamp": time.time(),
            "turns_compressed": len(analytics_to_compress),
            "tokens_before": tokens_before_compression,
            "tokens_saved": tokens_saved,
            "compression_ratio": (
                tokens_saved / tokens_before_compression
                if tokens_before_compression > 0
                else 0
            ),
            "episodes_extracted": len(state.episodes),
        }
        self.compression_history.append(compression_record)

        # 只保留最近10次压缩记录
        if len(self.compression_history) > 10:
            self.compression_history = self.compression_history[-10:]

        # 保存更新的统计数据到状态（替代文件保存）
        self._save_analytics_to_state(agent_context)

        print(
            f"🔍 [DEBUG] 压缩完成: 节省{tokens_saved} tokens, 总计节省{self.total_tokens_saved} tokens"
        )

    def _create_user_display_data(self, analytics: TokenUsageAnalytics) -> PayloadChunk:
        """为用户创建清晰的token展示数据"""
        llm_cost = analytics.llm_cost_tracking
        content = analytics.content_usage
        context = analytics.context_length

        return PayloadChunk(
            "token_usage",
            # 当前Turn - LLM成本统计
            turn_llm_prompt_tokens=llm_cost.total_prompt_tokens,
            turn_llm_completion_tokens=llm_cost.total_completion_tokens,
            turn_llm_total_tokens=llm_cost.total_api_cost_tokens,
            turn_llm_calls=llm_cost.llm_call_count,
            # 当前Turn - LLM成本分解
            turn_llm_system_tokens=llm_cost.estimated_system_prompt_tokens,
            turn_llm_history_tokens=llm_cost.estimated_history_context_tokens,
            turn_llm_user_tokens=llm_cost.estimated_user_input_tokens,
            # 当前Turn - 内容占用统计
            turn_content_user_tokens=content.user_message_tokens,
            turn_content_ai_tokens=content.ai_response_tokens,
            turn_content_total_tokens=content.total_content_tokens,
            # 当前Turn - 详细分解
            turn_breakdown={
                "thought": content.thought_tokens,
                "action": content.action_tokens,
                "observation": content.observation_tokens,
                "final_answer": content.final_answer_tokens,
            },
            # 上下文长度统计
            context_uncompressed_tokens=context.uncompressed_content_tokens,
            context_summary_tokens=context.compressed_summary_tokens,
            context_total_tokens=context.total_context_tokens,
            context_compression_ratio=context.compression_ratio,
            # 压缩相关
            compression_threshold=self.token_threshold,
            tokens_until_compression=max(
                0, self.token_threshold - context.total_context_tokens
            ),
            # 累计统计
            total_turns=context.total_turns_count,
            compressed_turns=context.compressed_turns_count,
            uncompressed_turns=context.uncompressed_turns_count,
            # 压缩统计
            total_compressions=self.total_compressions,
            total_tokens_saved=self.total_tokens_saved,
            timestamp=time.time(),
        )

    def _generate_comprehensive_stats_report(self) -> str:
        """生成全面的统计报告"""
        if not self.usage_analytics_history:
            return "暂无token使用数据。"

        latest_analytics = self.usage_analytics_history[-1]
        context = latest_analytics.context_length

        # 基本统计
        report = f"""📊 Token使用与压缩统计报告

=== 压缩统计 ===
• 总压缩次数: {self.total_compressions}
• 累计节省token: {self.total_tokens_saved:,}
• 平均每次节省: {self.total_tokens_saved // max(1, self.total_compressions):,} tokens

=== 当前上下文状态 ===
• 未压缩内容: {context.uncompressed_content_tokens:,} tokens
• 压缩摘要: {context.compressed_summary_tokens:,} tokens
• 总上下文长度: {context.total_context_tokens:,} tokens
• 压缩比率: {context.compression_ratio:.1%}
• 距离压缩触发: {max(0, self.token_threshold - context.total_context_tokens):,} tokens

=== Turn统计 ===
• 总Turn数: {context.total_turns_count}
• 已压缩Turn数: {context.compressed_turns_count}
• 未压缩Turn数: {context.uncompressed_turns_count}
"""

        # 最近的压缩历史
        if self.compression_history:
            report += "\n=== 最近压缩历史 ===\n"
            for i, record in enumerate(reversed(self.compression_history[-3:]), 1):
                timestamp = time.strftime(
                    "%Y-%m-%d %H:%M:%S", time.localtime(record["timestamp"])
                )
                report += f"• 压缩{i}: {timestamp}, 压缩{record['turns_compressed']}轮, 节省{record['tokens_saved']:,}tokens ({record['compression_ratio']:.1%})\n"

        return report

    def _generate_detailed_analytics_report(self) -> str:
        """生成详细的分析报告"""
        if not self.usage_analytics_history:
            return "暂无详细分析数据。"

        # 最近5轮的详细数据
        recent_analytics = self.usage_analytics_history[-5:]

        report = "📈 详细Token分析报告\n\n"

        for analytics in recent_analytics:
            llm_cost = analytics.llm_cost_tracking
            content = analytics.content_usage

            report += f"=== Turn {analytics.turn_index} ===\n"
            report += f"时间: {time.strftime('%H:%M:%S', time.localtime(analytics.timestamp))}\n"
            report += f"LLM成本: {llm_cost.total_prompt_tokens:,}+{llm_cost.total_completion_tokens:,}={llm_cost.total_api_cost_tokens:,} ({llm_cost.llm_call_count}次调用)\n"
            report += f"内容占用: {content.user_message_tokens:,}+{content.ai_response_tokens:,}={content.total_content_tokens:,}\n"
            report += f"AI分解: 思考{content.thought_tokens}, 动作{content.action_tokens}, 观察{content.observation_tokens}, 回答{content.final_answer_tokens}\n"
            report += "\n"

        return report

    def get_instruction(self) -> str:
        """返回Feature指令"""
        base_instruction = super().get_instruction()

        analytics_instruction = f"""

Token-Aware Memory Management (重构版):
- Token阈值: {self.token_threshold:,} tokens (基于上下文长度触发压缩)
- 压缩目标: {self.target_tokens_after_compression:,} tokens
- 压缩统计: {self.total_compressions} 次压缩, {self.total_tokens_saved:,} tokens节省

可用工具:
- get_memory_compression_stats: 获取全面的压缩统计信息
- get_detailed_token_analytics: 获取详细的token分析数据
- recall_episode: 回忆已压缩的情景内容

系统采用分层token统计架构:
1. LLM成本统计 - 实际API调用开销
2. 内容占用统计 - 对话净增内容
3. 上下文长度统计 - 压缩决策依据
"""

        return base_instruction + analytics_instruction
