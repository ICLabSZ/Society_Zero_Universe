"""
基于 AgentManager 的实验依赖解析器实现。
"""

from __future__ import annotations

from core.agent_manager import AgentManager
from core.experiments import ExperimentDependencies, ExperimentDependencyResolver


class AgentManagerExperimentResolver(ExperimentDependencyResolver):
    """利用 AgentManager 获取项目级服务实例。"""

    def __init__(self, agent_manager: AgentManager) -> None:
        self._agent_manager = agent_manager

    async def resolve(self, project_id: str) -> ExperimentDependencies:
        agent_sets_service = await self._agent_manager.get_agent_sets_service(project_id)
        logics_service = await self._agent_manager.get_logics_service(project_id)
        environment_assets_service = await self._agent_manager.get_environment_assets_service(project_id)
        schedules_service = await self._agent_manager.get_schedules_service(project_id)

        return ExperimentDependencies(
            schedules_service=schedules_service,
            agent_sets_service=agent_sets_service,
            environment_assets_service=environment_assets_service,
            logics_service=logics_service,
        )


__all__ = ["AgentManagerExperimentResolver"]
