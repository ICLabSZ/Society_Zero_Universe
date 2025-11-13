"""插件状态存储接口与默认实现。"""

from __future__ import annotations

import json
from dataclasses import dataclass
from enum import Enum
from pathlib import Path
from typing import Any, Dict, Optional, Protocol, Tuple


StatePath = Tuple[str, ...]


class StateBackend(Protocol):
    async def load(self, path: StatePath, key: str) -> Any:
        ...

    async def save(self, path: StatePath, key: str, value: Any) -> None:
        ...

    async def delete(self, path: StatePath, key: str) -> None:
        ...

    async def list(self, path: StatePath) -> Dict[str, Any]:
        ...


class InMemoryStateBackend(StateBackend):
    def __init__(self) -> None:
        self._store: Dict[StatePath, Dict[str, Any]] = {}

    async def load(self, path: StatePath, key: str) -> Any:
        return self._store.get(path, {}).get(key)

    async def save(self, path: StatePath, key: str, value: Any) -> None:
        bucket = self._store.setdefault(path, {})
        bucket[key] = value

    async def delete(self, path: StatePath, key: str) -> None:
        bucket = self._store.get(path)
        if bucket and key in bucket:
            del bucket[key]
            if not bucket:
                self._store.pop(path, None)

    async def list(self, path: StatePath) -> Dict[str, Any]:
        return dict(self._store.get(path, {}))


class FileStateBackend(StateBackend):
    def __init__(self, base_dir: Path) -> None:
        self._base_dir = Path(base_dir)
        self._base_dir.mkdir(parents=True, exist_ok=True)

    def _file_for(self, path: StatePath) -> Path:
        target_dir = self._base_dir.joinpath(*path)
        target_dir.mkdir(parents=True, exist_ok=True)
        return target_dir / "state.json"

    async def load(self, path: StatePath, key: str) -> Any:
        data = await self.list(path)
        return data.get(key)

    async def save(self, path: StatePath, key: str, value: Any) -> None:
        file_path = self._file_for(path)
        current = await self.list(path)
        current[key] = value
        file_path.write_text(json.dumps(current, ensure_ascii=False, indent=2), encoding="utf-8")

    async def delete(self, path: StatePath, key: str) -> None:
        file_path = self._file_for(path)
        current = await self.list(path)
        if key in current:
            del current[key]
            file_path.write_text(json.dumps(current, ensure_ascii=False, indent=2), encoding="utf-8")

    async def list(self, path: StatePath) -> Dict[str, Any]:
        file_path = self._file_for(path)
        if not file_path.exists():
            return {}
        try:
            raw = file_path.read_text(encoding="utf-8")
            return json.loads(raw) if raw else {}
        except Exception:
            return {}


class StateScope(Enum):
    AGENT = "agent"
    SESSION = "session"
    TURN = "turn"


class StateAccessor:
    def __init__(self, backend: StateBackend, path: Optional[StatePath]) -> None:
        self._backend = backend
        self._path = path

    async def load(self, key: str) -> Any:
        if self._path is None:
            return None
        return await self._backend.load(self._path, key)

    async def save(self, key: str, value: Any) -> None:
        if self._path is None:
            return
        await self._backend.save(self._path, key, value)

    async def delete(self, key: str) -> None:
        if self._path is None:
            return
        await self._backend.delete(self._path, key)

    async def list(self) -> Dict[str, Any]:
        if self._path is None:
            return {}
        return await self._backend.list(self._path)


@dataclass(slots=True)
class PluginStateView:
    agent: StateAccessor
    session: StateAccessor
    turn: StateAccessor


class PluginStateHandle:
    def __init__(self, backend: StateBackend, plugin_name: str) -> None:
        self._backend = backend
        self._plugin = plugin_name

    def bind(self, *, session_id: Optional[str] = None, turn: Optional[int] = None) -> PluginStateView:
        agent_path: StatePath = (StateScope.AGENT.value, self._plugin)
        session_path: Optional[StatePath] = None
        turn_path: Optional[StatePath] = None
        if session_id is not None:
            session_path = (StateScope.SESSION.value, session_id, self._plugin)
            if turn is not None:
                turn_path = (StateScope.TURN.value, session_id, str(turn), self._plugin)
        return PluginStateView(
            agent=StateAccessor(self._backend, agent_path),
            session=StateAccessor(self._backend, session_path),
            turn=StateAccessor(self._backend, turn_path),
        )

    @property
    def agent(self) -> StateAccessor:
        return StateAccessor(self._backend, (StateScope.AGENT.value, self._plugin))

    def session(self, session_id: str) -> StateAccessor:
        return StateAccessor(
            self._backend,
            (StateScope.SESSION.value, session_id, self._plugin),
        )

    def turn(self, session_id: str, turn: int) -> StateAccessor:
        return StateAccessor(
            self._backend,
            (StateScope.TURN.value, session_id, str(turn), self._plugin),
        )
