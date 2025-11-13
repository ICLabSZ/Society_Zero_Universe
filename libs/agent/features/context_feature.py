"""
Advanced Context Management Feature

This feature provides a sophisticated, token-aware, dual-layer memory and context management system.
It is designed to keep conversation context within token limits while retaining important information.

Core functionalities:
1.  **Token-Aware Compression**: Triggers context compression based on the total number of tokens, not just turns.
2.  **Dual-Layer Memory**:
    - **Rolling Summary (Passive Memory)**: Automatically compresses older turns into a running summary.
    - **Episodic Memory (Active Memory)**: Extracts key "episodes" from the conversation for precise recall.
3.  **Configurable Strategies**: Allows configuration of compression triggers, asynchronous operation, and more.
4.  **Proactive Context Injection**: Injects summaries and reminders into the context to make the agent "aware" of its memory.
5.  **In-flight Optimization**: Truncates overly long historical observations within a turn to save token space.
"""

import asyncio
import json
import time
import logging
import os
import json_repair
from typing import List, Dict, Any, Optional, Tuple
from dataclasses import dataclass, field
from pathlib import Path

from my_act.base_feature import BaseFeature
from my_act.types import Tool, StructuredThoughtChunk, ChunkType
from my_act.turn_types import Turn, UserQuery, AssistantAnswer
from my_act.tokenizer_util import TokenizerUtil

logger = logging.getLogger(__name__)

# --- Data classes for memory state ---

@dataclass
class Episode:
    """Represents a memorable, self-contained part of the conversation."""
    id: str
    title: str
    potential_use: str
    turn_index_range: Tuple[int, int]
    archived_content: str
    timestamp: float = field(default_factory=time.time)

@dataclass
class ConversationMemoryState:
    """Holds the complete memory state for a single conversation."""
    conversation_id: str
    rolling_summary: str = ""
    sotu: Dict[str, Any] = field(default_factory=dict)  # Structured State Of The Task
    episodes: Dict[str, Episode] = field(default_factory=dict)
    compressed_turn_count: int = 0
    next_episode_id: int = 1
    total_tokens_saved: int = 0
    total_compressions: int = 0

# --- The Main Feature Class ---

