"""
SimEngine V2: Resource Managers - LLM和Embedding的统一管理器

按照resource_management_design.md设计文档实现的资源管理器，
解决硬编码依赖和全局状态滥用问题。

主要组件：
- LLMManager: 统一管理多个LLM端点，支持负载均衡和并发控制
- EmbeddingManager: 统一管理多个Embedding端点
"""

import asyncio
import logging
import time
import uuid
import traceback
from typing import Dict, List, Any, Optional, Callable, Union
from dataclasses import dataclass
import random
import os
import json

from pydantic import BaseModel, Field
from tenacity import (
    AsyncRetrying,
    RetryError,
    retry_if_exception_type,
    stop_after_attempt,
    wait_random_exponential,
)

from .logging import ExperimentLogContext, LogField, ResourceEvent, summarize_text

logger = logging.getLogger(__name__)


@dataclass
class EndpointConfig:
    """端点配置数据结构"""
    id: str
    api_key: str
    base_url: str
    model: str
    concurrency: int
    weight: float = 1.0  # 负载均衡权重
    timeout: float = 30.0  # 请求超时时间
    provider_type: str = "openai"  # 提供商类型: openai, azure, other
    api_version: Optional[str] = None  # Azure API版本
    deployment_name: Optional[str] = None  # Azure部署名称


class LLMLogExtras(BaseModel):
    request_id: str
    endpoint_id: str
    model: str
    agent_id: Optional[str] = None
    messages_count: Optional[int] = None
    node_id: Optional[str] = None
    retry_count: int = 0
    cache_hit: bool = False
    duration_sec: Optional[float] = None
    prompt_tokens: Optional[int] = None
    completion_tokens: Optional[int] = None
    total_tokens: Optional[int] = None
    cost_usd: Optional[float] = None
    error: Optional[str] = None
    error_type: Optional[str] = None
    error_traceback: Optional[str] = None  # 追加：详细错误调用栈，便于问题定位


class EmbeddingLogExtras(BaseModel):
    request_id: str
    endpoint_id: str
    model: str
    texts_count: int
    dimensions: int
    input_characters: int
    duration_sec: Optional[float] = None
    vectors_returned: Optional[int] = None
    retry_count: int = 0
    cache_hit: bool = False
    cost_usd: Optional[float] = None
    error: Optional[str] = None
    error_type: Optional[str] = None
    error_traceback: Optional[str] = None  # 追加：详细错误调用栈，便于问题定位


