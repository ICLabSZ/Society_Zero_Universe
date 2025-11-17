import asyncio
from math import exp
from typing import Callable, Dict, Any, Optional, List
import uuid
import os
import json
import datetime
from pathlib import Path

from basic_core.blueprint_generator import BlueprintGenerator
from basic_core.actor_generator import ActorGenerator
from basic_core.simulation_engine import SimulationEngine
from basic_core.actor import Actor0
from src.basic.utils.llms import LLMClient
from src.basic.structure import BaseStructure, STRUCTURE_MAP
from basic_core.mcp_manager import MCPManager
from basic_core.data_collector import DataCollector
from basic_core.experiment import Experiment

# 确保实验存储目录存在
EXPERIMENTS_DIR = Path("data/experiments")
EXPERIMENTS_DIR.mkdir(exist_ok=True)

class ExperimentListManager:
    """
    管理多个实验，提供实验创建、获取和删除等功能
    """

    def __init__(self, llm: LLMClient, default_mcp_config=None):
        self.experiments: Dict[str, Experiment] = {}
        self.llm = llm
        self.default_mcp_config = default_mcp_config
        # self._load_all_experiments_on_startup()

    async def load_all_experiments_on_startup(self):
        # 加载所有实验，使用 Experiment.load_experiment 一键加载。

        print("正在加载所有实验")
        if not EXPERIMENTS_DIR.exists():
            print("实验目录不存在")
            return
        for exp_dir in EXPERIMENTS_DIR.iterdir():
            if exp_dir.is_dir():
                exp_id = exp_dir.name
                exp_file = exp_dir / "experiment.json"
                if exp_file.exists():
                    self.load_experiment(exp_id)
                    await asyncio.sleep(0.1)


    def __create_experiment(self, name: Optional[str] = None, description: Optional[str] = None, scheme: Optional[str] = None, structure_type: Optional[str] = None, user_id: str = "default_user") -> Experiment:
        # 创建实验，使用了Experiment的 __init__,并且手动设置了一些初步属性，并且初步收集了一些meta数据
        """创建新的实验"""
        exp_id = str(uuid.uuid4())
        data_collector = DataCollector(exp_id)
        experiment = Experiment(exp_id, self.llm, self.default_mcp_config, data_collector, self._save_experiment_callback, user_id=user_id)
        if name:
            experiment.name = name
        if description:
            experiment.description = description
        if scheme:
            experiment.scheme = scheme
        if structure_type:
            experiment.structure_type = structure_type
        experiment.data_collector.collect_meta_data({
            "id": exp_id,
            "name": experiment.name,
            "scheme": scheme,
            "description": description,
            "created_at": experiment.created_at,
            "structure_type": structure_type,
            "user_id": user_id,
        })
        self.experiments[exp_id] = experiment
        return experiment

    def create_experiment(self, idea: str, structure: str, model: str, user_id: str = "default_user") -> Experiment:
        """创建实验。这里为什么这么设计呢？创建实验，除了考虑基本的一些属性，还需要进行记录。
        """
        exp_id = str(uuid.uuid4())
        data_collector = DataCollector(exp_id)
        # 然后创建一个实验
        experiment = Experiment(
            exp_id=exp_id,
            llm=self.llm,
            default_mcp_config=self.default_mcp_config,
            data_collector=data_collector,
            save_exp_call=self._save_experiment_callback,
            user_id=user_id  # 设置用户ID
        )
        experiment.scheme = idea        # 为了兼容老的实验，这里暂时保留scheme
        experiment.idea = idea
        experiment.structure_type = structure
        experiment.model_for_blueprint = model

        experiment.created_at = datetime.datetime.now().isoformat()
        experiment.last_modified = experiment.created_at

        # 然后收集一些meta数据
        experiment.data_collector.collect_meta_data({
            "id": exp_id,
            "scheme": idea,
            "idea": idea,
            "structure_type": structure,
            "model_for_blueprint": model,
            "created_at": experiment.created_at,
            "last_modified": experiment.last_modified,
            "user_id": user_id,  # 记录用户ID
        })
        # 然后保持到内存中
        self.experiments[exp_id] = experiment
        return experiment

    def get_experiment(self, exp_id: str) -> Optional[Experiment]:
        """获取指定ID的实验"""
        return self.experiments.get(exp_id)

    def get_experiments_by_user(self, user_id: str) -> List[Experiment]:
        """获取指定用户的所有实验，同时包括公共实验（属于'public'）"""

        # 获取用户的私有实验
        user_experiments = [
            exp for exp in self.experiments.values()
            if hasattr(exp, "user_id") and exp.user_id == user_id
        ]

        # 获取公共实验
        public_experiments = [
            exp for exp in self.experiments.values()
            if hasattr(exp, "user_id") and exp.user_id == "public"
        ]

        # 使用字典合并列表并自动去重
        # 确保私有实验的版本优先（尽管在这个场景下ID是唯一的，这样做更健壮）
        all_experiments_dict = {exp.id: exp for exp in public_experiments}
        for exp in user_experiments:
            all_experiments_dict[exp.id] = exp

        return list(all_experiments_dict.values())

    def check_experiment_ownership(self, experiment_id: str, user_id: str, include_public: bool = True) -> bool:
        """检查实验是否属于指定用户或是否为公共实验"""
        experiment = self.get_experiment(experiment_id)
        if not experiment:
            return False

        # 如果实验属于用户，或者实验是公共的，则拥有所有权
        is_owner = hasattr(experiment, "user_id") and experiment.user_id == user_id
        if include_public:
            is_public = hasattr(experiment, "user_id") and experiment.user_id == "public"
            return is_owner or is_public
        else:
            return is_owner

    def delete_experiment(self, exp_id: str) -> bool:
        """删除指定ID的实验"""
        if exp_id in self.experiments:
            del self.experiments[exp_id]
            file_path = EXPERIMENTS_DIR / f"exp_{exp_id}.json"
            if file_path.exists():
                file_path.unlink()
            return True
        return False

    def _save_experiment_callback(self, exp_id: str):
        """保存实验到文件，调用了 Experiment.to_dict"""
        experiment = self.get_experiment(exp_id)
        if not experiment:
            raise ValueError(f"找不到ID为 {exp_id} 的实验")

        # 确保实验目录存在
        exp_dir = EXPERIMENTS_DIR / exp_id
        exp_dir.mkdir(exist_ok=True)

        # 保存实验数据
        with open(exp_dir / "experiment.json", "w", encoding="utf-8") as f:
            json.dump(experiment.to_dict(), f, ensure_ascii=False, indent=2)
            print(f"实验 {exp_id} 已保存")

    def load_experiment(self, exp_id: str) -> Optional[Experiment]:
        """从文件加载实验, 调用了 Experiment.from_dict"""
        exp_dir = EXPERIMENTS_DIR / exp_id
        file_path = exp_dir / "experiment.json"
        if not file_path.exists():
            return None

        # try:
        print(f"加载实验 {exp_id}...")
        with open(file_path, "r", encoding="utf-8") as f:
            data = json.load(f)

        experiment = Experiment.from_dict(data, self.llm, self.default_mcp_config, self._save_experiment_callback)
        self.experiments[exp_id] = experiment
        print(f"实验 {exp_id} 已加载")
        return experiment
        # except Exception as e:
        #     print(f"加载实验 {exp_id} 时发生错误: {str(e)}")
        #     return None
    async def resume_running_experiments(self):
        tasks_to_resume = []
        for exp_id, exp in self.experiments.items():
            if exp.status == "running":
                print(f"检测到实验 {exp.id} 上次在运行中，状态重置为 paused。")

                exp.status = "paused"
                exp._creating_status = "simulation_paused"
                exp.data_collector.collect_meta_data({
                    "status": "paused",
                    "_creating_status": "simulation_paused",
                })

                # 确保状态一致性
                await exp._ensure_state_consistency()
                self._save_experiment_callback(exp.id)

            if exp._creating_status == "actors_processing":
                print(f"检测到实验 {exp.id} 上次在生成角色中，状态重置。")
                exp._creating_status = "blueprint_generated" # 回退到上一个稳定状态
                self._save_experiment_callback(exp.id)

    async def pause_experiment(self, exp_id: str) -> tuple[bool, str]:
        """
        暂停指定ID的实验

        Args:
            exp_id: 实验ID

        Returns:
            tuple: (是否成功, 错误信息)
        """
        experiment = self.get_experiment(exp_id)
        if not experiment:
            return False, f"找不到ID为 {exp_id} 的实验"

        try:
            success = await experiment.pause_simulation()
            if success:
                return True, "实验已暂停"
            else:
                return False, "暂停实验失败"
        except Exception as e:
            error_msg = f"暂停实验时发生错误: {str(e)}"
            print(error_msg)
            return False, error_msg

    async def resume_experiment(self, exp_id: str) -> tuple[bool, str]:
        """
        恢复指定ID的暂停实验

        Args:
            exp_id: 实验ID

        Returns:
            tuple: (是否成功, 错误信息)
        """
        experiment = self.get_experiment(exp_id)
        if not experiment:
            return False, f"找不到ID为 {exp_id} 的实验"

        try:
            success = await experiment.resume_simulation()
            if success:
                return True, "实验已恢复运行"
            else:
                return False, "恢复实验失败"
        except Exception as e:
            error_msg = f"恢复实验时发生错误: {str(e)}"
            print(error_msg)
            return False, error_msg

    def import_experiment(self, data: Dict[str, Any]):
        exp_id = data.get("id")
        if not exp_id:
            return None, "导入的数据缺少id"
        if exp_id in self.experiments:
            return None, f"实验 {exp_id} 已存在"
        try:

            experiment = Experiment.from_dict(data, self.llm, self.default_mcp_config, self._save_experiment_callback)
            self.experiments[exp_id] = experiment
            self._save_experiment_callback(exp_id)
            return experiment, None
        except Exception as e:
            return None, f"导入实验 {exp_id} 时发生错误: {str(e)}"

    async def save_all_on_shutdown(self):
        for exp_id in self.experiments:
            try:
                self._save_experiment_callback(exp_id)
            except Exception as e:
                print(f"关闭时保存实验 {exp_id} 发生错误: {str(e)}")

    async def close(self):
        """关闭 ExperimentManager 和所有相关资源"""
        for experiment in self.experiments.values():
            await experiment.close()
        print("ExperimentManager closed.")
