import random
from fastmcp import Context
from typing import TYPE_CHECKING
if TYPE_CHECKING:
    from basic_core.simulation_engine import  SimulationEngine


async def update_actor_attrs(actor_id: str, attrs: dict, ctx: Context)->str:
    """
    更新actor自身的属性。输入的attrs是待更新的字段和value的dict。只能更新已有字段，不能新增字段。
    """
    actor = ctx.request_context.lifespan_context['simulator'].actors.get(actor_id)
    if not actor:
        return f"Error: actor (id: {actor_id}) not found. You must know the actor_id to update its attrs."

    if isinstance(attrs, dict):
        await actor.update_attrs(attrs)
        return f"Success update actor (id: {actor_id}) attrs."
    else:
        return "Error: input attrs is not a dict."


async def update_actor_params(actor_id: str, params: dict, ctx: Context)->str:
    """
    更新actor的隐藏参数。输入的params是待更新的字段和value的dict。只能更新已有字段，不能新增字段。
    # 禁止actor自身调用该工具！
    """
    # TODO: 暂时性允许actor修改自己的params
    actor = ctx.request_context.lifespan_context['simulator'].actors.get(actor_id)
    if not actor:
        return f"Error: actor (id: {actor_id}) not found. You must know the actor_id to update its params."

    if isinstance(params, dict):
        await actor.update_params(params)
        return f"Success update actor (id: {actor_id}) params."
    else:
        return "Error: input params is not a dict."


async def update_world_params(params: dict, ctx: Context)->str:
    """
    更新world的参数。输入的params是待更新的字段和value的dict。只能更新已有字段，不能新增字段。
    该工具仅限simulator使用。
    """
    simulator: 'SimulationEngine' = ctx.request_context.lifespan_context['simulator']
    if isinstance(params, dict):
        await simulator.update_world_params(params)

        return "Success update world params."
    else:
        return "Error: input params should be a dict."


async def get_actor_info(actor_id: str | str, ctx: Context):
    """
    获取actor的info。输入的actor_id是actor的id。
    该工具仅限simulator使用。
    """
    actor = ctx.request_context.lifespan_context['simulator'].actors.get(actor_id)
    if not actor:
        return f"Error: actor (id: {actor_id}) not found. You must know the actor_id to get its info."

    return {
        "id": actor_id,
        "role": actor.role,
        "attrs": actor.attrs,
        "params": actor.params
    }


async def get_actor_id_role_list(page_size: int = 50, page_num: int | None = None, ctx: Context = None):
    """获取actor_id-role列表。其中page_size是每页的actor数量(<=50)，page_num是页码，从1开始。
    如果 page_num 为空，则随机返回 page_size 条。

    该工具仅限simulator使用。"""



    if page_size > 50:
        return "Error: page_size must be less than 50."

    ids = list(sorted(ctx.request_context.lifespan_context['simulator'].actors.keys()))
    if page_size is None:
        ids = random.sample(ids, page_size)
    else:

        start = (page_num - 1) * page_size
        end = start + page_size
        ids = ids[start:end]    # 切片。是否会自动处理越界？答案是会。

    result = ""
    for actor_id in ids:
        result += f"{actor_id}: {ctx.request_context.lifespan_context['simulator'].actors[actor_id].role}\n"

    """获取所有actor的id列表。该工具仅限simulator使用。"""
    # list = ""
    # for actor_id, actor in ctx.request_context.lifespan_context['simulator'].actors.items():
    #     list += f"{actor_id}: {actor.role}\n"
    return result




all_tools = [update_actor_attrs, update_actor_params, update_world_params, get_actor_info, get_actor_id_role_list]

# __all__ = ["update_attrs", "update_actor_params"]


