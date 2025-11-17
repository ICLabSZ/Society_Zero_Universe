

from pydantic import BaseModel, Field
from src.basic.structure.base import BaseStructure
from src.basic.utils.dict_str import dict_to_str
from src.basic.config import qwen3_llm_no_thinking
import math
GENE_CIRCUMSTANCE_PROMPT = """
请你根据城市信息、角色信息，来生成角色所处位置周围的一些POI。可以调用高德地图的MCP来获取周围的空间信息。注意，如果使用 maps_around_search，参数keyword可以设置为空或只有一个关键词。
城市信息：
{city_info}

角色信息：
{actor_info}

输出格式应该为 location: desc \n location: desc \n ...
不要输出多余的东西。
"""

class CityConfig(BaseModel):
    center: list[float] = Field(description="初始城市中心点经纬度", default=[114.058, 22.547])


class City(BaseStructure[CityConfig]):

    type = "city"
    desc = "基于真实地图数据，模拟角色在城市中的行动。"
    info = {
        "lnglat": "22.547, 114.058"
    }
    Config = CityConfig


    def __str__(self):
        return f"City, name: ({self.desc}) 其他信息:({dict_to_str(self.info)})"

    blueprint_prompt = """在 City 结构的模拟中，用户会得到一个基于现实城市的地图。actor会被放置在这张图上，并且可以移动。actor往往模拟了现实地理中的一个角色，需要一个经纬度来表示自己的位置。"""

    @property
    def actor_prompt(self):
        return """ 你所处的城市是{city_name}。如果你想要规划路径，请勿使用高德地图的导航、路径等能力，请直接使用搜索地点能力。你无需自行规划路径。"""

    # 世界参数，用于生成情景
    world_params = {
            # "center_latitude": "地图当前位置的纬度",
            # "center_longitude": "当前位置的经度",
        "map_circles": "（可选）你可以使用这个参数在地图上绘制多个圆形。需使用center(lng, lat), radius(米)参数。例如：[{'center': [114.058, 22.547], 'radius': 1000}]"
    }
    actor_params = {
        # "经纬度, 描述"
        "lnglat": "当前actor的经纬度，必须是 [lng, lat] 的格式，（例如：[114.058, 22.547]）。需要根据actor的状态来更新这个参数。" # lng, lat
    }
    actor_attrs = {
        "say": "actor在当前状态的表达内容。请使用不超过3个emoji来表示。"
    }

    async def generate_circumstance(self, actor, engine) -> str:
        # print(f"正在为角色 {actor.role} 生成情景...")
        # TODO: 暂时性屏蔽情景生成。
        # return "空"

        result, history = await engine.mcp_manager.reasoning(GENE_CIRCUMSTANCE_PROMPT.format(
            city_info=dict_to_str(engine.world_params),
            actor_info=actor.role + " \n" + dict_to_str(actor.attrs) + " \n" + dict_to_str(actor.params)
        ), llm_client=qwen3_llm_no_thinking, allowed_mcps=engine.mcps, as_json=False)

        # print(f"生成角色 {actor.role} 的情景: {result}")
        return result

    def calculate_distance(self, last_lnglat: str | list, current_lnglat: str | list) -> float:
        # 计算两个经纬度之间的距离
        if last_lnglat is None or current_lnglat is None:
            return 0

        # 首先拿到先前一个tick的经纬度
        if isinstance(last_lnglat, list):
            if len(last_lnglat) == 2:
                last_lng, last_lat = last_lnglat
            else:
                return 0
        elif isinstance(last_lnglat, str):
            last_lng, last_lat = last_lnglat.split(",")
        else:
            return 0


        # 然后拿到当前tick的经纬度
        if isinstance(current_lnglat, list):
            if len(current_lnglat) == 2:
                current_lng, current_lat = current_lnglat
            else:
                return 0
        elif isinstance(current_lnglat, str):
            current_lng, current_lat = current_lnglat.split(",")
        else:
            return 0

        last_lng = float(last_lng)
        last_lat = float(last_lat)
        current_lng = float(current_lng)
        current_lat = float(current_lat)
        distance = math.sqrt((current_lng - last_lng) ** 2 + (current_lat - last_lat) ** 2)
        return distance
    async def statistics(self, ticks: dict, tick_count: int) :
        # 在这里，输出一些统计指标，返回值为: {"metric_name": metric_value} # 前端会以tick为x轴，metric_name为y轴，绘制折线图

        # 在这里，我想根据经纬度，计算在这个tick下，通过actor的经纬度（上一个tick的经纬度和这一个tick的经纬度），计算出actor移动的距离，将所有actor的距离加起来，作为“移动指数”指标
        # 首先拿到数据

        if len(ticks) < 2:
            return {
                "移动指数": None
            }

        # 拿到上一个tick的经纬度
        last_tick = ticks[-2]
        current_tick = ticks[-1]

        actor_distance = {}

        for actor_id, actor in current_tick["actors"].items():
            if actor["params"]["lnglat"] is None:
                continue
            last_lnglat = last_tick["actors"][actor_id]["params"]["lnglat"]
            current_lnglat = actor["params"]["lnglat"]
            distance = self.calculate_distance(last_lnglat, current_lnglat)
            print(f"actor {actor_id} from {last_lnglat} to {current_lnglat} 移动了 {distance} 米")
            actor_distance[actor_id] = distance


        total_distance = sum(actor_distance.values())
        print(f"当前tick下，所有actor移动的总距离: {total_distance}")
        return {
            "移动指数": total_distance
        }