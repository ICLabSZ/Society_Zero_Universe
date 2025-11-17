import anyio
import asyncio
from typing import Dict, Any, List, Optional

from basic_core import data_collector
from basic_core.actor import Actor0
from basic_core.mcp_manager import MCPManager
from src.basic.utils.dict_str import dict_to_str
from src.basic.utils.llms import LLMClient
from src.basic.prompts import *
from basic_core.data_collector import DataCollector
from src.basic.structure import BaseStructure
from src.basic.config import qwen3_llm_no_thinking
# if TYPE_CHECKING:

class SimulationEngine:
    """
    负责运行模拟过程的服务。
    每个实例维护自己的 MCP 管理器，确保配置隔离。
    """

    def __init__(self,
                 llm: LLMClient,
                 mcps: list,
                 mcp_manager: MCPManager | None = None,
                 data_collector: Optional['DataCollector'] = None):
        """
        初始化模拟引擎

        Args:
            llm: LLM 客户端，用于模拟过程的推理
            mcp_manager: 可选，外部提供的 MCP 管理器实例
            mcp_config: 可选，MCP 管理器配置，如果未提供则使用默认配置
            data_collector: 可选，用于收集模拟数据
        """
        self.llm = llm
        self.data_collector = data_collector
        self.tick_count = 0
        # 使用外部提供的 MCP 管理器或创建新的实例
        self.mcp_manager = mcp_manager
        self.mcps = mcps
        self._owns_mcp_manager = mcp_manager is None  # 标记是否拥有 MCP 管理器实例
        self.world_params = {}
        self.broadcast_message = "[EMPTY]"

    def _get_default_mcp_config(self):
        """获取默认的 MCP 配置"""
        from config import mcps
        return mcps




    # @cached_property
    # def SYSTEM_PROMPT(self):
    #     return SIMULATOR_SYSTEM_PROMPT.format(
    #         base_logic=self.base_logic,
    #         world_structure=str(self.structure),
    #         world_params=dict_to_str(self.world_params)
    #     )

    async def update_world_params(self, update_data: dict):
        print(f"world_params: {self.world_params}")
        print(f"update_world_params: {update_data}")
        self.world_params.update(update_data)       # 部分更新

        self.data_collector.collect_engine_on_tick({
            "world_params": self.world_params
        })

    async def _tick(self,
                       actors: Dict[str, Actor0],
                       base_logic: str,
                       mcp_manager: MCPManager,
                       mcps: List[str],
                       structure: Optional[BaseStructure] = None,
                       ) -> Dict[str, Any]:
        """
        运行一个模拟周期

        Args:
            actors: actor 字典，以 actor_id 为键
            world_params: 世界参数
            base_logic: 世界运行的基本逻辑
            mcps: 允许使用的 MCP 列表
            structure: 可选，世界结构（如城市）

        Returns:
            更新后的世界参数
        """
        print(f"-------------------- Simulation tick {self.tick_count} --------------------")


        # 行动逻辑：
        # 1. 先更新世界参数
        # 2. 然后更新让世界在当前tick更新世界状态
        # 3. 并行运行每一个actor的行动
        # 4. 最后计算统计指标


        # 设置系统提示词
        system_prompt = SIMULATOR_SYSTEM_PROMPT.format(
            base_logic=base_logic,
            world_structure=str(structure),
            world_params=dict_to_str(self.world_params)
        )

        # 首先启动一个新的数据收集tick，然后将所有的数据收集到这个tick中，作为这个tick的初始状态
        if self.data_collector:
            # 开启一个新的tick
            self.data_collector.start_new_tick(self.tick_count)
            # 收集世界状态
            self.data_collector.collect_engine_on_tick({
                "world_params": self.world_params,
            })
            # 收集所有actor的状态
            for actor in actors.values():
                actor.data_collector = self.data_collector  # 这里给所有的actor设置data_collector TODO: 可能会有问题
                self.data_collector.collect_actor_data_on_tick(actor.id, {
                    "attrs": actor.attrs,
                    "params": actor.params,
                })
            # 收集structure的状态
            if structure:
                self.data_collector.collect_structure_data_on_tick(structure.to_tick_data())


        # 然后更新让世界在当前tick更新世界状态
        action_prompt = SIMULATOR_ACTION_PROMPT.format(tick=self.tick_count, broadcast_message=self.broadcast_message)
        action_result, history = await mcp_manager.reasoning(
            action_prompt,
            allowed_mcps=mcps,
            as_json=True,
            # verbose=True,
            system=system_prompt
        )
        print(f"World 的行动结果: {action_result}")
        # 收集世界/引擎行为

        # 获取world的行动结果
        world_action = action_result.get("world_action", "")
        self.broadcast_message = action_result.get("broadcast_message", "")

        # 收集数据
        if self.data_collector:
            self.data_collector.collect_engine_on_tick({
                "world_action": world_action,
                "broadcast_message": self.broadcast_message,
                "reasoning": history
            })


        # 接下来运行单个actor的行动
        async def process_actor(actor: Actor0, mcp_manager: MCPManager):
            actor.mcp_manager = mcp_manager
            actor.data_collector = self.data_collector
            circumstance = ""
            if structure:
                circumstance = await structure.generate_circumstance(actor, self)


            # circumstance = "<世界信息> " + dict_to_str(self.world_params) + "</世界信息>\n<环境信息> " + circumstance + "/</环境信息>"

            info = f"""<世界参数>{dict_to_str(self.world_params)}</世界参数>
<世界广播>{self.broadcast_message}</世界广播>
<你的环境信息>{circumstance}</你的环境信息>
<环境提示>{structure.actor_prompt}</环境提示>
"""



            # 执行 actor 的逻辑，获得下一个行动
            try:
                action, history = await actor.tick(info)
            except Exception as e:
                print(f"Actor {actor.id} 行动出错: {str(e)}")
                action = "error"
                history = []

            # 世界，根据这个actor的行动，来处理它的信息

            # 根据 actor 的行动意图，生成调整 actor 参数的反馈
            # TODO: 暂时性屏蔽反馈。
            feedback_prompt = ACTOR_ACTION_FEEDBACK_PROMPT.format(
                tick=self.tick_count,
                actor_id=actor.id,
                actor_role=actor.role,
                actor_attrs=actor.PROMPT_ATTRS,
                actor_params=actor.PROMPT_PARAMS,
                circumstance=circumstance,
                broadcast_message=self.broadcast_message,
                action=action
            )

            feedback_result, history = await self.mcp_manager.reasoning(
                feedback_prompt,
                allowed_mcps=mcps,
                as_json=False,
                llm_client=qwen3_llm_no_thinking,
                # verbose=True,
                system=system_prompt
            )
            print(f"World 对 actor 的行动的反馈: {feedback_result}")

            self.data_collector.collect_actor_data_on_tick(actor.id, {
                # 每一轮 feedback后，将actor的attrs和params更新到data_collector中
                "feedback": feedback_result,
                "feedback_reasoning": history,
                "attrs": actor.attrs,
                "params": actor.params,
            })


        sem = anyio.Semaphore(self.llm.batch_size)
        async def process_actor_with_sem(actor, mcp_manager):
            async with sem:
                await process_actor(actor, mcp_manager)

        async with anyio.create_task_group() as tg:
            for actor in actors.values():
                tg.start_soon(process_actor_with_sem, actor, mcp_manager)

        # 接下来计算一下统计指标
        if self.structure:
            statistics = await self.structure.statistics(self.data_collector.ticks, self.tick_count)
            self.data_collector.collect_statistics_data_on_tick(statistics)

            # 收集Structure的状态数据
            structure_tick_data = self.structure.to_tick_data()
            self.data_collector.collect_structure_data_on_tick(structure_tick_data)

        return self.world_params

    async def run_simulation(self,
                           actors: Dict[str, Actor0],
                           world_params: Dict[str, Any],
                           base_logic: str,
                           mcps: List[str],
                           mcp_manager: MCPManager,
                           structure: Optional[BaseStructure] = None,
                           tick_times: int = 1,
                           start_tick: int = 0,
                           tick_callback=None) -> Dict[str, Any]:
        """
        运行指定周期数的模拟

        Args:
            actors: actor 字典，以 actor_id 为键
            world_params: 世界参数
            base_logic: 世界运行的基本逻辑
            mcps: 允许使用的 MCP 列表
            structure: 可选，世界结构（如城市）
            tick_times: 模拟运行的周期数
            start_tick: 起始的tick编号（已完成的最后一个tick）
            tick_callback: 可选的周期回调函数

        Returns:
            最终的世界参数
        """
        self.world_params = world_params
        self.base_logic = base_logic
        self.structure = structure
        self.mcp_manager = mcp_manager
        self.actors = actors

        # 设置当前tick计数为起始值
        self.tick_count = start_tick

        # 运行模拟周期
        print(f"开始运行模拟，从tick {start_tick + 1} 开始，计划执行 {tick_times} 个周期")
        try:
            for i in range(tick_times):
                # 当前tick的实际编号 = 起始tick编号 + 1 + 循环索引
                # 这里加1是因为我们要从上一个已完成的tick之后开始
                current_tick = start_tick + 1 + i
                self.tick_count = current_tick

                print(f"正在执行tick {current_tick}")
                async with mcp_manager.mcp_context():
                    print("进入mcp_manager的上下文")
                    world_params = await self._tick(actors, base_logic, mcp_manager, mcps, structure)
                print("退出mcp_manager的上下文")

                # 调用回调，如果提供了
                if tick_callback:
                    tick_callback(current_tick, tick_times, start_tick)

                # 检查是否有取消请求
                await asyncio.sleep(0)  # 让出控制权，允许检查取消信号

        except asyncio.CancelledError:
            print("模拟被取消")
            raise  # 重新抛出异常，让调用者处理

        except Exception as e:
            print(f"模拟运行出错: {str(e)}")
            raise

        print(f"模拟运行 {tick_times} ticks 成功完成")
        return self.world_params

    async def close(self):
        """关闭资源，包括 MCP 管理器"""
        # if self._owns_mcp_manager and hasattr(self, 'mcp_manager') and self.mcp_manager:
        #     await self.mcp_manager.close_client()