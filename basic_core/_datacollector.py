import copy
from typing import Optional, Dict, Any, List # 更新导入

class DataCollector():
    """
    数据收集器，用于收集和存储模拟过程中的各类数据。
    """
    def __init__(self):
        """
        初始化数据收集器，设置初始空的数据存储结构。
        """
        self._data: Dict[str, Any] = {} # 为 _data 添加类型注解
        self.reset_data() # 初始化为一个干净的结构

    def reset_data(self):
        """
        重置/清空已收集的数据，为新的模拟运行准备。
        """
        self._data = {
            "scheme": None,
            "world_base_logic": None,
            "actors_guidance": None,
            "simulation_metadata": {
                "initial_world_params": None
            },
            "ticks": []
        }
        self._current_tick_data: Optional[Dict[str, Any]] = None # 为 _current_tick_data 添加类型注解
        # 添加一个集合来跟踪已添加到ticks列表中的tick编号
        self._processed_ticks: set = set()

    def collect_initial_setup(self, scheme: str, world_base_logic: str, actors_guidance: str, initial_world_params: Optional[Dict[Any, Any]] = None):
        """
        收集模拟的初始配置信息。

        参数:
            scheme (str): Creator 使用的顶层设计方案。
            world_base_logic (str): World 的基础逻辑。
            actors_guidance (str): 创建行动者的指导方针。
            initial_world_params (Optional[Dict[Any, Any]], optional): 初始的世界参数。默认为 None。
        """
        self._data["scheme"] = scheme
        self._data["world_base_logic"] = world_base_logic
        self._data["actors_guidance"] = actors_guidance
        if initial_world_params is not None:
            self._data["simulation_metadata"]["initial_world_params"] = copy.deepcopy(initial_world_params)

        # 清空已处理的tick集合，因为这是一个新的模拟
        self._processed_ticks = set()

    def start_new_tick(self, tick_number: int):
        """
        为新的 tick 初始化数据条目。

        参数:
            tick_number (int): 当前 tick 的编号。
        """
        # 检查当前tick是否已经在处理中
        if self._current_tick_data is not None and self._current_tick_data["tick_number"] == tick_number:
            print(f"警告: Tick {tick_number} 数据已在处理中。")
            # 不需要清空actors_states，我们希望累积同一tick的所有actor状态
            return

        # 检查这个tick是否已经被添加到ticks列表中
        if tick_number in self._processed_ticks:
            # 找到并移除之前的tick数据，我们将用新数据替换它
            print(f"注意: Tick {tick_number} 已存在于数据中，将更新现有数据。")
            self._data["ticks"] = [t for t in self._data["ticks"] if t["tick_number"] != tick_number]

        # 将当前处理中的tick（如果有）添加到ticks列表
        if self._current_tick_data is not None:
            self._data["ticks"].append(self._current_tick_data)
            self._processed_ticks.add(self._current_tick_data["tick_number"])

        # 创建一个新的tick数据结构
        self._current_tick_data = {
            "tick_number": tick_number,
            "world_params_at_tick_update": None, # 稍后填充
            "actors_states": [] # 稍后填充
        }

    def collect_world_params(self, params: Dict[Any, Any]):
        """
        收集当前 tick 更新后的世界参数。
        应在 World.update_params() 之后调用。

        参数:
            params (Dict[Any, Any]): 更新后的世界参数。
        """
        if self._current_tick_data is None:
            print("错误: collect_world_params 在 start_new_tick 之前被调用。")
            # 为了健壮性，创建一个临时的tick
            self.start_new_tick(-1) # 使用一个标记性的tick number

        self._current_tick_data["world_params_at_tick_update"] = copy.deepcopy(params)

    def collect_actor_state(self, actor_id: str, role: str, attrs: Dict[Any, Any], params: Dict[Any, Any]):
        """
        收集行动者在当前 tick 的状态。
        应在行动者的参数被世界反馈更新后调用。

        参数:
            actor_id (str): 行动者的唯一标识。
            role (str): 行动者的角色。
            attrs (Dict[Any, Any]): 行动者的属性。
            params (Dict[Any, Any]): 行动者的参数。
        """
        if self._current_tick_data is None:
            print("警告: collect_actor_state 在 start_new_tick 之前被调用。将创建一个标记性tick(-1)来收集该actor")
            self.start_new_tick(-1) # 标记性tick

        # 检查是否已存在该 actor 的状态，如果存在则更新，否则添加
        actor_found = False
        for actor_data in self._current_tick_data["actors_states"]:
            if actor_data["id"] == actor_id:
                actor_data["role"] = role
                actor_data["attrs"] = copy.deepcopy(attrs)
                actor_data["params"] = copy.deepcopy(params)
                actor_found = True
                break

        if not actor_found:
            self._current_tick_data["actors_states"].append({
                "id": actor_id,
                "role": role,
                "attrs": copy.deepcopy(attrs),
                "params": copy.deepcopy(params)
            })

    def get_all_data(self) -> Dict[str, Any]:
        """
        返回所有已收集的数据。
        在调用此方法前，会确保最后一个正在进行的 tick 的数据被提交。
        """
        # 确保最后一个 tick 的数据（如果存在）被添加到 ticks 列表中
        if self._current_tick_data is not None:
            # 检查此tick是否已经被处理过
            if self._current_tick_data["tick_number"] not in self._processed_ticks:
                self._data["ticks"].append(self._current_tick_data)
                self._processed_ticks.add(self._current_tick_data["tick_number"])
            else:
                # 更新现有的tick数据
                for i, tick_data in enumerate(self._data["ticks"]):
                    if tick_data["tick_number"] == self._current_tick_data["tick_number"]:
                        self._data["ticks"][i] = self._current_tick_data
                        break

        # 对ticks列表按tick_number排序，确保顺序正确
        if self._data["ticks"]:
            self._data["ticks"].sort(key=lambda x: x["tick_number"])

        return copy.deepcopy(self._data) # 返回数据的深拷贝以防止外部修改
