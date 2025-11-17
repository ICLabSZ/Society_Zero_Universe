"""Agent Set handler 的通用数据结构定义。"""

from __future__ import annotations

from dataclasses import dataclass, asdict
from typing import Any, Dict, List, Optional, Literal


SeverityLevel = Literal["fatal", "warning", "suggestion"]


@dataclass(slots=True)
class ValidationResult:
    """预检结果：包含严重错误与提示性警告。"""

    is_valid: bool
    errors: List[str]
    warnings: List[str]

    def to_dict(self) -> Dict[str, Any]:
        return {"is_valid": self.is_valid, "errors": list(self.errors), "warnings": list(self.warnings)}


@dataclass(slots=True)
class Issue:
    """多阶段检测出的潜在问题。"""

    type: str
    severity: SeverityLevel
    message: str
    location: Optional[str] = None
    auto_correctable: bool = False

    def to_dict(self) -> Dict[str, Any]:
        payload = asdict(self)
        # asdict 会复制所有字段，保持 JSON 友好
        return payload


@dataclass(slots=True)
class Correction:
    """自动纠错时的修改记录。"""

    type: str
    original: Any
    corrected: Any
    description: str

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


__all__ = [
    "ValidationResult",
    "Issue",
    "Correction",
    "SeverityLevel",
]