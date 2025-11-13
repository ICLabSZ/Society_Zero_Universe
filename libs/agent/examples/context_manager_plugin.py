"""Advanced context management plugin for the new agent runtime."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

from libs.agent.src.plugins import (
    BasePlugin,
    PluginHookContext,
    PluginToolCallContext,
    plugin_tool,
)
from libs.agent.src.turns import ResponseKind, Turn

STATE_KEY = "context_manager_state"


@dataclass
class Episode:
    episode_id: str
    title: str
    summary: str
    turn_range: Tuple[int, int]
    content: str

    def to_dict(self) -> Dict[str, Any]:
        return {
            "episode_id": self.episode_id,
            "title": self.title,
            "summary": self.summary,
            "turn_range": list(self.turn_range),
            "content": self.content,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "Episode":
        return cls(
            episode_id=str(data.get("episode_id", "")),
            title=str(data.get("title", "")),
            summary=str(data.get("summary", "")),
            turn_range=tuple(data.get("turn_range", [0, 0])),
            content=str(data.get("content", "")),
        )


@dataclass
class ConversationMemoryState:
    session_id: str
    total_turns: int = 0
    rolling_summary: str = ""
    episodes: Dict[str, Episode] = field(default_factory=dict)
    next_episode_index: int = 1
    compressed_turn_count: int = 0

    def to_dict(self) -> Dict[str, Any]:
        return {
            "session_id": self.session_id,
            "total_turns": self.total_turns,
            "rolling_summary": self.rolling_summary,
            "episodes": {key: ep.to_dict() for key, ep in self.episodes.items()},
            "next_episode_index": self.next_episode_index,
            "compressed_turn_count": self.compressed_turn_count,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "ConversationMemoryState":
        episodes = {
            key: Episode.from_dict(value)
            for key, value in (data.get("episodes", {}) or {}).items()
        }
        return cls(
            session_id=str(data.get("session_id", "")),
            total_turns=int(data.get("total_turns", 0)),
            rolling_summary=str(data.get("rolling_summary", "")),
            episodes=episodes,
            next_episode_index=int(data.get("next_episode_index", 1)),
            compressed_turn_count=int(data.get("compressed_turn_count", 0)),
        )


class ContextManagerPlugin(BasePlugin):
    """Token-aware context manager with lightweight summarisation and episodic recall."""

    def __init__(
        self,
        *,
        turn_limit: int = 6,
        reminder_episode_count: int = 3,
        summary_target_chars: int = 2000,
        episode_trigger_chars: int = 160,
    ) -> None:
        super().__init__("context_manager")
        self._turn_limit = turn_limit
        self._reminder_episode_count = reminder_episode_count
        self._summary_target_chars = summary_target_chars
        self._episode_trigger_chars = episode_trigger_chars

    # ------------------------------------------------------------------
    # 宣传信息
    # ------------------------------------------------------------------
    @property
    def instruction(self) -> str:
        return (
            "# Context Memory\n"
            "- Older conversation details may be summarised to preserve tokens.\n"
            "- Key moments are stored as episodic snippets and can be recalled via the `recall_episode` tool.\n"
            "- Pay attention to reminders inserted before the user message; they describe compressed context."
        )

    @property
    def runtime_context(self) -> Dict[str, Any]:
        return {
            "plugin": self.name,
            "turn_limit": self._turn_limit,
            "episode_reminders": self._reminder_episode_count,
        }

    # ------------------------------------------------------------------
    # 工具
    # ------------------------------------------------------------------
    @plugin_tool(
        description="Retrieve the full content of a stored conversation episode",
        tags=("memory", "context"),
    )
    async def recall_episode(self, episode_id: str, ctx: Optional[PluginToolCallContext] = None) -> Dict[str, Any]:
        if ctx is None:
            raise RuntimeError("recall_episode requires plugin context")
        state = await self._load_state(ctx.state.session, ctx.session_id)
        episode = state.episodes.get(episode_id)
        if not episode:
            return {
                "found": False,
                "message": f"Episode {episode_id!r} not found.",
            }
        return {
            "found": True,
            "episode_id": episode.episode_id,
            "title": episode.title,
            "summary": episode.summary,
            "content": episode.content,
        }

    # ------------------------------------------------------------------
    # Hook 实现
    # ------------------------------------------------------------------
    async def on_user_turn_begin(self, context: PluginHookContext):
        state = await self._load_state(context.state.session, context.session_id)
        if state.rolling_summary or state.episodes:
            reminder = self._build_reminder(state)
            context.reminders.add(reminder, target="user_prompt")
            context.turns.limit_history(self._turn_limit)

    async def on_before_llm(self, context: PluginHookContext):
        # expose quick metadata for other plugins or runtime logs
        state = await self._load_state(context.state.session, context.session_id)
        context.with_metadata(
            context_manager_summary_chars=len(state.rolling_summary),
            context_manager_episode_count=len(state.episodes),
        )

    async def on_user_turn_end(self, context: PluginHookContext):
        state = await self._load_state(context.state.session, context.session_id)
        turn = context.current_turn or (context.history_turns[-1] if context.history_turns else None)
        if turn is None:
            await self._save_state(context.state.session, context.session_id, state)
            return

        user_text, assistant_text = self._extract_turn_text(turn)
        if user_text or assistant_text:
            state.total_turns += 1
            state.rolling_summary = self._update_summary(
                state.rolling_summary,
                user_text,
                assistant_text,
            )
            if len(assistant_text) >= self._episode_trigger_chars:
                self._store_episode(state, user_text, assistant_text)
            # mark that older turns beyond limit are summarised
            if state.total_turns > self._turn_limit:
                state.compressed_turn_count = state.total_turns - self._turn_limit
            await self._save_state(context.state.session, context.session_id, state)

    # ------------------------------------------------------------------
    # 状态工具方法
    # ------------------------------------------------------------------
    async def _load_state(self, accessor, session_id: Optional[str]) -> ConversationMemoryState:
        if not session_id:
            return ConversationMemoryState(session_id="")
        raw = await accessor.load(STATE_KEY)
        if not raw:
            return ConversationMemoryState(session_id=session_id)
        try:
            return ConversationMemoryState.from_dict(raw)
        except Exception:
            return ConversationMemoryState(session_id=session_id)

    async def _save_state(self, accessor, session_id: Optional[str], state: ConversationMemoryState) -> None:
        if not session_id:
            return
        await accessor.save(STATE_KEY, state.to_dict())

    def _build_reminder(self, state: ConversationMemoryState) -> str:
        blocks: List[str] = []
        if state.rolling_summary:
            blocks.append(
                "## Conversation Summary\n" + state.rolling_summary.strip()
            )
        if state.episodes:
            recent = sorted(state.episodes.values(), key=lambda ep: ep.episode_id, reverse=True)
            snippets = []
            for episode in recent[: self._reminder_episode_count]:
                snippets.append(
                    f"- **{episode.episode_id}**: {episode.title} (use `recall_episode` to view)"
                )
            if snippets:
                blocks.append("## Recent Episodes\n" + "\n".join(snippets))
        blocks.append(
            "You can recall archived details at any time using the `recall_episode` tool."
        )
        return "\n\n".join(blocks)

    def _extract_turn_text(self, turn: Turn) -> Tuple[str, str]:
        user_text = turn.instruction.strip()
        assistant_chunks: List[str] = []
        for response in turn.responses:
            if response.kind == ResponseKind.ASSISTANT and isinstance(response.content, str):
                assistant_chunks.append(response.content.strip())
        assistant_text = "\n".join(chunk for chunk in assistant_chunks if chunk)
        return user_text, assistant_text

    def _update_summary(self, summary: str, user_text: str, assistant_text: str) -> str:
        fragments: List[str] = []
        if summary:
            fragments.append(summary.strip())
        if user_text:
            fragments.append(f"User: {user_text}")
        if assistant_text:
            fragments.append(f"Assistant: {assistant_text}")
        merged = "\n".join(fragments)
        if len(merged) <= self._summary_target_chars:
            return merged
        # keep only last portion within target
        return merged[-self._summary_target_chars :]

    def _store_episode(self, state: ConversationMemoryState, user_text: str, assistant_text: str) -> None:
        episode_id = f"ep_{state.next_episode_index}"
        state.next_episode_index += 1
        title = self._derive_episode_title(user_text, assistant_text)
        summary = assistant_text[:120].strip()
        state.episodes[episode_id] = Episode(
            episode_id=episode_id,
            title=title,
            summary=summary,
            turn_range=(state.total_turns, state.total_turns),
            content=f"User: {user_text}\nAssistant: {assistant_text}",
        )
        # keep latest 20 episodes to avoid unbounded growth
        if len(state.episodes) > 20:
            oldest = sorted(state.episodes.values(), key=lambda ep: ep.episode_id)[: len(state.episodes) - 20]
            for episode in oldest:
                state.episodes.pop(episode.episode_id, None)

    def _derive_episode_title(self, user_text: str, assistant_text: str) -> str:
        base = user_text or assistant_text
        base = base.strip().splitlines()[0] if base else "Key exchange"
        return base[:60] + ("…" if len(base) > 60 else "")
