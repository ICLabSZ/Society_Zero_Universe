from typing import Dict, Any, Optional
from src.basic.utils.llms import LLMClient
from basic_core.mcp_manager import MCPManager
from src.basic.prompts import PROMPT_SCHEME_TO_WORLD
from src.basic.structure import STRUCTURE_MAP

class BlueprintGenerator:
    """
    负责根据用户提供的场景描述(scheme)生成模拟蓝图的服务。
    每个实例维护自己的 MCP 管理器，确保配置隔离。
    """

    def __init__(self, llm: LLMClient, mcp_manager: Optional[MCPManager] = None, mcp_config=None):
        """
        初始化蓝图生成器

        Args:
            llm: LLM 客户端，用于生成蓝图
            mcp_manager: 可选，外部提供的 MCP 管理器实例
            mcp_config: 可选，MCP 管理器配置，如果未提供则使用默认配置
        """
        self.llm = llm
        # 使用外部提供的 MCP 管理器或创建新的实例
        self.mcp_manager = mcp_manager or MCPManager(
            mcps_config=mcp_config or self._get_default_mcp_config(),
            llm_client=llm
        )
        self._owns_mcp_manager = mcp_manager is None  # 标记是否拥有 MCP 管理器实例

    def _get_default_mcp_config(self):
        """获取默认的 MCP 配置"""
        from config import mcps
        return mcps

    async def generate_blueprint(self, scheme: str, structure = "city"):
        """
        根据 scheme 生成 blueprint，只创建 blueprint，不创建 actors 或世界实例

        Args:
            scheme: 描述模拟场景和目标的文本

        Returns:
            包含 world_logic, world_params, actors_guidance 等字段的字典

        Raises:
            ValueError: 如果 scheme 为空
        """
        if not scheme:
            raise ValueError("Scheme cannot be empty")

        # 获取structure
        structure_cls = STRUCTURE_MAP[structure]

        prompt = PROMPT_SCHEME_TO_WORLD.format(
                scheme=scheme,
                available_mcps=self.mcp_manager.available_mcps,
                structure_prompt=structure_cls.blueprint_prompt,
                structure_requirements=structure_cls.requirements
            )
        # print("用于生成蓝图的prompt：", prompt)

        return await self.llm.stream_json(prompt)
        # for json_data in result:
        #     print(json_data)

        # return {
        #     "scheme": scheme,
        #     "world_logic": result["base_logic"],
        #     "world_params": result["params"],
        #     "actors_guidance": result["actors_guidance"],
        #     "mcps": result["mcps"]
        # }

    # async def close(self):
    #     """关闭资源，包括 MCP 管理器"""
    #     if self._owns_mcp_manager and hasattr(self, 'mcp_manager') and self.mcp_manager:
    #         await self.mcp_manager.close_client()