class LLMManager:
    """
    LLM管理器 - 统一管理所有大语言模型API调用

    设计特性：
    - 支持多个端点配置，每个端点独立的并发控制
    - 轮询等策略的负载均衡
    - 统一的OpenAI兼容接口
    - 总并发能力反馈给Schedule
    """

    def __init__(self, endpoints: List[Dict[str, Any]], *, log_context: Optional[ExperimentLogContext] = None):
        """
        初始化LLM管理器

        Args:
            endpoints: 端点配置列表，每个配置包含：
                - id: 端点标识
                - api_key: API密钥
                - base_url: API地址
                - model: 模型名称
                - concurrency: 并发限制
                - weight: 负载均衡权重（可选，默认1.0）
                - timeout: 请求超时（可选，默认30秒）
        """
        self.endpoints = []
        self.clients = {}
        self.semaphores = {}
        self.endpoint_stats = {}
        self._log_context: Optional[ExperimentLogContext] = log_context
        self._retry_hooks: List[Callable[[str, Dict[str, Any]], None]] = []
        # 内部不强制设置请求超时（允许长时间生成），仅保留重试次数与退避策略
        self._llm_timeout_schedule = [15.0, 30.0, 60.0]  # 仅用于兼容旧逻辑的占位，不再驱动timeout
        self._max_retries = 3

        # 全局并发整形：为所有端点统一限制总并发，避免瞬时连接洪峰
        self._global_semaphore = asyncio.Semaphore(200)

        # 共享 HTTPX 连接池：限制最大连接数并启用 keep-alive/HTTP2
        self._http_client = None
        try:
            import httpx

            limits = httpx.Limits(
                max_connections=200,
                max_keepalive_connections=200,
                keepalive_expiry=30.0,
            )
            # 不设置整体超时，由调用方 payload 决定是否传入 timeout
            self._http_client = httpx.AsyncClient(
                limits=limits,
                timeout=None,
                http2=True,
                follow_redirects=True,
            )
            logger.info(
                "LLMManager: initialized shared HTTPX client (max_conn=200, keepalive=200, http2=True)"
            )
        except Exception as e:
            logger.warning("LLMManager: failed to init shared HTTPX client, fallback to SDK defaults: %s", e)
            self._http_client = None

        # 初始化端点
        for endpoint_config in endpoints:
            self._add_endpoint(endpoint_config)

        self.current_endpoint_index = 0  # 轮询负载均衡索引

        logger.info(f"LLMManager initialized with {len(self.endpoints)} endpoints")

    def set_log_context(self, log_context: Optional[ExperimentLogContext]) -> None:
        """注入或更新日志上下文。"""
        self._log_context = log_context

    def _add_endpoint(self, config: Dict[str, Any]):
        """添加单个端点配置"""
        endpoint = EndpointConfig(
            id=config["id"],
            api_key=config["api_key"],
            base_url=config["base_url"],
            model=config["model"],
            concurrency=config["concurrency"],
            weight=config.get("weight", 1.0),
            timeout=config.get("timeout", 30.0),
            provider_type=config.get("provider_type", "openai"),
            api_version=config.get("api_version"),
            deployment_name=config.get("deployment_name"),
        )

        # 创建异步客户端（注入共享 HTTP 客户端以复用连接池）
        try:
            import openai

            # 根据提供商类型创建不同的客户端
            if endpoint.provider_type == "azure":
                # Azure OpenAI客户端
                client = openai.AsyncAzureOpenAI(
                    api_key=endpoint.api_key,
                    azure_endpoint=endpoint.base_url,
                    api_version=endpoint.api_version or "2024-02-15-preview",
                    timeout=endpoint.timeout,
                    http_client=self._http_client,
                )
                logger.debug(f"Created Azure OpenAI client for endpoint: {endpoint.id}")
            else:
                # 标准OpenAI兼容客户端
                client = openai.AsyncOpenAI(
                    api_key=endpoint.api_key,
                    base_url=endpoint.base_url,
                    timeout=endpoint.timeout,
                    http_client=self._http_client,
                )
                logger.debug(f"Created OpenAI client for endpoint: {endpoint.id}")

            # 创建并发信号量
            semaphore = asyncio.Semaphore(endpoint.concurrency)

            self.endpoints.append(endpoint)
            self.clients[endpoint.id] = client
            self.semaphores[endpoint.id] = semaphore
            self.endpoint_stats[endpoint.id] = {
                "requests": 0,
                "successes": 0,
                "errors": 0,
                "total_time": 0.0,
                "avg_time": 0.0
            }

            logger.debug(f"Added LLM endpoint: {endpoint.id} (concurrency: {endpoint.concurrency}, provider: {endpoint.provider_type})")

        except ImportError:
            raise ImportError("Please install openai: pip install openai")
        except Exception as e:
            logger.error(f"Failed to create client for endpoint {config['id']}: {e}")
            raise

    async def request(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """
        统一的LLM请求接口

        Args:
            payload: OpenAI兼容的请求参数，包含messages, tools等

        Returns:
            OpenAI兼容的响应格式
        """
        # 选择端点
        endpoint = self._select_endpoint()
        if not endpoint:
            raise RuntimeError("No available LLM endpoints")

        return await self._execute_request(endpoint, payload)

    def _select_endpoint(self) -> Optional[EndpointConfig]:
        """使用轮询策略选择端点"""
        if not self.endpoints:
            return None

        # 简单轮询策略
        endpoint = self.endpoints[self.current_endpoint_index]
        self.current_endpoint_index = (self.current_endpoint_index + 1) % len(self.endpoints)

        return endpoint

    async def _execute_request(self, endpoint: EndpointConfig, payload: Dict[str, Any]) -> Dict[str, Any]:
        """在指定端点上执行请求"""
        start_time = time.time()
        request_id = f"llm_{uuid.uuid4().hex[:8]}"
        # 生成调试落盘ID与目录（始终开启，便于排查参数与结果）
        dump_dir = os.path.join("data", "llm_request_dumps")
        try:
            os.makedirs(dump_dir, exist_ok=True)
        except Exception:
            # 目录不可用不影响主流程
            pass
        dump_id = f"{int(time.time()*1000)}-{uuid.uuid4().hex[:8]}"

        async def _dump_json(part: str, obj: Any) -> None:
            """将对象以JSON写入 <dump_id>-<part>.json，尽量避免阻塞事件循环。"""
            path = os.path.join(dump_dir, f"{dump_id}-{part}.json")
            try:
                def _write():
                    with open(path, "w", encoding="utf-8") as f:
                        json.dump(obj, f, ensure_ascii=False, indent=2, default=str)

                await asyncio.to_thread(_write)
            except Exception:
                # 写入失败不影响主流程
                logger.warning("LLMManager dump failed: %s", path)
        agent_id: Optional[str] = None
        messages_count: Optional[int] = None
        cache_hit = False
        if isinstance(payload, dict):
            metadata = payload.get("metadata")
            if isinstance(metadata, dict):
                agent_id = metadata.get("agent_id") or agent_id
                cache_hit = bool(metadata.get("cache_hit", cache_hit))
            agent_id = agent_id or payload.get("agent_id")
            maybe_messages = payload.get("messages")
            if isinstance(maybe_messages, list):
                messages_count = len(maybe_messages)

        if self._log_context:
            start_payload: Dict[str, Any] = {
                LogField.REQUEST_ID.value: request_id,
                LogField.ENDPOINT_ID.value: endpoint.id,
                LogField.MODEL.value: endpoint.model,
            }
            if agent_id:
                start_payload[LogField.AGENT_ID.value] = agent_id
            if messages_count is not None:
                start_payload[LogField.MESSAGES_COUNT.value] = messages_count
            if cache_hit:
                start_payload[LogField.CACHE_HIT.value] = cache_hit
            self._log_context.log_resource(
                "llm",
                "INFO",
                ResourceEvent.LLM_REQUEST_STARTED.value,
                **start_payload,
            )

        # 获取并发许可
        extras = LLMLogExtras(
            request_id=request_id,
            endpoint_id=endpoint.id,
            model=endpoint.model,
            agent_id=agent_id,
            messages_count=messages_count,
            cache_hit=cache_hit,
        )

        # 全局并发整形 + 端点级并发限制（修正：确保重试与请求全过程在信号量保护内）
        async with self._global_semaphore:
            async with self.semaphores[endpoint.id]:
                # 抖动：降低瞬时突发（5ms~50ms）
                try:
                    await asyncio.sleep(random.uniform(0.005, 0.05))
                except Exception:
                    pass

                stats_entry = self.endpoint_stats[endpoint.id]

                retrying = AsyncRetrying(
                    stop=stop_after_attempt(self._max_retries),
                    retry=retry_if_exception_type(Exception),
                    wait=wait_random_exponential(multiplier=0.1, max=1.5),
                    reraise=True,
                )

                try:
                    async for attempt in retrying:
                        attempt_number = attempt.retry_state.attempt_number
                        try:
                            extras.error = None
                            extras.error_type = None
                            extras.error_traceback = None
                            extras.retry_count = attempt_number - 1

                            stats_entry["requests"] += 1

                            client = self.clients[endpoint.id]
                            request_params = payload.copy()

                            # 在首次尝试时落盘 endpoint + 原始 payload，便于手动排查
                            if attempt_number == 1:
                                await _dump_json(
                                    "endpoint_payload",
                                    {
                                        "endpoint": {
                                            "id": endpoint.id,
                                            "provider_type": endpoint.provider_type,
                                            "base_url": endpoint.base_url,
                                            "model": endpoint.model,
                                            "deployment_name": endpoint.deployment_name,
                                            "api_version": endpoint.api_version,
                                            "timeout": endpoint.timeout,
                                            "concurrency": endpoint.concurrency,
                                            "api_key": endpoint.api_key,
                                        },
                                        "payload": request_params,
                                        "request_id": request_id,
                                        "dump_id": dump_id,
                                    },
                                )

                            # Azure使用deployment_name，其他使用model
                            if endpoint.provider_type == "azure" and endpoint.deployment_name:
                                request_params["model"] = endpoint.deployment_name
                            else:
                                request_params["model"] = endpoint.model

                            # 在发送前落盘真正的请求参数（包含最终使用的model/deployment_name）
                            await _dump_json(
                                "request_params",
                                {
                                    "request_params": request_params,
                                    "request_id": request_id,
                                    "dump_id": dump_id,
                                },
                            )

                            response = await client.chat.completions.create(**request_params)
                            result = self._convert_response(response)

                            # 成功后落盘结果
                            await _dump_json(
                                "result",
                                {
                                    "result": result,
                                    "request_id": request_id,
                                    "dump_id": dump_id,
                                },
                            )

                            execution_time = time.time() - start_time
                            extras.duration_sec = execution_time

                            usage = getattr(response, "usage", None)

                            def _extract_usage_value(value: Any, key: str) -> Optional[int]:
                                if value is None:
                                    return None
                                if isinstance(value, dict):
                                    maybe = value.get(key)
                                    return int(maybe) if isinstance(maybe, (int, float)) else maybe
                                maybe_attr = getattr(value, key, None)
                                return int(maybe_attr) if isinstance(maybe_attr, (int, float)) else maybe_attr

                            extras.prompt_tokens = _extract_usage_value(usage, "prompt_tokens")
                            extras.completion_tokens = _extract_usage_value(usage, "completion_tokens")
                            extras.total_tokens = _extract_usage_value(usage, "total_tokens")

                            if self._log_context:
                                self._log_context.log_resource(
                                    "llm",
                                    "INFO",
                                    ResourceEvent.LLM_REQUEST_COMPLETED.value,
                                    **extras.model_dump(exclude_none=True),
                                )

                            stats_entry["successes"] += 1
                            stats_entry["total_time"] += execution_time
                            stats_entry["avg_time"] = stats_entry["total_time"] / stats_entry["requests"]

                            logger.debug(
                                "LLM request completed on %s in %.3fs",
                                endpoint.id,
                                execution_time,
                            )
                            return result

                        except Exception as exc:
                            # 记录详细错误与调用栈，便于诊断
                            extras.error_type = type(exc).__name__
                            extras.error = str(exc)
                            extras.error_traceback = traceback.format_exc()
                            extras.duration_sec = time.time() - start_time
                            # 失败时落盘错误
                            await _dump_json(
                                "error",
                                {
                                    "error_message": str(exc),
                                    "error_type": type(exc).__name__,
                                    "traceback": extras.error_traceback,
                                    "request_id": request_id,
                                    "dump_id": dump_id,
                                },
                            )
                            stats_entry["errors"] += 1

                            level = (
                                "WARNING"
                                if attempt.retry_state.attempt_number < self._max_retries
                                else "ERROR"
                            )
                            if self._log_context:
                                self._log_context.log_resource(
                                    "llm",
                                    level,
                                    ResourceEvent.LLM_REQUEST_FAILED.value,
                                    **extras.model_dump(exclude_none=True),
                                )

                            if level == "WARNING":
                                logger.warning(
                                    "LLM request retry %s/%s failed on endpoint %s: %s",
                                    attempt.retry_state.attempt_number,
                                    self._max_retries,
                                    endpoint.id,
                                    exc,
                                    exc_info=exc,
                                )
                            else:
                                logger.error(
                                    "LLM request failed on endpoint %s after %s attempts: %s",
                                    endpoint.id,
                                    self._max_retries,
                                    exc,
                                    exc_info=exc,
                                )
                            raise
                except RetryError as retry_error:
                    final_exc = retry_error.last_attempt.exception()
                    if final_exc is None:
                        final_exc = RuntimeError("LLM request failed without exception detail")
                    # 在最终抛出前记录完整堆栈（提升可观测性）
                    logger.error(
                        "LLM request exhausted retries on endpoint %s: %s",
                        endpoint.id,
                        final_exc,
                        exc_info=final_exc,
                    )
                    raise final_exc

    def _convert_response(self, response) -> Dict[str, Any]:
        """将OpenAI响应转换为标准格式"""
        try:
            choice = response.choices[0]
            message = choice.message

            result = {
                "role": message.role,
                "content": message.content or "",
            }

            # 处理reasoning_content（推理模型）
            if hasattr(message, 'reasoning_content') and message.reasoning_content:
                result["reasoning_content"] = message.reasoning_content

            # 处理tool_calls
            if hasattr(message, 'tool_calls') and message.tool_calls:
                result["tool_calls"] = []
                for tool_call in message.tool_calls:
                    result["tool_calls"].append({
                        "id": tool_call.id,
                        "type": tool_call.type,
                        "function": {
                            "name": tool_call.function.name,
                            "arguments": tool_call.function.arguments
                        }
                    })

            return result

        except Exception as e:
            logger.error(f"Failed to convert LLM response: {e}")
            raise

    def get_total_concurrency(self) -> int:
        """获取所有端点的总并发能力"""
        return sum(endpoint.concurrency for endpoint in self.endpoints)

    def get_stats(self) -> Dict[str, Any]:
        """获取管理器统计信息"""
        return {
            "total_endpoints": len(self.endpoints),
            "total_concurrency": self.get_total_concurrency(),
            "endpoints": self.endpoint_stats.copy()
        }

    def get_available_endpoints(self) -> List[str]:
        """获取可用端点列表"""
        return [endpoint.id for endpoint in self.endpoints]

    async def close(self) -> None:
        """关闭管理器内部资源（共享HTTP客户端与SDK客户端）。"""
        # 关闭 OpenAI/兼容 客户端
        for client in list(self.clients.values()):
            if client is None:
                continue
            try:
                closer = getattr(client, "close", None)
                if callable(closer):
                    res = closer()
                    if asyncio.iscoroutine(res):
                        await res
            except Exception:
                pass
        # 关闭共享 HTTP 客户端
        http_client = getattr(self, "_http_client", None)
        if http_client is not None:
            try:
                await http_client.aclose()
            except Exception:
                pass


class EmbeddingManager:
    """
    Embedding管理器 - 统一管理所有文本向量化API调用

    与LLMManager设计完全相同，但专门处理embedding请求
    """

    def __init__(self, endpoints: List[Dict[str, Any]], *, log_context: Optional[ExperimentLogContext] = None):
        """
        初始化Embedding管理器

        Args:
            endpoints: 端点配置列表，格式与LLMManager相同
        """
        self.endpoints = []
        self.clients = {}
        self.semaphores = {}
        self.endpoint_stats = {}
        self._log_context: Optional[ExperimentLogContext] = log_context
        self._retry_hooks: List[Callable[[str, Dict[str, Any]], None]] = []
        self._embedding_timeout_schedule = [15.0, 30.0, 60.0]  # 秒：Embedding 请求同步超时阶梯

        # 初始化端点
        for endpoint_config in endpoints:
            self._add_endpoint(endpoint_config)

        self.current_endpoint_index = 0

        logger.info(f"EmbeddingManager initialized with {len(self.endpoints)} endpoints")

    def set_log_context(self, log_context: Optional[ExperimentLogContext]) -> None:
        """注入或更新日志上下文。"""
        self._log_context = log_context

    def _add_endpoint(self, config: Dict[str, Any]):
        """添加单个端点配置"""
        endpoint = EndpointConfig(
            id=config["id"],
            api_key=config["api_key"],
            base_url=config["base_url"],
            model=config["model"],
            concurrency=config["concurrency"],
            weight=config.get("weight", 1.0),
            timeout=config.get("timeout", 30.0)
        )

        # 创建异步客户端
        try:
            import openai
            client = openai.AsyncOpenAI(
                api_key=endpoint.api_key,
                base_url=endpoint.base_url,
                timeout=endpoint.timeout
            )

            # 创建并发信号量
            semaphore = asyncio.Semaphore(endpoint.concurrency)

            self.endpoints.append(endpoint)
            self.clients[endpoint.id] = client
            self.semaphores[endpoint.id] = semaphore
            self.endpoint_stats[endpoint.id] = {
                "requests": 0,
                "successes": 0,
                "errors": 0,
                "total_time": 0.0,
                "avg_time": 0.0
            }

            logger.debug(f"Added Embedding endpoint: {endpoint.id} (concurrency: {endpoint.concurrency})")

        except ImportError:
            raise ImportError("Please install openai: pip install openai")
        except Exception as e:
            logger.error(f"Failed to create client for endpoint {config['id']}: {e}")
            raise

    async def request(self, texts: List[str], dimensions: int = 512) -> Dict[str, Any]:
        """
        统一的Embedding请求接口

        Args:
            texts: 待向量化的文本列表
            dimensions: 向量维度

        Returns:
            {"result": List[List[float]], "model": str, "dimensions": int}
        """
        # 选择端点
        endpoint = self._select_endpoint()
        if not endpoint:
            raise RuntimeError("No available Embedding endpoints")

        return await self._execute_request(endpoint, texts, dimensions)

    def _select_endpoint(self) -> Optional[EndpointConfig]:
        """使用轮询策略选择端点"""
        if not self.endpoints:
            return None

        endpoint = self.endpoints[self.current_endpoint_index]
        self.current_endpoint_index = (self.current_endpoint_index + 1) % len(self.endpoints)

        return endpoint

    async def _execute_request(self, endpoint: EndpointConfig, texts: List[str], dimensions: int) -> Dict[str, Any]:
        """在指定端点上执行embedding请求"""
        start_time = time.time()
        request_id = f"emb_{uuid.uuid4().hex[:8]}"
        texts_count = len(texts)
        total_characters = sum(len(text) for text in texts)
        if self._log_context:
            start_payload = {
                LogField.REQUEST_ID.value: request_id,
                LogField.ENDPOINT_ID.value: endpoint.id,
                LogField.MODEL.value: endpoint.model,
                LogField.TEXTS_COUNT.value: texts_count,
                LogField.DIMENSIONS.value: dimensions,
                LogField.INPUT_CHARACTERS.value: total_characters,
            }
            self._log_context.log_resource(
                "embedding",
                "INFO",
                ResourceEvent.EMBEDDING_REQUEST_STARTED.value,
                **start_payload,
            )

        # 获取并发许可
        extras = EmbeddingLogExtras(
            request_id=request_id,
            endpoint_id=endpoint.id,
            model=endpoint.model,
            texts_count=texts_count,
            dimensions=dimensions,
            input_characters=total_characters,
        )

        async with self.semaphores[endpoint.id]:
            stats_entry = self.endpoint_stats[endpoint.id]
            timeout_schedule = self._embedding_timeout_schedule or [120.0]

            retrying = AsyncRetrying(
                stop=stop_after_attempt(len(timeout_schedule)),
                retry=retry_if_exception_type(Exception),
                reraise=True,
            )

            try:
                async for attempt in retrying:
                    attempt_number = attempt.retry_state.attempt_number
                    request_deadline = timeout_schedule[min(attempt_number - 1, len(timeout_schedule) - 1)]
                    try:
                        extras.error = None
                        extras.error_type = None
                        extras.retry_count = attempt_number - 1

                        stats_entry["requests"] += 1

                        client = self.clients[endpoint.id]
                        embeddings = []

                        batch_size = 50
                        for i in range(0, len(texts), batch_size):
                            batch_texts = texts[i:i + batch_size]

                            response = await client.embeddings.create(
                                model=endpoint.model,
                                input=batch_texts,
                                dimensions=dimensions,
                                timeout=request_deadline,
                            )

                            for embedding_obj in response.data:
                                embeddings.append(embedding_obj.embedding)

                        execution_time = time.time() - start_time
                        extras.duration_sec = execution_time
                        extras.vectors_returned = len(embeddings)

                        result = {
                            "result": embeddings,
                            "model": endpoint.model,
                            "dimensions": dimensions
                        }

                        if self._log_context:
                            self._log_context.log_resource(
                                "embedding",
                                "INFO",
                                ResourceEvent.EMBEDDING_REQUEST_COMPLETED.value,
                                **extras.model_dump(exclude_none=True),
                            )

                        stats_entry["successes"] += 1
                        stats_entry["total_time"] += execution_time
                        stats_entry["avg_time"] = stats_entry["total_time"] / stats_entry["requests"]

                        logger.debug(
                            "Embedding request completed on %s in %.3fs (timeout %.0fs)",
                            endpoint.id,
                            execution_time,
                            request_deadline,
                        )
                        return result

                    except Exception as exc:
                        extras.error = str(exc)
                        extras.error_type = type(exc).__name__
                        extras.duration_sec = time.time() - start_time
                        stats_entry["errors"] += 1

                        level = (
                            "WARNING"
                            if attempt.retry_state.attempt_number < len(timeout_schedule)
                            else "ERROR"
                        )
                        if self._log_context:
                            self._log_context.log_resource(
                                "embedding",
                                level,
                                ResourceEvent.EMBEDDING_REQUEST_FAILED.value,
                                **extras.model_dump(exclude_none=True),
                            )

                        if level == "WARNING":
                            logger.warning(
                                "Embedding request retry %s/%s failed on endpoint %s: %s",
                                attempt.retry_state.attempt_number,
                                len(timeout_schedule),
                                endpoint.id,
                                exc,
                            )
                        else:
                            logger.error(
                                "Embedding request failed on endpoint %s after %s attempts: %s",
                                endpoint.id,
                                len(timeout_schedule),
                                exc,
                            )
                        raise
            except RetryError as retry_error:
                final_exc = retry_error.last_attempt.exception()
                if final_exc is None:
                    final_exc = RuntimeError("Embedding request failed without exception detail")
                raise final_exc

    def get_total_concurrency(self) -> int:
        """获取所有端点的总并发能力"""
        return sum(endpoint.concurrency for endpoint in self.endpoints)

    def get_stats(self) -> Dict[str, Any]:
        """获取管理器统计信息"""
        return {
            "total_endpoints": len(self.endpoints),
            "total_concurrency": self.get_total_concurrency(),
            "endpoints": self.endpoint_stats.copy()
        }

    def get_available_endpoints(self) -> List[str]:
        """获取可用端点列表"""
        return [endpoint.id for endpoint in self.endpoints]