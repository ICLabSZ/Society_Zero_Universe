"""
实验流程相关的数据模型。
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional


@dataclass(slots=True)
class ExperimentDependencies:
    """单个项目下构建实验所需的服务集合。"""

    schedules_service: "SchedulesService"
    agent_sets_service: "AgentSetsService"
    environment_assets_service: "EnvironmentAssetsService"
    logics_service: "LogicsService"


@dataclass(slots=True)
class ExperimentSpecification:
    """外部传入的实验规格。"""

    experiment_name: str
    schedule_name: str
    steps: Optional[int] = None
    # Trial Run 扩展：是否为试运行，以及可选配置（如 max_agents/min_agents_per_type/seed 等）
    is_trail_run: bool = False  # 注意：前缀/命名用 trail_ 以与目录前缀一致
    trail_config: Optional[Dict[str, Any]] = None


@dataclass(slots=True)
class FrozenLogicModule:
    """冻结到实验包中的 Logic 模块记录。"""

    module_name: str
    relative_path: str


@dataclass(slots=True)
class ExperimentPackageSummary:
    """静态化实验包后的产物描述。"""

    experiment_id: str
    experiment_name: str
    root_path: str
    schedule_path: str
    config_path: str
    environment_path: str
    agent_set_path: str
    logic_modules: List[FrozenLogicModule] = field(default_factory=list)
    metadata_path: Optional[str] = None


@dataclass(slots=True)
class ExperimentPreparationResult:
    """prepare 阶段对外返回的信息。"""

    experiment_id: str
    experiment_name: str
    file_manifest: List[Dict[str, str]]
    root_path: str
    steps: Optional[int] = None
    env_overrides: Dict[str, str] = field(default_factory=dict)


__all__ = [
    "ExperimentDependencies",
    "ExperimentSpecification",
    "FrozenLogicModule",
    "ExperimentPackageSummary",
    "ExperimentPreparationResult",
]
