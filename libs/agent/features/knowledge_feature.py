"""
KnowledgeFeature - 非结构化系统知识管理

这个Feature用于积累和管理Agent对系统的非结构化认知，支持：
- 记录新的系统发现和认知
- 搜索相关的已有知识
- 更新和完善现有认知
- 在相关场景下自动推荐知识

核心功能：
1. add_knowledge: 添加新的认知
2. search_knowledge: 搜索相关知识
3. update_knowledge: 更新已有知识
4. 智能推荐: 在on_query时自动推荐相关知识
"""

import time
import logging
import re
from typing import Dict, Any, List, Optional
from dataclasses import dataclass, field
from collections import defaultdict

from my_act.base_feature import BaseFeature
from my_act.agent_components import FeatureSetupContext
from my_act.types import Tool

logger = logging.getLogger(__name__)


@dataclass
class Knowledge:
    """单条知识记录"""
    id: str
    title: str                    # 简短标题
    content: str                  # 主要内容（非结构化文本）
    keywords: List[str]           # 关键词
    context_type: str            # 上下文类型
    confidence: float            # 置信度 0.0-1.0
    usage_count: int            # 使用次数
    last_used: float            # 最后使用时间
    created_at: float           # 创建时间

    def __post_init__(self):
        if not self.keywords:
            self.keywords = self._extract_keywords_from_content()

    def _extract_keywords_from_content(self) -> List[str]:
        """从标题和内容中提取关键词"""
        text = f"{self.title} {self.content}".lower()
        # 简单的关键词提取：长度>=3的单词，去除常见停用词
        words = re.findall(r'\b\w{3,}\b', text)
        stop_words = {'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'can', 'had', 'her', 'was', 'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man', 'new', 'now', 'old', 'see', 'two', 'way', 'who', 'boy', 'did', 'its', 'let', 'put', 'say', 'she', 'too', 'use'}
        return list(set(word for word in words if word not in stop_words))[:10]  # 最多10个关键词


@dataclass
class KnowledgeState:
    """知识库状态"""
    knowledge_base: Dict[str, Knowledge] = field(default_factory=dict)     # id -> Knowledge
    keyword_index: Dict[str, List[str]] = field(default_factory=lambda: defaultdict(list))      # keyword -> knowledge_ids
    context_index: Dict[str, List[str]] = field(default_factory=lambda: defaultdict(list))      # context_type -> knowledge_ids
    recent_additions: List[str] = field(default_factory=list)              # 最近添加的knowledge_ids
    usage_stats: Dict[str, int] = field(default_factory=lambda: defaultdict(int))             # 使用统计
    next_id: int = 1


class KnowledgeFeature(BaseFeature):
    """非结构化系统知识管理Feature"""

    def __init__(self):
        super().__init__(name="knowledge_manager")
        self._agent_state = None
        self.state: Optional[KnowledgeState] = None

    async def _setup(self, context: FeatureSetupContext) -> None:
        """初始化时获取agent_state引用并加载知识库状态"""
        self._agent_state = context.agent_state
        self.state = self._load_state()
        logger.info(f"🧠 KnowledgeFeature initialized with {len(self.state.knowledge_base)} knowledge entries.")

    def get_instruction(self) -> str:
        return """## 知识管理系统
你拥有一个个人知识库来积累对系统和环境的理解。当你：
- 发现系统的新特性或行为模式
- 解决了复杂问题并找到有效方法
- 遇到重要的注意事项或限制
- 学会了新的操作技巧

请主动使用 `add_knowledge` 记录这些认知，标题简洁，内容详细。
注意！在处理任务遇到障碍的时候，多尝试用 `search_knowledge` 查找相关经验。
另外，在用户给出新的任务的时候，也可以尝试用  `search_knowledge` 查找相关经验，避免走弯路！
"""

    def get_runtime_context(self) -> Dict[str, Any]:
        """返回运行时上下文"""
        if not self.state:
            return {
                "knowledge_base_size": 0,
                "recent_discoveries": 0,
                "available_knowledge_types": []
            }

        return {
            "knowledge_base_size": len(self.state.knowledge_base),
            "recent_discoveries": len(self.state.recent_additions),
            "available_knowledge_types": list(set(k.context_type for k in self.state.knowledge_base.values()) - {""})
        }

    def get_tools(self) -> List[Tool]:
        """提供知识管理工具"""

        def add_knowledge(title: str, content: str, context_type: str = "general", keywords: str = "") -> str:
            """添加新的知识到知识库"""
            if not title or not content:
                return "❌ 错误：标题和内容都是必需的"

            # 生成ID
            knowledge_id = f"k_{self.state.next_id}"
            self.state.next_id += 1

            # 处理关键词
            keyword_list = []
            if keywords:
                keyword_list = [kw.strip().lower() for kw in keywords.split(',') if kw.strip()]

            # 创建知识条目
            knowledge = Knowledge(
                id=knowledge_id,
                title=title.strip(),
                content=content.strip(),
                keywords=keyword_list,
                context_type=context_type.strip() if context_type else "general",
                confidence=1.0,
                usage_count=0,
                last_used=0,
                created_at=time.time()
            )

            # 如果没有手动指定关键词，自动提取
            if not keyword_list:
                knowledge.keywords = knowledge._extract_keywords_from_content()

            # 存储知识
            self.state.knowledge_base[knowledge_id] = knowledge

            # 更新索引
            for keyword in knowledge.keywords:
                self.state.keyword_index[keyword].append(knowledge_id)

            self.state.context_index[knowledge.context_type].append(knowledge_id)
            self.state.recent_additions.append(knowledge_id)

            # 保持recent_additions在合理大小
            if len(self.state.recent_additions) > 20:
                self.state.recent_additions = self.state.recent_additions[-10:]

            # 保存状态
            self._save_state()

            return f"✅ 知识已添加: {knowledge.title} (ID: {knowledge_id})"

        def search_knowledge(query: str, context_type: str = "", limit: int = 5) -> str:
            """搜索相关知识"""
            if not query:
                return "❌ 错误：查询内容不能为空"

            if not self.state.knowledge_base:
                return "📚 知识库为空，还没有任何知识记录"

            # 查找相关知识
            relevant_knowledge = self._find_relevant_knowledge(query, context_type, limit)

            if not relevant_knowledge:
                return f"🔍 没有找到与 '{query}' 相关的知识"

            # 格式化返回结果
            result_lines = [f"🔍 找到 {len(relevant_knowledge)} 条相关知识：\n"]

            for knowledge in relevant_knowledge:
                # 更新使用统计
                knowledge.usage_count += 1
                knowledge.last_used = time.time()
                self.state.usage_stats[knowledge.id] += 1

                result_lines.append(f"**{knowledge.title}** (ID: {knowledge.id})")
                result_lines.append(f"类型: {knowledge.context_type}")
                result_lines.append(f"内容: {knowledge.content}")
                result_lines.append(f"关键词: {', '.join(knowledge.keywords)}")
                result_lines.append("")

            # 保存更新的统计
            self._save_state()

            return "\n".join(result_lines)

        def update_knowledge(knowledge_id: str, title: str = "", content: str = "",
                           context_type: str = "", keywords: str = "") -> str:
            """更新已有知识"""
            if not knowledge_id:
                return "❌ 错误：知识ID不能为空"

            if knowledge_id not in self.state.knowledge_base:
                return f"❌ 错误：找不到ID为 {knowledge_id} 的知识"

            knowledge = self.state.knowledge_base[knowledge_id]
            old_keywords = knowledge.keywords[:]
            old_context_type = knowledge.context_type

            # 更新字段
            if title:
                knowledge.title = title.strip()
            if content:
                knowledge.content = content.strip()
            if context_type:
                knowledge.context_type = context_type.strip()

            # 更新关键词
            if keywords:
                knowledge.keywords = [kw.strip().lower() for kw in keywords.split(',') if kw.strip()]
            else:
                # 重新提取关键词
                knowledge.keywords = knowledge._extract_keywords_from_content()

            # 更新索引
            # 删除旧的关键词索引
            for keyword in old_keywords:
                if knowledge_id in self.state.keyword_index[keyword]:
                    self.state.keyword_index[keyword].remove(knowledge_id)

            # 删除旧的上下文索引
            if knowledge_id in self.state.context_index[old_context_type]:
                self.state.context_index[old_context_type].remove(knowledge_id)

            # 添加新的索引
            for keyword in knowledge.keywords:
                if knowledge_id not in self.state.keyword_index[keyword]:
                    self.state.keyword_index[keyword].append(knowledge_id)

            if knowledge_id not in self.state.context_index[knowledge.context_type]:
                self.state.context_index[knowledge.context_type].append(knowledge_id)

            # 保存状态
            self._save_state()

            return f"✅ 知识已更新: {knowledge.title} (ID: {knowledge_id})"

        return [
            Tool(
                name="add_knowledge",
                description="记录新的系统认知或重要发现，用于未来类似场景的参考",
                params={
                    "type": "object",
                    "properties": {
                        "title": {
                            "type": "string",
                            "description": "知识的简短标题"
                        },
                        "content": {
                            "type": "string",
                            "description": "详细的知识内容"
                        },
                        "context_type": {
                            "type": "string",
                            "description": "知识所属的上下文类型，如browser_automation、api_integration等",
                            "default": "general"
                        },
                        "keywords": {
                            "type": "string",
                            "description": "逗号分隔的关键词，用于搜索匹配（可选，会自动提取）"
                        }
                    },
                    "required": ["title", "content"],
                    "additionalProperties": False
                },
                func=add_knowledge,
                required_params=["title", "content"]
            ),
            Tool(
                name="search_knowledge",
                description="搜索已有的相关知识和经验",
                params={
                    "type": "object",
                    "properties": {
                        "query": {
                            "type": "string",
                            "description": "搜索查询内容"
                        },
                        "context_type": {
                            "type": "string",
                            "description": "限制搜索的上下文类型（可选）",
                            "default": ""
                        },
                        "limit": {
                            "type": "integer",
                            "description": "返回结果的最大数量",
                            "default": 5
                        }
                    },
                    "required": ["query"],
                    "additionalProperties": False
                },
                func=search_knowledge,
                required_params=["query"]
            ),
            Tool(
                name="update_knowledge",
                description="更新或完善已有的知识条目",
                params={
                    "type": "object",
                    "properties": {
                        "knowledge_id": {
                            "type": "string",
                            "description": "要更新的知识ID"
                        },
                        "title": {
                            "type": "string",
                            "description": "新的标题（可选）"
                        },
                        "content": {
                            "type": "string",
                            "description": "新的内容（可选）"
                        },
                        "context_type": {
                            "type": "string",
                            "description": "新的上下文类型（可选）"
                        },
                        "keywords": {
                            "type": "string",
                            "description": "新的关键词，逗号分隔（可选）"
                        }
                    },
                    "required": ["knowledge_id"],
                    "additionalProperties": False
                },
                func=update_knowledge,
                required_params=["knowledge_id"]
            )
        ]

    def _find_relevant_knowledge(self, query: str, context_type: str, limit: int) -> List[Knowledge]:
        """查找相关知识"""
        candidates = []
        query_lower = query.lower()

        # 1. 关键词匹配
        query_words = re.findall(r'\b\w{3,}\b', query_lower)
        keyword_scores = defaultdict(int)

        for word in query_words:
            if word in self.state.keyword_index:
                for kid in self.state.keyword_index[word]:
                    keyword_scores[kid] += 1

        # 2. 上下文类型筛选
        context_filter = set()
        if context_type and context_type in self.state.context_index:
            context_filter = set(self.state.context_index[context_type])

        # 3. 文本相似度计算
        for kid, knowledge in self.state.knowledge_base.items():
            # 上下文类型过滤
            if context_filter and kid not in context_filter:
                continue

            score = keyword_scores.get(kid, 0)

            # 标题匹配加权
            if any(word in knowledge.title.lower() for word in query_words):
                score += 3

            # 内容匹配
            content_matches = sum(1 for word in query_words if word in knowledge.content.lower())
            score += content_matches

            # 使用频次加权
            score += knowledge.usage_count * 0.1

            if score > 0:
                candidates.append((score, knowledge))

        # 按分数排序并返回前N个
        candidates.sort(key=lambda x: x[0], reverse=True)
        return [knowledge for _, knowledge in candidates[:limit]]

    async def on_query(self, agent_context) -> None:
        """查询时推荐相关知识"""
        query = agent_context.current_query
        if not query:
            return

        if not self.state or not self.state.knowledge_base:
            return

        # 查找相关知识
        relevant_knowledge = self._find_relevant_knowledge(query, "", 3)

        if relevant_knowledge:
            # 格式化知识为简洁形式
            knowledge_items = []
            for knowledge in relevant_knowledge:
                knowledge_items.append(f"- **{knowledge.title}**: {knowledge.content[:100]}{'...' if len(knowledge.content) > 100 else ''}")

            knowledge_text = "\n".join(knowledge_items)

            # 注入到修改后的查询中
            agent_context.modified_query = f'''--- 相关经验 ---
{knowledge_text}

--- 用户查询 ---
{query}'''

    # 持久化相关方法
    def _load_state(self) -> KnowledgeState:
        """从agent_state加载知识状态"""
        print("--- KNOWLEDGE_FEATURE: LOAD_STATE ---")
        if not self._agent_state:
            print("[DEBUG] KnowledgeFeature: Cannot load state, _agent_state is not initialized. Returning empty state.")
            return KnowledgeState()

        data = self._agent_state.load("knowledge_feature_state")
        if not data:
            print("[DEBUG] KnowledgeFeature: No data found for 'knowledge_feature_state'. Returning empty state.")
            return KnowledgeState()

        # print(f"[DEBUG] KnowledgeFeature: Found data on disk. Snippet: {{'next_id': {data.get('next_id')}, 'knowledge_base_keys': list(data.get('knowledge_base', {}).keys())}}")

        deserialized_state = self._deserialize_state(data)
        print(f"[DEBUG] KnowledgeFeature: Load complete. Deserialized {len(deserialized_state.knowledge_base)} knowledge entries.")
        print("--- KNOWLEDGE_FEATURE: LOAD_STATE COMPLETE ---")
        return deserialized_state

    def _save_state(self) -> None:
        """保存当前内存中的状态到agent_state"""
        print("--- KNOWLEDGE_FEATURE: SAVE_STATE ---")
        if not self._agent_state:
            print("[DEBUG] KnowledgeFeature: Cannot save state, _agent_state is not initialized.")
            return
        if not self.state:
            print("[DEBUG] KnowledgeFeature: Cannot save state, self.state is not initialized.")
            return

        print(f"[DEBUG] KnowledgeFeature: Attempting to save state with {len(self.state.knowledge_base)} knowledge entries.")

        serialized = self._serialize_state(self.state)

        # Print a snippet of serialized data for verification
        # print(f"[DEBUG] KnowledgeFeature: Snippet of serialized data: {{'next_id': {serialized.get('next_id')}, 'knowledge_base_keys': list(serialized.get('knowledge_base', {}).keys())}}")

        self._agent_state.save("knowledge_feature_state", serialized)
        print("--- KNOWLEDGE_FEATURE: SAVE_STATE COMPLETE ---")

    def _serialize_state(self, state: KnowledgeState) -> Dict[str, Any]:
        """序列化状态"""
        return {
            "knowledge_base": {
                kid: {
                    "id": k.id,
                    "title": k.title,
                    "content": k.content,
                    "keywords": k.keywords,
                    "context_type": k.context_type,
                    "confidence": k.confidence,
                    "usage_count": k.usage_count,
                    "last_used": k.last_used,
                    "created_at": k.created_at
                }
                for kid, k in state.knowledge_base.items()
            },
            "keyword_index": dict(state.keyword_index),
            "context_index": dict(state.context_index),
            "recent_additions": state.recent_additions,
            "usage_stats": dict(state.usage_stats),
            "next_id": state.next_id,
            "last_saved": time.time()
        }

    def _deserialize_state(self, data: Dict[str, Any]) -> KnowledgeState:
        """反序列化状态"""
        state = KnowledgeState()

        # 恢复知识库
        knowledge_data = data.get("knowledge_base", {})
        for kid, kdata in knowledge_data.items():
            state.knowledge_base[kid] = Knowledge(**kdata)

        # 恢复索引
        state.keyword_index = defaultdict(list, data.get("keyword_index", {}))
        state.context_index = defaultdict(list, data.get("context_index", {}))

        # 其他字段
        state.recent_additions = data.get("recent_additions", [])
        state.usage_stats = defaultdict(int, data.get("usage_stats", {}))
        state.next_id = data.get("next_id", 1)

        return state