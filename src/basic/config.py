
from src.basic.utils.llms import LLMClient
import os


# qwen3_llm = LLMClient(base_url="http://172.31.198.162:11434/v1", model="qwen2.5:32b-instruct-q8_0")
# qwen3_llm_no_thinking = LLMClient(base_url="http://172.31.198.162:11434/v1", model="qwen2.5:32b-instruct-q8_0")
qwen3_llm = LLMClient(base_url="https://hk.uniapi.io/v1", model="gpt-5-mini", thinking_mode=True)
qwen3_llm_no_thinking = LLMClient(base_url="http://172.31.198.123:4000", model="qwen3-30b", thinking_mode=False)

# gpt4_1_llm = LLMClient(base_url="https://api.agicto.cn/v1", api_key="sk-vDJLTC4AEExnmIOff6vZOnR149y8UHWJsyap8os3ZPyNRdnU", model="gpt-4.1")
gpt4_1_llm = LLMClient(base_url="https://open.bigmodel.cn/api/coding/paas/v4/", api_key="e3551d39b3de15a0ddcd05c8d887cac0.hnGI7DEUu4ky15Vz", model="glm-4.6")

os.environ["AMAP_MAPS_API_KEY"] = "a477edf89d6571229f25884005c5eb81"

mcps = {
    # "高德地图": {
    #     "desc": "高德地图是一个提供地图服务的API，可以获取地图数据、路线规划、POI搜索等功能。",
    #     "url": "https://mcp.amap.com/sse?key=a477edf89d6571229f25884005c5eb81"
    # },

    # TODO: 暂时性屏蔽高德地图。
    "AMap": {
        "desc": "AMap是一个提供地图服务的API，可以获取地图数据、路线规划、POI搜索等功能。",
        "npx": "@amap/amap-maps-mcp-server",
        "env": {
            "AMAP_MAPS_API_KEY": "6a0f9b074a7afa107b4a1e2793e70e50"
        }
    },

    # "baidu-maps": {
    #     "uvx": "mcp-server-baidu-maps",
    #     "env": {
    #         "BAIDU_MAPS_API_KEY": "<YOUR_API_KEY>"
    #     }
    # },
    # "python_code": {
    #     "desc": "python_code提供简单的python代码执行。可以用来进行简单的运算或调用一些简单的库，获得输出。",
    #     "script": "mcps/code_running.py"
    # }
    # "python-interpreter": {
    #     "desc": "python-interpreter提供简单的python代码执行。可以用来进行简单的运算或调用一些简单的库，获得输出。",
    #     "uvx": "mcp-python-interpreter",
    # }
}
