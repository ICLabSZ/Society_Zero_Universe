"""会话存储接口与基础实现。"""

from __future__ import annotations

import asyncio
import json
import os
import uuid
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

from core.utils import async_fs

from .events import BaseEvent
from .caches import LRUCache, PassthroughCache


@dataclass(slots=True)
class SessionData:
    session_id: str
    metadata: Dict[str, json.JSONEncoder] = field(default_factory=dict)
    events: List[BaseEvent] = field(default_factory=list)
    checkpoints: List[Dict] = field(default_factory=list)


class SessionStore:
    """会话存储抽象。"""

    async def create(self, metadata: Optional[Dict] = None) -> SessionData:
        raise NotImplementedError

    async def load(self, session_id: str) -> SessionData:
        raise NotImplementedError

    async def append_events(self, session_id: str, events: List[BaseEvent]) -> None:
        raise NotImplementedError

    async def save_checkpoint(self, session_id: str, checkpoint: Dict) -> None:
        raise NotImplementedError

    async def latest_checkpoint(self, session_id: str) -> Optional[Dict]:
        raise NotImplementedError


class InMemorySessionStore(SessionStore):
    def __init__(self) -> None:
        self._sessions: Dict[str, SessionData] = {}

    async def create(self, metadata: Optional[Dict] = None) -> SessionData:
        session_id = str(uuid.uuid4())
        data = SessionData(session_id=session_id, metadata=metadata or {})
        self._sessions[session_id] = data
        return data

    async def load(self, session_id: str) -> SessionData:
        if session_id not in self._sessions:
            raise KeyError(f"session {session_id} not found")
        return self._sessions[session_id]

    async def append_events(self, session_id: str, events: List[BaseEvent]) -> None:
        self._sessions[session_id].events.extend(events)

    async def save_checkpoint(self, session_id: str, checkpoint: Dict) -> None:
        self._sessions[session_id].checkpoints.append(checkpoint)

    async def latest_checkpoint(self, session_id: str) -> Optional[Dict]:
        checkpoints = self._sessions[session_id].checkpoints
        return checkpoints[-1] if checkpoints else None


