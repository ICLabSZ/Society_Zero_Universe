# from typing import List, TYPE_CHECKING
# import asyncio
# import uuid
# from core.actor import Actor0
# from core.mcp_manager import MCPManager
# from prompts import *  # noqa: F403
# from prompts.actor_prompts import ACTOR_ACTION_FEEDBACK_PROMPT
# from utils.json_utils import save_json_load2
# from utils.llms import LLMClient
# from structure.city import City

# if TYPE_CHECKING:
#     from core.datacollector import DataCollector

# class World0():

#     def __init__(
#         self,
#         base_logic: str = "",
#         params: dict = {},
#         actors_guidance: str = "",
#         llm: LLMClient | None = None,
#         mcps: List[str] = [],
#         mcp_manager: MCPManager | None = None,
#         data_collector: 'DataCollector' | None = None
#     ):
#         self.actors: dict[str, Actor0] = {}
#         self.base_logic = base_logic
#         self.actors_guidance = actors_guidance
#         self.mcps = mcps
#         self.llm = llm
#         self.mcp_manager = mcp_manager
#         self.params = params
#         self.tick_count = 0
#         self.data_collector = data_collector

#         self.structure = City()

#     async def _init_actors(self, progress_callback=None):
#         # 限制并发数
#         semaphore = asyncio.Semaphore(self.llm.batch_size)
#         # 每次请求的actor数量
#         ACTORS_PER_LLM_CALL = 5

#         plan_prompt = GUIDELINE_TO_CREAT_ACTORS_PLAN.format(
#             base_logic=self.base_logic,
#             actors_guidance=self.actors_guidance,
#             structure_requirements=self.structure.requirements
#         )
#         print("Generating actor creation plan...")

#         plan_result, history = await self.mcp_manager.reasoning(plan_prompt, allowed_mcps=self.mcps, system="你是World。World运行的基本逻辑是" + self.base_logic, as_json=True)
#         print(f"Actor creation plan received: {plan_result}")

#         plan_details = plan_result["plan"]
#         create_count = int(plan_result["count"])
#         attrs_list = plan_result["actor_attrs"]
#         attrs_description = plan_result["attrs_desc"]
#         params_list = plan_result["actor_params"]
#         params_description = plan_result["params_desc"]
#         actor_logic = plan_result["actor_logic"]

#         if create_count == 0:
#             print("No actors to create based on the plan.")
#             return

#         # 通知进度回调总数量
#         if progress_callback:
#             progress_callback(create_count, 0)

#         # 2. Concurrently create actors in batches
#         tasks = []

#         # This inner function will be run by each task
#         async def _generate_batch_task(current_offset_for_prompt: int, num_actors_for_this_llm_call: int):
#             async with semaphore:
#                 print(f"Task started: Requesting batch of {num_actors_for_this_llm_call} actors. Offset: {current_offset_for_prompt}")
#                 actors_creation_prompt = PLAN_TO_CREATE_ACTORS.format(
#                     current_count=current_offset_for_prompt,
#                     batch_size=num_actors_for_this_llm_call,
#                     plan=plan_details,
#                     actor_attrs=attrs_list,
#                     attrs_desc=attrs_description,
#                     actor_params=params_list,
#                     params_desc=params_description
#                 )

#                 batch_creation_result = await self.llm.ask_json(
#                     actors_creation_prompt,
#                     system="你是World。World运行的基本逻辑是" + self.base_logic
#                 )
#                 # User's requested print statement:
#                 print(f"创建了一批actor: {batch_creation_result}")
#                 return batch_creation_result.get("actors", [])
#                 # try:
#                 #     # batch_creation_result = await self.llm.ask_json(actors_creation_prompt)
#                 # except Exception as e:
#                 #     print(f"Error in task for offset {current_offset_for_prompt}, batch size {num_actors_for_this_llm_call}: {e}")
#                 #     return [] # Return empty list on error to not break asyncio.gather

#         actors_requested_via_tasks = 0
#         print(f"Starting actor generation tasks. Total actors to create: {create_count}. Actors per LLM call: {ACTORS_PER_LLM_CALL}")

#         while actors_requested_via_tasks < create_count:
#             num_to_request_in_this_task = min(ACTORS_PER_LLM_CALL, create_count - actors_requested_via_tasks)
#             if num_to_request_in_this_task <= 0:
#                 break

#             task = asyncio.create_task(
#                 _generate_batch_task(
#                     current_offset_for_prompt=actors_requested_via_tasks,
#                     num_actors_for_this_llm_call=num_to_request_in_this_task
#                 )
#             )
#             tasks.append(task)
#             actors_requested_via_tasks += num_to_request_in_this_task

