"""
实验依赖与协调器的接口定义。
"""

from __future__ import annotations

from typing import Protocol

from .models import ExperimentDependencies


class ExperimentDependencyResolver(Protocol):
    """定义项目级实验依赖的解析接口。"""

    async def resolve(self, project_id: str) -> ExperimentDependencies:  # pragma: no cover - 接口
        ...


__all__ = ["ExperimentDependencyResolver"]
