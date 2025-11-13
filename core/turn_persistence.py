"""Turn 持久化到 ConversationManager 的实现。"""

from __future__ import annotations

import logging
import time
from typing import Any, Sequence

from core.conversation_manager import ConversationManager
from libs.agent.src.chunks import BaseChunk
from libs.agent.src.session import SessionData
from libs.agent.src.turn_persistence import TurnPersistence
from libs.agent.src.turns import Turn

logger = logging.getLogger(__name__)


class ConversationTurnPersister(TurnPersistence):
    """将聚合后的 Turn 保存为对话历史记录。"""

    async def save_turn(
        self,
        *,
        session: SessionData,
        turn: Turn,
        chunks: Sequence[BaseChunk],
        user_message: str,
        metadata: dict[str, Any] | None = None,
    ) -> None:
        project_id = str(session.metadata.get("project_id", ""))
        conversation_id = str(session.metadata.get("conversation_id", ""))
        if not project_id or not conversation_id:
            logger.warning("缺少 project_id 或 conversation_id，跳过 turn 持久化")
            return

        turn_id = await self._next_turn_id(project_id, conversation_id)
        timestamp = time.time()
        metadata = metadata or {}
        user_input = {
            "content": user_message,
            "timestamp": timestamp,
        }
        original_content = metadata.get("user_original_content")
        if original_content is not None:
            user_input["original_content"] = original_content
        attachments = metadata.get("user_attachments")
        if attachments:
            user_input["attachments"] = attachments
        llm_prompt = metadata.get("llm_user_prompt")
        if llm_prompt is not None:
            user_input["llm_prompt"] = llm_prompt

        record = {
            "turn_id": turn_id,
            "timestamp": timestamp,
            "user_input": user_input,
            "turn": turn.to_dict(),
            "chunks": [chunk.to_dict() for chunk in chunks],
            "status": turn.status,
        }
        if metadata:
            record["metadata"] = metadata
        await ConversationManager.save_turn(project_id, conversation_id, record)

    async def _next_turn_id(self, project_id: str, conversation_id: str) -> int:
        turns = await ConversationManager.load_conversation_turns(
            project_id, conversation_id
        )
        return len(turns) + 1

__all__ = ["ConversationTurnPersister"]
