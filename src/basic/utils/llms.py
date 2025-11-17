from typing import AsyncGenerator
from openai import AsyncClient
from openai.types.chat.chat_completion_chunk import ChatCompletionChunk
import json
import asyncio
import json_repair
from src.basic.utils.json_partial import parse_json_markdown
from jsonpatch import make_patch

class LLMClient:
    def __init__(self, base_url: str = str,model: str = str, api_key: str = "EMPTY", thinking_mode: bool | None = None, batch_size: int = 10):
        self.api_key = api_key
        self.base_url = base_url
        self.model = model
        self.thinking_mode = thinking_mode
        self.batch_size = batch_size

        if thinking_mode:
            self.extra_body = {
                "chat_template_kwargs": {"enable_thinking": True},
            }
        elif thinking_mode == False:
            self.extra_body = {
                "chat_template_kwargs": {"enable_thinking": False},
            }
        else:
            self.extra_body = None

        self._client = AsyncClient(base_url=base_url, api_key=api_key)

    async def ask(self, prompt: str, system: str | None = None, json_mode: bool = False, json_list_mode: bool = False, timeout: float | None = None) -> str:
        return await ask(prompt, self.model, self._client, system, json_mode, json_list_mode, timeout, self.extra_body)

    async def ask_messages(self, messages: list, temperature: float = 0.7) -> str:
        return await ask_messages(messages, self.model, self._client, temperature, self.extra_body)

    async def ask_json(self, prompt: str, system: str | None = None, ) -> dict:
        return await ask_json(prompt, self.model, self._client, system, self.extra_body)

    async def ask_json_list(self, prompt: str, system: str | None = None) -> list:
        return await ask_json_list(prompt, self.model, self._client, system, self.extra_body)


    async def ask_stream(self, prompt: str, system: str | None = None, timeout: float | None = None) -> AsyncGenerator[ChatCompletionChunk, None]:
        return ask_stream(prompt, self.model, self._client, system, timeout, self.extra_body)

    async def stream_json(self, prompt: str, system: str | None = None, timeout: float | None = None) :
        return stream_json(prompt, self.model, self._client, system, self.extra_body, timeout)


LOCAL_BASE_URL = "http://172.31.198.110:30000/v1"
LOCAL_MODEL = "qwen3-32b"

# OPENAI_BASE_URL = "https://api.agicto.cn/v1"
# OPENAI_KEY = "sk-RIjCybqWxNiKB53kcrpqWghzKnlKwBB2H7XwPkutFXiz5c4K"
# OPENAI_MODEL = "gpt-4o-mini"

local_llm = AsyncClient(base_url=LOCAL_BASE_URL, api_key="EMPTY")

qwen3_llm_client = LLMClient(base_url=LOCAL_BASE_URL, api_key="EMPTY", model="qwen3-32b", thinking_mode=False)
# openai_llm = AsyncClient(base_url=OPENAI_BASE_URL, api_key=OPENAI_KEY)

# def create_llm(instance: dict):
#     if instance.get("type", "openai-compatible") == "openai-compatible":
#         return AsyncClient(
#             base_url=instance.get("base_url", "https://api.openai.com/v1/"),
#             api_key=instance.get("api_key", "EMPTY")
#         )
#     else:
#         raise ValueError(f"Unsupported LLM type: {instance.get('type', 'openai-compatible')}")

# def define_llm(
#     api_key: str,
#     base_url: str = LOCAL_BASE_URL,
#     model: str = LOCAL_MODEL,
#     thinking_mode: bool | None = None,
# ):

#     return AsyncClient(base_url=base_url, api_key=api_key)



class JSONParseError(Exception):
    def __init__(self, response: str, prompt: str):
        self.response = response
        self.prompt = prompt
        super().__init__(f"ResponseJSONParseError: {self.response[:100]}")


async def ask(prompt: str, model: str = LOCAL_MODEL, llm = local_llm, json_mode: bool = False, json_list_mode: bool = False, system: str | None = None, timeout: float | None = None, extra_body: dict | None = None) -> str:
    """🤖 与 LLM 对话的核心方法

    Args:
        prompt (str): 用户输入的提示词
        model (str): 使用的模型名称
        llm: LLM 客户端实例
        json_mode (bool): 是否返回 JSON 格式
        system (str | None): 系统提示词

    Returns:
        Union[str, Dict]: 根据 json_mode 返回字符串或字典
    """
    messages: list[dict] = [{"role": "user", "content": prompt}]

    if system:
        messages.insert(0, {"role": "system", "content": system})
    if json_mode or json_list_mode:
        messages.append({"role": "assistant", "content": '```json\n'})

    response = await llm.chat.completions.create(
        model=model,
        messages=messages, # type: ignore
        timeout=timeout,
        extra_body=extra_body
    )
    try:
        content = response.choices[0].message.content
    except Exception as e:

        print("llm调用出错：", e)
        print(llm.base_url, response)
        raise e
    if not content:
        raise ValueError("No content in response")
    return content

