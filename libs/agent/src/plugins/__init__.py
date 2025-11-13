"""Plugin 系统对外导出。"""

from .base import BasePlugin, PluginSetupContext
from .actions import YieldChunk
from .context import PluginHookContext, PluginLifecycleContext, PluginToolCallContext
from .decorators import plugin_tool
from .manager import PluginManager
from .state import (
    InMemoryStateBackend,
    PluginStateHandle,
    PluginStateView,
    StateAccessor,
    StateBackend,
    StateScope,
)

__all__ = [
    "BasePlugin",
    "PluginSetupContext",
    "PluginHookContext",
    "PluginLifecycleContext",
    "PluginToolCallContext",
    "PluginManager",
    "YieldChunk",
    "StateBackend",
    "StateAccessor",
    "StateScope",
    "InMemoryStateBackend",
    "PluginStateHandle",
    "PluginStateView",
    "plugin_tool",
]
