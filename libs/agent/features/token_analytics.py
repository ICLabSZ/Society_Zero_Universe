"""
分层Token统计数据结构

这个模块定义了三层token统计体系：
1. LLMCostTracking - LLM API调用成本统计
2. TurnContentUsage - Turn内容净占用统计
3. ContextLengthTracking - 上下文长度统计

所有统计都基于Turn对象作为单一可信数据源。
"""

import time
from typing import List, Optional
from dataclasses import dataclass, asdict
from my_act.tokenizer_util import TokenizerUtil


@dataclass
class LLMCostTracking:
    """LLM API调用成本统计 - 用于成本核算"""

    total_prompt_tokens: int        # 发送给LLM的所有token（含系统提示词+历史+当前）
    total_completion_tokens: int    # LLM返回的所有token
    total_api_cost_tokens: int      # API计费token总数
    llm_call_count: int            # 本轮LLM调用次数

    # 详细分解（估算）
    estimated_system_prompt_tokens: int   # 系统提示词部分（估算）
    estimated_history_context_tokens: int # 历史对话部分（估算，受压缩影响）
    estimated_user_input_tokens: int      # 当前用户输入部分（估算）

    @classmethod
    def from_turn(cls, turn, conversation_turns_count: int = 1) -> 'LLMCostTracking':
        """从Turn的llm_calls计算LLM成本统计

        现在使用精确的token分类数据而不是估算。
        """
        if not hasattr(turn, 'llm_calls') or not turn.llm_calls:
            return cls(0, 0, 0, 0, 0, 0, 0)

        total_prompt = 0
        total_completion = 0
        total_system = 0
        total_user_agent = 0

        for call in turn.llm_calls:
            prompt_tokens = getattr(call, 'prompt_tokens', 0)
            completion_tokens = getattr(call, 'completion_tokens', 0)
            system_prompt_tokens = getattr(call, 'system_prompt_tokens', 0)
            user_agent_tokens = getattr(call, 'user_agent_tokens', 0)

            total_prompt += prompt_tokens
            total_completion += completion_tokens
            total_system += system_prompt_tokens
            total_user_agent += user_agent_tokens

        total_cost = total_prompt + total_completion
        call_count = len(turn.llm_calls)

        # 使用精确数据而不是估算
        if total_system > 0 and total_user_agent > 0:
            # 有精确数据：使用新的token分类
            estimated_system = total_system
            # 历史上下文 = 用户代理tokens - 当前用户输入 - 当前AI输出
            user_query_tokens = getattr(turn.user_query, 'token_count', 0)
            estimated_user = user_query_tokens
            estimated_history = max(0, total_user_agent - user_query_tokens - total_completion)
        else:
            # 回退到估算（向后兼容）
            estimated_system = int(total_prompt * 0.2)
            user_query_tokens = getattr(turn.user_query, 'token_count', None)
            if user_query_tokens is None:
                ratio = min(0.3, 0.1 + 0.02 * conversation_turns_count)
                estimated_user = int(total_prompt * ratio)
            else:
                estimated_user = user_query_tokens
            estimated_history = max(0, total_prompt - estimated_system - estimated_user)

        return cls(
            total_prompt_tokens=total_prompt,
            total_completion_tokens=total_completion,
            total_api_cost_tokens=total_cost,
            llm_call_count=call_count,
            estimated_system_prompt_tokens=estimated_system,
            estimated_history_context_tokens=estimated_history,
            estimated_user_input_tokens=estimated_user,
        )

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class TurnContentUsage:
    """Turn内容净占用统计 - 用于内容分析"""

    user_message_tokens: int        # 用户消息token数
    ai_response_tokens: int         # AI回复token数（基于Components）
    total_content_tokens: int       # 本轮内容总token数

    # Components详细分解
    thought_tokens: int             # 思考部分
    action_tokens: int              # 工具调用部分
    observation_tokens: int         # 工具结果部分
    final_answer_tokens: int        # 最终回答部分

    @classmethod
    def from_turn(cls, turn) -> 'TurnContentUsage':
        """从Turn的内容计算净占用统计"""
        print(f"🔍 [TURN_DEBUG] =====  开始分析Turn对象  =====")

        # 计算用户消息tokens
        user_tokens = getattr(turn.user_query, 'token_count', None)
        if user_tokens is None and hasattr(turn.user_query, 'content'):
            # 回退计算
            user_tokens = TokenizerUtil.count_tokens(turn.user_query.content)
        user_tokens = user_tokens or 0

        print(f"🔍 [TURN_DEBUG] 用户tokens: {user_tokens}")

        # ====== 新策略：优先使用final_content，再回退到Components ======
        thought_tokens = 0
        action_tokens = 0
        observation_tokens = 0
        final_answer_tokens = 0

        if hasattr(turn, 'assistant_answer') and turn.assistant_answer:
            # 策略1：尝试使用final_content
            final_content = getattr(turn.assistant_answer, 'final_content', '')
            print(f"🔍 [TURN_DEBUG] final_content长度: {len(final_content)}")
            print(f"🔍 [TURN_DEBUG] final_content前100字符: '{final_content[:100]}...'")

            if final_content:
                # 如果有final_content，直接计算总tokens
                ai_tokens = TokenizerUtil.count_tokens(final_content)
                final_answer_tokens = ai_tokens  # 全部归到final_answer
                print(f"🔍 [TURN_DEBUG] 使用final_content计算AI tokens: {ai_tokens}")
            else:
                # 策略2：回退到Components，但强制重新计算tokens
                print(f"🔍 [TURN_DEBUG] final_content为空，回退到Components分析")

                if hasattr(turn.assistant_answer, 'components'):
                    components = turn.assistant_answer.components
                    print(f"🔍 [TURN_DEBUG] 找到{len(components)}个Components")

                    for i, component in enumerate(components):
                        # 获取组件类型
                        component_type = getattr(component, 'component_type', None)
                        component_type_name = getattr(component_type, 'value', 'unknown') if component_type else 'unknown'

                        # 获取实际内容
                        content = ""
                        if hasattr(component, 'content') and component.content:
                            content = component.content
                        elif hasattr(component, 'text') and component.text:
                            content = component.text
                        elif hasattr(component, 'result') and component.result:
                            content = str(component.result)

                        # 强制重新计算tokens，不信任Component的token_count
                        if content:
                            token_count = TokenizerUtil.count_tokens(content)
                        else:
                            token_count = 0

                        print(f"🔍 [TURN_DEBUG]   Component[{i}] {component_type_name}: {len(content)}chars → {token_count}tokens")

                        # 按类型分类
                        if component_type_name == 'thought':
                            thought_tokens += token_count
                        elif component_type_name == 'action':
                            action_tokens += token_count
                        elif component_type_name == 'observation':
                            observation_tokens += token_count
                        elif component_type_name == 'final_answer':
                            final_answer_tokens += token_count

                ai_tokens = thought_tokens + action_tokens + observation_tokens + final_answer_tokens
                print(f"🔍 [TURN_DEBUG] Components计算AI tokens: {ai_tokens}")
        else:
            ai_tokens = 0
            print(f"🔍 [TURN_DEBUG] 没有assistant_answer")

        print(f"🔍 [TURN_DEBUG] 最终结果: 用户={user_tokens}, AI={ai_tokens}")
        print(f"🔍 [TURN_DEBUG] AI分解: thought={thought_tokens}, action={action_tokens}, obs={observation_tokens}, final={final_answer_tokens}")
        print(f"🔍 [TURN_DEBUG] ===== Turn分析完成 =====")

        return cls(
            user_message_tokens=user_tokens,
            ai_response_tokens=ai_tokens,
            total_content_tokens=user_tokens + ai_tokens,
            thought_tokens=thought_tokens,
            action_tokens=action_tokens,
            observation_tokens=observation_tokens,
            final_answer_tokens=final_answer_tokens,
        )

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class ContextLengthTracking:
    """上下文长度统计 - 用于压缩决策"""

    uncompressed_content_tokens: int    # 未压缩内容总token数
    compressed_summary_tokens: int      # 压缩摘要token数
    total_context_tokens: int          # 当前上下文总token数
    compression_ratio: float           # 当前压缩比率

    # 压缩状态
    compressed_turns_count: int        # 已压缩的turn数量
    total_turns_count: int            # 总turn数量
    uncompressed_turns_count: int     # 未压缩的turn数量

    @classmethod
    def calculate(cls, content_usage_history: List[TurnContentUsage],
                  compressed_turn_count: int, summary_tokens: int = 0) -> 'ContextLengthTracking':
        """基于内容占用历史计算上下文长度（净内容，不含系统提示词）"""

        total_turns = len(content_usage_history)
        uncompressed_turns = max(0, total_turns - compressed_turn_count)

        # 只计算未压缩turns的内容tokens（净内容）
        uncompressed_content_tokens = sum(
            usage.total_content_tokens
            for i, usage in enumerate(content_usage_history)
            if i >= compressed_turn_count
        )

        # 上下文长度 = 未压缩内容 + 压缩摘要（都是净内容，不含系统提示词）
        total_context = uncompressed_content_tokens + summary_tokens

        # 计算压缩比率：压缩内容占总内容的比例
        if total_turns > 0:
            all_content_tokens = sum(usage.total_content_tokens for usage in content_usage_history)
            compression_ratio = summary_tokens / all_content_tokens if all_content_tokens > 0 else 0.0
        else:
            compression_ratio = 0.0

        print(f"🔍 [DEBUG] ContextLengthTracking - 净内容统计:")
        print(f"  uncompressed_content: {uncompressed_content_tokens}")
        print(f"  summary: {summary_tokens}")
        print(f"  total_context: {total_context} (净内容，用于压缩决策)")

        return cls(
            uncompressed_content_tokens=uncompressed_content_tokens,
            compressed_summary_tokens=summary_tokens,
            total_context_tokens=total_context,
            compression_ratio=compression_ratio,
            compressed_turns_count=compressed_turn_count,
            total_turns_count=total_turns,
            uncompressed_turns_count=uncompressed_turns,
        )

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class TokenUsageAnalytics:
    """基于Turn的综合Token分析"""

    turn_index: int                         # Turn索引（全局递增）
    timestamp: float                        # 分析时间戳

    # === 三层token统计 ===
    llm_cost_tracking: LLMCostTracking     # LLM调用成本统计
    content_usage: TurnContentUsage        # Turn内容占用统计
    context_length: ContextLengthTracking  # 上下文长度统计

    @classmethod
    def analyze_turn(cls, turn, turn_index: int, content_usage_history: List[TurnContentUsage],
                    compressed_turn_count: int, summary_content: str = "") -> 'TokenUsageAnalytics':
        """分析Turn的全面token使用情况"""

        # 第一层：LLM成本统计
        llm_cost = LLMCostTracking.from_turn(turn, turn_index + 1)

        # 第二层：内容占用统计
        content_usage = TurnContentUsage.from_turn(turn)

        # 第三层：上下文长度统计（包含当前turn）
        current_history = content_usage_history + [content_usage]
        summary_tokens = TokenizerUtil.count_tokens(summary_content) if summary_content else 0

        # 上下文长度统计是净内容，不包含系统提示词
        context_length = ContextLengthTracking.calculate(
            current_history,
            compressed_turn_count,
            summary_tokens
        )

        return cls(
            turn_index=turn_index,
            timestamp=time.time(),
            llm_cost_tracking=llm_cost,
            content_usage=content_usage,
            context_length=context_length,
        )

    def to_dict(self) -> dict:
        """转换为字典格式，用于序列化"""
        return {
            'turn_index': self.turn_index,
            'timestamp': self.timestamp,
            'llm_cost_tracking': self.llm_cost_tracking.to_dict(),
            'content_usage': self.content_usage.to_dict(),
            'context_length': self.context_length.to_dict(),
        }

    @classmethod
    def from_dict(cls, data: dict) -> 'TokenUsageAnalytics':
        """从字典恢复对象"""
        return cls(
            turn_index=data['turn_index'],
            timestamp=data['timestamp'],
            llm_cost_tracking=LLMCostTracking(**data['llm_cost_tracking']),
            content_usage=TurnContentUsage(**data['content_usage']),
            context_length=ContextLengthTracking(**data['context_length']),
        )