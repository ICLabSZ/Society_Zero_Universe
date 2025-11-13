"""
组件工厂和管理器

这个模块包含了 ComponentFactory 和 TurnManager,负责从流式 Chunk 创建和管理 Component,
以及管理 Turn 的状态和组件转换。

主要功能:
1. ComponentFactory: 负责从 Chunk 创建对应的 Component，支持所有类型的转换
2. TurnManager: 管理智能体的 Turn 状态，处理流式块到组件的转换逻辑
3. 性能优化: 集成对象池和缓存以提高转换效率

使用示例:
    # 创建管理器
    manager = TurnManager()

    # 开始新的 Turn
    turn = manager.start_new_turn()

    # 处理流式块
    chunk = ThoughtChunk("我需要思考...")
    completed_component = manager.process_chunk(chunk)

    # 完成当前 Turn
    completed_turn = manager.finish_current_turn()

需求实现:
- 需求 3.1: 支持智能体在每轮对话中动态重构能力
- 需求 3.2: 支持 Feature 的 loop logic 动态修改组件状态

性能优化:
- 对象池化减少组件创建开销
- 批处理优化减少转换次数
- 内存使用监控和优化
"""

import time
from typing import Optional, Union, List, Any
from .turn_types import Turn, create_turn, PayloadChunk
from .types import (
    StructuredChunk as BaseChunk,
    ChunkType,
    ComponentStatus,
    StructuredThoughtChunk as ThoughtChunk,
    StructuredActionChunk as ActionChunk,
    StructuredObservationChunk as ObservationChunk,
    StructuredFinalAnswerChunk as FinalAnswerChunk,
    StructuredErrorChunk as ErrorChunk,
    BaseComponent,
    StructuredThoughtComponent as ThoughtComponent,
    StructuredActionComponent as ActionComponent,
    StructuredObservationComponent as ObservationComponent,
    StructuredFinalAnswerComponent as FinalAnswerComponent,
    StructuredErrorComponent as ErrorComponent,
)
from .performance_monitor import get_performance_monitor
from .tokenizer_util import TokenizerUtil


