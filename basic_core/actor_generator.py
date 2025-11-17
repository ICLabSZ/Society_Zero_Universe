from typing import Dict, Any, List, Callable, Optional
import asyncio
import uuid
from basic_core.actor import Actor0
from basic_core.mcp_manager import MCPManager
from src.basic.utils.llms import LLMClient
from src.basic.prompts import GUIDELINE_TO_CREAT_ACTORS_PLAN, PLAN_TO_CREATE_ACTORS


class ActorGenerator:
    """
    负责根据蓝图生成 actors 的服务。
    每个实例维护自己的 MCP 管理器，确保配置隔离。
    """

    def __init__(self, llm: LLMClient, mcp_manager: Optional[MCPManager] = None, mcp_config=None, data_collector=None):
        """
        初始化 actor 生成器

        Args:
            llm: LLM 客户端，用于生成 actors
            mcp_manager: 可选，外部提供的 MCP 管理器实例
            mcp_config: 可选，MCP 管理器配置，如果未提供则使用默认配置
            data_collector: 可选，用于收集生成过程中的数据
        """
        self.llm = llm
        self.data_collector = data_collector
        # 使用外部提供的 MCP 管理器或创建新的实例
        self.mcp_manager = mcp_manager or MCPManager(
            mcps_config=mcp_config or self._get_default_mcp_config(),
            llm_client=llm
        )
        self._owns_mcp_manager = mcp_manager is None  # 标记是否拥有 MCP 管理器实例

    def _get_default_mcp_config(self):
        """获取默认的 MCP 配置"""
        from src.basic.config import mcps
        return mcps

    async def generate_actors(self,
                             base_logic: str,
                             actors_guidance: str,
                             structure_requirements: str,
                             mcps: List[str] = [],
                             extra_requirement: Optional[str] = None,
                             progress_callback: Optional[Callable] = None) -> Dict[str, Actor0]:
        """
        根据世界逻辑和指导方针生成 actors

        Args:
            base_logic: 世界运行的基本逻辑
            actors_guidance: actor 创建的指导方针
            structure_requirements: 结构要求（如城市结构）
            mcps: 允许使用的 MCP 列表
            progress_callback: 可选的进度回调函数，签名为 (total, completed, actor=None)

        Returns:
            包含生成的 actors 的字典，以 actor_id 为键
        """
        # 限制并发数
        semaphore = asyncio.Semaphore(self.llm.batch_size)
        # 每次请求的actor数量
        ACTORS_PER_LLM_CALL = 5
        actors = {}

        plan_prompt = GUIDELINE_TO_CREAT_ACTORS_PLAN.format(
            base_logic=base_logic,
            actors_guidance=actors_guidance,
            extra_requirement=extra_requirement,
            structure_requirements=structure_requirements
        )
        # print("Generating actor creation plan...")
        if progress_callback:
            progress_callback("hint", "planing")

        plan_result, history = await self.mcp_manager.reasoning(
            plan_prompt,
            allowed_mcps=mcps,
            system="你是World。World运行的基本逻辑是" + base_logic,
            as_json=True
        )
        print(f"Actor creation plan received: {plan_result}")

        # 完成计划后，回调。
        if progress_callback:
            progress_callback("plan", {"plan": plan_result, "reasoning": history})

        plan_details = plan_result["plan"]
        create_count = int(plan_result["count"])
        attrs_list = plan_result["actor_attrs"]
        attrs_description = plan_result["attrs_desc"]
        params_list = plan_result["actor_params"]
        params_description = plan_result["params_desc"]
        actor_logic = plan_result["actor_logic"]
        actor_types = plan_result["actor_types"]
        actor_types_str = ", ".join(actor_types)

        if create_count == 0:
            print("No actors to create based on the plan.")
            return actors

        # # 通知进度回调总数量
        # if progress_callback:
        #     progress_callback(create_count, 0)
        if progress_callback:
            progress_callback("hint", "creating")

        # 2. Concurrently create actors in batches

        # This inner function will be run by each task
        async def _generate_batch_task(offset: int, count: int):
            async with semaphore:
                print(f"Task started: Requesting batch of {count} actors. Offset: {offset}")
                actors_creation_prompt = PLAN_TO_CREATE_ACTORS.format(
                    current_count=offset,
                    batch_size=count,
                    plan=plan_details,
                    actor_attrs=attrs_list,
                    attrs_desc=attrs_description,
                    actor_params=params_list,
                    params_desc=params_description,
                    actor_types=actor_types_str
                )

                batch_creation_result = await self.llm.ask_json_list(
                    actors_creation_prompt,
                    system="你是World。World运行的基本逻辑是" + base_logic
                )
                # User's requested print statement:
                print(f"创建了一批actor: {batch_creation_result}")


                result = []
                if isinstance(batch_creation_result, dict):
                    if "role" in batch_creation_result:
                        # 可能直接返回了一个actor的dict
                        result = [batch_creation_result]
                    elif isinstance( batch_creation_result.get("actors"), list):
                        # 可能返回了一个 {actors: [...]}
                        result = batch_creation_result.get("actors")
                if not isinstance(batch_creation_result, list):
                    print("Warning: 该批创建的actor数据格式不正确(将返回空列表)")
                    result = []
                if len(batch_creation_result) > 0 and not isinstance(batch_creation_result[0], dict):
                    print("Warning: 该批创建的actor数据格式不正确(将返回空列表)，")
                    result = []
                result = batch_creation_result

                created_actors = []
                for actor_data in result:
                    actor = Actor0(
                        actor_id=f"actor_{offset + len(created_actors)}",
                        role=actor_data["role"],
                        type=actor_data["type"],
                        attrs=actor_data["attrs"],
                        params=actor_data["params"],
                        attrs_desc=attrs_description,
                        params_desc=params_description,
                        actor_logic=actor_logic,
                        mcps=mcps,
                        llm=self.llm,
                        mcp_manager=self.mcp_manager
                    )
                    created_actors.append(actor)


                if progress_callback:
                    progress_callback("actors", {"actors": created_actors, "offset": offset, "count": count})
                return created_actors


        # 创建迭代的任务
        created_count = 0
        tasks = []

        while created_count < create_count:
            num_to_request_in_this_task = min(ACTORS_PER_LLM_CALL, create_count - created_count)
            if num_to_request_in_this_task <= 0:
                break

            task = asyncio.create_task(
                _generate_batch_task(
                    offset=created_count,
                    count=num_to_request_in_this_task
                )
            )
            tasks.append(task)
            created_count += num_to_request_in_this_task

        # 开始运行
        print("[Actor Gen] Tasks created. Waiting for completion...")
        all_actor_data_batches = await asyncio.gather(*tasks)
        print("All actor generation tasks completed.")

        if progress_callback:
            progress_callback("hint", "complete")


        all_actors = [item for sublist in all_actor_data_batches for item in sublist]

        for actor in all_actors:
            actors[actor.id] = actor
            if len(actors) >= create_count:
                break


        print(f"Actor generation complete. Created {len(actors)}/{create_count} actors.")
        return actors

    # async def close(self):
    #     """关闭资源，包括 MCP 管理器"""
    #     if self._owns_mcp_manager and hasattr(self, 'mcp_manager') and self.mcp_manager:
    #         await self.mcp_manager.close_client()