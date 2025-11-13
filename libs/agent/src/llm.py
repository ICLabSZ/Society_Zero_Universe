from openai import AsyncClient
from typing import List, Dict, Any, AsyncGenerator
import json
import time


# DEFAULT_BASE_URL = "http://172.31.198.66:30000/v1"
# DEFAULT_BASE_URL = "http://100.73.125.61:30000/v1"
# DEFAULT_MODEL = "qwen3-32b"


# DEFAULT_API_KEY = "sk-y3B08w7KXgTfPWBPelFQBLokWEvrluqMGMYbNibFvqnxO7uR"
# DEFAULT_BASE_URL = "https://api.moonshot.cn/v1"
# DEFAULT_MODEL = "kimi-k2-turbo-preview"


# DEFAULT_BASE_URL = "https://open.bigmodel.cn/api/paas/v4/"
# DEFAULT_MODEL = "glm-4.5-air"
# DEFAULT_API_KEY = "2dcd795f45ac478e9dac21a7d316aa1c.Fparw9E1lpOWMtEY"


DEFAULT_BASE_URL = "https://api.siliconflow.cn/v1/"
DEFAULT_API_KEY = "sk-vhzerlbzweeltitrunokhxxphckzfeyfzmzvbrjhoexzflcr"
DEFAULT_MODEL = "Qwen/Qwen3-30B-A3B-Instruct-2507"
# DEFAULT_MODEL = "Qwen/Qwen3-32B"


# DEFAULT_API_KEY = "sk-y3B08w7KXgTfPWBPelFQBLokWEvrluqMGMYbNibFvqnxO7uR"

# DEFAULT_BASE_URL = "http://172.31.198.110:30000/v1"
# DEFAULT_MODEL = "qwen3-30b"


# DEFAULT_API_KEY = "sk-a2b98530789449189f26394f0fb666bc"
# DEFAULT_BASE_URL="https://dashscope.aliyuncs.co/m/compatible-mode/v1"
# DEFAULT_MODEL = "qwen3-30b-a3b-instruct-2507"