class ComponentFactory:
    """组件工厂,负责从 Chunk 创建和更新 Component，集成性能优化"""

    @staticmethod
    def create_component(chunk: BaseChunk) -> BaseComponent:
        """根据 Chunk 类型创建对应的 Component，使用对象池优化"""
        start_time = time.time()
        monitor = get_performance_monitor()

        # 尝试从对象池获取组件
        component_type = ComponentFactory._get_component_type_name(chunk)
        component = monitor.get_optimized_component(component_type)

        if component is None:
            # 对象池中没有可用组件，创建新的
            if isinstance(chunk, ThoughtChunk):
                component = ThoughtComponent()
            elif isinstance(chunk, ActionChunk):
                component = ActionComponent()
            elif isinstance(chunk, ObservationChunk):
                component = ObservationComponent()
            elif isinstance(chunk, FinalAnswerChunk):
                component = FinalAnswerComponent()
            elif isinstance(chunk, ErrorChunk):
                component = ErrorComponent()
            else:
                raise ValueError(f"Unknown chunk type: {type(chunk)}")
        else:
            # 从对象池获取的组件，需要重置状态
            if hasattr(component, "reset"):
                component.reset()
            else:
                # 手动重置关键属性（向后兼容）
                if hasattr(component, "content"):
                    component.content = ""
                if hasattr(component, "status"):
                    component.status = ComponentStatus.STREAMING
                if hasattr(component, "start_time"):
                    component.start_time = time.time()
                if hasattr(component, "end_time"):
                    component.end_time = None

        # 添加块到组件
        component.add_chunk(chunk)

        # 计算并设置token数量
        ComponentFactory._calculate_and_set_tokens(component)

        # 记录转换时间
        duration = time.time() - start_time
        monitor.record_component_conversion(duration)

        return component

    @staticmethod
    def _get_component_type_name(chunk: BaseChunk) -> str:
        """获取组件类型名称"""
        if isinstance(chunk, ThoughtChunk):
            return "thought"
        elif isinstance(chunk, ActionChunk):
            return "action"
        elif isinstance(chunk, ObservationChunk):
            return "observation"
        elif isinstance(chunk, FinalAnswerChunk):
            return "final_answer"
        elif isinstance(chunk, ErrorChunk):
            return "error"
        else:
            return "unknown"

    @staticmethod
    def can_handle_chunk(component: BaseComponent, chunk: BaseChunk) -> bool:
        """检查组件是否可以处理指定的 Chunk - 支持流式ActionChunk"""
        # 【DEBUG】添加调试信息
        # print(
        #     f"【ComponentFactory DEBUG】can_handle_chunk: 组件类型={component.component_type.value}, Chunk类型={chunk.chunk_type.value}"
        # )

        # 基本类型检查
        if component.component_type != chunk.chunk_type:
            print(f"【ComponentFactory DEBUG】类型不匹配，返回False")
            return False

        # 对于ActionChunk，需要特殊处理流式情况
        if isinstance(chunk, ActionChunk) and isinstance(component, ActionComponent):
            # 如果是流式开始chunk，当前组件必须不在流式状态
            if chunk.is_streaming_start():
                return not getattr(component, "is_streaming", False)

            # 如果是流式数据或结束chunk，必须匹配action_id
            elif chunk.is_streaming_data() or chunk.is_streaming_end():
                return (
                    getattr(component, "is_streaming", False)
                    and getattr(component, "action_id", None) == chunk.id
                )

            # 传统完整chunk，当前组件必须不在流式状态
            elif chunk.is_complete():
                return not getattr(component, "is_streaming", False)

        return True

    @staticmethod
    def get_component_class(chunk_type: ChunkType) -> type:
        """根据 ChunkType 获取对应的 Component 类"""
        mapping = {
            ChunkType.THOUGHT: ThoughtComponent,
            ChunkType.ACTION: ActionComponent,
            ChunkType.OBSERVATION: ObservationComponent,
            ChunkType.FINAL_ANSWER: FinalAnswerComponent,
            ChunkType.ERROR: ErrorComponent,
        }
        return mapping.get(chunk_type)

    @staticmethod
    def update_component(component: BaseComponent, chunk: BaseChunk) -> bool:
        """更新现有组件，返回是否完成"""
        if not ComponentFactory.can_handle_chunk(component, chunk):
            return False

        is_complete = component.add_chunk(chunk)

        # 重新计算token数量（因为内容可能已更新）
        ComponentFactory._calculate_and_set_tokens(component)

        return is_complete

    @staticmethod
    def _calculate_and_set_tokens(component: BaseComponent) -> None:
        """计算并设置Component的token数量"""
        # print(f"🔍 [DEBUG] 开始计算token for component {component.component_type}")
        # 🚨 临时禁用token计算来调试ReAct循环问题
        # print(f"🔍 [DEBUG] 跳过token计算 for component {component.component_type}")
        # component.token_count = 0
        # return

        try:
            # 获取组件内容用于token计算
            content = ComponentFactory._get_component_content(component)

            # 获取组件类型用于格式化开销计算
            component_type = component.component_type.value

            # 计算token数量（包含格式化开销）
            token_count = TokenizerUtil.count_tokens(content, component_type)

            # 设置到组件
            component.token_count = token_count

        except Exception as e:
            # token计算失败时设置为0，不影响主要功能
            import logging

            logging.warning(
                f"Token calculation failed for component {component.component_type.value}: {e}"
            )
            component.token_count = 0

    @staticmethod
    def _get_component_content(component: BaseComponent) -> str:
        """获取组件的文本内容用于token计算"""
        if hasattr(component, "content") and component.content:
            return str(component.content)
        elif hasattr(component, "raw_content") and component.raw_content:
            return str(component.raw_content)
        elif hasattr(component, "result") and component.result:
            return str(component.result)
        elif hasattr(component, "text") and component.text:
            return str(component.text)
        else:
            return ""


