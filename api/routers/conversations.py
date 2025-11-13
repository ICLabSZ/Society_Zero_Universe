"""
对话管理API路由
"""

import logging
from fastapi import APIRouter, Depends
from api.models.requests import CreateConversationRequest, UpdateConversationRequest
from api.core.dependencies import CommonDependencies, ConversationDependencies
from api.core.exceptions import ConversationCreateError, ConversationNotFoundError

logger = logging.getLogger(__name__)
router = APIRouter(tags=["conversations"])


@router.post("")
async def create_conversation(
    request: CreateConversationRequest, deps: CommonDependencies = Depends()
):
    """为项目创建新对话"""
    try:
        conversation_id = await deps.agent_manager.create_conversation(
            deps.project_id, request.name
        )
        return {"conversation_id": conversation_id, "success": True}

    except Exception as e:
        logger.error(f"创建对话时发生错误: {str(e)}")
        raise ConversationCreateError(str(e), deps.project_id)


@router.get("")
async def get_project_conversations(deps: CommonDependencies = Depends()):
    """获取项目的所有对话列表"""
    conversations = await deps.agent_manager.get_project_conversations(deps.project_id)
    return {
        "conversations": conversations,
        "project_id": deps.project_id,
    }


@router.put("/{conversation_id}")
async def update_conversation(
    request: UpdateConversationRequest, deps: ConversationDependencies = Depends()
):
    """更新对话标题"""
    success = await deps.conversation_manager.update_conversation_title(
        deps.project_id, deps.conversation_id, request.title
    )

    if success:
        return {"success": True, "title": request.title}
    else:
        raise ConversationNotFoundError(deps.conversation_id, deps.project_id)