#         print(f"All {len(tasks)} actor generation tasks created. Waiting for completion...")
#         all_actor_data_batches = await asyncio.gather(*tasks)
#         print("All actor generation tasks completed.")

#         for actor_data_batch in all_actor_data_batches:
#             if not actor_data_batch:
#                 continue
#             for actor_data in actor_data_batch:
#                 if len(self.actors) >= create_count:
#                     break

#                 if not isinstance(actor_data, dict) or "role" not in actor_data or "attrs" not in actor_data or "params" not in actor_data:
#                     print("WORLD")
#                     print(f"Skipping malformed actor data: {actor_data}")
#                     continue

#                 actor = Actor0(
#                     actor_id=uuid.uuid4().hex,
#                     role=actor_data["role"],
#                     actor_logic=actor_logic,
#                     attrs=actor_data["attrs"],
#                     params=actor_data["params"],
#                     mcps=self.mcps,
#                     llm=self.llm,
#                     mcp_manager=self.mcp_manager
#                 )
#                 self.actors[actor.id] = actor

#                 # 更新进度回调
#                 if progress_callback:
#                     progress_callback(create_count, len(self.actors), actor)

#             if len(self.actors) >= create_count:
#                 break
#         print(f"World initialization complete. Created {len(self.actors)}/{create_count} actors.")

#     # async def update_params(self):
#     #     update_prompt = WORLD_PARAMS_UPDATE_PROMPT.format(
#     #         base_logic=self.base_logic,
#     #         params=self.params
#     #     )
#     #     result = await self.llm.ask_json(update_prompt)
#     #     print(f"World params updated: {result}")
#     #     if "params" in result and result["params"] is not None:
#     #         if isinstance(result["params"], dict):
#     #             self.params.update(result["params"])
#     #         else:
#     #             print(f"警告: World params 更新期望一个字典，但收到了 {type(result['params'])}")

#     async def initialize(self, progress_callback=None):
#         # 首先初始化agent
#         await self._init_actors(progress_callback)

#         # 然后进行初步的actor数据收集
#         for actor in self.actors.values():
#             if self.data_collector:
#                 self.data_collector.collect_actor_state(actor.id, actor.role, actor.attrs, actor.params)


#     async def tick(self):
#         print(f"-------------------- World tick {self.tick_count} --------------------")

#         # 首先启动一个新的数据收集tick
#         if self.data_collector:
#             self.data_collector.start_new_tick(self.tick_count)

#         # 然后更新世界参数
#         await self.update_params()
#         if self.data_collector:
#             self.data_collector.collect_world_params(self.params)
#         # 有actors，进行正常处理

#         async def process_actor(actor):
#             # 对每一个actor，首先生成它的环境
#             circumstance = await self.structure.generate_circumstance(actor, self)
#             circumstance = "世界信息: " + str(self.params) + "\n环境信息: " + circumstance

#             # 然后执行actor的逻辑，获得它的下一个行动意图
#             action = await actor.tick(circumstance)

#             # 然后根据actor的行动意图，生成调整actor参数
#             feedback_prompt = ACTOR_ACTION_FEEDBACK_PROMPT.format(
#                 world_params=self.params,
#                 actor_logic=actor.actor_logic,
#                 actor_info=actor.PROMPT_INFO,
#                 circumstance=circumstance,
#                 action=action
#             )
#             feedback_result, history = await self.mcp_manager.reasoning(
#                 feedback_prompt,
#                 allowed_mcps=self.mcps,
#                 system="你是World。World运行的基本逻辑是" + self.base_logic,
#                 as_json=True
#             )
#             print(f"更新后的params: {feedback_result}")
#             if "params" in feedback_result and feedback_result["params"] is not None:
#                 if isinstance(feedback_result["params"], dict):
#                     actor.params.update(feedback_result["params"])
#                 else:
#                     print(f"警告: Actor {actor.id} 的 params 更新期望一个字典，但收到了 {type(feedback_result['params'])}")

#             # 然后收集actor的最新状态
#             if self.data_collector:
#                 self.data_collector.collect_actor_state(actor.id, actor.role, actor.attrs, actor.params)

#         # 并行处理所有agents
#         sem = asyncio.Semaphore(self.llm.batch_size)  # 限制同时运行3个actor
#         async def process_actor_with_sem(actor):
#             async with sem:
#                 await process_actor(actor)
#         await asyncio.gather(*[process_actor_with_sem(actor) for actor in self.actors.values()])

#         self.tick_count += 1
