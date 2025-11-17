from math import exp
from typing import Callable, Dict, Any, Optional, List
import datetime
import uuid
import asyncio

from basic_core.blueprint_generator import BlueprintGenerator
from basic_core.actor_generator import ActorGenerator
from basic_core.processing.generate_blueprint import generate_blueprint, generate_code_rules
from basic_core.simulation_engine import SimulationEngine
from basic_core.actor import Actor0
from src.basic.utils.llms import LLMClient
from src.basic.structure import BaseStructure, STRUCTURE_MAP
from basic_core.mcp_manager import MCPManager
from basic_core.data_collector import DataCollector
from basic_core.processing.generate_actor import generate_actors_from_blueprint
from jsonpatch import apply_patch, JsonPatchException

class Experiment:
    """
    表示单个模拟实验，包含该实验的所有状态和数据
    Experiment分成几个阶段：
1. draft 草稿阶段，这个阶段，充其量就是分配了一个id，其他的属性都有可能发生改变。这个时候，可以调用生成蓝图，可以手动修改任何细节。包括：运行逻辑、数量、角色类型、Structure及参数、运行多少个tick
2. initializing 初始化阶段，这个阶段，会 生成actor，会执行Structure的初始化。
3. simulation 运行阶段，这个阶段，会执行模拟，会收集数据。
4. completed 完成阶段，这个阶段，会保存实验数据。
    """

    # 表示必须要用到的mcp，因为它们是模拟器的一部分
    required_mcps = ["simulator"]   # 定义在mcp_manager.py中



    def __init__(self, exp_id: str, llm: LLMClient, default_mcp_config: List[Dict[str, Any]] | None = None, data_collector: Optional[DataCollector] = None, save_exp_call: Callable | None = None, user_id: str = "default_user"):
        """
        初始化一个实验实例

        在创建新实验时由ExperimentManager调用，或在从文件加载实验时调用

        参数:
        - exp_id: 实验唯一标识符
        - llm: 语言模型客户端
        - default_mcp_config: 默认的MCP配置列表
        - data_collector: 数据收集器实例
        - save_exp_call: 保存实验的回调函数
        - user_id: 实验所属用户ID
        """
        self.id = exp_id
        self.name: str = f"实验-{exp_id[:8]}"  # 实验名称
        self.description: str = ""  # 实验描述｜这个描述暂时没有意义
        self.created_at = datetime.datetime.now().isoformat()       # 创建时间
        self.last_modified = self.created_at            # 修改时间
        self._save_exp_call = save_exp_call             # 用于保存实验的回调函数。不会被记录，属于实例
        self.user_id: str = user_id                     # 实验所属用户ID

        # UPDATED: 2025-06-18
        self.idea: Optional[str] = None             # 用户的idea
        self.model_for_blueprint: Optional[str] = None  # 用于生成蓝图的模型
        self.code_rules: Optional[str] = None          # 用于生成代码规则的代码规则

        # 实验数据
        self.scheme: Optional[str] = None           # 用户的提示词
        self.blueprint: Dict[str, Any] = {}         # 生成的蓝图
        self.actors: Dict[str, Dict[str, Any]] = {}  # 存储 actor 数据，而非实例
        self.world_params: Dict[str, Any] = {}      # 世界属性
        self.base_logic: str = ""                   # 基本逻辑
        self.actors_guidance: str = ""              # 生成actors的指南
        self.mcps: list = []                        # 支持的mcps
        self.tick_count: int = -1                    # 准备运行多少个tick
        self.structure_type: str = "City"           # 新增，记录结构类型
        self.structure_config: Dict[str, Any] = {}  # 存储结构数据，不是实例
        self._creating_status: str = "created"  # created, blueprint_processing, blueprint_generated, actors_processing, actors_generated, initialized, simulation_running, simulation_paused, completed, error
        self.status: str = "draft"  # draft, paused, initialized, running, completed, error
        self.error: Optional[str] = None
        self.data_collector: Optional[DataCollector] = data_collector
        self.mcp_manager: Optional[MCPManager] = None
        self._structure: Optional[BaseStructure] = None

        # 运行结果
        self.results: Dict[str, Any] = {}

        # 进度追踪
        self.actor_generation_progress: Dict[str, Any] = {}
        self.simulation_progress: Dict[str, Any] = {}

        # 运行时资源
        self._runtime = {
            "mcp_manager": None,  # MCP 管理器实例
            "actor_instances": {},  # 运行时 actor 实例
            "structure_instance": None,  # 运行时结构实例
            "save_experiment": save_exp_call,
            "simulation_task": None,  # 模拟运行的异步任务
        }

        # 依赖
        self.llm = llm
        self.default_mcp_config = default_mcp_config

        self.expected_tick_count: int = 0   # 新增，预期tick数  # TODO 这里和 tick_count 只能保留一个。或者需要重新定位一下
        self.display_tick: int = 0          # 新增，前端显示tick #TODO 相当于一个缓存，将来再实现


    # TODO: 这里需要修改，进度信息怎么能是这样呢？
    def _update_progress(self, progress_dict: Dict[str, Any], status: str, total: Optional[int]=None, completed: Optional[int]=None, error_msg: Optional[str]=None, **kwargs):
        """
        更新进度信息

        在生成角色或运行模拟过程中调用，用于记录当前进度状态

        参数:
        - progress_dict: 要更新的进度字典
        - status: 当前状态
        - total: 总任务数
        - completed: 已完成任务数
        - error_msg: 错误信息
        - **kwargs: 其他要更新的键值对
        """
        progress_dict["status"] = status
        if total is not None:
            progress_dict["total"] = total
        if completed is not None:
            progress_dict["completed"] = completed
        if error_msg:
            progress_dict["error"] = error_msg
        progress_dict.update(kwargs)
        self.last_modified = datetime.datetime.now().isoformat()



    def _actor_progress_callback(self, type: str, data: dict | str):
        """
        更新角色生成进度的回调函数

        在ActorGenerator生成角色过程中被调用，用于接收生成进度和结果

        参数:
        - type: 回调类型，如'hint'、'plan'、'actors'
        - data: 回调数据，可能是字符串或字典
        """
        print(f"Experiment._actor_progress_callback: {type}, {data}")
        if type == "hint":
            pass
        elif type == "plan" and isinstance(data, dict):
            # 当拿到了plan的时候，需要更新plan，以及相关的数据
            self.gen_actor_plan = data.get('plan', "")
            self.actor_attrs_desc = data.get("attrs_description")
            self.actor_params_desc = data.get("params_description")
            self.actor_types = data.get("actor_types")
            self.data_collector.collect_meta_data({
                "actor_gen_plan": data.get("plan", {}),
            })

        elif type == "actors" and isinstance(data, dict):
            created_actors = data.get("actors", [])
            # 将数据记录到data_collector中
            self.add_actors(created_actors)

            # 然后让数据收集器收集
            self.data_collector.collect_actors(created_actors)


    def _simulation_progress_callback(self, completed_tick: int, total_ticks_in_session: int, start_tick_in_session: int):
        """
        更新模拟进度的回调函数

        在SimulationEngine运行模拟过程中被调用，用于更新模拟进度

        参数:
        - completed_tick: 当前完成的tick编号
        - total_ticks_in_session: 本次运行的总tick数
        - start_tick_in_session: 本次会话开始时的tick
        """
        # 计算本次会话的进度
        session_progress = completed_tick - start_tick_in_session

        self._update_progress(self.simulation_progress, "running",
                              total=total_ticks_in_session,  # 本次会话总共要运行的tick数
                              completed=session_progress,    # 本次会话已完成的tick数
                              current_tick=completed_tick,   # 全局当前tick编号
                              total_ticks=self.expected_tick_count) # 实验预期的总tick数

        # 更新tick_count，确保它始终反映最新完成的tick
        self.tick_count = completed_tick

        # 保存实验状态
        if self._save_exp_call:
            self._save_exp_call(self.id)

    async def __generate_blueprint(self, scheme: str, structure_type: str = "City"):
        self._creating_status = "blueprint_processing"
        self.last_modified = datetime.datetime.now().isoformat()
        self.structure_type = structure_type
        # 收集元数据
        if self.data_collector:
            self.data_collector.collect_meta_data({
                "scheme": scheme,
                "structure_type": structure_type,
                "exp_id": self.id,
                "created_at": self.created_at,
            })

        try:
            # 创建 MCP 管理器并使用上下文
            self.mcp_manager = MCPManager(
                mcps_config= self.default_mcp_config,
                llm_client=self.llm
            )
            await self.mcp_manager.initialize()

            async with self.mcp_manager.mcp_context():
                # 创建蓝图生成器
                blueprint_generator = BlueprintGenerator(
                    llm=self.llm,
                    mcp_manager=self.mcp_manager
                )

                # 生成蓝图
                blueprint = {}

                async for json_data in await blueprint_generator.generate_blueprint(scheme):
                    # 流式输出
                    blueprint.update(json_data)
                    yield json_data

                # 最后再保存一次蓝图
                self.set_blueprint(blueprint)
                self._structure = self._get_structure_for_simulation()

        except Exception as e:
            error_msg = f"Blueprint generation failed: {str(e)}"
            self.set_error(error_msg)
            raise

    async def generate_blueprint(self, idea: Optional[str] = None, structure: Optional[str] = None, model: Optional[str] = None, previous_blueprint: Optional[Dict[str, Any]] = None):
        """
        生成蓝图
        """
        # 首先处理一下元数据
        if idea:
            self.idea = idea
        if structure:
            self.structure_type = structure
        if model:
            self.model_for_blueprint = model

        # 有一些数据需要更新
        self.last_modified = datetime.datetime.now().isoformat()
        self.status = "draft"
        self.data_collector.collect_meta_data({
            "idea": self.idea,
            "scheme": self.idea,
            "model_for_blueprint": self.model_for_blueprint,
            "structure_type": self.structure_type,
            "status": self.status,
            "last_modified": self.last_modified,
        })

        # 接下来是正式的生成蓝图的代码
        # 涉及到几个步骤，首先，创建mcp，然后进入mcp的作用域，用mcp来创建

        mcp_manager = MCPManager(
            mcps_config=self.default_mcp_config,
            llm_client=self.llm
        )

        self.structure = self._get_structure_for_simulation()

        # await mcp_manager.initialize()      # 初始化一下
        # async with mcp_manager.mcp_context():   # 进入mcp的作用域

            # 首先用一个空字典来接收蓝图
        blueprint = {}
        #
        # 然后调用generate_blueprint 来生成，并且流式输出更新的蓝图数据
        async for json_data in await generate_blueprint(
                self.idea,
                self.structure,
                previous_blueprint,
                model,
                mcp_manager,
                self.llm
            ):
                # print("json_data", json_data)
                blueprint = apply_patch(blueprint, json_data)
                # print("blueprint yield")

                yield json_data # 向外流式输出蓝图数据
        # 将最终得到的蓝图数据保存下来
        self.set_blueprint(blueprint)

        self._creating_status = "blueprint_generated"
        self.last_modified = datetime.datetime.now().isoformat()
        self.data_collector.collect_meta_data({
            "blueprint": blueprint,
            "status": self.status,
            "last_modified": self.last_modified,
        })
        if self._save_exp_call:
            self._save_exp_call(self.id)
        print(f"蓝图生成完成[exp_id: {self.id}]")


    async def generate_code_rules(self):
        """
        生成代码规则
        """
        code_rules = ""
        async for chunk in generate_code_rules(self.idea, self.model_for_blueprint, self.mcp_manager, self.llm):
            code_rules += chunk
            yield chunk

        # 将当前experiment的code_rules保存下来
        self.code_rules = code_rules
        self.last_modified = datetime.datetime.now().isoformat()
        self.data_collector.collect_meta_data({
            "code_rules": code_rules,
            "status": self.status,
            "last_modified": self.last_modified,
        })
        if self._save_exp_call:
            self._save_exp_call(self.id)
        print(f"代码规则生成完成[exp_id: {self.id}]")




    async def generate_actors(self, data_collector=None):
        if not self.blueprint:
            print("错误: 在生成智能体之前，蓝图必须存在。")
            return

        # 如果 先前已有actor，则全部删除
        if self.actors:
            print(f"先前已有actor，正在删除...")
            self.actors = {}
            self.actor_gen_status = {}
            self.actor_generation_progress = {}
            self.data_collector.collect_actors([], delete_old=True)
            if self._save_exp_call:
                self._save_exp_call(self.id)

        self.actor_gen_status: Dict[str, Any] = {"status": "in_progress", "progress": 5, "message": "正在生成计划..."}
        self.set_actor_gen_running()

        total_actors_to_generate = 0
        actors_generated_count = 0

        def progress_callback(event_type: str, data: dict):
            nonlocal total_actors_to_generate, actors_generated_count
            print(f"Experiment._actor_progress_callback 收到事件: '{event_type}'")

            if event_type == "plan_completed":
                plan_data = data.get('plan', {})
                self.gen_actor_plan = plan_data

                total_actors_to_generate = sum(
                    group.get('count', 0)
                    for category_plan in plan_data.values()
                    for group in category_plan.get('groups', [])
                )

                self.actor_gen_status = {
                    "status": "in_progress",
                    "progress": 15,
                    "message": f"计划已创建。即将生成 {total_actors_to_generate} 个智能体。"
                }

                if self.data_collector:
                    self.data_collector.collect_meta_data({"actor_gen_plan": plan_data})

            elif event_type == "batch_completed":
                created_actors_data = data.get("actors", [])
                if not created_actors_data:
                    return

                self.add_actors(created_actors_data)
                actors_generated_count += len(created_actors_data)

                if total_actors_to_generate > 0:
                    generation_progress = (actors_generated_count / total_actors_to_generate) * 85
                    total_progress = 15 + generation_progress
                    self.actor_gen_status = {
                        "status": "in_progress",
                        "progress": min(total_progress, 99),
                        "message": f"正在生成: {actors_generated_count}/{total_actors_to_generate}..."
                    }

                if self.data_collector:
                    self.data_collector.collect_actors(created_actors_data)

            elif event_type == "generation_completed":
                self.actor_gen_status = {
                    "status": "completed",
                    "progress": 100,
                    "message": f"生成完成！共 {data.get('total_actors')} 个智能体。"
                }

        generated_actors_map = await generate_actors_from_blueprint(
            blueprint=self.blueprint,
            llm=self.llm,
            execution_batch_size=10,
            progress_callback=progress_callback,
        )
        # 注意：现在 generate_actors_from_blueprint 返回的是 dict of dicts
        # self.add_actors 已经在 progress_callback 中被调用
        # self.actors = generated_actors_map

        self.set_actor_gen_completed()
        # Ensure final status is set
        self.actor_gen_status['status'] = 'completed'
        self.actor_gen_status['progress'] = 100
        print(f"最终状态: {self.actor_gen_status}")






    async def initialize(self):
        """
        Initializes the experiment state at tick 0.
        This method should be called after actor generation and before starting the simulation.
        It creates the initial state for the world, actors, and structure.
        """
        # 1. Status Check
        # if self.status != 'paused' or self._creating_status != 'actors_generated':
        if not self.actors or not self.blueprint:
            raise Exception(f"Experiment is not in a state to be initialized. Current status: {self.status}, creating_status: {self._creating_status}")

        if self.data_collector and self.data_collector.get_tick_data(0):
            print("Warning: Tick 0 data already exists. Setting status to initialized.")
            self.status = "initialized"
            self._creating_status = "initialized"
            self.last_modified = datetime.datetime.now().isoformat()
            if self._save_exp_call:
                self._save_exp_call(self.id)
            return

        print(f"Initializing experiment {self.id} at tick 0...")

        # 2. Get Structure and initialize it (creates graph etc. in memory)
        self._structure = self._get_structure_for_simulation()
        await self._structure.initialize_state(self)

        # Create MCP manager if it doesn't exist, for register_tools
        if not self.mcp_manager:
             self.mcp_manager = await MCPManager.create_for_simulator(None, self.data_collector, self.default_mcp_config, self.llm)
        async with self.mcp_manager.mcp_context():
            await self._structure.register_tools(self.mcp_manager)

        self.data_collector.start_new_tick(0)
        # 3. Assemble and Collect Tick 0 Data
        # 3a. Collect World Params

        self.expected_tick_count = self.blueprint.get("tick", 10)

        self.data_collector.collect_engine_on_tick({
            "expected_tick_count": self.expected_tick_count,
            "tick_number": 0,
            "world_params": self.world_params,
            "broadcast_message": "Experiment initialized.",
        })

        # 3b. Collect Actor States
        # initial_actor_states = {}
        for actor_id, actor_data in self.actors.items():
            self.data_collector.collect_actor_data_on_tick(actor_id, actor_data)
            # initial_actor_states[actor_id] = {
            #     "id": actor_id,
            #     "role": actor_data.get("role", ""),
            #     "type": actor_data.get("type", ""),
            #     "say": actor_data.get("say", "Ready."),
            #     "attrs": actor_data.get("attrs", {}),
            #     "params": actor_data.get("params", {}),
            # }
        #     self.data_collector.collect_actor_data_on_tick(actor_id, )
        # self.data_collector.collect_actor_states_on_tick(0, initial_actor_states)

        # 3c. Collect Structure Data
        if self._structure:
            structure_data = self._structure.to_tick_data() # This gets the initialized graph
            self.data_collector.collect_structure_data_on_tick(structure_data, 0, deep_merge=True)

        # 3d. Collect Statistics
        if self._structure:
            ticks_for_stats = [self.data_collector.get_tick_data(0)] if self.data_collector.get_tick_data(0) else []
            stats = await self._structure.statistics(ticks=ticks_for_stats, tick_count=0)
            self.data_collector.collect_statistics_data_on_tick(stats, 0)

        # 4. Update Status
        self.status = "initialized"
        self._creating_status = "initialized"
        self.tick_count = 0 # Ensure tick count is 0
        self.last_modified = datetime.datetime.now().isoformat()

        # 5. Save
        if self._save_exp_call:
            self._save_exp_call(self.id)

        print(f"Experiment {self.id} initialized successfully.")


    async def initialize_structure(self):
        """
        初始化结构

        在角色生成完成后调用，用于初始化结构。并且注册工具。
        """
        await self._structure.initialize_state(self)

        # 确保 mcp_manager 存在
        if not self.mcp_manager:
            self.mcp_manager = await MCPManager.create_for_simulator(None, self.data_collector, self.default_mcp_config, self.llm)

        await self._structure.register_tools(self.mcp_manager)

    @property
    def is_initialized(self):
        return self.actors and self.blueprint and self.structure_type and self.tick_count >= 0

    async def run_simulation(self, tick_times: int, data_collector=None):
        """
        运行模拟

        在角色生成完成后调用，开始执行实验模拟

        参数:
        - tick_times: 要运行的tick数量
        - data_collector: 数据收集器
        """

        # 确保存在actor
        if not self.actors:
            self.set_error("Cannot start simulation without actors.")
            raise ValueError("Cannot start simulation without actors.")

        # 增加状态锁，防止并发运行
        if self.status == 'running':
            error_msg = f"实验 {self.id} 已经在运行中，无法重复启动。"
            print(error_msg)
            raise Exception(error_msg)

        # 确保实验已经初始化或暂停，否则进行初始化
        if self.status not in ['initialized', 'paused']:
            print(f"实验 {self.id} 尚未初始化或处于无效状态 ({self.status})，正在初始化...")
            await self.initialize()

        # 清理一些状态，做一些粗活
        self._creating_status = "simulation_running"
        self.status = "running"
        self.simulation_progress.clear()
        self._update_progress(self.simulation_progress, status="starting", total_ticks=tick_times, completed_ticks=0, scheme=self.scheme, experiment_id=self.id, error=None)
        self.last_modified = datetime.datetime.now().isoformat()

        # 创建一个异步任务来运行模拟，这样可以在需要时取消它
        async def run_simulation_task():
            try:
                # 创建一个管理模拟的模拟器
                simulation_engine = SimulationEngine(self.llm, self.mcps, data_collector=data_collector)

                # 创建mcp管理器
                self.mcp_manager = await MCPManager.create_for_simulator(simulation_engine, self.data_collector, self.default_mcp_config, self.llm)

                # 获取 actor 实例和结构实例，传入
                actor_instances = self.get_actors_for_simulation(llm=self.llm, mcp_manager=self.mcp_manager, data_collector=self.data_collector)

                # 获取Structure
                structure_instance = self._get_structure_for_simulation()

                # 如果Structure尚未完成初始化，则执行初始化工作
                await structure_instance.initialize_state(self)

                # 给Structure注册上工具
                await structure_instance.register_tools(self.mcp_manager)

                # 进入mcp_manager的上下文
                await self.mcp_manager.initialize()

                # 确定起始tick和需要运行的tick数量
                start_tick = self.tick_count

                # 运行模拟
                final_world_params = await simulation_engine.run_simulation(
                    actors=actor_instances,
                    world_params=self.world_params.copy(),
                    base_logic=self.base_logic,
                    mcp_manager=self.mcp_manager,
                    mcps=self.mcps,
                    structure=structure_instance,
                    tick_times=tick_times,
                    start_tick=start_tick,  # 明确指定起始tick
                    tick_callback=self._simulation_progress_callback
                )

                print("运行结束")
                self.update_after_simulation(final_world_params, simulation_engine.tick_count)
                self._update_progress(self.simulation_progress, status="completed", completed_ticks=simulation_engine.tick_count)

            except asyncio.CancelledError:
                # 处理任务被取消的情况
                print(f"实验 {self.id} 的模拟被中断")

                # 回滚未完成的tick数据
                if self.data_collector:
                    discarded_tick = self.data_collector.discard_last_tick()
                    if discarded_tick:
                        print(f"已丢弃未完成的tick {discarded_tick['tick_number']}")

                # 更新状态为暂停
                self.status = "paused"
                self._creating_status = "simulation_paused"
                self.last_modified = datetime.datetime.now().isoformat()

                # 保存实验状态
                if self._save_exp_call:
                    self._save_exp_call(self.id)

                # 重新抛出异常，确保调用者知道任务被取消
                raise

            except Exception as e:
                # 处理其他异常
                error_msg = f"模拟运行出错: {str(e)}"
                print(error_msg)
                self.set_error(error_msg)
                raise

            finally:
                # 清理资源
                self._runtime["simulation_task"] = None

        # 创建并启动任务
        task = asyncio.create_task(run_simulation_task())
        self._runtime["simulation_task"] = task

        try:
            # 等待任务完成
            await task
        except asyncio.CancelledError:
            # 如果外部取消了等待，不要重新抛出异常
            print(f"等待实验 {self.id} 的模拟任务被取消")

        print("关闭mcp_manager的上下文")

    async def pause_simulation(self):
        """
        暂停正在运行的模拟

        取消当前的模拟任务，回滚未完成的tick数据，并将状态设置为暂停

        Returns:
            bool: 是否成功暂停
        """
        # 检查当前状态
        if self.status != 'running':
            print(f"实验 {self.id} 当前不在运行中，无法暂停")
            return False

        # 获取当前的模拟任务
        task = self._runtime.get("simulation_task")
        if not task:
            print(f"实验 {self.id} 没有正在运行的模拟任务")
            return False

        # 取消任务
        print(f"正在暂停实验 {self.id} 的模拟...")
        task.cancel()

        try:
            # 等待任务被取消
            await task
        except asyncio.CancelledError:
            # 预期的异常，任务已被取消
            pass
        except Exception as e:
            # 处理其他异常
            print(f"暂停实验 {self.id} 时发生错误: {str(e)}")
            return False

        return True

    async def resume_simulation(self):
        """
        从暂停状态恢复模拟

        检查状态一致性，然后继续运行模拟

        Returns:
            bool: 是否成功恢复
        """
        # 检查当前状态
        if self.status != 'paused':
            print(f"实验 {self.id} 当前不是暂停状态，无法恢复")
            return False

        # 确保状态一致性
        if not await self._ensure_state_consistency():
            print(f"实验 {self.id} 状态不一致，无法恢复")
            return False

        # 继续运行模拟
        print(f"正在恢复实验 {self.id} 的模拟...")
        # 计算剩余需要运行的tick数量
        remaining_ticks = self.expected_tick_count - self.tick_count
        if remaining_ticks <= 0:
            print(f"实验 {self.id} 已完成所有预期的tick，无需恢复")
            return True

        await self.run_simulation(remaining_ticks, data_collector=self.data_collector)

        return True

    async def _ensure_state_consistency(self):
        """
        确保实验状态的一致性

        检查tick_count与数据收集器中的最后一个tick编号是否一致
        如果不一致，尝试修复状态

        Returns:
            bool: 状态是否一致
        """
        if not self.data_collector or not self.data_collector.ticks:
            # 如果没有数据收集器或没有tick数据，无法检查一致性
            return True

        # 获取数据收集器中最后一个tick的编号
        last_tick_number = self.data_collector.ticks[-1]["tick_number"]

        if self.tick_count != last_tick_number:
            print(f"实验 {self.id} 状态不一致: tick_count={self.tick_count}, 最后一个tick编号={last_tick_number}")

            # 尝试修复状态
            if self.tick_count < last_tick_number:
                # 如果tick_count小于最后一个tick编号，可能是数据收集器中有未完成的tick
                # 丢弃这些tick
                while self.data_collector.ticks and self.data_collector.ticks[-1]["tick_number"] > self.tick_count:
                    discarded_tick = self.data_collector.discard_last_tick()
                    print(f"丢弃了tick {discarded_tick['tick_number']}")
            else:
                # 如果tick_count大于最后一个tick编号，更新tick_count
                self.tick_count = last_tick_number
                print(f"更新tick_count为 {last_tick_number}")

            # 保存更新后的状态
            if self._save_exp_call:
                self._save_exp_call(self.id)

            # 再次检查一致性
            if self.tick_count != self.data_collector.ticks[-1]["tick_number"]:
                print(f"无法修复实验 {self.id} 的状态不一致")
                return False

        return True

    async def close(self):
        """
        关闭实验资源

        在实验结束或应用关闭时调用，用于释放资源
        """
        # 如果有正在运行的模拟任务，先尝试暂停
        if self._runtime.get("simulation_task"):
            await self.pause_simulation()

        # 释放MCP管理器资源
        if self._runtime["mcp_manager"]:
            await self._runtime["mcp_manager"].close_client()
            self._runtime["mcp_manager"] = None

    def set_blueprint(self, blueprint: Dict[str, Any]):
        """
        设置蓝图数据

        在蓝图生成完成后调用，用于保存生成的蓝图并更新相关状态

        参数:
        - blueprint: 生成的蓝图数据
        """
        self.blueprint = blueprint
        self.idea = blueprint.get("idea", self.idea) # Preserve scheme if already set by user
        self.scheme = blueprint.get("scheme", self.idea) # Preserve scheme if already set by user
        self.base_logic = blueprint.get("world_logic", "")
        self.world_logic = blueprint.get("world_logic", "")

        self.world_params = {param["name"]: param["value"] for param in blueprint.get("world_params", [])}


        self.actors_guidance = blueprint.get("actors_guidance", "")
        self.mcps = blueprint.get("mcps", []) # Capture MCPs from blueprint
        self.mcps.extend(self.required_mcps)
        self._creating_status = "blueprint_generated"
        self.error = None # Clear previous errors
        self.last_modified = datetime.datetime.now().isoformat()
        # self.status = "draft"



    # def set_actors(self, actors: Dict[str, Actor0]):
    #     """
    #     设置 actors 数据（将实例转换为可序列化的数据）
    #     """
    #     self.actors = {}
    #     self.add_actors(actors)
    #     self.set_actor_gen_completed()

    def set_actor_gen_running(self):
        """
        设置角色生成进行中状态
        """
        self._creating_status = "actors_processing"
        self.status = "running"
        self.error = None # Clear previous errors
        self.last_modified = datetime.datetime.now().isoformat()
        self.actor_gen_status = {
            "status": "in_progress",
            "progress": 5,
            "message": "正在生成计划..."
        }
        if self._save_exp_call:
            self._save_exp_call(self.id)

    def set_actor_gen_completed(self):
        """
        设置角色生成完成状态

        在角色生成完成后调用，更新实验状态
        """
        self._creating_status = "actors_generated"
        self.actor_gen_status = {
            "status": "completed",
            "progress": 100,
            "message": f"生成完成！共 {len(self.actors)} 个智能体。"
        }
        self.status = "paused"      # 从草稿修改为暂停状态。
        self.error = None # Clear previous errors
        self.last_modified = datetime.datetime.now().isoformat()

        if self._save_exp_call:
            self._save_exp_call(self.id)

    def add_actors(self, actors_data: List[Dict[str, Any]]):
        """
        添加角色数据（字典），并清除旧的运行时实例缓存。
        """
        for actor_data in actors_data:
            actor_id = actor_data.get("id")
            if actor_id:
                self.actors[actor_id] = actor_data

        # 清除运行时实例缓存，因为基础数据已改变
        self._runtime['actor_instances'] = {}
        self.last_modified = datetime.datetime.now().isoformat()

    def import_actors(self, actors_data: Dict[str, Dict[str, Any]]):
        """
        从外部导入角色数据（JSON格式）

        在用户手动导入角色数据时调用，用于从JSON格式导入角色

        参数:
        - actors_data: 角色数据字典

        返回:
        - 成功导入的角色数量和失败的角色数量
        """
        if not actors_data:
            return 0, 0

        success_count = 0
        failed_count = 0

        # 清空现有的actors和运行时实例，以避免冲突
        self.actors = {}
        self._runtime['actor_instances'] = {}

        for actor_id, actor_data in actors_data.items():
            try:
                # 确保数据中包含必要的字段
                required_fields = ["id", "role", "type", "attrs", "params"]
                if not all(field in actor_data for field in required_fields):
                    failed_count += 1
                    continue

                # 将导入的actor数据添加到experiment.actors字典
                self.actors[actor_id] = actor_data
                success_count += 1
            except Exception as e:
                print(f"导入actor {actor_id} 失败: {e}")
                failed_count += 1

        # 更新修改时间
        self.last_modified = datetime.datetime.now().isoformat()

        # 更新actors生成状态
        if success_count > 0:
            self.set_actor_gen_completed()

        # # 如果有data_collector，通知它有新的actors
        if self.data_collector and success_count > 0:
            self.data_collector.collect_actors(list(self.actors.values()))

        return success_count, failed_count

    def get_actors_for_simulation(self,
                                 llm: LLMClient,
                                 mcp_manager,
                                 data_collector: DataCollector) -> Dict[str, Actor0]:
        """
        获取用于模拟的角色实例（从actor的初始属性（self.actors）中创建）

        在开始运行模拟前调用，用于获取或创建角色实例

        参数:
        - llm: 语言模型客户端
        - mcp_manager: MCP管理器
        - data_collector: 数据收集器

        返回:
        - 角色实例字典
        """
        # 如果缓存有效且actor数量匹配，直接返回缓存
        if self._runtime["actor_instances"] and len(self._runtime["actor_instances"]) == len(self.actors):
            return self._runtime["actor_instances"]

        # 惰性实例化：从存储的字典数据创建 actor 实例
        actors_instances = {}
        print(f"开始惰性实例化 {len(self.actors)} 个智能体...")
        for actor_id, actor_data in self.actors.items():
            # 确保 actor_data 包含 id
            if "id" not in actor_data:
                actor_data["id"] = actor_id

            actor = Actor0(
                actor_id=actor_data["id"],
                type=actor_data.get("type", "N/A"),
                name=actor_data.get("name", ""),
                attrs_desc=data_collector.meta_data.get("attrs_desc", ""),
                params_desc=data_collector.meta_data.get("params_desc", ""),
                role=actor_data.get("role", ""),
                attrs=actor_data.get("attrs", {}),
                params=actor_data.get("params", {}),
                mcps=self.mcps,
                actor_logic=actor_data.get("logic", data_collector.meta_data.get("actor_logic", "")),
                llm=llm,
            )
            actors_instances[actor_id] = actor

        self._runtime["actor_instances"] = actors_instances
        return actors_instances

    def _get_structure_for_simulation(self) -> BaseStructure:
        """
        获取用于模拟的结构实例

        在生成角色或运行模拟前调用，用于获取或创建结构实例

        返回:
        - 结构实例
        """
        if self._runtime["structure_instance"]:
            return self._runtime["structure_instance"]

        # 第一步，根据结构类型，创建结构实例
        StructureClass = STRUCTURE_MAP.get(self.structure_type, BaseStructure)
        structure = StructureClass(self.structure_config, self.data_collector)

        # 如果有tick数据，则尝试恢复structure的状态（不用用这个方法，来更新structure的状态，这个方法只是一次性）
        if self.data_collector and self.data_collector.ticks:
            # 获取最新的一个tick
            latest_tick = self.data_collector.ticks[-1]
            if "structure" in latest_tick and latest_tick["structure"]:
                # 从最新tick的structure字段恢复状态
                structure.from_tick_data(latest_tick["structure"])
                print(f"从tick {latest_tick['tick_number']} 恢复了Structure状态")

        self._runtime["structure_instance"] = structure
        return structure
    def update_after_simulation(self, world_params: Dict[str, Any], tick_count: int):
        """
        模拟完成后更新实验数据

        在模拟运行完成后调用，用于更新世界参数和状态

        参数:
        - world_params: 最终的世界参数
        - tick_count: 完成的tick数量
        """
        self.world_params = world_params
        self.tick_count = tick_count
        self._creating_status = "completed"
        self.status = "运行完毕"
        self.error = None # Clear previous errors
        self.last_modified = datetime.datetime.now().isoformat()

        # 如果有运行时 actor 实例，更新存储的数据
        if self._runtime["actor_instances"]:
            for actor_id, actor in self._runtime["actor_instances"].items():
                if actor_id in self.actors:
                    self.actors[actor_id]["attrs"] = actor.attrs
                    self.actors[actor_id]["params"] = actor.params
        # 持久化
        if self._save_exp_call:
            self._save_exp_call(self.id)

    def set_error(self, error_msg: str):
        """
        设置错误状态

        在实验过程中发生错误时调用，用于记录错误信息

        参数:
        - error_msg: 错误信息
        """
        self.error = error_msg
        self._creating_status = "error"
        self.status = "paused"
        self.last_modified = datetime.datetime.now().isoformat()

    def to_dict(self) -> Dict[str, Any]:
        """
        将实验转换为字典，用于序列化和保存

        返回:
        - 包含实验所有数据的字典
        """
        # 基本实验元数据
        result = {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "user_id": self.user_id,  # 添加用户ID
            "created_at": self.created_at,
            "last_modified": self.last_modified,
            "idea": self.idea,
            "model_for_blueprint": self.model_for_blueprint,
            "code_rules": self.code_rules,
            "scheme": self.scheme,
            "blueprint": self.blueprint,
            "actors": self.actors,
            "world_params": self.world_params,
            "base_logic": self.base_logic,
            "actors_guidance": self.actors_guidance,
            "mcps": self.mcps,
            "tick_count": self.tick_count,
            "structure_type": self.structure_type,
            "structure_config": self.structure_config,
            "_creating_status": self._creating_status,
            "status": self.status,
            "error": self.error,
            "results": self.results,
            "actor_generation_progress": self.actor_generation_progress,
            "simulation_progress": self.simulation_progress,
            "expected_tick_count": self.expected_tick_count,
            "display_tick": self.display_tick,
        }

        # 如果有数据收集器，获取其数据
        if self.data_collector:
            result["data_collector"] = self.data_collector.to_dict()

        return result

    @classmethod
    def from_dict(cls, data: Dict[str, Any], llm: LLMClient, default_mcp_config: List, save_exp_call: Callable) -> 'Experiment':
        """
        从字典创建实验实例

        在从文件加载实验时调用

        参数:
        - data: 包含实验数据的字典
        - llm: 语言模型客户端
        - default_mcp_config: 默认的MCP配置列表
        - save_exp_call: 保存实验的回调函数

        返回:
        - 新的实验实例
        """
        exp_id = data.get("id")
        user_id = data.get("user_id", "default_user")  # 从数据中获取user_id，如果没有则使用默认值

        # 创建数据收集器
        data_collector = None
        if "data_collector" in data:
            data_collector = DataCollector.from_dict(data["data_collector"])
        else:
            data_collector = DataCollector(exp_id)

        # 创建实验实例
        experiment = cls(
            exp_id=exp_id,
            llm=llm,
            default_mcp_config=default_mcp_config,
            data_collector=data_collector,
            save_exp_call=save_exp_call,
            user_id=user_id  # 设置用户ID
        )

        # 设置实验属性
        experiment.name = data.get("name", f"实验-{exp_id[:8]}")
        experiment.description = data.get("description", "")
        experiment.created_at = data.get("created_at", experiment.created_at)
        experiment.last_modified = data.get("last_modified", experiment.last_modified)
        experiment.idea = data.get("idea")
        experiment.model_for_blueprint = data.get("model_for_blueprint")
        experiment.code_rules = data.get("code_rules")
        experiment.scheme = data.get("scheme")
        experiment.blueprint = data.get("blueprint", {})
        experiment.actors = data.get("actors", {})
        experiment.world_params = data.get("world_params", {})
        experiment.base_logic = data.get("base_logic", "")
        experiment.actors_guidance = data.get("actors_guidance", "")
        experiment.mcps = data.get("mcps", [])
        experiment.tick_count = data.get("tick_count", -1)
        experiment.structure_type = data.get("structure_type", "City")
        experiment.structure_config = data.get("structure_config", {})
        experiment._creating_status = data.get("_creating_status", "created")
        experiment.status = data.get("status", "draft")
        experiment.error = data.get("error")
        experiment.results = data.get("results", {})
        experiment.actor_generation_progress = data.get("actor_generation_progress", {})
        experiment.simulation_progress = data.get("simulation_progress", {})
        experiment.expected_tick_count = data.get("expected_tick_count", 0)
        experiment.display_tick = data.get("display_tick", 0)

        return experiment

    def get_status(self) -> Dict[str, Any]:
        """
        获取实验状态

        返回包含实验基本信息和状态的字典，用于API响应

        返回:
        - 包含实验状态信息的字典
        """
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "user_id": self.user_id,  # 添加用户ID到状态信息
            "created_at": self.created_at,
            "last_modified": self.last_modified,
            "idea": self.idea,
            "scheme": self.scheme,
            "structure_type": self.structure_type,
            "model_for_blueprint": self.model_for_blueprint,
            "code_rules": self.code_rules,
            "status": self.status,
            "_creating_status": self._creating_status,
            "error": self.error,
            "tick_count": self.tick_count,
            "expected_tick_count": self.expected_tick_count,
            "display_tick": self.display_tick,
            "actor_count": len(self.actors) if self.actors else 0,
            "blueprint": self.blueprint,
        }

    def to_frontend_dict(self) -> dict:
        """
        合并Experiment元数据和DataCollector收集的数据，输出给前端。
        """
        # 1. 获取datacollector的全部数据
        collector_data = self.data_collector.get_all_data() if self.data_collector else {}
        # 2. 合并实验元数据到meta_data
        meta_data = dict(collector_data.get("meta_data", {}))
        meta_data.update({
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "created_at": self.created_at,
            "last_modified": self.last_modified,
            "status": self.status,
            "_creating_status": self._creating_status,
            "structure_type": self.structure_type,
            "tick_count": self.tick_count,      # 运行了多少tick
            "expected_tick_count": self.expected_tick_count,    # 总共要运行多少tick
            "display_tick": self.display_tick,  # 当前显示的tick
            "error": self.error,
            "results": self.results,
            "blueprint": self.blueprint,
            "code_rules": self.code_rules,
        })
        # 3. 组装最终输出
        out = dict(collector_data)
        out["meta_data"] = meta_data
        return out

    def edit_blueprint(self, patch: List[Dict]) -> tuple[bool, Any]:
        """
        使用JSON Patch原子化地编辑蓝图，并同步所有相关数据。
        """
        if self.status == 'running':
            return False, "不能在实验运行时编辑蓝图。"
        try:
            # 在副本上尝试应用补丁
            new_blueprint = apply_patch(self.blueprint, patch)

            # 更新蓝图和所有派生状态
            self.set_blueprint(new_blueprint)

            # 同步到DataCollector
            if self.data_collector:
                self.data_collector.collect_meta_data({"blueprint": self.blueprint})

            # 标记修改并保存
            self.last_modified = datetime.datetime.now().isoformat()
            if self._save_exp_call:
                self._save_exp_call(self.id)

            return True, self.blueprint
        except JsonPatchException as e:
            return False, f"蓝图更新失败: 无效的JSON Patch - {e}"
        except Exception as e:
            return False, f"蓝图更新失败: {e}"

    def edit_actors_batch(self, operations: List[Dict]) -> tuple[bool, Any]:
        """
        使用批量操作列表，事务性地编辑Actors。
        操作: {"op": "add", "actor_data": {...}}
              {"op": "update", "actor_id": "...", "patch": [...]}
              {"op": "remove", "actor_id": "..."}
        """
        if self.status == 'running':
            return False, "不能在实验运行时编辑智能体。"

        temp_actors = self.actors.copy()
        newly_added_ids = []

        try:
            # 阶段一: 在临时副本上应用所有操作
            for op in operations:
                if op.get("op") == "add":
                    actor_data = op.get("actor_data", {})
                    # TODO: 在此进行更严格的数据验证
                    if not all(k in actor_data for k in ["type", "name", "role"]):
                        raise ValueError("新增的智能体缺少必要字段 (type, name, role)")
                    actor_id = f"actor_{uuid.uuid4().hex[:8]}"
                    actor_data["id"] = actor_id
                    temp_actors[actor_id] = actor_data
                    newly_added_ids.append(actor_id)

                elif op.get("op") == "update":
                    actor_id = op.get("actor_id")
                    patch = op.get("patch")
                    if not actor_id or not patch:
                        raise ValueError("更新操作缺少 'actor_id' 或 'patch'")
                    if actor_id not in temp_actors:
                        raise ValueError(f"尝试更新不存在的智能体: {actor_id}")
                    temp_actors[actor_id] = apply_patch(temp_actors[actor_id], patch)

                elif op.get("op") == "remove":
                    actor_id = op.get("actor_id")
                    if not actor_id:
                        raise ValueError("删除操作缺少 'actor_id'")
                    if actor_id not in temp_actors:
                        raise ValueError(f"尝试删除不存在的智能体: {actor_id}")
                    del temp_actors[actor_id]
                else:
                    raise ValueError(f"不支持的操作: {op.get('op')}")

            # 阶段二: 如果全部成功，则提交更改
            self.actors = temp_actors
            # 清理运行时缓存，因为基础数据已变
            self._runtime['actor_instances'] = {}

            # 阶段三: 同步 DataCollector
            if self.data_collector:
                # 直接用新的 actor 列表覆盖 DataCollector 中的列表
                self.data_collector.collect_actors(list(self.actors.values()), delete_old=True)

            # 阶段四: 保存
            self.last_modified = datetime.datetime.now().isoformat()
            if self._save_exp_call:
                self._save_exp_call(self.id)

            return True, {"message": "智能体批量编辑成功", "actors_count": len(self.actors)}

        except (ValueError, JsonPatchException, KeyError) as e:
            return False, f"智能体编辑失败: {e}"
