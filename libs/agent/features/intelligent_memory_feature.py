"""
# 智能记忆功能 V2 - 双层记忆系统

# 功能特点：
# 1.  **滚动摘要（被动层）**: 自动将旧的对话历史压缩成一个持续更新的摘要，以管理上下文长度。
# 2.  **情景记忆（主动层）**: 从对话中提取和保存重要的“情景(Episode)”，包含主题、用途和原始对话，供Agent主动、精确地回顾。
# 3.  **精确回忆工具**: 提供 `recall_episode` 工具，允许 Agent 根据情景ID回顾完整的原始对话。
# 4.  **会话隔离与持久化**: 每个对话的记忆状态都独立保存，实现了跨会话的持久化。
#"""

import json
import time
import logging
import re
import json_repair
from typing import List, Dict, Any, Optional, Tuple, AsyncGenerator
from dataclasses import dataclass, field
from pathlib import Path

from my_act.base_feature import BaseFeature
from my_act.types import Tool, StructuredThoughtChunk

logger = logging.getLogger(__name__)


@dataclass
class Episode:
    """情景记忆片段"""

    id: str
    title: str
    potential_use: str
    turn_index_range: Tuple[int, int]
    archived_content: str
    timestamp: float = field(default_factory=time.time)


@dataclass
class ConversationMemoryState:
    """单个对话的完整记忆状态"""

    conversation_id: str
    rolling_summary: str = ""
    episodes: Dict[str, Episode] = field(default_factory=dict)
    compressed_turn_count: int = 0
    next_episode_id: int = 1