class JsonFileSessionStore(SessionStore):
    """基于文件系统的 SessionStore，实现增量写入与缓存。"""

    def __init__(
        self,
        root_dir: str | os.PathLike[str],
        *,
        session_cache: LRUCache[str, SessionData] | PassthroughCache[str, SessionData],
    ) -> None:
        self._root = Path(root_dir)
        self._root.mkdir(parents=True, exist_ok=True)
        self._session_cache = session_cache
        self._locks: Dict[str, asyncio.Lock] = {}

    def _session_dir(self, session_id: str) -> Path:
        return self._root / session_id

    def _metadata_path(self, session_id: str) -> Path:
        return self._session_dir(session_id) / "metadata.json"

    def _events_path(self, session_id: str) -> Path:
        return self._session_dir(session_id) / "events.jsonl"

    def _checkpoint_path(self, session_id: str) -> Path:
        return self._session_dir(session_id) / "checkpoint.json"

    def _legacy_path(self, session_id: str) -> Path:
        return self._root / f"{session_id}.json"

    def _lock_for(self, session_id: str) -> asyncio.Lock:
        lock = self._locks.get(session_id)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[session_id] = lock
        return lock

    async def create(self, metadata: Optional[Dict] = None) -> SessionData:
        session_id = str(uuid.uuid4())
        session_dir = self._session_dir(session_id)
        session_dir.mkdir(parents=True, exist_ok=True)
        data = SessionData(session_id=session_id, metadata=metadata or {})
        self._store_in_cache(data)
        await asyncio.gather(
            self._write_json(self._metadata_path(session_id), data.metadata),
            self._sync_checkpoint(session_id, []),
        )
        return data

    async def load(self, session_id: str) -> SessionData:
        cached = self._session_cache.get(session_id)
        if cached is not None:
            return cached
        session_dir = self._session_dir(session_id)
        legacy_path = self._legacy_path(session_id)
        if not session_dir.exists():
            if legacy_path.exists():
                payload = json.loads(legacy_path.read_text(encoding="utf-8"))
                events = [BaseEvent(**evt) for evt in payload.get("events", [])]
                data = SessionData(
                    session_id=session_id,
                    metadata=payload.get("metadata", {}),
                    events=events,
                    checkpoints=payload.get("checkpoints", []),
                )
                self._store_in_cache(data)
                # 迁移到新结构
                await self._migrate_legacy(session_id, data)
                return data
            raise FileNotFoundError(session_id)

        metadata_path = self._metadata_path(session_id)
        metadata = await self._read_json(metadata_path) or {}
        events = await self._read_events(session_id)
        checkpoints = await self._read_checkpoint_list(session_id)
        data = SessionData(
            session_id=session_id,
            metadata=metadata,
            events=events,
            checkpoints=checkpoints,
        )
        self._store_in_cache(data)
        return data

    async def append_events(self, session_id: str, events: List[BaseEvent]) -> None:
        if not events:
            return
        session = await self.load(session_id)
        session.events.extend(events)
        payloads = [json.dumps(asdict(evt), ensure_ascii=False) for evt in events]

        async with self._lock_for(session_id):
            await self._append_lines_async(
                self._events_path(session_id),
                payloads,
            )

        self._session_cache.put(session_id, session)

    async def save_checkpoint(self, session_id: str, checkpoint: Dict) -> None:
        session = await self.load(session_id)
        if session.checkpoints:
            session.checkpoints[-1] = checkpoint
        else:
            session.checkpoints.append(checkpoint)
        await self._write_json(self._checkpoint_path(session_id), checkpoint)
        self._session_cache.put(session_id, session)

    async def latest_checkpoint(self, session_id: str) -> Optional[Dict]:
        session = await self.load(session_id)
        if session.checkpoints:
            return session.checkpoints[-1]
        checkpoint_path = self._checkpoint_path(session_id)
        data = await self._read_json(checkpoint_path)
        if data is None:
            return None
        session.checkpoints = [data]
        self._session_cache.put(session_id, session)
        return data

    async def _migrate_legacy(self, session_id: str, data: SessionData) -> None:
        session_dir = self._session_dir(session_id)
        session_dir.mkdir(parents=True, exist_ok=True)
        await asyncio.gather(
            self._write_json(self._metadata_path(session_id), data.metadata),
            self._write_events(session_id, data.events),
            self._sync_checkpoint(session_id, data.checkpoints),
        )
        legacy_path = self._legacy_path(session_id)
        legacy_path.unlink(missing_ok=True)

    def _store_in_cache(self, data: SessionData) -> None:
        """写入缓存并更新访问顺序。"""

        self._session_cache.put(data.session_id, data)

    def invalidate_cache(self, session_id: str) -> None:
        """移除指定会话的缓存。"""

        self._session_cache.remove(session_id)

    async def _write_json(self, path: Path, payload: Dict) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        await async_fs.write_json(path, payload)

    async def _read_json(self, path: Path) -> Optional[Dict]:
        if not path.exists():
            return None
        return await async_fs.read_json(path)

    async def _write_events(self, session_id: str, events: Iterable[BaseEvent]) -> None:
        lines = [json.dumps(asdict(evt), ensure_ascii=False) for evt in events]
        await self._write_lines_async(self._events_path(session_id), lines)

    async def _sync_checkpoint(self, session_id: str, checkpoints: List[Dict[str, Any]]) -> None:
        payload: Dict[str, Any] = checkpoints[-1] if checkpoints else {}
        await self._write_json(self._checkpoint_path(session_id), payload)

    async def _read_events(self, session_id: str) -> List[BaseEvent]:
        events_path = self._events_path(session_id)
        if not events_path.exists():
            return []
        text = await async_fs.read_text(events_path, encoding="utf-8")
        lines = text.splitlines()
        events: List[BaseEvent] = []
        for line in lines:
            if not line:
                continue
            payload = json.loads(line)
            events.append(BaseEvent(**payload))
        return events

    async def _read_checkpoint_list(self, session_id: str) -> List[Dict]:
        checkpoint_path = self._checkpoint_path(session_id)
        if not checkpoint_path.exists():
            return []
        try:
            payload = await self._read_json(checkpoint_path)
            return [payload] if payload else []
        except (json.JSONDecodeError, FileNotFoundError, ValueError):
            # 当checkpoint文件为空或损坏时，返回空对话历史
            return []

    async def _write_lines_async(self, path: Path, lines: List[str]) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        content = "\n".join(lines) + ("\n" if lines else "")
        await async_fs.write_text(path, content, encoding="utf-8")

    async def _append_lines_async(self, path: Path, lines: List[str]) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        await async_fs.append_lines(path, lines, encoding="utf-8")
