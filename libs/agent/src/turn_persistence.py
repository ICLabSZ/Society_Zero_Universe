"""Turn 持久化接口定义。"""

from __future__ import annotations

from typing import Any, Protocol, Sequence

from .chunks import BaseChunk
from .session import SessionData
from .turns import Turn


class TurnPersistence(Protocol):
    """定义 Turn 持久化所需的契约。"""

    async def save_turn(
        self,
        *,
        session: SessionData,
        turn: Turn,
        chunks: Sequence[BaseChunk],
        user_message: str,
        metadata: dict[str, Any] | None = None,
    ) -> None:
        """保存一次完整回合的聚合结果。"""


__all__ = ["TurnPersistence"]
