#!/usr/bin/env python
# -*- coding: utf-8 -*-

"""
ConversationManager - 对话持久化管理器

负责对话历史的加载、保存和管理，实现无状态的会话恢复机制。
"""

import asyncio
import json
import os
import uuid
import time
from pathlib import Path
from typing import List, Dict, Any, Optional
import logging

import aiofiles

from core.utils import async_fs

logger = logging.getLogger(__name__)


class ConversationManager:
    """对话持久化管理器"""

    @staticmethod
    async def _write_json(path: Path, payload: Dict[str, Any]) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        await async_fs.write_json(path, payload)

    @staticmethod
    async def _read_json(path: Path) -> Dict[str, Any]:
        data = await async_fs.read_json(path)
        return data or {}

    @staticmethod
    def get_project_conversations_dir(project_id: str) -> Path:
        """获取项目对话目录"""
        return Path(f"data/projects/{project_id}/conversations")

    @staticmethod
    def get_conversation_file_path(project_id: str, conversation_id: str) -> Path:
        """获取对话文件路径"""
        conversations_dir = ConversationManager.get_project_conversations_dir(
            project_id
        )
        return conversations_dir / f"{conversation_id}.jsonl"

    @staticmethod
    async def create_conversation(project_id: str, name: Optional[str] = None) -> str:
        """创建新对话并返回 conversation_id"""
        conversation_id = str(uuid.uuid4())

        # 确保项目对话目录存在
        conversations_dir = ConversationManager.get_project_conversations_dir(
            project_id
        )
        conversations_dir.mkdir(parents=True, exist_ok=True)

        # 创建对话文件（空文件）
        conversation_file = ConversationManager.get_conversation_file_path(
            project_id, conversation_id
        )
        conversation_file.parent.mkdir(parents=True, exist_ok=True)
        if not conversation_file.exists():
            await async_fs.write_text(conversation_file, "")

        # 更新对话索引
        await ConversationManager._update_conversation_index(
            project_id, conversation_id, name
        )

        logger.info(
            f"Created new conversation {conversation_id} for project {project_id}"
        )
        return conversation_id

    # 🔧 新增：状态持久化支持方法
    @staticmethod 
    def get_agent_state_file_path(project_id: str) -> Path:
        """获取Agent状态文件路径"""
        return Path(f"data/projects/{project_id}/agent_state.json")
    
    @staticmethod
    def get_conversation_state_file_path(project_id: str, conversation_id: str) -> Path:
        """获取Conversation状态文件路径"""
        conversations_dir = ConversationManager.get_project_conversations_dir(project_id)
        return conversations_dir / f"{conversation_id}_state.json"
        
    @staticmethod
    async def save_agent_state(project_id: str, agent_state: Dict[str, Any]):
        """保存Agent级状态"""
        state_file = ConversationManager.get_agent_state_file_path(project_id)
        state_file.parent.mkdir(parents=True, exist_ok=True)
        
        try:
            await ConversationManager._write_json(state_file, agent_state)
        except Exception as e:
            logger.error(f"Error saving agent state for project {project_id}: {e}")
    
    @staticmethod
    async def load_agent_state(project_id: str) -> Dict[str, Any]:
        """加载Agent级状态"""
        state_file = ConversationManager.get_agent_state_file_path(project_id)
        
        if not state_file.exists():
            return {}
            
        try:
            return await ConversationManager._read_json(state_file)
        except Exception as e:
            logger.error(f"Error loading agent state for project {project_id}: {e}")
            return {}
    
    @staticmethod
    async def save_conversation_state(project_id: str, conversation_id: str, conversation_state: Dict[str, Any]):
        """保存Conversation级状态"""
        state_file = ConversationManager.get_conversation_state_file_path(project_id, conversation_id)
        state_file.parent.mkdir(parents=True, exist_ok=True)
        
        try:
            await ConversationManager._write_json(state_file, conversation_state)
        except Exception as e:
            logger.error(f"Error saving conversation state {conversation_id}: {e}")
    
    @staticmethod
    async def load_conversation_state(project_id: str, conversation_id: str) -> Dict[str, Any]:
        """加载Conversation级状态"""
        state_file = ConversationManager.get_conversation_state_file_path(project_id, conversation_id)
        
        if not state_file.exists():
            return {}
            
        try:
            return await ConversationManager._read_json(state_file)
        except Exception as e:
            logger.error(f"Error loading conversation state {conversation_id}: {e}")
            return {}

    @staticmethod
    async def load_conversation_turns(
        project_id: str, conversation_id: str
    ) -> List[Dict[str, Any]]:
        """从 .jsonl 文件加载对话历史的 Turn 数据"""
        conversation_file = ConversationManager.get_conversation_file_path(
            project_id, conversation_id
        )

        if not conversation_file.exists():
            logger.warning(f"Conversation file not found: {conversation_file}")
            return []

        turns: List[Dict[str, Any]] = []
        try:
            async with aiofiles.open(conversation_file, "r", encoding="utf-8") as f:
                async for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        turns.append(json.loads(line))
                    except json.JSONDecodeError as exc:
                        logger.error(
                            f"Error parsing conversation {conversation_id} line: {exc}"
                        )
        except Exception as exc:  # pragma: no cover - 防御性
            logger.error(
                f"Error loading conversation {conversation_id}: {exc}"
            )
            return []

        if turns:
            logger.info(
                f"Loaded {len(turns)} turns for conversation {conversation_id}"
            )
        return turns

    @staticmethod
    async def save_turn(
        project_id: str, conversation_id: str, turn_data: Dict[str, Any]
    ):
        """追加保存单个 Turn 到 .jsonl 文件，同时处理状态持久化"""
        conversation_file = ConversationManager.get_conversation_file_path(
            project_id, conversation_id
        )

        conversation_file.parent.mkdir(parents=True, exist_ok=True)

        try:
            await async_fs.append_lines(
                conversation_file,
                [json.dumps(turn_data, ensure_ascii=False)],
            )

            logger.info(f"Saved turn to conversation {conversation_id}")

        except Exception as e:
            logger.error(f"Error saving turn to conversation {conversation_id}: {e}")
            raise

    @staticmethod
    async def get_project_conversations(project_id: str) -> List[Dict[str, Any]]:
        """获取项目的所有对话列表"""
        conversations_index_file = Path(
            f"data/projects/{project_id}/conversations.json"
        )

        if not conversations_index_file.exists():
            return []

        try:
            data = await ConversationManager._read_json(conversations_index_file)
            if not data:
                return []
            return data.get("conversations", [])

        except Exception as e:
            logger.error(
                f"Error loading conversations index for project {project_id}: {e}"
            )
            return []

    @staticmethod
    async def delete_conversation(project_id: str, conversation_id: str) -> bool:
        """删除对话"""
        try:
            # 删除对话文件
            conversation_file = ConversationManager.get_conversation_file_path(
                project_id, conversation_id
            )
            if conversation_file.exists():
                conversation_file.unlink()

            # 从索引中移除
            await ConversationManager._remove_from_conversation_index(
                project_id, conversation_id
            )

            logger.info(
                f"Deleted conversation {conversation_id} from project {project_id}"
            )
            return True

        except Exception as e:
            logger.error(f"Error deleting conversation {conversation_id}: {e}")
            return False

    @staticmethod
    async def _update_conversation_index(
        project_id: str, conversation_id: str, name: Optional[str] = None
    ):
        """更新对话索引文件"""
        conversations_index_file = Path(
            f"data/projects/{project_id}/conversations.json"
        )
        conversations_index_file.parent.mkdir(parents=True, exist_ok=True)

        # 加载现有索引
        conversations = []
        if conversations_index_file.exists():
            try:
                data = await ConversationManager._read_json(
                    conversations_index_file,
                )
                conversations = data.get("conversations", [])
            except Exception:
                conversations = []

        # 添加新对话
        default_title = f"对话 {len(conversations) + 1}"
        conversation_info = {
            "conversation_id": conversation_id,
            "title": name or default_title,
            "is_default_title": name is None,  # 如果没有提供名称，则为默认标题
            "created_at": time.time(),
            "last_updated": time.time(),
        }
        conversations.append(conversation_info)

        # 保存索引
        index_data = {
            "conversations": conversations,
            "last_updated": time.time(),
        }

        await ConversationManager._write_json(
            conversations_index_file,
            index_data,
        )

    @staticmethod
    async def _remove_from_conversation_index(project_id: str, conversation_id: str):
        """从对话索引中移除对话"""
        conversations_index_file = Path(
            f"data/projects/{project_id}/conversations.json"
        )

        if not conversations_index_file.exists():
            return

        try:
            data = await ConversationManager._read_json(
                conversations_index_file,
            )
            if not data:
                return

            conversations = data.get("conversations", [])
            conversations = [
                c for c in conversations if c["conversation_id"] != conversation_id
            ]

            data["conversations"] = conversations
            data["last_updated"] = time.time()

            await ConversationManager._write_json(
                conversations_index_file,
                data,
            )

        except Exception as e:
            logger.error(f"Error removing conversation from index: {e}")

    @staticmethod
    async def clear_conversation_content(project_id: str, conversation_id: str) -> bool:
        """清空指定对话的内容（保留对话记录但清空内容）"""
        try:
            conversation_file = ConversationManager.get_conversation_file_path(
                project_id, conversation_id
            )

            if conversation_file.exists():
                # 清空文件内容（创建空文件）
                await async_fs.write_text(conversation_file, "", encoding="utf-8")
                logger.info(
                    f"Cleared content for conversation {conversation_id} in project {project_id}"
                )
                return True
            else:
                logger.warning(f"Conversation file not found: {conversation_file}")
                return False

        except Exception as e:
            logger.error(f"Error clearing conversation {conversation_id}: {e}")
            return False

    @staticmethod
    async def update_conversation_title(
        project_id: str, conversation_id: str, title: str
    ) -> bool:
        """更新对话标题"""
        conversations_index_file = Path(
            f"data/projects/{project_id}/conversations.json"
        )

        if not conversations_index_file.exists():
            logger.error(f"Conversations index file not found for project {project_id}")
            return False

        try:
            data = await ConversationManager._read_json(
                conversations_index_file,
            )
            if not data:
                return False

            conversations = data.get("conversations", [])

            # 查找并更新对话
            conversation_found = False
            for conversation in conversations:
                if conversation["conversation_id"] == conversation_id:
                    # 更新标题，同时保持向后兼容
                    conversation["title"] = title
                    # 如果还有旧的name字段，也更新它以保持兼容性
                    if "name" in conversation:
                        conversation["name"] = title
                    conversation["is_default_title"] = False  # 用户修改后不再是默认标题
                    conversation["last_updated"] = time.time()
                    conversation_found = True
                    break

            if not conversation_found:
                logger.error(
                    f"Conversation {conversation_id} not found in project {project_id}"
                )
                return False

            # 保存更新后的数据
            data["conversations"] = conversations
            data["last_updated"] = time.time()

            await ConversationManager._write_json(
                conversations_index_file,
                data,
            )

            logger.info(
                f"Updated title for conversation {conversation_id} to '{title}'"
            )
            return True

        except Exception as e:
            logger.error(f"Error updating conversation title: {e}")
            return False