class ContextFeature(BaseFeature):
    """
    An advanced feature for intelligent context and memory management.
    Combines token-aware compression, episodic memory, and in-flight optimizations.
    """

    def __init__(
        self,
        token_threshold: int = 4000,
        target_tokens_after_compression: int = 1500,
        max_history_observation_chars: int = 200,
        enable_observation_truncation: bool = True, # 新增开关
        compress_on_every_turn: bool = False,
        use_async_compression: bool = True,
    ):
        super().__init__(name="context_manager")
        self.token_threshold = token_threshold
        self.target_tokens_after_compression = target_tokens_after_compression
        self.max_history_observation_chars = max_history_observation_chars
        self.enable_observation_truncation = enable_observation_truncation # 保存配置
        self.compress_on_every_turn = compress_on_every_turn
        self.use_async_compression = use_async_compression

        # 状态现在由 AgentContext 管理，移除 conversation_states
        self.current_conversation_id: Optional[str] = None
        self._locks: Dict[str, asyncio.Lock] = {}  # per-conversation locks for compression

    async def _setup(self, context) -> None:
        """Initializes the feature and saves agent_state reference."""
        # 🆕 保存agent_state引用用于recall_episode工具
        self._agent_state = context.agent_state

    # --- State Management ---

    def _get_or_create_state(self, agent_context) -> ConversationMemoryState:
        """Gets the memory state for a conversation from AgentContext."""
        conversation_id = agent_context.conversation_id
        if not conversation_id:
            # 创建默认状态
            return ConversationMemoryState(conversation_id="default")

        # 从 AgentContext 获取状态
        state_data = agent_context.get_conversation_state("context_feature", "state")
        if not state_data:
            # 创建新状态
            state = ConversationMemoryState(conversation_id=conversation_id)
            self._save_state_to_context(agent_context, state)
            return state

        # 从存储的数据重建状态
        return self._rebuild_state_from_data(state_data)

    def _save_state_to_context(self, agent_context, state: ConversationMemoryState) -> None:
        """保存状态到 AgentContext"""
        state_data = {
            "conversation_id": state.conversation_id,
            "rolling_summary": state.rolling_summary,
            "sotu": state.sotu,
            "episodes": {ep_id: ep.__dict__ for ep_id, ep in state.episodes.items()},
            "compressed_turn_count": state.compressed_turn_count,
            "next_episode_id": state.next_episode_id,
            "total_tokens_saved": state.total_tokens_saved,
            "total_compressions": state.total_compressions,
            "last_saved": time.time()
        }
        agent_context.set_conversation_state("context_feature", "state", state_data)

    def _get_state_from_agent_state(self, conversation_id: str) -> ConversationMemoryState:
        """从agent_state获取指定对话的状态"""
        if not hasattr(self, '_agent_state') or not self._agent_state:
            raise RuntimeError("Agent state not available. Make sure _setup() was called.")
        
        # 使用agent_state获取conversation状态
        state_key = f"context_feature_state_{conversation_id}"
        state_data = self._agent_state.get(state_key)
        
        if not state_data:
            # 创建新状态
            return ConversationMemoryState(conversation_id=conversation_id)
        
        # 从存储的数据重建状态
        return self._rebuild_state_from_data(state_data)

    def _save_state_to_agent_state(self, conversation_id: str, state: ConversationMemoryState) -> None:
        """保存状态到agent_state"""
        if not hasattr(self, '_agent_state') or not self._agent_state:
            logger.warning("Agent state not available, cannot save context state")
            return
            
        state_data = {
            "conversation_id": state.conversation_id,
            "rolling_summary": state.rolling_summary,
            "sotu": state.sotu,
            "episodes": {ep_id: ep.__dict__ for ep_id, ep in state.episodes.items()},
            "compressed_turn_count": state.compressed_turn_count,
            "next_episode_id": state.next_episode_id,
            "total_tokens_saved": state.total_tokens_saved,
            "total_compressions": state.total_compressions,
            "last_saved": time.time()
        }
        
        state_key = f"context_feature_state_{conversation_id}"
        self._agent_state.set(state_key, state_data)

    def _rebuild_state_from_data(self, state_data: dict) -> ConversationMemoryState:
        episodes = {
            ep_id: Episode(**ep_data)
            for ep_id, ep_data in state_data.get("episodes", {}).items()
        }
        return ConversationMemoryState(
            conversation_id=state_data.get("conversation_id", ""),
            rolling_summary=state_data.get("rolling_summary", ""),
            sotu=state_data.get("sotu", {}),
            episodes=episodes,
            compressed_turn_count=state_data.get("compressed_turn_count", 0),
            next_episode_id=state_data.get("next_episode_id", 1),
            total_tokens_saved=state_data.get("total_tokens_saved", 0),
            total_compressions=state_data.get("total_compressions", 0),
        )

    # 旧的文件持久化方法已移除，现在使用 AgentContext 的状态存储

    # --- Tools ---

    def get_tools(self) -> List[Tool]:
        """Provides tools to interact with the memory system."""
        def recall_episode(episode_id: str) -> str:
            """回调指定情节的完整内容"""
            if not self.current_conversation_id:
                return "Error: No active conversation"
            
            try:
                # 从agent_state获取当前对话的状态
                state = self._get_state_from_agent_state(self.current_conversation_id)
                if episode_id in state.episodes:
                    episode = state.episodes[episode_id]
                    return f"Episode: {episode.title}\n\nContent:\n{episode.archived_content}\n\nPotential Use: {episode.potential_use}"
                else:
                    available_episodes = list(state.episodes.keys())
                    return f"Error: Episode '{episode_id}' not found. Available episodes: {available_episodes}"
            except Exception as e:
                return f"Error retrieving episode: {str(e)}"

        return [
            Tool(
                name="recall_episode",
                description="Recalls the full, original content of an important, archived part of the conversation.",
                params={"episode_id": {"type": "string", "description": "The ID of the episode to recall (e.g., 'ep_1')"}},
                func=recall_episode,
                required_params=["episode_id"],
            )
        ]

    # --- Instructions and Context ---

    def get_instruction(self) -> str:
        return """## Context Management System
Your conversation history is actively managed to stay within token limits. Older parts of the conversation are automatically summarized.
Key events, decisions, or important pieces of information are extracted as 'episodes'. You will be reminded of relevant episodes and can recall their full original content using the `recall_episode` tool."""

    def get_runtime_context(self) -> Dict[str, Any]:
        # 简化的运行时上下文，因为详细状态现在由 AgentContext 管理
        return {
            "context_manager_status": "active",
            "compression_trigger_tokens": self.token_threshold,
            "current_conversation_id": self.current_conversation_id,
        }

    # --- Hooks ---

    async def on_query(self, agent_context) -> None:
        """Injects SOTU summary and episode reminders into the query before processing."""
        conversation_id = agent_context.conversation_id
        logger.info(f"ContextFeature on_query: Received conversation_id = {conversation_id}")
        if not conversation_id:
            return
        self.current_conversation_id = conversation_id
        state = self._get_or_create_state(agent_context)

        # 1) Build SOTU block if available
        blocks: List[str] = []
        if state.sotu:
            sotu_text = self._format_sotu_text(state.sotu)
            print("\n[SOTU DEBUG] Injecting SOTU block into modified_query:\n", sotu_text[:800])
            blocks.append(f"--- Task SOTU ---\n{sotu_text}\n-----------------")

        # 2) Build episodes reminder block
        if state.episodes:
            latest_episodes = sorted(state.episodes.values(), key=lambda ep: ep.timestamp, reverse=True)[:5]
            if latest_episodes:
                reminder_texts = [f"- **{ep.id}**: {ep.title} (Use: {ep.potential_use})" for ep in latest_episodes]
                episodes_text = "\n".join(reminder_texts)
                print("[SOTU DEBUG] Episodes reminder list:")
                for line in reminder_texts:
                    print("  ", line)
                blocks.append(f"--- Context System Reminder ---\nDetected relevant historical episodes. Use `recall_episode` to view details:\n{episodes_text}\n--------------------")

        # 3) Encourage recall usage explicitly (no semantic trigger, just reminder)
        if True:
            blocks.append("Note: You can recall detailed historical content with the `recall_episode` tool when needed.")

        # 4) Inject into modified_query (no summary turn injection)
        if blocks:
            prefix = "\n\n".join(blocks)
            agent_context.modified_query = f"{prefix}\n\nUser Query: {agent_context.current_query}"

        # 5) 关键：替换被压缩的 turns（参考 intelligent_memory_feature.py）
        self._replace_compressed_turns_with_summary(agent_context, state)

        print("modified_query",agent_context.modified_query)

    def _replace_compressed_turns_with_summary(self, agent_context, state: ConversationMemoryState) -> None:
        """替换被压缩的 turns 为包含 rolling_summary 的虚拟 turn（参考 intelligent_memory_feature.py）"""
        if state.compressed_turn_count <= 0 or not state.rolling_summary:
            return

        # 导入必要的类（参考 intelligent_memory_feature.py 第 340-347 行）
        from my_act.turn_types import Turn, UserQuery, AssistantAnswer, LLMCallMetrics
        from my_act.types import StructuredFinalAnswerComponent
        from my_act.tokenizer_util import TokenizerUtil
        import time

        # 创建摘要用户查询（参考第 349-356 行）
        summary_user_query = UserQuery(
            content=f"[上下文摘要] 以下是先前 {state.compressed_turn_count} 轮对话的摘要：",
            original_content="",
        )
        summary_user_query.token_count = TokenizerUtil.count_tokens(summary_user_query.content)

        # 创建摘要组件（参考第 358-374 行）
        summary_component = StructuredFinalAnswerComponent(content=state.rolling_summary)
        summary_component.token_count = TokenizerUtil.count_tokens(state.rolling_summary)
        summary_component.mark_complete()  # 标记为完成状态

        # 创建助手回答
        summary_assistant_answer = AssistantAnswer()
        summary_assistant_answer.components.append(summary_component)  # 直接添加到 components 列表

        # 创建摘要 Turn（需要 turn_id 参数）
        summary_turn = Turn(
            turn_id=-1,  # 使用特殊的 turn_id 表示这是压缩的摘要
            user_query=summary_user_query,
            assistant_answer=summary_assistant_answer
        )

        # 创建 LLM 调用指标（参考第 380-387 行）
        compression_metrics = LLMCallMetrics(
            prompt_tokens=summary_user_query.token_count or 0,
            completion_tokens=summary_component.token_count or 0,
            total_tokens=(summary_user_query.token_count or 0) + (summary_component.token_count or 0),
            call_timestamp=time.time(),
        )
        summary_turn.add_llm_call_metrics(compression_metrics)

        # 替换被压缩的 turns（参考第 389-393 行）
        original_turns = agent_context.turns
        agent_context.turns = [summary_turn] + original_turns[state.compressed_turn_count:]

        logger.info(f"Replaced {state.compressed_turn_count} compressed turns with summary turn ({summary_component.token_count} tokens)")

    async def on_before_llm(self, agent_context):
        """Before an LLM call, truncates old, long observations, excluding the latest one."""
        if not self.enable_observation_truncation:
            return

        if not agent_context.current_turn or not hasattr(agent_context.current_turn, 'assistant_answer'):
            return

        components = agent_context.current_turn.assistant_answer.components
        if not components:
            return

        # 1. 找到所有 Observation 组件及其在列表中的索引
        all_observation_indices = [
            i for i, component in enumerate(components)
            if component.component_type == ChunkType.OBSERVATION
        ]

        # 如果 Observation 不足两个，则无需进行任何截断操作
        if len(all_observation_indices) < 2:
            return

        # 2. 确定需要被检查（并可能被截断）的“历史” Observation 组件
        #    这个列表排除了最新的那一个 Observation (即 all_observation_indices 中的最后一个)
        indices_to_check = all_observation_indices[:-1]

        # 3. 从这些历史 Observation 中，筛选出内容过长的
        indices_to_truncate = []
        for i in indices_to_check:
            component = components[i]
            obs_content = str(getattr(component, 'result', ''))
            if len(obs_content) > self.max_history_observation_chars:
                indices_to_truncate.append(i)

        # 4. 只有当存在需要截断的历史 Observation 时才执行操作
        if indices_to_truncate:
            yield StructuredThoughtChunk(text=f"[Context Manager] Detected {len(indices_to_truncate)} long historical observations. Truncating to save context.")

            for i in indices_to_truncate:
                component = components[i]
                obs_content = str(getattr(component, 'result', ''))

                # 截断并更新
                truncated_content = obs_content[:self.max_history_observation_chars]
                component.result = f"{truncated_content}\n... [Long content truncated]"

                # 重新计算 token 数量
                if hasattr(component, 'token_count'):
                    # new_token_count = TokenizerUtil.count_tokens(component.result)
                    # component.token_count = new_token_count
                    component.token_count = 50

                logger.info(f"Truncated historical observation in turn (index: {i}).")

    async def on_turn_finished(self, agent_context):
        """After a turn, checks token count and triggers compression if needed."""
        conversation_id = agent_context.conversation_id
        print(f"\n[COMPRESSION DEBUG] on_turn_finished called for conversation: {conversation_id}")
        if not conversation_id:
            print("[COMPRESSION DEBUG] No conversation_id, returning")
            return

        state = self._get_or_create_state(agent_context)
        all_turns = agent_context.get_all_turns()

        # Fix: Ensure compressed_turn_count doesn't exceed actual turns
        if state.compressed_turn_count > len(all_turns):
            print(f"[COMPRESSION DEBUG] WARNING: compressed_turn_count ({state.compressed_turn_count}) > total_turns ({len(all_turns)}), resetting to 0")
            state.compressed_turn_count = 0

        uncompressed_turns = all_turns[state.compressed_turn_count:]

        # Calculate different token metrics for compression decision
        # IMPORTANT: We use user+agent tokens (excluding system prompts) for compression threshold
        # to avoid system prompt overhead affecting compression timing
        current_user_tokens = sum(turn.total_token_usage.get('user_tokens', 0) for turn in uncompressed_turns)
        current_agent_tokens = sum(turn.total_token_usage.get('agent_tokens', 0) for turn in uncompressed_turns)
        current_user_agent_tokens = current_user_tokens + current_agent_tokens  # 分开统计，压缩时合并判断
        current_total_tokens = sum(turn.total_token_usage.get('total_tokens', 0) for turn in uncompressed_turns)
        current_system_tokens = sum(turn.total_token_usage.get('system_prompt_tokens', 0) for turn in uncompressed_turns)
        current_history_tokens = sum(turn.total_token_usage.get('history_tokens', 0) for turn in uncompressed_turns)

        # print(f"[COMPRESSION DEBUG] Total turns: {len(all_turns)}, compressed_turn_count: {state.compressed_turn_count}")
        # print(f"[COMPRESSION DEBUG] Uncompressed turns: {len(uncompressed_turns)}")
        # print(f"[COMPRESSION DEBUG] Token breakdown:")
        # print(f"  - user_tokens: {current_user_tokens}")
        # print(f"  - agent_tokens: {current_agent_tokens}")
        # print(f"  - user_agent_tokens: {current_user_agent_tokens} (used for threshold)")
        # print(f"  - history_tokens: {current_history_tokens}")
        # print(f"  - system_prompt_tokens: {current_system_tokens}")
        # print(f"  - total_tokens: {current_total_tokens} (actual LLM cost)")
        # print(f"[COMPRESSION DEBUG] Token threshold: {self.token_threshold}, compress_on_every_turn: {self.compress_on_every_turn}")

        # Display per-turn breakdown for debugging
        for i, turn in enumerate(uncompressed_turns):
            turn_usage = turn.total_token_usage
            print(f"  Turn {state.compressed_turn_count + i}: user={turn_usage.get('user_tokens', 0)}, "
                  f"agent={turn_usage.get('agent_tokens', 0)}, history={turn_usage.get('history_tokens', 0)}, "
                  f"system={turn_usage.get('system_prompt_tokens', 0)}, total={turn_usage.get('total_tokens', 0)}")

        # Use user_agent_tokens for compression threshold decision (excluding system prompt overhead)
        should_compress = self.compress_on_every_turn or (current_user_agent_tokens > self.token_threshold)
        print(f"[COMPRESSION DEBUG] Should compress: {should_compress} (threshold: {self.token_threshold}, user_agent_tokens: {current_user_agent_tokens})")

        if should_compress:
            compression_range = len(uncompressed_turns) - 3 if self.compress_on_every_turn else self._calculate_compression_range(current_user_agent_tokens, uncompressed_turns)
            print(f"[COMPRESSION DEBUG] Compression range: {compression_range}")
            if compression_range > 0:
                runner = self._run_compression_with_lock(conversation_id, state, all_turns, compression_range, agent_context)
                if self.use_async_compression:
                    print(f"[COMPRESSION DEBUG] Creating async compression task for conversation {conversation_id}")
                    
                    # 检查事件循环状态
                    try:
                        loop = asyncio.get_running_loop()
                        print(f"[COMPRESSION DEBUG] Event loop running: {loop.is_running()}")
                    except RuntimeError:
                        print(f"[COMPRESSION DEBUG] No running event loop found!")
                        
                    yield StructuredThoughtChunk(text="[Context Manager] Asynchronous context compression initiated...")
                    task = asyncio.create_task(runner)
                    print(f"[COMPRESSION DEBUG] Async task created: {task}, task.done()={task.done()}")
                    
                    # 添加任务监控
                    def task_done_callback(task_result):
                        try:
                            if task_result.cancelled():
                                print(f"[COMPRESSION DEBUG] Task was cancelled: {task_result}")
                            elif task_result.exception():
                                print(f"[COMPRESSION DEBUG] Task failed with exception: {task_result.exception()}")
                                import traceback
                                traceback.print_exception(type(task_result.exception()), task_result.exception(), task_result.exception().__traceback__)
                            else:
                                print(f"[COMPRESSION DEBUG] Task completed successfully: {task_result}")
                        except Exception as e:
                            print(f"[COMPRESSION DEBUG] Error in task callback: {e}")
                    
                    task.add_done_callback(task_done_callback)
                    print(f"[COMPRESSION DEBUG] Added done callback to task")
                    
                    # 立即检查任务状态
                    print(f"[COMPRESSION DEBUG] Immediate task status check: done={task.done()}, cancelled={task.cancelled()}")
                    
                    # 尝试等待一小段时间看任务是否开始执行
                    import asyncio
                    await asyncio.sleep(0)  # 让出控制权给事件循环
                    print(f"[COMPRESSION DEBUG] After yield to event loop: done={task.done()}, cancelled={task.cancelled()}")
                    
                    # 保存任务引用以便后续监控
                    if not hasattr(self, '_active_compression_tasks'):
                        self._active_compression_tasks = {}
                    self._active_compression_tasks[conversation_id] = task
                else:
                    print(f"[COMPRESSION DEBUG] Running synchronous compression")
                    yield StructuredThoughtChunk(text="[Context Manager] Synchronous context compression initiated...")
                    await runner
                    print(f"[COMPRESSION DEBUG] Synchronous compression completed")
            else:
                print(f"[COMPRESSION DEBUG] Compression range <= 0, skipping compression")
        else:
            print(f"[COMPRESSION DEBUG] Compression not needed")

    async def _run_compression_with_lock(self, conversation_id: str, state: ConversationMemoryState, all_turns: List[Turn], compression_range: int, agent_context=None):
        """Ensure only one compression worker runs per conversation at a time."""
        print(f"[COMPRESSION DEBUG] Entering _run_compression_with_lock for conversation {conversation_id}")
        lock = self._locks.get(conversation_id)
        if lock is None:
            print(f"[COMPRESSION DEBUG] Creating new lock for conversation {conversation_id}")
            lock = asyncio.Lock()
            self._locks[conversation_id] = lock
        else:
            print(f"[COMPRESSION DEBUG] Using existing lock for conversation {conversation_id}, locked: {lock.locked()}")
        
        print(f"[COMPRESSION DEBUG] Attempting to acquire lock for conversation {conversation_id}")
        async with lock:
            print(f"[COMPRESSION DEBUG] Lock acquired, starting compression for conversation {conversation_id}")
            try:
                await self._compress_and_extract_episodes(agent_context, state, all_turns, compression_range)
                print(f"[COMPRESSION DEBUG] Compression completed successfully for conversation {conversation_id}")
            except Exception as e:
                print(f"[COMPRESSION DEBUG] Compression failed for conversation {conversation_id}: {e}")
                import traceback
                traceback.print_exc()
                raise
            finally:
                print(f"[COMPRESSION DEBUG] Releasing lock for conversation {conversation_id}")

    def _normalize_episode_range(self, start_idx: int, end_idx: int, segment_start: int, segment_end: int, total_turns: int) -> Optional[Tuple[int, int]]:
        """Normalize episode index range to absolute 0-based indices, clamp and validate.

        Accepts:
        - Absolute 0-based indices (preferred)
        - 1-based human indices (will convert to 0-based)
        - Segment-relative 0-based indices (0..compression_range-1), will convert by adding segment_start
        """
        s, e = int(start_idx), int(end_idx)

        # If both indices fall within current segment relative range, treat as relative and convert to absolute
        compression_range = max(0, segment_end - segment_start)
        if 0 <= s <= e and e < compression_range:
            s += segment_start
            e += segment_start
        else:
            # Heuristic 1-based to 0-based conversion if within [1, total_turns]
            if 1 <= s <= total_turns and 1 <= e <= total_turns:
                s -= 1
                e -= 1

        # order
        if s > e:
            s, e = e, s
        # clamp to valid bounds
        s = max(0, min(s, total_turns - 1))
        e = max(0, min(e, total_turns - 1))
        if s > e:
            return None
        return (s, e)
    # --- Compression Logic ---

    def _calculate_compression_range(self, current_user_agent_tokens: int, uncompressed_turns: List[Turn]) -> int:
        """Calculates how many turns to compress to meet the target token count.

        Args:
            current_user_agent_tokens: User+Agent tokens (excluding system prompts) for threshold calculation
            uncompressed_turns: List of turns that haven't been compressed yet

        Returns:
            Number of turns to compress to reduce user_agent_tokens below target
        """
        target_reduction = current_user_agent_tokens - self.target_tokens_after_compression
        if target_reduction <= 0:
            return 0

        tokens_to_be_removed = 0
        turns_to_compress = 0
        for turn in uncompressed_turns:
            if tokens_to_be_removed >= target_reduction:
                break
            # Use user_agent_tokens for compression calculation (consistent with threshold logic)
            tokens_to_be_removed += turn.total_token_usage.get('user_agent_tokens', 0)
            turns_to_compress += 1
        return turns_to_compress

    async def _compress_and_extract_episodes(self, agent_context, state: ConversationMemoryState, all_turns: List[Turn], compression_range: int):
        """The core worker for compressing turns and extracting episodes."""
        print(f"[COMPRESSION DEBUG] Starting _compress_and_extract_episodes: compression_range={compression_range}")
        start_index = state.compressed_turn_count
        end_index = start_index + compression_range
        turns_to_process = all_turns[start_index:end_index]
        print(f"[COMPRESSION DEBUG] Processing turns {start_index} to {end_index-1} ({len(turns_to_process)} turns)")

        if not turns_to_process: 
            print(f"[COMPRESSION DEBUG] No turns to process, returning early")
            return

        # 🚫 移除文件归档 - 现在完全使用AgentContext状态管理
        # self._archive_turns(state.conversation_id, turns_to_process, start_index)

        turns_text_parts = []
        for i, turn in enumerate(turns_to_process):
            turn_index = start_index + i
            user_query = turn.user_query.content
            assistant_answer = turn.assistant_answer.get_final_content()
            if assistant_answer: # Only include turns where the assistant has responded.
                turns_text_parts.append(f"--- Turn {turn_index + 1} ---\nUser: {user_query}\nAssistant: {assistant_answer}\n---")

        if not turns_text_parts:
            print(f"[COMPRESSION DEBUG] No content to compress, skipping LLM call.")
            logger.info("No content to compress, skipping LLM call.")
            return

        content_to_process = "\n".join(turns_text_parts)
        print(f"[COMPRESSION DEBUG] Content to process length: {len(content_to_process)} chars")
        
        prompt = self._build_extraction_prompt(
            state.rolling_summary,
            state.sotu,
            content_to_process,
            start_index,
            end_index,
            len(all_turns),
        )
        print(f"[COMPRESSION DEBUG] Built extraction prompt, length: {len(prompt)} chars")

        llm_client = agent_context.llm_client
        print(f"[COMPRESSION DEBUG] About to call LLM for compression with prompt length: {len(prompt)}")
        
        try:
            response_str = await llm_client.chat([{"role": "user", "content": prompt}])
            print(f"[COMPRESSION DEBUG] LLM response received, length: {len(response_str)} chars")
        except Exception as e:
            print(f"[COMPRESSION DEBUG] LLM call failed: {e}")
            import traceback
            traceback.print_exc()
            raise

        # 改进的 JSON 解析逻辑
        parsed_data = self._extract_json_from_response(response_str)
        print(f"[COMPRESSION DEBUG] Parsed data keys: {list(parsed_data.keys())}")

        original_tokens = sum(t.total_token_usage.get('total_tokens', 0) for t in turns_to_process)
        new_summary_tokens = TokenizerUtil.count_tokens(parsed_data.get("updated_summary", ""))
        tokens_saved = original_tokens - new_summary_tokens
        print(f"[COMPRESSION DEBUG] Token savings: {original_tokens} -> {new_summary_tokens} (saved: {tokens_saved})")

        state.rolling_summary = parsed_data.get("updated_summary", state.rolling_summary)
        new_sotu = parsed_data.get("sotu", None)
        if isinstance(new_sotu, dict) and new_sotu:
            state.sotu = new_sotu
        state.total_tokens_saved += tokens_saved
        state.total_compressions += 1

        episodes_created = 0
        for ep_data in parsed_data.get("important_episodes", []):
            raw_range = ep_data.get("turn_index_range", [])
            if not isinstance(raw_range, (list, tuple)) or len(raw_range) != 2:
                logger.warning("Skipping episode with invalid turn_index_range: %s", raw_range)
                continue
            norm_range = self._normalize_episode_range(raw_range[0], raw_range[1], start_index, end_index, len(all_turns))
            if norm_range is None:
                logger.warning("Skipping episode with out-of-range turn_index_range: %s (segment [%d, %d), total=%d)", raw_range, start_index, end_index, len(all_turns))
                continue
            ep_start, ep_end = norm_range

            ep_id = f"ep_{state.next_episode_id}"
            state.next_episode_id += 1
            archived_turns = all_turns[ep_start : ep_end + 1]
            archived_content = "\n".join([
                f"Turn {i+1}\nUser: {t.user_query.content}\nAssistant: {t.assistant_answer.get_final_content()}"
                for i, t in enumerate(archived_turns, start=ep_start)
            ])
            state.episodes[ep_id] = Episode(
                id=ep_id,
                title=ep_data.get("title", "Untitled Episode"),
                potential_use=ep_data.get("potential_use", "N/A"),
                turn_index_range=(ep_start, ep_end),
                archived_content=archived_content,
            )
            episodes_created += 1

        state.compressed_turn_count = end_index
        print(f"[COMPRESSION DEBUG] Saving state to agent_state for conversation: {state.conversation_id}")
        self._save_state_to_agent_state(state.conversation_id, state)
        
        print(f"[COMPRESSION DEBUG] Context compression complete. Compressed up to turn {end_index}. Saved ~{tokens_saved} tokens. Created {episodes_created} episodes.")
        logger.info(f"Context compression complete. Compressed up to turn {end_index}. Saved ~{tokens_saved} tokens.")

    def _extract_json_from_response(self, response_str: str) -> Dict[str, Any]:
        """从LLM响应中提取JSON对象，使用json_repair进行鲁棒解析"""
        try:
            # 方法1：查找第一个 { 到最后一个 } 之间的内容
            start_brace = response_str.find("{")
            end_brace = response_str.rfind("}")

            if start_brace != -1 and end_brace != -1 and start_brace < end_brace:
                json_str = response_str[start_brace : end_brace + 1]
                try:
                    # 使用 json_repair 进行鲁棒解析
                    parsed_any = json_repair.loads(json_str)
                    if isinstance(parsed_any, dict):
                        return parsed_any
                except Exception as e:
                    logger.warning(f"json_repair failed on extracted JSON: {e}")

            # 方法2：尝试直接解析整个响应
            try:
                parsed_any = json_repair.loads(response_str)
                if isinstance(parsed_any, dict):
                    return parsed_any
            except Exception as e:
                logger.warning(f"json_repair failed on full response: {e}")

            # 方法3：查找多个可能的JSON对象
            import re
            json_pattern = r'\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}'
            matches = re.findall(json_pattern, response_str)

            for match in matches:
                try:
                    parsed_any = json_repair.loads(match)
                    if isinstance(parsed_any, dict):
                        return parsed_any
                except Exception:
                    continue

            # 如果所有方法都失败，返回空字典并记录警告
            logger.error(f"Could not extract valid JSON from LLM response. Response: {response_str[:200]}...")
            return {}

        except Exception as e:
            logger.error(f"Unexpected error in JSON extraction: {e}")
            return {}


    def _build_extraction_prompt(self, old_summary: str, old_sotu: Dict[str, Any], new_content: str, segment_start: int, segment_end: int, total_turns: int) -> str:
        """Builds the prompt for the LLM to summarize, build/update SOTU, and extract episodes."""
        old_sotu_text = json.dumps(old_sotu or {}, ensure_ascii=False, indent=2)
        return f"""
You are a dialogue analysis expert. Your task is to process a new segment of a conversation and integrate it with an existing structured task memory. You must perform THREE tasks:

1) Update Summary: Merge key information from the new content into the OLD SUMMARY to create a comprehensive, coherent, and updated summary.
2) Build or Update SOTU (State Of The Task): A structured memory to support long-running tasks.
3) Extract Important Episodes: Identify any self-contained, significant "episodes" that are valuable for future reference.

**Summary Generation Rules (VERY IMPORTANT)**:
- Preserve Critical Information: MUST preserve filenames/paths, URLs, IDs, exact numbers, commands, API payloads, and concrete outcomes of tool executions.
- Retain Key Decisions & Outcomes: Include decisions made, problems solved, failures and resolutions, and final results.
- Focus on User Intent: Prioritize goals, constraints, and explicit requirements.
- Aggressively Compress Assistant Responses: Heavily summarize conversational text; keep core conclusions and facts.
- Goal: Produce a compact factual log that allows the assistant to continue tasks without re-asking previously known facts.

**SOTU Structure (JSON)**:
- user_need: string
- goals: [ {{"id":"G1","desc":"...","status":"todo|doing|done","depends_on":["Gx"]}} ]
- plan_progress: [ {{"item":"...","status":"..."}} ]
- changelog: [ {{"time":"ISO8601","change":"...","reason":"...","impact":"..."}} ]
- last_update: string

**Indexing Requirements**:
- Output all episode ranges as 0-based ABSOLUTE indices into the full conversation turns array (all_turns).
- The current segment maps to all_turns[{segment_start} : {segment_end}] (end-exclusive). total_turns={total_turns}.
- If you output RELATIVE indices (0..{segment_end - segment_start - 1}), they will be converted to absolute.
- Example: the first ever turn has index 0.

**OLD SUMMARY**:
{old_summary if old_summary else "None"}

**OLD SOTU (for incremental update, DO NOT deviate unnecessarily)**:
{old_sotu_text}

**NEW CONTENT SEGMENT (human-readable excerpt)**:
{new_content}

---
Provide ONLY a JSON object in the exact structure below. No extra text.
{{
  "updated_summary": "... concise, functional memory ...",
  "sotu": {{
    "user_need": "...",
    "goals": [{{"id":"G1","desc":"...","status":"todo|doing|done","depends_on":[]}}],
    "plan_progress": [{{"item":"...","status":"..."}}],
    "changelog": [{{"time":"...","change":"...","reason":"...","impact":"..."}}],
    "last_update": "..."
  }},
  "important_episodes": [
    {{
      "title": "A short, precise title",
      "potential_use": "How this helps in future turns",
      "turn_index_range": [start_index_abs_0_based, end_index_abs_0_based]
    }}
  ]
}}

**Episode Extraction Guide**:
- Extract only high-value units: explicit facts, decisions, user preferences, requirements, critical tool I/O.
- Ignore greetings, chit-chat, or inconclusive discussions.
- If none, return an empty list [] for important_episodes.
"""

    def _format_sotu_text(self, sotu: Dict[str, Any]) -> str:
        """Format SOTU dict into a compact human-readable block.

        Expected keys (optional):
        - user_need, goals (list), plan_progress (list), changelog (list), last_update, index (dict)
        """
        try:
            lines: List[str] = []
            if sotu.get("user_need"):
                lines.append(f"User Need: {sotu['user_need']}")
            if sotu.get("goals"):
                goals = sotu["goals"]
                if isinstance(goals, list):
                    lines.append("Goals:")
                    for g in goals[:8]:
                        if isinstance(g, dict):
                            st = g.get("status", "?")
                            desc = g.get("desc", "")
                            gid = g.get("id", "-")
                            lines.append(f"  - [{st}] ({gid}) {desc}")
                        else:
                            lines.append(f"  - {str(g)}")
            if sotu.get("plan_progress"):
                lines.append("Progress:")
                for p in sotu["plan_progress"][:8]:
                    if isinstance(p, dict):
                        lines.append(f"  - {p.get('item','')}: {p.get('status','')}")
                    else:
                        lines.append(f"  - {str(p)}")
            if sotu.get("changelog"):
                lines.append("Changelog:")
                for c in sotu["changelog"][-5:]:
                    if isinstance(c, dict):
                        lines.append(f"  - {c.get('time','')}: {c.get('change','')}")
                    else:
                        lines.append(f"  - {str(c)}")
            if sotu.get("last_update"):
                lines.append(f"Last Update: {sotu['last_update']}")
            return "\n".join(lines) if lines else "(empty)"
        except Exception as e:
            logger.error("Failed to format SOTU: %s", e)
            return "(unavailable)"

    # --- Helper Methods ---

    # 🚫 移除_archive_turns方法 - 不再使用文件持久化

    def _create_summary_turn(self, state: ConversationMemoryState) -> Turn:
        """Creates a special Turn object to hold the conversation summary."""
        summary_user_query = UserQuery(content=f"[Context Summary] The following is a summary of the first {state.compressed_turn_count} turns of the conversation:", original_content="")
        summary_assistant_answer = AssistantAnswer(components=[], final_content=state.rolling_summary)
        return Turn(turn_id=-1, user_query=summary_user_query, assistant_answer=summary_assistant_answer)

    def set_active_conversation(self, conversation_id: str):
        """Sets the active conversation ID for the feature instance."""
        self.current_conversation_id = conversation_id
        # 状态现在由 AgentContext 管理，无需预加载

    async def cleanup(self) -> None:
        """Cleans up the feature. State is now managed by AgentContext."""
        logger.info(f"Cleaning up ContextFeature...")
        # 状态现在由 AgentContext 管理，无需手动保存
        await super().cleanup()