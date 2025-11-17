from typing import TYPE_CHECKING, ClassVar, Type , Generic, TypeVar
from basic_core.mcp_manager import MCPManager
from pydantic import BaseModel

if TYPE_CHECKING:
    from basic_core.data_collector import DataCollector

# class BaseStructureConfig(BaseModel):
#     pass


T_Config = TypeVar('T_Config', bound=BaseModel)

class EmptyConfig(BaseModel):
    pass


class BaseStructure(Generic[T_Config]):

    Config: ClassVar[Type[T_Config]] = EmptyConfig   # 一个空的配置模型
    config: T_Config

    def __init__(self, config: dict | None = None , data_collector: 'DataCollector' = None):
        if isinstance(config, dict):
            self.config = self.Config(**config)
        else:
            self.config = config
        self.data_collector = data_collector

    type: str = "base"
    desc: str = "base"
    info = {}   # 额外信息

    blueprint_prompt = """用来在生成蓝图时，描述这个结构。 """
    world_params = {}
    actor_params = {}
    actor_attrs = {}


    @property
    def actor_prompt(self):
        return ""

    @classmethod
    @property
    def requirements(self):
        # 默认会要求必须包含required_actor_params指定的参数（k是参数，v是描述），如果非空字典的话
        req_str = ""
        if self.actor_params:
            req_str += f"actor params 必须包含以下参数：{self.actor_params}\n"
        if self.actor_attrs:
            req_str += f"actor attrs 必须包含以下参数：{self.actor_attrs}\n"
        if self.world_params:
            req_str += f"world params 必须包含以下参数：{self.world_params}\n"
        return req_str

    # 当结构实例被首次创建（创建实验的时候），会调用一次这个hook方法
    async def initialize_state(self, experiment):
        """
        根据配置和已生成的 Actors，初始化 Structure 的内部运行时状态。

        这个方法在以下时机被调用：
        1. 在一个新创建的实验中，当所有 Actors 都被生成后，且在模拟循环开始之前。
        2. 对于从文件中加载的实验，此方法 *不会* 被调用，因为其状态会通过 from_dict() 恢复。

        Args:
            experiment: 当前的 Experiment 实例，可以从中获取 actors, world_params 等所有模拟开始前的信息。
        """
        pass

    # 在结构实例被创建后，会调用一次这个hook方法，来给模拟mcp增加用于操作这个结构实例的工具
    async def register_tools(self, mcp_manager: MCPManager):
        """
        在结构实例被创建后，会调用一次这个hook方法，来给模拟mcp增加用于操作这个结构实例的工具。
        """
        pass

    # 对于每一个actor，在模拟行动之前，会调用一次这个hook方法，来生成一个情景
    async def generate_circumstance(self, actor, world) -> str:
        return ""

    # 在模拟结束后，会调用一次这个hook方法，来输出一些统计指标
    async def statistics(self):
        pass

    @classmethod
    def from_config(cls, data: dict):
        # 从数据中新建
        config = cls.Config(**data)
        return cls(config=config)

    def to_config(self) -> dict:
        # 导出到json数据
        return self.config.model_dump()

    def from_tick_data(self, data: dict):
        # 从tick data中还原状态
        pass
    def to_tick_data(self):
        # 输出为tick data

        return {}


if __name__ == "__main__":
    print(BaseStructure.requirements)