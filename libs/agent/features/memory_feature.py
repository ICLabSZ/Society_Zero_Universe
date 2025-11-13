"""
基于新 Turn 系统的记忆 Feature

这个 Feature 提供了简洁的记忆存储和检索功能，允许用户和智能体
主动保存和回忆重要信息。

主要功能：
1. 保存重要信息到记忆库
2. 基于关键词检索相关记忆
3. 跨会话的持久化记忆（本地JSON存储）
4. 自动识别重要信息并提示保存
"""

import json
import os
import time
from datetime import datetime
from typing import Dict, Any, List
from my_act.base_feature import BaseFeature
from my_act.types import Tool, StructuredThoughtChunk as ThoughtChunk


class MemoryFeature(BaseFeature):
    """基于新 Turn 系统的记忆 Feature

    提供简洁的记忆管理功能，支持保存和检索重要信息。
    """

    def __init__(self, max_memories: int = 30, storage_file: str = "memories.json"):
        """初始化记忆 Feature

        Args:
            max_memories: 最大记忆条数
            storage_file: 本地存储文件路径
        """
        super().__init__("memory")
        self.max_memories = max_memories
        self.storage_file = storage_file
        self.memories = []
        self.next_id = 1
        self._load_memories()

    def _load_memories(self) -> None:
        """从本地文件加载记忆数据"""
        try:
            if os.path.exists(self.storage_file):
                with open(self.storage_file, "r", encoding="utf-8") as f:
                    data = json.load(f)
                self.memories = data.get("memories", [])
                self.next_id = data.get("next_id", 1)
        except Exception:
            self.memories = []
            self.next_id = 1

    def _save_memories(self) -> None:
        """保存记忆数据到本地文件"""
        import logging

        try:
            data = {
                "memories": self.memories,
                "next_id": self.next_id,
                "last_updated": datetime.now().isoformat(),
                "version": "1.0",
            }
            logging.info(
                f"[MemoryFeature] 准备保存 {len(self.memories)} 条记忆到 {self.storage_file}"
            )
            with open(self.storage_file, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            logging.info(f"[MemoryFeature] 记忆文件保存成功")
        except Exception as e:
            logging.error(f"[MemoryFeature] 保存记忆文件失败: {e}")
            raise

    async def _setup(self) -> None:
        """初始化记忆 Feature"""

        def save_memory(content: str) -> str:
            """保存记忆到记忆库"""
            import logging

            logging.info(f"[MemoryFeature] 开始保存记忆: {content[:50]}...")

            memory = {
                "content": content,
                "timestamp": time.time(),
                "created_at": datetime.now().isoformat(),
                "id": self.next_id,
            }

            self.memories.append(memory)
            self.next_id += 1

            logging.info(f"[MemoryFeature] 记忆已添加到内存，ID: {memory['id']}")

            # 保持记忆数量限制
            if len(self.memories) > self.max_memories:
                self.memories.pop(0)

            self._save_memories()
            logging.info(f"[MemoryFeature] 记忆已保存到文件: {self.storage_file}")
            return f"✅ Memory saved (ID: {memory['id']}): {content[:50]}{'...' if len(content) > 50 else ''}"

        def recall_memories(query: str = "") -> str:
            """回忆记忆"""
            if not self.memories:
                return "📝 No memories found."

            if query:
                # 关键词搜索
                relevant = [
                    m for m in self.memories if query.lower() in m["content"].lower()
                ]
                if relevant:
                    results = []
                    for mem in relevant[-5:]:  # 最多返回5条
                        results.append(f"📌 ID{mem['id']}: {mem['content']}")
                    return f"🔍 Found {len(relevant)} relevant memories:\n" + "\n".join(
                        results
                    )
                else:
                    return f"🔍 No memories found matching '{query}'"
            else:
                # 返回最近的记忆
                recent = (
                    self.memories[-5:] if len(self.memories) >= 5 else self.memories
                )
                results = []
                for mem in recent:
                    results.append(f"📌 ID{mem['id']}: {mem['content']}")
                return f"📚 Recent memories:\n" + "\n".join(results)

        # 注册工具
        save_tool = Tool(
            name="save_memory",
            description="Save important information to memory bank",
            params={
                "content": {
                    "type": "string",
                    "description": "The content to save to memory",
                }
            },
            func=save_memory,
            required_params=["content"],
        )

        recall_tool = Tool(
            name="recall_memories",
            description="Recall memories from memory bank, optionally with search query",
            params={
                "query": {
                    "type": "string",
                    "description": "Search query to find specific memories (optional)",
                }
            },
            func=recall_memories,
            required_params=[],
        )

        self.register_tools([save_tool, recall_tool], "memory")

    def get_instruction(self) -> str:
        """返回 Feature 指令"""
        return f"""You have access to a persistent memory system that can save and recall important information across conversations.

Available tools:
- save_memory: Save important information to the memory bank
- recall_memories: Search and retrieve saved memories

The memory bank currently contains {len(self.memories)} memories. Use these tools to:
1. Save important facts, preferences, or context that should be remembered
2. Recall relevant information when needed
3. Build continuity across conversations

Always save information that the user explicitly asks you to remember, or information that seems important for future interactions."""

    def get_runtime_context(self) -> Dict[str, Any]:
        """返回运行时上下文"""
        return {
            "memory_count": len(self.memories),
            "max_memories": self.max_memories,
        }

    async def on_query(self, agent_context):
        """查询时自动检索相关记忆"""
        if not self.memories:
            return

        query = agent_context.current_query.lower()
        query_words = query.split()

        # 查找相关记忆
        relevant_memories = []
        for memory in self.memories:
            memory_content = memory["content"].lower()
            # 简单的关键词匹配
            if any(word in memory_content for word in query_words if len(word) > 3):
                relevant_memories.append(memory)

        if relevant_memories:
            # 只显示最相关的几条
            recent_relevant = relevant_memories[-3:]
            yield ThoughtChunk(
                text=f"[Memory] 找到 {len(relevant_memories)} 条相关记忆"
            )
            for mem in recent_relevant:
                yield ThoughtChunk(
                    text=f"[Memory] ID{mem['id']}: {mem['content'][:100]}..."
                )

        return

    async def on_turn_finished(self, agent_context):
        """Turn 完成时检查是否有需要保存的信息"""
        # 检查是否在 SubContext 中
        if agent_context.sub_context:
            # 在 SubContext 中，不自动保存记忆
            return

        current_turn = agent_context.current_turn

        if not current_turn:
            return

        # 检查用户查询中是否包含"记住"、"保存"等关键词
        user_query = current_turn.user_query.content.lower()
        save_keywords = ["记住", "保存", "remember", "save", "重要"]

        if any(keyword in user_query for keyword in save_keywords):
            yield ThoughtChunk(
                text="[Memory] 检测到可能需要保存的信息，建议使用 save_memory 工具"
            )
