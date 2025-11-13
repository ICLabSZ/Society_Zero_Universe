"""会话存储仓库，提供检查点缓存与延迟落盘能力。"""

from __future__ import annotations

import asyncio
from collections import defaultdict
from typing import Any, Dict, Iterable, Optional, Tuple

from .loop import LoopState
from .session import SessionStore
from .caches import LRUCache, PassthroughCache


class SessionRepository:
    """包装 SessionStore，提供 LoopState 缓存与延迟落盘功能。"""

    def __init__(
        self,
        store: SessionStore,
        *,
        checkpoint_cache: LRUCache[str, Dict[str, Any]] | PassthroughCache[str, Dict[str, Any]],
    ) -> None:
        self._store = store
        self._checkpoint_cache = checkpoint_cache
        self._dirty: set[str] = set()
        self._locks: defaultdict[str, asyncio.Lock] = defaultdict(asyncio.Lock)

    async def get_checkpoint(self, session_id: str) -> Optional[Dict[str, Any]]:
        """获取最新检查点，优先返回内存缓存。"""

        lock = self._locks[session_id]
        async with lock:
            cached = self._checkpoint_cache.get(session_id)
            if cached is not None:
                return cached
            checkpoint = await self._store.latest_checkpoint(session_id)
            if checkpoint is not None:
                self._checkpoint_cache.put(session_id, checkpoint)
            return checkpoint

    async def store_loop_state(
        self,
        session_id: str,
        state: LoopState,
        *,
        flush: bool = False,
    ) -> None:
        """缓存 LoopState 对应的检查点，可选立即落盘。"""

        await self.save_checkpoint(
            session_id,
            state.to_checkpoint(),
            flush=flush,
        )

    async def save_checkpoint(
        self,
        session_id: str,
        checkpoint: Dict[str, Any],
        *,
        flush: bool = False,
    ) -> None:
        """缓存检查点，如果需要可立即写入底层存储。"""

        lock = self._locks[session_id]
        evicted: Iterable[Tuple[str, Dict[str, Any]]] = ()
        async with lock:
            evicted = self._checkpoint_cache.put(session_id, checkpoint)
            if flush:
                await self._store.save_checkpoint(session_id, checkpoint)
                self._dirty.discard(session_id)
            else:
                self._dirty.add(session_id)

        await self._flush_evicted(evicted)

    async def flush(self, session_id: str) -> None:
        """将指定会话的脏检查点写入存储。"""

        lock = self._locks[session_id]
        async with lock:
            if session_id not in self._dirty:
                return
            checkpoint = self._checkpoint_cache.peek(session_id)
            if checkpoint is None:
                self._dirty.discard(session_id)
                return
            await self._store.save_checkpoint(session_id, checkpoint)
            self._dirty.discard(session_id)

    async def flush_all(self) -> None:
        """将所有脏检查点一次性落盘。"""

        for session_id in list(self._dirty):
            await self.flush(session_id)

    async def invalidate(self, session_id: str) -> None:
        """移除缓存，常用于会话删除场景。"""

        lock = self._locks[session_id]
        async with lock:
            self._checkpoint_cache.remove(session_id)
            self._dirty.discard(session_id)

    async def _flush_evicted(
        self,
        evicted: Iterable[Tuple[str, Dict[str, Any]]],
    ) -> None:
        """处理被逐出的脏缓存。"""

        for session_id, checkpoint in evicted:
            if session_id not in self._dirty:
                continue
            lock = self._locks[session_id]
            async with lock:
                if session_id not in self._dirty:
                    continue
                await self._store.save_checkpoint(session_id, checkpoint)
                self._dirty.discard(session_id)

    @property
    def store(self) -> SessionStore:
        """暴露底层 SessionStore，方便保留现有调用。"""

        return self._store
