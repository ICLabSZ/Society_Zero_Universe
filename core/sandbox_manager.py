"""Stub module: SandboxManager has been replaced by SpaceManager/ExecutionService."""

from __future__ import annotations

from typing import Any

from core.execution_service import ExecutionService
from core.space_manager import SpaceManager


class SandboxManager:  # pragma: no cover - 兼容占位
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        raise RuntimeError(
            "SandboxManager 已被移除，请改用 ExecutionService + SpaceManager 组合。"
        )


def get_sandbox_manager() -> SandboxManager:  # pragma: no cover - 兼容占位
    raise RuntimeError(
        "SandboxManager 已被移除，请改用 ExecutionService + SpaceManager 组合。"
    )
