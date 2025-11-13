"""
依赖注入管理
"""

import sys
from pathlib import Path

# Add project root to sys.path
project_root = Path(__file__).resolve().parent.parent.parent
if str(project_root) not in sys.path:
    sys.path.insert(0, str(project_root))

import logging
from typing import Optional, TYPE_CHECKING
from fastapi import Depends, Path, HTTPException, Request

from .exceptions import ProjectNotFoundError, ConversationNotFoundError
from core.space_manager import SpaceManager

if TYPE_CHECKING:
    from api.agent_manager import AgentManager

logger = logging.getLogger(__name__)


def get_agent_manager(request: Request) -> "AgentManager":
    """从应用状态中检索 AgentManager 单例。"""
    agent_manager = getattr(request.app.state, "agent_manager", None)
    if agent_manager is None:
        raise HTTPException(status_code=500, detail="AgentManager 未初始化")
    return agent_manager


async def get_conversation_manager():
    """获取对话管理器实例"""
    try:
        from core.conversation_manager import ConversationManager
        return ConversationManager
    except ImportError as e:
        logger.error(f"无法导入ConversationManager: {e}")
        raise HTTPException(status_code=500, detail="对话管理器不可用")


async def validate_project_id(
    project_id: str = Path(..., description="项目ID"),
    agent_manager = Depends(get_agent_manager)
) -> str:
    """验证项目ID是否存在"""
    try:
        # 这里可以添加项目存在性验证逻辑
        # 目前先返回project_id，后续可以扩展
        return project_id
    except Exception as e:
        logger.error(f"验证项目ID失败: {project_id}, 错误: {e}")
        raise ProjectNotFoundError(project_id)


async def validate_conversation_id(
    conversation_id: str = Path(..., description="对话ID"),
    project_id: str = Depends(validate_project_id),
    conversation_manager = Depends(get_conversation_manager)
) -> str:
    """验证对话ID是否存在"""
    try:
        # 检查对话是否存在
        conversations = await conversation_manager.get_project_conversations(project_id)
        
        conversation_exists = any(
            conv["conversation_id"] == conversation_id 
            for conv in conversations
        )
        
        if not conversation_exists:
            raise ConversationNotFoundError(conversation_id, project_id)
        
        return conversation_id
    except ConversationNotFoundError:
        raise
    except Exception as e:
        logger.error(f"验证对话ID失败: {conversation_id}, 项目: {project_id}, 错误: {e}")
        raise ConversationNotFoundError(conversation_id, project_id)


async def get_llm_client():
    """获取LLM客户端实例"""
    try:
        from libs.AgentBubu.my_act.llm import LLMClient
        return LLMClient()
    except ImportError as e:
        logger.error(f"无法导入LLMClient: {e}")
        raise HTTPException(status_code=500, detail="LLM客户端不可用")


def get_space_manager(request: Request) -> SpaceManager:
    """从应用状态中检索 SpaceManager 单例。"""
    space_manager = getattr(request.app.state, "space_manager", None)
    if space_manager is None:
        raise HTTPException(status_code=500, detail="SpaceManager 未初始化")
    return space_manager


class CommonDependencies:
    """常用依赖的集合类"""
    
    def __init__(
        self,
        project_id: str = Depends(validate_project_id),
        agent_manager = Depends(get_agent_manager),
        conversation_manager = Depends(get_conversation_manager)
    ):
        self.project_id = project_id
        self.agent_manager = agent_manager
        self.conversation_manager = conversation_manager


class ConversationDependencies(CommonDependencies):
    """对话相关依赖的集合类"""
    
    def __init__(
        self,
        conversation_id: str = Depends(validate_conversation_id),
        project_id: str = Depends(validate_project_id),
        agent_manager = Depends(get_agent_manager),
        conversation_manager = Depends(get_conversation_manager)
    ):
        super().__init__(project_id, agent_manager, conversation_manager)
        self.conversation_id = conversation_id
