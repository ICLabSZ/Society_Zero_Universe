"""
模块化记忆系统架构 (Memory as a Service)

这个模块实现了完全独立的记忆系统，封装了存储、召回和遗忘的复杂逻辑，
对外提供简洁的接口，支持情景记忆和语义记忆的管理。

按照resource_management_design.md重构：移除全局状态，采用依赖注入。
"""

import uuid
import math
import asyncio
from typing import List, Dict, Any, Optional, Callable, Awaitable
from dataclasses import dataclass, field
import logging

logger = logging.getLogger(__name__)

# 全局状态已被移除 - 不再使用 _global_milvus_client

@dataclass
class MemoryEntry:
    """记忆片段数据结构"""
    id: str
    type: str  # "episodic" or "semantic"
    content: str
    embedding: List[float]
    timestamp: int  # 记忆创建时的时间步 (step)
    base_importance: float  # 基础重要性评分 0-5
    metadata: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        """转换为字典格式用于存储"""
        return {
            "id": self.id,
            "type": self.type,
            "content": self.content,
            "embedding": self.embedding,
            "timestamp": self.timestamp,
            "base_importance": self.base_importance,
            "metadata": self.metadata
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "MemoryEntry":
        """从字典创建记忆片段"""
        return cls(
            id=data["id"],
            type=data["type"],
            content=data["content"],
            embedding=data["embedding"],
            timestamp=data["timestamp"],
            base_importance=data["base_importance"],
            metadata=data.get("metadata", {})
        )

# 删除了 init_global_milvus 和 get_global_milvus 全局状态函数

async def ollama_embed(texts: List[str], dimensions: int = 512) -> Dict[str, Any]:
    """
    使用Ollama SDK进行文本向量化
    
    Args:
        texts: 待向量化的文本列表
        dimensions: 向量维度，默认512
        
    Returns:
        {"result": List[List[float]], "model": str, "dimensions": int}
    """
    try:
        import ollama
        
        embeddings = []
        for text in texts:
            response = await asyncio.to_thread(
                ollama.embeddings,
                model="nomic-embed-text",
                prompt=text,
                options={"host": "http://172.31.198.119:11434"}
            )
            embeddings.append(response["embedding"])
            
        return {
            "result": embeddings,
            "model": "nomic-embed-text", 
            "dimensions": dimensions
        }
    except ImportError:
        raise ImportError("Please install ollama: pip install ollama")
    except Exception as e:
        logger.error(f"Failed to generate embeddings with Ollama: {e}")
        raise

class Memory:
    """
    记忆系统核心类 - Memory as a Service

    封装所有记忆的存储、召回和遗忘逻辑，提供简洁的对外接口。
    每个Memory实例绑定到特定的Agent，使用独立的Collection进行数据隔离。

    按照resource_management_design.md重构：
    - 接收注入的向量存储客户端（Chroma PersistentClient），移除对全局状态的依赖
    - 支持注入的embed_call和llm_call函数
    """

    def __init__(
        self,
        agent_id: str,
        milvus_client,  # 注入的向量存储客户端实例（Chroma PersistentClient）
        branch_id: str = "main",
        embed_call: Optional[Callable[[List[str], int], Awaitable[Dict[str, Any]]]] = None,
        llm_call: Optional[Callable[[Dict[str, Any]], Awaitable[Dict[str, Any]]]] = None,
        decay_rate: float = 0.1,
        embedding_dim: int = 512
    ):
        """
        初始化Memory实例

        Args:
            agent_id: Agent唯一标识，用作Collection名称
            milvus_client: 注入的Chroma PersistentClient实例 (替代全局状态)
            branch_id: 分支标识，用于支持未来的平行时空能力
            embed_call: 异步向量化函数 (可注入，替代硬编码ollama调用)
            llm_call: LLM调用函数，用于重要性评估
            decay_rate: 遗忘曲线衰减率
            embedding_dim: 向量维度
        """
        self.agent_id = agent_id
        self.milvus_client = milvus_client  # 使用注入的客户端（Chroma）
        self.branch_id = branch_id
        self.embed_call = embed_call or ollama_embed  # 可注入embed函数
        self.llm_call = llm_call
        self.decay_rate = decay_rate
        self.embedding_dim = embedding_dim
        self.collection_name = f"agent_{agent_id}"
        self._collection = None
        self._fallback_embedding_fn = None

        # 确保客户端已注入
        if self.milvus_client is None:
            raise ValueError("milvus_client must be provided - global state is no longer supported")

        # 初始化Collection
        self._ensure_collection()
        
    def _ensure_collection(self):
        """确保为当前 Agent 创建或获取独立的 Chroma Collection。"""
        if self._collection is not None:
            return

        client = self.milvus_client
        if not hasattr(client, "get_or_create_collection"):
            raise ValueError(
                "Injected vector store client必须提供get_or_create_collection接口"
            )

        collection = client.get_or_create_collection(
            name=self.collection_name,
            metadata={
                "agent_id": self.agent_id,
                "branch_id": self.branch_id,
            },
        )
        self._collection = collection
        logger.debug("Collection ready for agent %s: %s", self.agent_id, self.collection_name)

    def _get_collection(self):
        """访问缓存的 Chroma Collection。"""
        if self._collection is None:
            self._ensure_collection()
        return self._collection

    async def _generate_embeddings(self, texts: List[str]) -> List[List[float]]:
        """生成向量，失败时自动回退到 Chroma 默认嵌入模型。"""
        if self.embed_call:
            try:
                result = await self.embed_call(texts, self.embedding_dim)
                embeddings = result.get("result") if result else None
                if embeddings:
                    self._update_embedding_dim(embeddings[0])
                    return embeddings
            except Exception as exc:
                logger.warning("Primary embedding generation failed, fallback to Chroma default: %s", exc)

        return await asyncio.to_thread(self._generate_embeddings_via_fallback, texts)

    def _generate_embeddings_via_fallback(self, texts: List[str]) -> List[List[float]]:
        """使用 Chroma 默认 ONNX 模型生成嵌入。"""
        if not texts:
            return []

        if self._fallback_embedding_fn is None:
            try:
                from chromadb.utils.embedding_functions import DefaultEmbeddingFunction

                self._fallback_embedding_fn = DefaultEmbeddingFunction()
                logger.info("Initialized Chroma default embedding function as fallback")
            except ImportError as exc:
                logger.error("chromadb embedding functions unavailable: %s", exc)
                raise

        embeddings = self._fallback_embedding_fn(texts)
        if embeddings:
            self._update_embedding_dim(embeddings[0])
        return embeddings

    def _update_embedding_dim(self, vector: List[float]) -> None:
        """根据实际向量长度动态调整 embedding 维度。"""
        if vector is None:
            return
        try:
            new_dim = len(vector)
        except TypeError:
            return
        if new_dim == 0:
            return
        if new_dim != self.embedding_dim:
            logger.debug(
                "Adjusting embedding dimension from %s to %s for agent %s",
                self.embedding_dim,
                new_dim,
                self.agent_id,
            )
            self.embedding_dim = new_dim

    def _build_metadata(
        self,
        memory_type: str,
        timestamp: int,
        importance: float,
        metadata: Optional[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """
        构建存储到向量数据库的元数据。

        ChromaDB metadata 限制：只支持 str, int, float, bool, None 类型
        复杂类型（list, dict）会被自动序列化为 JSON 字符串
        """
        import json

        # 序列化用户提供的 metadata，确保符合 ChromaDB 类型限制
        sanitized_metadata = {}
        if metadata:
            for key, value in metadata.items():
                if value is None or isinstance(value, (str, int, float, bool)):
                    # 简单类型直接保留
                    sanitized_metadata[key] = value
                else:
                    # 复杂类型（list, dict, 等）序列化为 JSON 字符串
                    try:
                        sanitized_metadata[key] = json.dumps(value, ensure_ascii=False)
                        logger.debug(f"Serialized metadata field '{key}' from {type(value).__name__} to JSON string")
                    except (TypeError, ValueError) as e:
                        # 序列化失败时，转为字符串
                        sanitized_metadata[key] = str(value)
                        logger.warning(f"Failed to serialize metadata field '{key}', used str() instead: {e}")

        # 添加系统字段
        sanitized_metadata.update(
            {
                "memory_type": memory_type,
                "timestamp": timestamp,
                "base_importance": importance,
                "branch_id": self.branch_id,
                "agent_id": self.agent_id,
            }
        )
        return sanitized_metadata

    @staticmethod
    def _distance_to_similarity(distance: Optional[float]) -> float:
        """将 Chroma 返回的距离值转换为相似度分数（越大越相似）。"""
        if distance is None:
            return 0.0
        similarity = 1.0 - float(distance)
        return max(-1.0, min(1.0, similarity))

    async def add_episodic_memory(
        self,
        content: str,
        timestamp: int,
        importance: Optional[float] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> str:
        """
        添加情景记忆
        
        Args:
            content: 记忆内容
            timestamp: 时间步
            importance: 重要性评分，如果为None则自动评估
            metadata: 元数据
            
        Returns:
            记忆条目的ID
        """
        return await self._add_memory("episodic", content, timestamp, importance, metadata)
        
    async def add_semantic_memory(
        self,
        content: str,
        timestamp: int,
        importance: Optional[float] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> str:
        """
        添加语义记忆
        
        Args:
            content: 记忆内容
            timestamp: 时间步  
            importance: 重要性评分，如果为None则自动评估
            metadata: 元数据
            
        Returns:
            记忆条目的ID
        """
        return await self._add_memory("semantic", content, timestamp, importance, metadata)

    async def _add_memory(
        self,
        memory_type: str,
        content: str,
        timestamp: int,
        importance: Optional[float] = None,
        metadata: Optional[Dict[str, Any]] = None
    ) -> str:
        """内部方法：添加记忆"""
        # 生成记忆ID
        memory_id = f"mem_{uuid.uuid4().hex[:12]}"
        
        # 生成向量（失败时自动回退）
        embeddings = await self._generate_embeddings([content])
        if not embeddings:
            raise RuntimeError("Failed to generate embedding for memory content")
        embedding = embeddings[0]
        
        # 评估重要性
        if importance is None:
            importance = await self._evaluate_importance(content, memory_type)
            
        # 准备元数据
        record_metadata = self._build_metadata(
            memory_type=memory_type,
            timestamp=timestamp,
            importance=importance,
            metadata=metadata,
        )
        
        # 创建记忆条目
        entry = MemoryEntry(
            id=memory_id,
            type=memory_type,
            content=content,
            embedding=embedding,
            timestamp=timestamp,
            base_importance=importance,
            metadata=dict(record_metadata)
        )
        
        # 存储到 Chroma
        collection = self._get_collection()
        try:
            collection.add(
                ids=[memory_id],
                documents=[content],
                embeddings=[embedding],
                metadatas=[record_metadata],
            )
        except Exception as exc:
            logger.error("Failed to persist memory %s for agent %s: %s", memory_id, self.agent_id, exc)
            raise

        # 🔧 DEBUG: Memory system monitoring
        print(f"💾 [MEMORY] Agent {self.agent_id}: Added {memory_type} memory")
        print(f"   Memory ID: {memory_id}")
        print(f"   Content: {content[:60]}..." if len(content) > 60 else f"   Content: {content}")
        print(f"   Importance: {importance:.2f}")
        print(f"   Timestamp: {timestamp}")

        logger.debug(f"Added {memory_type} memory: {memory_id}")
        return memory_id

    async def retrieve(
        self,
        query: str,
        top_k: int = 10,
        current_step: Optional[int] = None
    ) -> List[str]:
        """
        记忆召回 - 核心检索功能
        
        Args:
            query: 查询文本
            top_k: 返回结果数量
            current_step: 当前时间步，用于计算当前相关性
            
        Returns:
            最相关的记忆内容列表
        """
        try:
            # 生成查询向量
            query_embeddings = await self._generate_embeddings([query])
            if not query_embeddings:
                return []
            query_embedding = query_embeddings[0]

            # 执行向量搜索
            collection = self._get_collection()
            search_results = collection.query(
                query_embeddings=[query_embedding],
                n_results=max(1, top_k * 2),
                include=["documents", "metadatas", "distances"],
            )

            ids = (search_results.get("ids") or [[]])[0]
            if not ids:
                return []

            documents = (search_results.get("documents") or [[]])[0]
            metadatas = (search_results.get("metadatas") or [[]])[0]
            distances = (search_results.get("distances") or [[]])[0]

            candidates = []
            for idx, content in enumerate(documents):
                metadata = metadatas[idx] if idx < len(metadatas) else {}
                distance = distances[idx] if idx < len(distances) else None
                similarity_score = self._distance_to_similarity(distance)
                base_importance = float(metadata.get("base_importance", 0.0))
                timestamp = int(metadata.get("timestamp", 0))

                if current_step is not None:
                    time_decay = math.exp(-self.decay_rate * max(0, current_step - timestamp))
                    current_relevance = base_importance * time_decay
                else:
                    current_relevance = base_importance

                final_score = similarity_score + current_relevance * 0.1
                candidates.append({"content": content, "score": final_score})

            candidates.sort(key=lambda x: x["score"], reverse=True)
            results = [item["content"] for item in candidates[:top_k]]

            # 🔧 DEBUG: Memory retrieval monitoring
            print(f"🧠 [MEMORY] Agent {self.agent_id}: Retrieved memories")
            print(f"   Query: {query[:50]}..." if len(query) > 50 else f"   Query: {query}")
            print(f"   Found: {len(results)} memories")
            for i, content in enumerate(results[:3], 1):
                content_preview = content[:40] + "..." if len(content) > 40 else content
                print(f"   {i}. {content_preview}")

            return results

        except Exception as e:
            logger.error(f"Memory retrieval failed: {e}")
            raise RuntimeError(f"Memory retrieval failed: {e}")
    
    async def _evaluate_importance(self, content: str, memory_type: str) -> float:
        """使用LLM评估记忆重要性"""
        if not self.llm_call:
            # 如果没有LLM调用函数，使用启发式规则
            return 3.0  # 默认moderate重要性

        # ⚠️ 临时调整：高并发实验中关闭记忆重要性评估的 LLM 调用，固定返回默认分值
        # try:
        #     prompt = f"""请评估以下{memory_type}记忆的重要性，使用0-5的评分标准，其中3表示中等重要性。
        #
        # 记忆内容: {content}
        #
        # 评估标准:
        # - 0-1: 非常不重要，日常琐事
        # - 2-3: 一般重要性，常规信息  
        # - 4-5: 非常重要，关键信息或深刻洞见
        #
        # 请只返回一个0-5之间的数字评分。"""
        #     response = await self.llm_call({
        #         "messages": [
        #             {"role": "system", "content": "你是一个记忆重要性评估专家。"},
        #             {"role": "user", "content": prompt}
        #         ]
        #     })
        #     content_text = response.get("content", "3.0")
        #     score = float(content_text.strip())
        #     return max(0.0, min(5.0, score))
        # except Exception as e:
        #     logger.error(f"Error evaluating importance: {e}")
        #     return 3.0

        return 3.0  # 默认重要性

    def export_memories(self) -> List[Dict[str, Any]]:
        """导出所有记忆数据"""
        collection = self._get_collection()
        try:
            records = collection.get(include=["documents", "metadatas", "embeddings"])
        except Exception as exc:
            logger.error("Failed to export memories for agent %s: %s", self.agent_id, exc)
            raise

        ids = records.get("ids")
        documents = records.get("documents")
        metadatas = records.get("metadatas")
        embeddings = records.get("embeddings")

        ids = ids if ids is not None else []
        documents = documents if documents is not None else []
        metadatas = metadatas if metadatas is not None else []
        embeddings = embeddings if embeddings is not None else []

        exported: List[Dict[str, Any]] = []
        for idx, memory_id in enumerate(ids):
            content = documents[idx] if idx < len(documents) else ""
            metadata = metadatas[idx] if idx < len(metadatas) else {}
            embedding = embeddings[idx] if idx < len(embeddings) else None

            if embedding is not None:
                self._update_embedding_dim(embedding)

            exported.append(
                {
                    "id": memory_id,
                    "type": metadata.get("memory_type", metadata.get("type", "")),
                    "content": content,
                    "embedding": embedding,
                    "timestamp": metadata.get("timestamp", 0),
                    "base_importance": metadata.get("base_importance", 0.0),
                    "metadata": metadata,
                }
            )

        return exported

    def import_memories(self, memories: List[Dict[str, Any]]):
        """导入记忆数据"""
        if not memories:
            return

        collection = self._get_collection()
        ids: List[str] = []
        documents: List[str] = []
        embeddings: List[Optional[List[float]]] = []
        metadatas: List[Dict[str, Any]] = []

        for memory in memories:
            memory_id = memory.get("id") or f"mem_{uuid.uuid4().hex[:12]}"
            content = memory.get("content", "")
            embedding = memory.get("embedding")
            timestamp = int(memory.get("timestamp", 0))
            base_importance = float(memory.get("base_importance", 0.0))
            memory_type = memory.get("type", "episodic")
            metadata = self._build_metadata(
                memory_type=memory_type,
                timestamp=timestamp,
                importance=base_importance,
                metadata=memory.get("metadata"),
            )

            ids.append(memory_id)
            documents.append(content)
            embeddings.append(embedding)
            metadatas.append(metadata)

            if embedding is not None:
                self._update_embedding_dim(embedding)

        has_all_embeddings = all(embed is not None for embed in embeddings)
        add_kwargs: Dict[str, Any] = {
            "ids": ids,
            "documents": documents,
            "metadatas": metadatas,
        }
        if has_all_embeddings:
            add_kwargs["embeddings"] = embeddings

        try:
            collection.add(**add_kwargs)
        except Exception as exc:
            logger.error("Failed to import memories for agent %s: %s", self.agent_id, exc)
            raise

    async def apply_event(self, event):
        """
        Apply a MemoryChangeEvent during event replay to restore memory state.

        This method handles memory-specific events during event sourcing replay,
        ensuring that the memory system can be accurately restored from event logs.

        Args:
            event: MemoryChangeEvent instance to apply

        Note:
            This method is called by World._apply_memory_change during event replay
        """
        try:
            from ..events import MemoryChangeEvent

            if not isinstance(event, MemoryChangeEvent):
                logger.warning(f"Memory.apply_event received non-memory event: {type(event)}")
                return

            operation = getattr(event, 'operation', 'unknown')
            memory_id = getattr(event, 'memory_id', None)
            memory_type = getattr(event, 'memory_type', '')
            content = getattr(event, 'content', None)

            logger.debug(f"Applying memory event for agent {self.agent_id}: {operation}")

            if operation == "add":
                # Restore a memory entry
                if not memory_id or not content:
                    logger.warning("Memory add event missing required fields (memory_id, content)")
                    return

                # Extract memory data from event
                memory_data = content if isinstance(content, dict) else {"content": str(content)}

                # Create memory entry for restoration
                if "embedding" not in memory_data:
                    logger.warning("Memory event missing embedding data, skipping...")
                    return

                memory_entry = MemoryEntry(
                    id=memory_id,
                    type=memory_type or "episodic",
                    content=memory_data.get("content", ""),
                    embedding=memory_data.get("embedding", []),
                    timestamp=memory_data.get("timestamp", 0),
                    base_importance=memory_data.get("base_importance", 3.0),
                    metadata=memory_data.get("metadata", {})
                )

                # Insert directly into Chroma（避免重新嵌入）
                try:
                    collection = self._get_collection()
                    record_metadata = self._build_metadata(
                        memory_type=memory_entry.type,
                        timestamp=memory_entry.timestamp,
                        importance=memory_entry.base_importance,
                        metadata=memory_entry.metadata,
                    )

                    if memory_entry.embedding:
                        self._update_embedding_dim(memory_entry.embedding)

                    collection.add(
                        ids=[memory_entry.id],
                        documents=[memory_entry.content],
                        embeddings=[memory_entry.embedding],
                        metadatas=[record_metadata],
                    )

                    logger.debug(f"Restored memory entry {memory_id} for agent {self.agent_id}")

                except Exception as e:
                    logger.error(f"Failed to restore memory entry {memory_id}: {e}")

            elif operation == "delete":
                # Remove a memory entry
                if not memory_id:
                    logger.warning("Memory delete event missing memory_id")
                    return

                try:
                    collection = self._get_collection()
                    collection.delete(ids=[memory_id])

                    logger.debug(f"Deleted memory entry {memory_id} during replay for agent {self.agent_id}")

                except Exception as e:
                    logger.error(f"Failed to delete memory entry {memory_id} during replay: {e}")

            elif operation == "update":
                # Update a memory entry (if supported)
                logger.debug(f"Memory update operation not fully implemented yet for agent {self.agent_id}")

            else:
                logger.warning(f"Unknown memory operation during replay: {operation}")

        except Exception as e:
            logger.error(f"Error applying memory event for agent {self.agent_id}: {e}")
            # Don't raise to avoid breaking the entire replay process