class IntelligentMemoryFeature(BaseFeature):
    """
    智能记忆功能 - 双层记忆系统
    """

    def __init__(
        self,
        compression_threshold: int = 5,  # m: 超过5轮对话触发压缩
        compression_size: int = 3,  # n: 每次压缩最旧的3轮
        archive_dir: str = "memory_archives",
    ):
        super().__init__(name="intelligent_memory")
        self.compression_threshold = compression_threshold
        self.compression_size = compression_size
        self.archive_dir = Path(archive_dir)
        self.conversation_states: Dict[str, ConversationMemoryState] = {}
        self.current_conversation_id: Optional[str] = None

    async def _setup(self) -> None:
        self.archive_dir.mkdir(parents=True, exist_ok=True)

    def _get_or_create_state(self, conversation_id: str) -> ConversationMemoryState:
        if conversation_id not in self.conversation_states:
            if not self._load_state_for_conversation(conversation_id):
                self.conversation_states[conversation_id] = ConversationMemoryState(
                    conversation_id=conversation_id
                )
        return self.conversation_states[conversation_id]

    def _load_state_for_conversation(self, conversation_id: str) -> bool:
        state_file = self.archive_dir / f"{conversation_id}.json"
        if not state_file.exists():
            return False
        try:
            with open(state_file, "r", encoding="utf-8") as f:
                data = json.load(f)
            episodes = {
                ep_id: Episode(**ep_data)
                for ep_id, ep_data in data.get("episodes", {}).items()
            }
            state = ConversationMemoryState(
                conversation_id=conversation_id,
                rolling_summary=data.get("rolling_summary", ""),
                episodes=episodes,
                compressed_turn_count=data.get("compressed_turn_count", 0),
                next_episode_id=data.get("next_episode_id", 1),
            )
            self.conversation_states[conversation_id] = state
            logger.info(f"成功加载对话 {conversation_id} 的记忆状态。 সন")
            return True
        except Exception as e:
            logger.error(f"加载对话 {conversation_id} 的记忆状态失败: {e}")
            return False

    def _save_state_for_conversation(self, conversation_id: str):
        if conversation_id not in self.conversation_states:
            return
        state = self.conversation_states[conversation_id]
        state_file = self.archive_dir / f"{conversation_id}.json"
        try:
            episodes_data = {ep_id: ep.__dict__ for ep_id, ep in state.episodes.items()}
            data_to_save = {
                "conversation_id": state.conversation_id,
                "rolling_summary": state.rolling_summary,
                "episodes": episodes_data,
                "compressed_turn_count": state.compressed_turn_count,
                "next_episode_id": state.next_episode_id,
                "last_saved": time.time(),
            }
            with open(state_file, "w", encoding="utf-8") as f:
                json.dump(data_to_save, f, ensure_ascii=False, indent=2)
        except Exception as e:
            logger.error(f"保存对话 {conversation_id} 的记忆状态失败: {e}")

    def get_tools(self) -> List[Tool]:
        def recall_episode(episode_id: str) -> str:
            conversation_id = self.current_conversation_id
            if not conversation_id:
                return "错误：无法确定当前对话ID。"
            state = self._get_or_create_state(conversation_id)
            episode = state.episodes.get(episode_id)
            if episode:
                return (
                    f"成功回忆起情景 '{episode.title}':\n\n{episode.archived_content}"
                )
            return f"错误：未找到ID为 '{episode_id}' 的情景记忆。"

        return [
            Tool(
                name="recall_episode",
                description="回顾一个先前对话中被归档的重要情景的完整内容。",
                params={
                    "episode_id": {
                        "type": "string",
                        "description": "要回顾的情景ID (例如 'ep_1')",
                    }
                },
                func=recall_episode,
                required_params=["episode_id"],
            )
        ]

    def get_instruction(self) -> str:
        return """## 智能记忆系统
你的对话历史在变长时会被自动压缩总结。同时，系统会自动提取重要的“情景(Episodes)”并归档。你可以使用 `recall_episode` 工具来精确回顾这些被归档的重要情景的**原始对话**。
"""

    def get_runtime_context(self) -> Dict[str, Any]:
        # a high-level overview of its configuration, not conversation-specific state.
        state = (
            self._get_or_create_state(self.current_conversation_id)
            if self.current_conversation_id
            else None
        )
        episode_count = len(state.episodes) if state else 0

        return {
            "intelligent_memory_status": "active",
            "compression_trigger_turns": self.compression_threshold,
            "archived_episode_count": episode_count,
            "episode_recall_tool_name": "recall_episode",
        }

    async def on_turn_finished(self, agent_context):
        conversation_id = agent_context.conversation_id
        if not conversation_id:
            return

        state = self._get_or_create_state(conversation_id)
        if agent_context.current_turn:
            agent_context.finish_current_turn()

        turns = agent_context.turns
        turns_since_compression = len(turns) - state.compressed_turn_count

        # 压缩倒计时提示
        if turns_since_compression > 0:
            yield StructuredThoughtChunk(
                text=f"[Memory: 压缩倒计时 {turns_since_compression}/{self.compression_threshold}]"
            )

        if turns_since_compression >= self.compression_threshold:
            yield StructuredThoughtChunk(
                text="[Memory] 对话长度达到阈值，开始压缩历史并提取情景记忆..."
            )
            await self._compress_and_extract_episodes(agent_context, state, turns)
            self._save_state_for_conversation(conversation_id)
            yield StructuredThoughtChunk(text="[Memory] 记忆归档和压缩完成。 সন")

    async def _compress_and_extract_episodes(
        self, agent_context, state: ConversationMemoryState, turns: List[Any]
    ):
        start_index = state.compressed_turn_count
        end_index = start_index + self.compression_size
        turns_to_process = turns[start_index:end_index]

        if not turns_to_process:
            return

        # 归档原始对话
        self._archive_turns(state.conversation_id, turns_to_process, start_index)

        turns_text_parts = []
        for i, turn in enumerate(turns_to_process):
            turn_index = start_index + i
            user_query = turn.user_query.content
            assistant_answer = turn.assistant_answer.get_final_content()
            turns_text_parts.append(
                f"--- Turn {turn_index + 1} ---\nUser: {user_query}\nAssistant: {assistant_answer}\n---"
            )

        content_to_process = "\n".join(turns_text_parts)
        prompt = self._build_extraction_prompt(
            state.rolling_summary, content_to_process
        )

        try:
            llm_client = agent_context.llm_client
            response_str = await llm_client.chat([{"role": "user", "content": prompt}])

            # 使用截取和json_repair的鲁棒方式解析
            try:
                start_brace = response_str.find("{")
                end_brace = response_str.rfind("}")
                if start_brace != -1 and end_brace != -1:
                    json_str = response_str[start_brace : end_brace + 1]
                    parsed_data = json_repair.loads(json_str)
                else:
                    raise ValueError("未在响应中找到JSON对象")
            except Exception as e:
                logger.error(f"无法解析LLM的JSON响应: {e}\n原始响应: {response_str}")
                # 降级处理：只更新摘要为原始回复
                state.rolling_summary += f"\n[摘要更新失败] LLM原始回复: {response_str}"
                parsed_data = {}

            state.rolling_summary = parsed_data.get(
                "updated_summary", state.rolling_summary
            )

            new_episodes = parsed_data.get("important_episodes", [])
            for ep_data in new_episodes:
                ep_id = f"ep_{state.next_episode_id}"
                state.next_episode_id += 1

                ep_start, ep_end = ep_data["turn_index_range"]
                archived_turns = turns[ep_start : ep_end + 1]
                archived_content = "\n".join(
                    [
                        f"Turn {i+1}\nUser: {t.user_query.content}\nAssistant: {t.assistant_answer.get_final_content()}"
                        for i, t in enumerate(archived_turns, start=ep_start)
                    ]
                )

                episode = Episode(
                    id=ep_id,
                    title=ep_data.get("title", "无标题情景"),
                    potential_use=ep_data.get("potential_use", "未指定"),
                    turn_index_range=tuple(ep_data["turn_index_range"]),
                    archived_content=archived_content,
                )
                state.episodes[ep_id] = episode

            state.compressed_turn_count = end_index
            logger.info(
                f"记忆系统更新：压缩至第 {end_index} 轮, 新增 {len(new_episodes)} 个情景。 সন"
            )

        except Exception as e:
            logger.error(f"压缩和提取情景时出错: {e}", exc_info=True)

    def _archive_turns(
        self, conversation_id: str, turns_to_archive: List[Any], start_index: int
    ):
        archive_file = self.archive_dir / f"archive_{conversation_id}.jsonl"
        try:
            with open(archive_file, "a", encoding="utf-8") as f:
                for i, turn in enumerate(turns_to_archive):
                    turn_data = turn.to_dict()  # Correctly use the to_dict method
                    turn_data["original_index"] = start_index + i
                    f.write(json.dumps(turn_data, ensure_ascii=False) + "\n")
        except Exception as e:
            logger.error(f"归档对话 {conversation_id} 失败: {e}")

    def _build_extraction_prompt(self, old_summary: str, new_content: str) -> str:
        return f"""
你是一个对话分析专家，你的任务是处理一段新的对话内容，并结合已有的对话摘要，完成两项工作：

1.  **更新摘要**: 将新对话内容的核心信息，融入到旧的摘要中，生成一个全面、连贯的更新版摘要。
2.  **提取重要情景**: 从新的对话内容中，识别出任何可能对未来对话有重要参考价值的、独立的“情景(Episode)”。

**旧的对话摘要**:
{old_summary if old_summary else "无"}

**新的对话内容**:
{new_content}

---
请严格按照以下JSON格式返回你的分析结果，不要添加任何额外的解释：
{{
  "updated_summary": "这里是更新后的、更完整的对话摘要...",
  "important_episodes": [
    {{
      "title": "一个简短、精确的情景主题，例如：'用户确认了项目X的最终截止日期'",
      "potential_use": "描述这个情景在未来可能有什么用，例如：'当需要确认项目X的时间线时，可以回顾此记录'",
      "turn_index_range": [开始轮次, 结束轮次]
    }}
  ]
}}

**情景提取指南**:
- **什么是情景?** 一个情景通常包含一个或多个连续的对话轮次，它们共同构成了一个完整、独立的交互单元，例如：一次完整的问答、一个决策过程、一个重要信息的确认等。
- **提取标准**: 只提取那些包含了明确事实、关键决策、用户偏好、项目需求等高价值信息的情景。
- **无需提取**: 简单的问候、闲聊、没有明确结论的讨论，不需要提取。
- **为空则留空**: 如果新的对话内容中没有任何值得记录的重要情景，请让 "important_episodes" 列表保持为空 `[]`。
"""

    async def on_query(self, agent_context) -> None:
        """
        查询前钩子：
        1. 将滚动摘要作为第一个Turn注入到上下文中。
        2. 将相关的“情景记忆”作为提醒注入到用户查询的前缀中。
        """
        conversation_id = agent_context.conversation_id
        if not conversation_id:
            return

        self.current_conversation_id = conversation_id
        state = self._get_or_create_state(conversation_id)

        # --- 1. 注入滚动摘要 ---
        if state.compressed_turn_count > 0:
            from my_act.turn_types import (
                Turn,
                UserQuery,
                AssistantAnswer,
                LLMCallMetrics,
            )
            from my_act.types import StructuredFinalAnswerComponent, ComponentStatus
            from my_act.tokenizer_util import TokenizerUtil

            summary_user_query = UserQuery(
                content=f"[上下文摘要] 以下是先前 {state.compressed_turn_count} 轮对话的摘要：",
                original_content="",
            )

            # 🔧 计算用户查询的token数量
            summary_user_query.token_count = TokenizerUtil.count_tokens(
                summary_user_query.content
            )

            summary_component = StructuredFinalAnswerComponent(
                content=state.rolling_summary
            )
            summary_component.status = ComponentStatus.COMPLETE

            # 🔧 计算摘要内容的token数量
            summary_component.token_count = TokenizerUtil.count_tokens(
                state.rolling_summary
            )

            summary_assistant_answer = AssistantAnswer(components=[summary_component])
            summary_turn = Turn(
                turn_id=-1,
                user_query=summary_user_query,
                assistant_answer=summary_assistant_answer,
            )

            # 🔧 为压缩后的turn创建LLM调用指标（模拟压缩过程的token消耗）
            # 这里我们创建一个虚拟的LLM调用记录，表示压缩过程的token消耗
            import time

            compression_metrics = LLMCallMetrics(
                prompt_tokens=summary_user_query.token_count or 0,
                completion_tokens=summary_component.token_count or 0,
                total_tokens=(summary_user_query.token_count or 0)
                + (summary_component.token_count or 0),
                call_timestamp=time.time(),
            )
            summary_turn.add_llm_call_metrics(compression_metrics)

            # 直接修改 agent_context.turns
            original_turns = agent_context.turns
            agent_context.turns = [summary_turn] + original_turns[
                state.compressed_turn_count :
            ]

        # --- 2. 通过查询注入来提醒情景记忆 ---
        reminders = []
        if state.episodes:
            # 智能筛选和截断
            latest_episodes = sorted(
                state.episodes.values(), key=lambda ep: ep.timestamp, reverse=True
            )[:5]

            if latest_episodes:
                reminder_texts = [
                    f"- **{ep.id}**: {ep.title} (用途: {ep.potential_use})"
                    for ep in latest_episodes
                ]
                episodes_text = "\n".join(reminder_texts)

                if len(state.episodes) > len(latest_episodes):
                    episodes_text += f"\n...以及另外 {len(state.episodes) - len(latest_episodes)} 个已归档的情景。"

                reminders.append(
                    "检测到以下可能相关的历史情景，可使用 `recall_episode` 工具回顾详情:\n"
                    + episodes_text
                )

        # --- 3. 组合所有提醒并注入查询 ---
        if reminders:
            reminder_block = (
                "--- 记忆系统提醒 ---" + "\n".join(reminders) + "\n--------------------"
            )
            original_query = agent_context.current_query
            agent_context.modified_query = (
                f"{reminder_block}\n\n用户问题: {original_query}"
            )


# quer
# y:


# 检测到以下可能相关的历史情景，可使用 `recall_episode` 工具回顾详情

# {id}, {title}, {potential_use}
# {id}, {title}, {potential_use}
# v{id}, {title}, {potential_use}

# ## 用户问题:
# {query}
