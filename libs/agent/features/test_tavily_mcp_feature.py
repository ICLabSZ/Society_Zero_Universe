
from my_act.base_feature import BaseFeature
from typing import Dict, Any, List

class TestTavilyMcpFeature(BaseFeature):
    """一个专用于测试 Tavily MCP 连接的最小化 Feature。"""

    async def _setup(self, context):
        pass

    def __init__(self):
        super().__init__(name="test_tavily_mcp")
        self.description = "测试 Tavily MCP 服务的连接和基本功能。"

    def get_mcp_config(self) -> Dict[str, Any]:
        """声明 Tavily MCP 服务配置 - 包含黑名单演示"""
        return {
            "tavily-mcp": {
                "command": "npx",
                "args": [
                    "-y",
                    "tavily-mcp"
                ],
                "env": {
                    "TAVILY_API_KEY": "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"
                },
                # 🆕 黑名单功能演示
                "excluded_tools": [
                    "tavily-extract",  # 完全屏蔽extract工具
                    "tavily-map",       # 完全屏蔽map工具
                    "tavily-crawl"
                ],
                "excluded_params": {
                    "tavily-search": [
                        "include_images",
                        "include_image_descriptions",
                        "include_raw_content",
                        "include_domains",
                        "exclude_domains",
                        "country",
                        "include_favicon"
                    ]
                }
            }
        }
