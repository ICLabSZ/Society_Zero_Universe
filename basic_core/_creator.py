from basic_core.actor import Actor0
from basic_core._world import World0
from src.basic.prompts import *  # noqa: F403
from src.basic.utils.llms import LLMClient
from basic_core.mcp_manager import MCPManager
from src.basic.config import qwen3_llm_no_thinking
from typing import TYPE_CHECKING, Dict, Any, Optional # 添加导入类型

if TYPE_CHECKING: # 避免循环导入
    from basic_core._datacollector import DataCollector

class Creator():

    def __init__(self, llm: LLMClient, mcp_manager: MCPManager, data_collector: 'DataCollector' ): # 添加 data_collector
        self.scheme: str | None = None
        self.llm = llm
        self.mcp_manager = mcp_manager
        self.data_collector = data_collector # 设置 data_collector
        self.world: World0 | None = None # 给 self.world 一个初始类型提示

    async def generate_blueprint(self) -> Dict[str, Any]:
        """
        根据scheme生成blueprint，只创建blueprint，不创建actors或世界实例
        返回包含world_logic, world_params, actors_guidance等字段的字典
        """
        if self.scheme is None:
            raise ValueError("Scheme is not set")

        result = await self.llm.ask_json(
            PROMPT_SCHEME_TO_WORLD.format(  # noqa: F405
                scheme=self.scheme,
                available_mcps=self.mcp_manager.available_mcps
            )
        )

        return {
            "scheme": self.scheme,
            "world_logic": result["base_logic"],
            "world_params": result["params"],
            "actors_guidance": result["actors_guidance"],
            "mcps": result["mcps"]
        }

    async def _create_world_from_blueprint(self, blueprint: Dict[str, Any]) -> World0:
        """
        从blueprint创建World实例
        """
        world_logic = blueprint.get("world_logic", "")
        world_params = blueprint.get("world_params", {})
        actors_guidance = blueprint.get("actors_guidance", "")
        world_mcps = blueprint.get("mcps", [])

        world = World0(llm=qwen3_llm_no_thinking, mcp_manager=self.mcp_manager, data_collector=self.data_collector)
        # 注入模拟器
        self.mcp_manager.inject_simulator(world, self.data_collector)

        world.base_logic = world_logic
        world.params = world_params
        world.actors_guidance = actors_guidance
        world.mcps = world_mcps

        # 创建World实例
        return world

    async def _create_world(self) -> World0: # 添加返回类型提示
        if self.scheme is None: # 确保 scheme 在使用前已设置
            raise ValueError("Scheme is not set before creating world")
        # 先创建一个空的world实例
        world = World0(llm=qwen3_llm_no_thinking, mcp_manager=self.mcp_manager, data_collector=self.data_collector)
        # 注入模拟器
        self.mcp_manager.inject_simulator(world, self.data_collector)
        # 然后使用llm生成world_logic和world_mcps
        print("正在从scheme生成蓝图...")
        result = await self.llm.ask_json(
            PROMPT_SCHEME_TO_WORLD.format(  # noqa: F405
                scheme=self.scheme,
                available_mcps=self.mcp_manager.available_mcps
            )
        )

        print("获取到world_logic和world_mcps", result)
        world_logic = result["base_logic"]
        world_mcps = result["mcps"]
        world_params = result["params"]
        actors_guidance = result["actors_guidance"]

        world.base_logic = world_logic
        world.params = world_params
        world.actors_guidance = actors_guidance
        world.mcps = world_mcps

        # 在创建 World0 实例时传递 data_collector
        # return World0(
        #     base_logic=world_logic,
        #     params=world_params,
        #     actors_guidance=actors_guidance,
        #     llm=qwen3_llm_no_thinking, # 确保这里使用的是正确的LLM实例，或者从构造函数传递
        #     mcps=world_mcps,
        #     mcp_manager=self.mcp_manager,
        #     data_collector=self.data_collector
        # )

    async def initialize(self):

        # 必须有scheme
        if not self.scheme:
            raise ValueError("scheme is not set before initialization")

        # 创建 World 实例，并将其注入到simulator中
        await self._create_world()


        # 在 World 实例创建后，收集初始设置信息
        if self.world and self.data_collector:
             self.data_collector.collect_initial_setup(
                scheme=self.scheme,
                world_base_logic=self.world.base_logic,
                actors_guidance=self.world.actors_guidance,
                initial_world_params=self.world.params
            )

        # 初始化 World (这会创建 actors)
        if self.world: # 确保 world 存在
            await self.world.initialize()


    async def run(self, tick_times: int = 1):
        if not self.scheme:
            raise ValueError("scheme is not set before running")

        # 在每次运行开始前重置数据收集器
        if self.data_collector:
            self.data_collector.reset_data()

        # 首先进行初始化 (initialize 内部会调用 collect_initial_setup)
        await self.initialize()

        print("初始化成功，开始运行模拟--------------------------------")
        if self.world: # 确保 world 存在
            for i in range(tick_times):
                print(f"Creator: Запуск tick {i}") # 使用英文或参数化日志信息
                await self.world.tick()
            print(f"模拟运行 {tick_times} ticks 成功--------------------------------")
        else:
            print("错误: World 未被初始化，无法运行模拟。")

        # 注意: mcp_manager.close_client() 应该在应用关闭时调用，而不是每次 run 结束时
        # 如果API服务会持续运行，则不应在这里关闭。如果 run 是单次执行脚本，则可以保留。
        # 鉴于我们要构建API服务，暂时注释掉，由API的生命周期管理mcp_manager
        # await self.mcp_manager.close_client()

