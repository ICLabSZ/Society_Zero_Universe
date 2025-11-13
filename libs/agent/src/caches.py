"""缓存策略实现。"""

from __future__ import annotations

from collections import OrderedDict
from threading import RLock
from typing import Generic, Iterable, Iterator, MutableMapping, Optional, Tuple, TypeVar


K = TypeVar("K")
V = TypeVar("V")


class LRUCache(Generic[K, V]):
    """简单的 LRU 缓存，使用 OrderedDict 维护访问顺序。"""

    def __init__(self, max_size: Optional[int]) -> None:
        if max_size is not None and max_size <= 0:
            raise ValueError("max_size 必须为正整数或 None")
        self._max_size = max_size
        self._items: "OrderedDict[K, V]" = OrderedDict()
        self._lock = RLock()

    def __len__(self) -> int:  # pragma: no cover - 仅用于调试
        with self._lock:
            return len(self._items)

    @property
    def max_size(self) -> Optional[int]:
        return self._max_size

    def get(self, key: K) -> Optional[V]:
        with self._lock:
            if key not in self._items:
                return None
            self._items.move_to_end(key)
            return self._items[key]

    def peek(self, key: K) -> Optional[V]:
        with self._lock:
            return self._items.get(key)

    def put(self, key: K, value: V) -> Iterable[Tuple[K, V]]:
        with self._lock:
            evicted: list[Tuple[K, V]] = []
            if key in self._items:
                self._items.move_to_end(key)
            self._items[key] = value
            if self._max_size is not None:
                while len(self._items) > self._max_size:
                    evicted_key, evicted_value = self._items.popitem(last=False)
                    evicted.append((evicted_key, evicted_value))
            return tuple(evicted)

    def remove(self, key: K) -> Optional[V]:
        with self._lock:
            return self._items.pop(key, None)

    def popitem(self) -> Tuple[K, V]:
        with self._lock:
            return self._items.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._items.clear()

    def __contains__(self, key: object) -> bool:
        with self._lock:
            return key in self._items

    def items(self) -> Iterator[Tuple[K, V]]:  # pragma: no cover - 仅用于调试
        with self._lock:
            yield from self._items.items()


class PassthroughCache(Generic[K, V]):
    """不做缓存，仅提供统一接口的占位实现。"""

    def __init__(self) -> None:
        self._data: MutableMapping[K, V] = {}

    def get(self, key: K) -> Optional[V]:
        return self._data.get(key)

    def peek(self, key: K) -> Optional[V]:
        return self._data.get(key)

    def put(self, key: K, value: V) -> Iterable[Tuple[K, V]]:
        self._data[key] = value
        return ()

    def remove(self, key: K) -> Optional[V]:
        return self._data.pop(key, None)

    def clear(self) -> None:
        self._data.clear()

    def __contains__(self, key: object) -> bool:  # pragma: no cover - 用于调试
        return key in self._data

