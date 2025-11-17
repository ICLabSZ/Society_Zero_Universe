from pydantic import BaseModel
from src.basic.structure.base import BaseStructure

class PlainConfig(BaseModel):
    pass

class Plain(BaseStructure[PlainConfig]):
    Config = PlainConfig
    config: PlainConfig

    type = "plain"
    desc = "一个简单的模拟环境，没有特殊的功能。"
    blueprint_prompt = """一个简单的模拟环境，没有特殊的功能。"""
    world_params = {

    }
    actor_params = {
    }

    async def generate_circumstance(self, actor, engine) -> str:
        return "空"

    async def statistics(self, ticks, tick_count):
        return {}