class TurnManager:
    """Turn 管理器,负责管理当前的 Turn 状态和组件转换，集成性能优化"""

    def __init__(self):
        self.current_turn: Optional[Turn] = None  # 使用 Any 避免循环导入
        self.turn_counter = 0
        self.current_component: Optional[BaseComponent] = None
        self._completed_turns: List[Turn] = []  # 使用 Any 避免循环导入
        self._performance_monitor = get_performance_monitor()

        # AgentContext 引用 - 用于将完成的 Turn 添加到 context
        self._agent_context: Optional[Any] = None

        # 批处理优化
        self._chunk_batch: List[BaseChunk] = []
        self._batch_size = 5  # 批处理大小
        self._last_batch_time = time.time()

        # 新增：Buffer机制相关属性
        self.chunk_buffer: List[BaseChunk] = []  # chunk缓冲区
        self.buffer_type: Optional[ChunkType] = None  # 缓冲区类型

    def set_agent_context(self, agent_context: Any) -> None:
        """设置 AgentContext 引用，用于将完成的 Turn 添加到 context"""
        self._agent_context = agent_context

    def _should_consume_buffer(self, chunk: BaseChunk) -> bool:
        """判断是否应该消费当前buffer"""
        if not self.chunk_buffer:
            return False

        # 情况1：显式结束 - close chunk (Thought/FinalAnswer)
        if hasattr(chunk, "is_close") and chunk.is_close:
            return True

        # 情况2：显式结束 - Action的end chunk
        # 关键修复：Action的end chunk应该被添加到buffer后再消费，而不是触发消费
        if (
            chunk.chunk_type == ChunkType.ACTION
            and hasattr(chunk, "end")
            and chunk.end
            and self.buffer_type == ChunkType.ACTION
        ):
            # 先将end chunk添加到buffer，然后标记需要消费
            return False  # 不立即消费，让end chunk先进入buffer

        # 情况3：隐式结束 - 类型变化（后备方案）
        # 但对于Action，只有在非流式状态下才允许类型变化消费
        if self.buffer_type and chunk.chunk_type != self.buffer_type:
            # 如果buffer中是Action类型，检查是否有未完成的流式Action
            if self.buffer_type == ChunkType.ACTION:
                # 检查buffer中是否有流式Action但没有end chunk
                has_streaming_action = any(
                    hasattr(c, "id") and c.id is not None for c in self.chunk_buffer
                )
                has_end_chunk = any(
                    hasattr(c, "end") and c.end for c in self.chunk_buffer
                )

                # 如果有流式Action但没有end chunk，不允许类型变化消费
                if has_streaming_action and not has_end_chunk:
                    return False

            return True

        return False

    def _is_immediate_chunk(self, chunk: BaseChunk) -> bool:
        """判断是否为一次性chunk（不需要buffer）"""
        # Observation和Error通常是一次性的
        if chunk.chunk_type in [ChunkType.OBSERVATION, ChunkType.ERROR]:
            return True

        # PayloadChunk是一次性的，直接传递给前端，不创建Component
        if chunk.chunk_type == ChunkType.PAYLOAD:
            return True

        # Action有两种模式：一次性(没有id)和流式(有id)
        if chunk.chunk_type == ChunkType.ACTION:
            # 关键修复：end chunk永远不是一次性的，必须通过buffer处理
            if hasattr(chunk, "end") and chunk.end:
                return False  # end chunk必须通过buffer处理

            if hasattr(chunk, "id") and chunk.id is None:
                return True  # 一次性Action
            elif hasattr(chunk, "is_complete") and chunk.is_complete():
                return True  # 完整的非流式Action

        return False

    def _add_to_buffer(self, chunk: BaseChunk) -> None:
        """将chunk添加到buffer"""
        if not self.chunk_buffer:
            self.buffer_type = chunk.chunk_type
        self.chunk_buffer.append(chunk)

    def _consume_buffer(self) -> Optional[BaseComponent]:
        """消费buffer，创建Component"""
        if not self.chunk_buffer:
            return None

        # 特殊处理Action类型：连接raw_content
        if self.buffer_type == ChunkType.ACTION:
            return self._consume_action_buffer()

        # 其他类型的正常处理
        first_chunk = self.chunk_buffer[0]
        component = ComponentFactory.create_component(first_chunk)

        # 添加剩余的chunk
        for chunk in self.chunk_buffer[1:]:
            component.add_chunk(chunk)

        # 添加到current_turn
        if self.current_turn and hasattr(self.current_turn, "assistant_answer"):
            self.current_turn.assistant_answer.components.append(component)
            self.current_turn.assistant_answer.invalidate_cache()

        # 清空buffer
        self.chunk_buffer.clear()
        self.buffer_type = None

        return component

    def _consume_action_buffer(self) -> Optional[BaseComponent]:
        """专门处理Action buffer的消费，正确连接raw_content"""
        if not self.chunk_buffer:
            return None

        # 连接所有chunk的raw_content
        combined_raw_content = ""
        first_chunk = None

        for chunk in self.chunk_buffer:
            if chunk.chunk_type == ChunkType.ACTION:
                if first_chunk is None:
                    first_chunk = chunk

                # 连接raw_content
                if hasattr(chunk, "raw_content") and chunk.raw_content:
                    combined_raw_content += chunk.raw_content

        if first_chunk is None:
            return None

        # 创建一个新的ActionChunk，包含完整的raw_content
        from .types import StructuredActionChunk

        combined_chunk = StructuredActionChunk(
            tool_name=first_chunk.tool_name,
            params=first_chunk.params.copy() if hasattr(first_chunk, "params") else {},
            raw_content=combined_raw_content,
        )

        # 如果有流式内容，添加到params中
        streaming_content = ""
        stream_param = None

        # 首先从第一个chunk获取stream_param
        for chunk in self.chunk_buffer:
            if hasattr(chunk, "stream_param") and chunk.stream_param:
                stream_param = chunk.stream_param
                break

        # 然后收集所有流式内容
        for chunk in self.chunk_buffer:
            if hasattr(chunk, "content") and chunk.content:
                streaming_content += chunk.content

        if stream_param and streaming_content:
            combined_chunk.params[stream_param] = streaming_content

        # 创建Component
        component = ComponentFactory.create_component(combined_chunk)

        # 添加到current_turn
        if self.current_turn and hasattr(self.current_turn, "assistant_answer"):
            self.current_turn.assistant_answer.components.append(component)
            self.current_turn.assistant_answer.invalidate_cache()

        # 清空buffer
        self.chunk_buffer.clear()
        self.buffer_type = None

        return component

    def start_new_turn(self, user_content: str, original_content: str = None) -> Any:
        """开始新的 Turn"""
        # 如果有当前 Turn,先完成它
        if self.current_turn:
            self.finish_current_turn()

        # 创建新的 Turn
        self.turn_counter += 1
        self.current_turn = create_turn(
            turn_id=self.turn_counter,
            user_content=user_content,
            original_content=original_content,
        )
        self.current_component = None
        return self.current_turn

    def process_chunk(self, chunk: BaseChunk) -> Optional[BaseComponent]:
        """
        处理流式块，基于buffer机制实现chunk合并

        Args:
            chunk: 输入的流式块

        Returns:
            如果有组件完成,返回完成的组件;否则返回 None
        """
        if not self.current_turn:
            # 如果没有当前 turn，创建一个临时的（这种情况不应该发生）
            self.start_new_turn("", "")

        # 【DEBUG】添加调试信息（已注释以避免日志污染）
        # print(f"🔍 [TURN_DEBUG] 处理Chunk: {chunk.chunk_type.value}")
        # if hasattr(chunk, "tool_name"):
        #     print(f"🔍 [TURN_DEBUG]   tool_name: '{chunk.tool_name}'")
        # if hasattr(chunk, "end"):
        #     print(f"🔍 [TURN_DEBUG]   end: {chunk.end}")
        # if hasattr(chunk, "id"):
        #     print(f"🔍 [TURN_DEBUG]   id: {chunk.id}")
        # print(f"🔍 [TURN_DEBUG] Buffer状态: {len(self.chunk_buffer)} chunks, 类型: {self.buffer_type}")

        # 1. 检查是否需要消费当前buffer
        should_consume = self._should_consume_buffer(chunk)
        completed_component = None

        if should_consume and self.chunk_buffer:
            # print(f"【TurnManager DEBUG】消费buffer: {len(self.chunk_buffer)} chunks")
            completed_component = self._consume_buffer()

        # 2. 处理当前chunk
        if self._is_immediate_chunk(chunk):
            # PayloadChunk特殊处理：直接传递给前端，不创建Component
            if chunk.chunk_type == ChunkType.PAYLOAD:
                # PayloadChunk不创建Component，直接返回completed_component
                return completed_component

            # 其他一次性chunk，直接创建Component
            # print(f"【TurnManager DEBUG】处理一次性chunk: {chunk.chunk_type.value}")
            component = ComponentFactory.create_component(chunk)

            # 添加到current_turn
            if self.current_turn and hasattr(self.current_turn, "assistant_answer"):
                self.current_turn.assistant_answer.components.append(component)
                self.current_turn.assistant_answer.invalidate_cache()

            return component
        else:
            # 检查是否为close chunk (Thought/FinalAnswer)
            if hasattr(chunk, "is_close") and chunk.is_close:
                # close chunk不添加到buffer，直接消费当前buffer
                # print(f"【TurnManager DEBUG】检测到close chunk，消费buffer")
                if self.chunk_buffer:
                    return self._consume_buffer()
                else:
                    return completed_component

            # 检查是否为Action的end chunk
            elif (
                chunk.chunk_type == ChunkType.ACTION
                and hasattr(chunk, "end")
                and chunk.end
            ):
                # Action的end chunk需要先添加到buffer，然后消费
                # print(f"【TurnManager DEBUG】检测到Action end chunk，添加到buffer后消费")
                self._add_to_buffer(chunk)
                return self._consume_buffer()

            else:
                # 普通流式chunk，添加到buffer
                # print(f"【TurnManager DEBUG】添加到buffer: {chunk.chunk_type.value}")
                self._add_to_buffer(chunk)
                return completed_component

    def finish_current_turn(self) -> Optional[Any]:
        """完成当前 Turn"""
        if not self.current_turn:
            return None

        # 🔧 修复：强制消费剩余的buffer中的chunks
        # 重要性：当大模型给出普通文本回答（不使用XML标签）时，
        # FinalAnswerChunks会留在buffer中未被消费，导致压缩时缺失Assistant信息
        if self.chunk_buffer:
            # print(f"🔧 [TURN_FINISH] 发现未消费的buffer，强制消费 {len(self.chunk_buffer)} 个chunks，类型: {self.buffer_type}")
            completed_component = self._consume_buffer()
            # if completed_component:
                # print(f"🔧 [TURN_FINISH] 成功从buffer创建组件: {completed_component.component_type.value}")

        # 如果当前组件正在流式传输,标记为完成
        if (
            self.current_component
            and self.current_component.status == ComponentStatus.STREAMING
            and hasattr(self.current_component, "mark_complete")
        ):
            self.current_component.mark_complete()

            # 确保最后的组件也被添加到 assistant_answer.components
            if (
                hasattr(self.current_turn, "assistant_answer")
                and self.current_component
                not in self.current_turn.assistant_answer.components
            ):
                self.current_turn.assistant_answer.components.append(
                    self.current_component
                )
                # 使缓存失效
                self.current_turn.assistant_answer.invalidate_cache()

        # 完成 Turn - 新的 Turn 结构不需要 mark_complete
        completed_turn = self.current_turn

        # 添加到完成列表
        self._completed_turns.append(completed_turn)

        # 将完成的 Turn 设置为 AgentContext 的 current_turn（如果设置了的话）
        if self._agent_context is not None:
            # 使用 AgentContext 的新方法来完成 turn
            self._agent_context.current_turn = completed_turn

        # 重置状态
        self.current_turn = None
        self.current_component = None

        return completed_turn

    def get_all_turns(self) -> List[Turn]:
        """获取所有 Turn（包括当前的）"""
        all_turns = self._completed_turns.copy()
        if self.current_turn:
            all_turns.append(self.current_turn)
        return all_turns

    def reset(self):
        """重置管理器状态，包括清理buffer"""
        if self.current_turn:
            self.finish_current_turn()

        self.current_turn = None
        self.turn_counter = 0
        self.current_component = None
        self._completed_turns.clear()

        # 清理buffer状态
        self.chunk_buffer.clear()
        self.buffer_type = None
