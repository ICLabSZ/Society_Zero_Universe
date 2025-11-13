#!/usr/bin/env python
# -*- coding: utf-8 -*-

"""
AgentBubu Core Module

核心基础设施模块，包含：
- SandboxFeature: 沙箱环境集成
- ConversationManager: 对话持久化管理
"""

# from .sandbox_feature import SandboxFeature  # 暂时禁用
from .conversation_manager import ConversationManager
from .project_manager import ProjectManager

__all__ = [
    # "SandboxFeature",  # 暂时禁用
    "ConversationManager",
    "ProjectManager",
]
