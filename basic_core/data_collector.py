import json
import copy
from typing import Dict, Any, List, Optional

def deep_merge_dict(source, destination):
    """
    Recursively merges source dict into destination dict.
    """
    for key, value in source.items():
        if isinstance(value, dict) and key in destination and isinstance(destination[key], dict):
            destination[key] = deep_merge_dict(value, destination[key])
        else:
            destination[key] = value
    return destination

class DataCollector:
    def __init__(self, experiment_id: str):
        self.experiment_id = experiment_id
        self.reset()

    def reset(self):
        self.meta_data: Dict[str, Any] = {}
        self.actors: List[Dict[str, Any]] = []      # 这里的actors保持创建时的状态
        self.ticks: List[Dict[str, Any]] = []
        self._tick_index: Dict[int, Dict[str, Any]] = {}  # tick_number -> tick dict
        self._current_tick: Optional[Dict[str, Any]] = None

    def collect_meta_data(self, meta: Dict[str, Any]):
        self.meta_data.update(meta)

    def collect_actors(self, actors: List[Dict[str, Any]] | List, delete_old: bool = False):
        if delete_old:
            self.actors = []
        for actor in actors:
            if isinstance(actor, dict):
                self.actors.append(actor)
            else:
                self.actors.append(actor.to_dict())
        self.meta_data["actor_count"] = len(self.actors)

    def start_new_tick(self, tick_number: int):
        tick = {
            "tick_number": tick_number,
            "engine": {},
            "actors": {},
            "statistics": {},
            "structure": {},  # 添加structure字段用于保存结构状态
        }
        self.ticks.append(tick)
        self._tick_index[tick_number] = tick
        self._current_tick = tick

    def collect_engine_on_tick(self,  engine_data: Dict[str, Any], tick_number: int | None = None):
        if tick_number is None:
            tick_number = self._current_tick["tick_number"]
        tick = self._tick_index.get(tick_number)
        if tick is None:
            raise Exception("需要存在tick")
        tick["engine"].update(copy.deepcopy(engine_data))

    # def collect_actors_data_on_tick(self, actors_data: Dict[str, Any], tick_number: int | None = None):
    #     if tick_number is None:
    #         tick_number = self._current_tick["tick_number"]
    #     tick = self._tick_index.get(tick_number)
    #     if tick is None:
    #         raise Exception("需要存在tick")
    #     tick["actors"].update(copy.deepcopy(actors_data))
    def collect_actor_data_on_tick(self, actor_id: str, data: dict, tick_number: int | None = None):
        """
        收集actor在特定tick的数据

        Args:
            tick_number: tick编号
            actor_id: actor的ID
            data: 要收集的数据
            history: 可选的history数据，目前仅用于action类型
        """
        # 如果tick_number为None，则使用当前tick
        if tick_number is None:
            tick_number = self._current_tick["tick_number"]
        tick = self._tick_index.get(tick_number)
        if tick is None:
            raise Exception("需要存在tick")
        # 如果actor_id不存在，则创建一个空字典
        if actor_id not in tick["actors"]:
            tick["actors"][actor_id] = {}

        old_data = tick['actors'].get(actor_id, {})
        old_data.update(copy.deepcopy(data))

        tick["actors"][actor_id]=old_data

    def collect_structure_data_on_tick(self, structure_data: dict, tick_number: int | None = None, deep_merge: bool = False):
        """
        收集structure在特定tick的数据

        Args:
            structure_data: structure的状态数据
            tick_number: tick编号，默认为当前tick
        """
        if tick_number is None:
            tick_number = self._current_tick["tick_number"]
        tick = self._tick_index.get(tick_number)
        if tick is None:
            raise Exception("需要存在tick")
        if deep_merge:
            # 使用深度合并代替简单的 update
            merged_data = deep_merge_dict(copy.deepcopy(structure_data), tick["structure"])
            tick["structure"] = merged_data
        else:
            tick["structure"].update(copy.deepcopy(structure_data))

    def collect_statistics_data_on_tick(self, data: dict, tick_number: int | None = None):
        if tick_number is None:
            tick_number = self._current_tick["tick_number"]
        tick = self._tick_index.get(tick_number)
        if tick is None:
            raise Exception("需要存在tick")
        tick["statistics"].update(copy.deepcopy(data))

    @property
    def current_tick_number(self) -> int:
        """获取当前的tick编号"""
        return self._current_tick["tick_number"] if self._current_tick else 0

    def get_all_data(self) -> Dict[str, Any]:
        return {
            "meta_data": copy.deepcopy(self.meta_data),
            "actors": copy.deepcopy(self.actors),
            "ticks": copy.deepcopy(self.ticks),

        }
    def get_tick_data(self, tick_number: int | None = None) -> Dict[str, Any]:
        if tick_number is None:
            tick_number = self.current_tick_number
        return self._tick_index.get(tick_number, {})

    def discard_last_tick(self) -> Optional[Dict[str, Any]]:
        """
        移除并返回最后一个tick的数据。
        在暂停模拟时用于删除未完成的tick数据，确保数据一致性。

        Returns:
            Optional[Dict[str, Any]]: 被移除的tick数据，如果没有tick则返回None
        """
        if not self.ticks:
            return None
        if len(self.ticks) == 1:    # 如果只有一个tick，则不删除, 因为第一个tick是初始化tick
            return None

        # 移除最后一个tick
        last_tick = self.ticks.pop()
        tick_number = last_tick["tick_number"]

        # 从索引中删除
        if tick_number in self._tick_index:
            del self._tick_index[tick_number]

        # 更新当前tick指针
        self._current_tick = self.ticks[-1] if self.ticks else None

        return last_tick

    # def snapshot(self, path: str):
    #     data = self.get_all_data()
    #     with open(path, "w", encoding="utf-8") as f:
    #         json.dump(data, f, ensure_ascii=False, indent=2)

    # def restore(self, path: str):
    #     with open(path, "r", encoding="utf-8") as f:
    #         data = json.load(f)
    #     self.reset()
    #     self.meta_data = data.get("meta_data", {})
    #     self.actors = data.get("actors", [])
    #     self.ticks = data.get("ticks", [])
    #     self._tick_index = {tick["tick_number"]: tick for tick in self.ticks}
    #     self._current_tick = self.ticks[-1] if self.ticks else None
    def to_dict(self) -> Dict[str, Any]:
        return {
            "experiment_id": self.experiment_id,
            "meta_data": copy.deepcopy(self.meta_data),
            "actors": copy.deepcopy(self.actors),
            "ticks": copy.deepcopy(self.ticks),
            "_tick_index": copy.deepcopy(self._tick_index),
            "_current_tick": copy.deepcopy(self._current_tick),
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]):
        collector = cls(data.get("experiment_id"))
        collector.meta_data = data.get("meta_data", {})
        collector.actors = data.get("actors", [])
        collector.ticks = data.get("ticks", [])
        collector._tick_index = data.get("_tick_index", {})
        collector._current_tick = data.get("_current_tick", None)
        if collector._current_tick is None:
            if collector.ticks:
                collector._current_tick = collector.ticks[-1]
            # else:
                # collector._current_tick =
        return collector