"""兼容层：导出 LogicsService 及相关异常。"""

from core.services.logics_service import LogicsService, LogicModuleValidationError  # noqa: F401

__all__ = ["LogicsService", "LogicModuleValidationError"]