async def ask_stream(prompt: str, model: str = LOCAL_MODEL, llm = local_llm, system: str | None = None, timeout: float | None = None, extra_body: dict | None = None) -> AsyncGenerator[ChatCompletionChunk, None]:
    messages: list[dict] = [{"role": "user", "content": prompt}]
    if system:
        messages.insert(0, {"role": "system", "content": system})
    # print("what the fuck", messages)
    async for chunk in await llm.chat.completions.create(
        model=model,
        messages=messages, # type: ignore
        timeout=timeout,
        extra_body=extra_body,
        stream=True,
    ):

        # print("what the fuck", chunk)
        yield chunk

async def ask_messages(messages: list, model: str = LOCAL_MODEL, llm = local_llm, temperature: float = 0.7, extra_body: dict | None = None) -> str:
    response = await llm.chat.completions.create(
        model=model,
        messages=messages, # type: ignore
        temperature=temperature,
        extra_body=extra_body
    )
    return response.choices[0].message.content # type: ignore

async def ask_json(prompt: str, model: str = LOCAL_MODEL, llm = local_llm, system: str | None = None, extra_body: dict | None = None) -> dict:
    raw = await ask(prompt, model, llm, json_mode=True, system=system, extra_body=extra_body) # type: ignore
    # 🔍 从右侧开始找到第一个 } 的位置
    content = raw.strip()
    start_pos = content.find("{")
    end_pos = content.rfind("}")
    if end_pos != -1:
        # ✂️ 截取从开头到 } 的内容
        content = content[start_pos:end_pos + 1]
        # 🔄 转换成 json 对象
        try:
            content  = json_repair.loads(content)
        except json.JSONDecodeError as e:
            raise ValueError(f"JSON 解析错误: {raw} \n >> {content}") from e
    else:
        raise JSONParseError(raw, prompt)

    return content # type: ignore


async def ask_json_list(prompt: str, model: str = LOCAL_MODEL, llm = local_llm, system: str | None = None, extra_body: dict | None = None) -> list:
    raw = await ask(prompt, model, llm, json_mode=False, json_list_mode=True, system=system, extra_body=extra_body) # type: ignore
    # 🔍 从右侧开始找到第一个 } 的位置
    # print(content)
    content = raw.strip()

    start_pos = content.find("[")
    end_pos = content.rfind("]")
    if end_pos != -1:
        content = content[start_pos:end_pos + 1]
    else:
        raise ValueError("找不到有效的 JSON 结构")

    try:
        content  = json_repair.loads(content)
    except json.JSONDecodeError as e:
        raise ValueError(f"JSON 解析错误: {raw} \n >> {content}") from e

    return content # type: ignore


async def stream_json(prompt: str, model: str = LOCAL_MODEL, llm = local_llm, system: str | None = None, extra_body: dict | None = None, timeout: float | None = None) :

    messages: list[dict] = [{"role": "user", "content": prompt}]
    if system:
        messages.insert(0, {"role": "system", "content": system})


    messages.append({"role": "assistant", "content": 'RESPONSE: ```json\n'})

    response = await llm.chat.completions.create(
        model=model,
        messages=messages, # type: ignore
        timeout=timeout,
        extra_body=extra_body,
        stream=True,
    )

    collect: str = ""
    previous_data = {}
    # print("response: ", response)
    async for chunk in response:
        try:
            content = chunk.choices[0].delta.content
            if content is None:
                continue
        except Exception as e:
            # print("stream_json error", e)
            continue
        collect += content
        if content.startswith("```json"):
            collect = collect[len("```json"):]
        if content.endswith("```"):
            collect = collect[:-len("```")]
        # print("collect: ", collect)
        if collect is None or not isinstance(collect, str) or not collect.strip():
            continue

        # 如果这里报错，有一种可能可行的方法，就是用try。当报错了，就先跳过
        try:
            json_data = parse_json_markdown(collect)
        except Exception as e:
            print("转json错误", collect)
            continue

        if previous_data == json_data:
            continue
        patch = make_patch(previous_data, json_data)
        previous_data = json_data
        yield patch

    # if not content.startswith("["):
    #     content = "[" + content

    # end_pos = content.rfind("]")
    # if end_pos != -1:
    #     # ✂️ 截取从开头到 ] 的内容
    #     content = content[:end_pos + 1]
    #     # 🔄 转换成 json 对象
    #     try:
    #         content  = json_repair.loads(content)
    #     except json.JSONDecodeError as e:
    #         raise ValueError(f"JSON 解析错误: {raw} \n >> {content}") from e
    # else:
    #     raise ValueError("找不到有效的 JSON 结构")

    # return content # type: ignore


# if __name__ == "__main__":
#     asyncio.run(ask("你好", model=OPENAI_MODEL, llm=openai_llm))

if __name__ == "__main__":
    async def main():
        # async for json_data in stream_json("你好，请生成一个简单的json数据",extra_body={
        #         "chat_template_kwargs": {"enable_thinking": False},
        #     }):
        #     print(json_data)

        async for chunk in ask_stream("你好，请生成一个简单的json数据",extra_body={
                "chat_template_kwargs": {"enable_thinking": False},
            }):
            print(chunk)
    asyncio.run(main())