class LLMClient:
    """A client to interact with the LLM."""

    def __init__(
        self,
        base_url: str = DEFAULT_BASE_URL,
        api_key: str = DEFAULT_API_KEY,
        model_name: str = DEFAULT_MODEL,
        enable_logging: bool = True,
        provider_type: str = "openai",
        api_version: str = None,
        deployment_name: str = None,
    ):
        self.base_url = base_url
        self.api_key = api_key
        self.model_name = model_name
        self.enable_logging = enable_logging
        self.provider_type = provider_type
        self.api_version = api_version
        self.deployment_name = deployment_name

        # 根据提供商类型创建不同的客户端
        if provider_type == "azure":
            from openai import AsyncAzureOpenAI
            self.client = AsyncAzureOpenAI(
                api_key=self.api_key,
                azure_endpoint=self.base_url,
                api_version=self.api_version or "2024-02-15-preview",
            )
        else:
            self.client = AsyncClient(
                base_url=self.base_url,
                api_key=self.api_key,
            )

        self.log_file = "llm_chat.jsonl"

        # 用于处理中断情况的状态记录
        self._pending_log_entry = None

    def _save_pending_log(self):
        """保存待处理的日志条目（如果存在）"""
        if self._pending_log_entry and self.enable_logging:
            try:
                with open(self.log_file, "a", encoding="utf-8") as f:
                    f.write(
                        json.dumps(self._pending_log_entry, ensure_ascii=False) + "\n"
                    )
            except Exception as e:
                # 日志保存失败不应该影响主流程
                print(f"Warning: Failed to save pending log: {e}")
            finally:
                # 无论保存成功与否，都清空pending状态
                self._pending_log_entry = None

    def _create_log_entry(
        self,
        request_id: str,
        messages: List[Dict[str, Any]],
        temperature: float,
        response: str,
        is_stream: bool = True,
    ) -> Dict[str, Any]:
        """创建日志条目"""
        return {
            "timestamp": time.time(),
            "request_id": request_id,
            "model": self.model_name,
            "base_url": self.base_url,
            "api_key": self.api_key,
            "temperature": temperature,
            "is_stream": is_stream,
            "messages": messages,
            "response": response,
        }

    async def chat(
        self, messages: List[Dict[str, Any]], temperature: float = 0.0
    ) -> str:
        """Send messages to LLM and get complete response at once."""
        # 保存上次可能中断的日志
        self._save_pending_log()

        request_id = f"req_{int(time.time() * 1000)}"

        # 执行非流式请求

        # Azure使用deployment_name，其他使用model_name
        model_param = self.deployment_name if self.provider_type == "azure" and self.deployment_name else self.model_name

        response = await self.client.chat.completions.create(
            model=model_param,
            messages=messages,  # type: ignore
            stream=False,
            temperature=temperature,
        )  # type: ignore

        # 提取完整响应
        full_response = ""
        if response.choices and response.choices[0].message:
            full_response = response.choices[0].message.content or ""

        # 记录对话日志
        if self.enable_logging:
            log_entry = self._create_log_entry(
                request_id, messages, temperature, full_response, is_stream=False
            )
            with open(self.log_file, "a", encoding="utf-8") as f:
                f.write(json.dumps(log_entry, ensure_ascii=False) + "\n")

        return full_response

    async def stream_chat(
        self, messages: List[Dict[str, Any]], temperature: float = 0.0
    ) -> AsyncGenerator[str, None]:
        """Streams a chat response from the LLM."""
        # print(f"🔍 [LLM_DEBUG] stream_chat called with {len(messages)} messages")
        # print(f"🔍 [LLM_DEBUG] LLM base_url: {self.base_url}")
        # print(f"🔍 [LLM_DEBUG] LLM model: {self.model_name}")

        # 保存上次可能中断的日志
        self._save_pending_log()

        request_id = f"req_{int(time.time() * 1000)}"
        # print(f"🔍 [LLM_DEBUG] Starting request {request_id}")

        # print(messages)
        # 执行流式请求
        # print(f"🔍 [LLM_DEBUG] Creating OpenAI completion request")

        # Azure使用deployment_name，其他使用model_name
        model_param = self.deployment_name if self.provider_type == "azure" and self.deployment_name else self.model_name

        try:
            response = await self.client.chat.completions.create(
                model=model_param,
                messages=messages,  # type: ignore
                stream=True,
                temperature=temperature,
            )  # type: ignore
            # print(f"🔍 [LLM_DEBUG] OpenAI completion request created successfully")
        except Exception as e:
            # print(f"🔍 [LLM_DEBUG] ERROR creating OpenAI completion request: {e}")
            print(f"🔍 [LLM_DEBUG] ERROR type: {type(e)}")
            raise


        # 收集完整响应用于日志记录
        full_response = ""

        # 创建pending log entry，即使中断也能保存
        if self.enable_logging:
            self._pending_log_entry = self._create_log_entry(
                request_id, messages, temperature, "", is_stream=True
            )

        # print(f"🔍 [LLM_DEBUG] Starting to process stream response")
        chunk_count = 0
        try:
            async with response as stream:
                # print(f"🔍 [LLM_DEBUG] Entered stream context")
                async for chunk in stream:
                    chunk_count += 1
                    # if chunk_count <= 3:  # Only log first 3 chunks to avoid spam
                        # print(f"🔍 [LLM_DEBUG] Processing chunk {chunk_count}")

                    if (
                        chunk.choices
                        and chunk.choices[0].delta
                        and chunk.choices[0].delta.content
                    ):
                        chunk_content = chunk.choices[0].delta.content
                        full_response += chunk_content

                        # 实时更新pending log entry的响应内容
                        if self._pending_log_entry:
                            self._pending_log_entry["response"] = full_response

                        # if chunk_count <= 3:
                            # print(f"🔍 [LLM_DEBUG] Yielding chunk {chunk_count}: '{chunk_content[:20]}...'")
                        yield chunk_content
        except Exception as e:
            print(f"🔍 [LLM_DEBUG] ERROR in stream processing: {e}")
            # print(f"🔍 [LLM_DEBUG] ERROR type: {type(e)}")
            # print(f"🔍 [LLM_DEBUG] Processed {chunk_count} chunks before error")
            raise

        # 流式输出正常结束，立即保存并清空pending状态
        if self._pending_log_entry:
            self._pending_log_entry["response"] = full_response
            with open(self.log_file, "a", encoding="utf-8") as f:
                f.write(json.dumps(self._pending_log_entry, ensure_ascii=False) + "\n")
            self._pending_log_entry = None

    def set_logging(self, enabled: bool) -> None:
        """启用或禁用日志记录"""
        self.enable_logging = enabled

    async def smart_chat(
        self,
        messages: List[Dict[str, Any]],
        temperature: float = 0.0,
        prefer_stream: bool = True,
    ) -> str:
        """智能选择最优的调用方式

        Args:
            messages: 消息列表
            temperature: 温度参数
            prefer_stream: 是否优先使用流式调用（默认True，因为通常更快）

        Returns:
            完整的响应内容
        """
        if prefer_stream:
            # 使用流式调用并收集结果
            response_parts = []
            async for chunk in self.stream_chat(messages, temperature):
                response_parts.append(chunk)
            return "".join(response_parts)
        else:
            # 使用非流式调用
            return await self.chat(messages, temperature)
