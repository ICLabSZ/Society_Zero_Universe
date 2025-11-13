"""兼容层：导出核心层的 AgentSetsService。"""

from core.services.agent_sets_service import AgentSetsService  # noqa: F401

__all__ = ["AgentSetsService"]
