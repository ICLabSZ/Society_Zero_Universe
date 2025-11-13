"""协调 Agent 与对话状态的读写。"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Optional

from .agent_components import AgentStateManager, ConversationStateManager
from .events import (
    BaseEvent,
    agent_state_event,
    conversation_state_event,
)


@dataclass(slots=True)
class SessionStateSnapshot:
    """一次会话相关的状态快照。"""

    agent_state: Dict[str, Any]
    conversation_state: Dict[str, Any]


class StateCoordinator:
    """统一调度 Agent 级与对话级状态存取。"""

    def __init__(
        self,
        *,
        agent_state_manager: AgentStateManager | None = None,
        conversation_state_root: Path | None = None,
    ) -> None:
        self._agent_manager = agent_state_manager
        self._conversation_root = (
            Path(conversation_state_root).expanduser() if conversation_state_root else None
        )
        self._conversation_managers: dict[str, ConversationStateManager] = {}
        self._agent_cache: Dict[str, Any] | None = None
        self._conversation_cache: dict[str, Dict[str, Any]] = {}

    @classmethod
    def from_root(cls, root: Path | str) -> "StateCoordinator":
        base = Path(root).expanduser()
        agent_root = base / "agent"
        conv_root = base / "conversations"
        agent_root.mkdir(parents=True, exist_ok=True)
        conv_root.mkdir(parents=True, exist_ok=True)
        agent_manager = AgentStateManager(agent_root)
        return cls(agent_state_manager=agent_manager, conversation_state_root=conv_root)

    def load_snapshot(self, session_id: str) -> SessionStateSnapshot:
        agent_state = self._load_agent_state()
        conversation_state = self._load_conversation_state(session_id)
        return SessionStateSnapshot(agent_state=agent_state, conversation_state=conversation_state)

    def persist_snapshot(self, session_id: str, turn: int, snapshot: SessionStateSnapshot) -> list[BaseEvent]:
        events: list[BaseEvent] = []
        agent_event = self.persist_agent_state(session_id, turn, snapshot.agent_state)
        if agent_event is not None:
            events.append(agent_event)
        conv_event = self.persist_conversation_state(session_id, turn, snapshot.conversation_state)
        if conv_event is not None:
            events.append(conv_event)
        return events

    def persist_agent_state(
        self,
        session_id: str,
        turn: int,
        state: Optional[Dict[str, Any]],
    ) -> Optional[BaseEvent]:
        if self._agent_manager is None:
            return None
        snapshot = dict(state or {})
        if self._agent_cache is not None and snapshot == self._agent_cache:
            return None

        existing_keys = set(self._agent_cache.keys()) if self._agent_cache else set()
        new_keys = set(snapshot.keys())

        for key in existing_keys - new_keys:
            self._agent_manager.delete(key)
        for key, value in snapshot.items():
            self._agent_manager.save(key, value)

        self._agent_cache = dict(snapshot)
        return agent_state_event(session_id, turn, dict(snapshot))

    def persist_conversation_state(
        self,
        session_id: str,
        turn: int,
        state: Optional[Dict[str, Any]],
    ) -> Optional[BaseEvent]:
        if self._conversation_root is None:
            return None
        manager = self._conversation_manager(session_id)
        snapshot = dict(state or {})
        cached = self._conversation_cache.get(session_id)
        if cached is not None and snapshot == cached:
            return None

        existing_keys = set(cached.keys()) if cached else set()
        new_keys = set(snapshot.keys())

        for key in existing_keys - new_keys:
            manager.delete(key)
        for key, value in snapshot.items():
            manager.save(key, value)

        self._conversation_cache[session_id] = dict(snapshot)
        return conversation_state_event(session_id, turn, dict(snapshot))

    def _load_agent_state(self) -> Dict[str, Any]:
        if self._agent_manager is None:
            self._agent_cache = {}
            return {}
        state = self._agent_manager.list_all()
        self._agent_cache = dict(state)
        return dict(state)

    def _load_conversation_state(self, session_id: str) -> Dict[str, Any]:
        if self._conversation_root is None:
            self._conversation_cache[session_id] = {}
            return {}
        manager = self._conversation_manager(session_id)
        state = manager.list_all()
        self._conversation_cache[session_id] = dict(state)
        return dict(state)

    def _conversation_manager(self, session_id: str) -> ConversationStateManager:
        if self._conversation_root is None:
            raise RuntimeError("conversation state storage is not configured")
        manager = self._conversation_managers.get(session_id)
        if manager is None:
            manager = ConversationStateManager(session_id, self._conversation_root)
            self._conversation_managers[session_id] = manager
        return manager

    def clear_session_cache(self, session_id: str) -> None:
        self._conversation_cache.pop(session_id, None)
        self._conversation_managers.pop(session_id, None)

    def clear_agent_cache(self) -> None:
        self._agent_cache = None
