"""
API请求模型定义
"""

from pydantic import BaseModel
from typing import Any, Dict, List, Optional


class ChatRequest(BaseModel):
    """聊天请求模型"""

    message: str
    project_id: Optional[str] = None
    conversation_id: Optional[str] = None
    attachments: Optional[List[Dict[str, Any]]] = None


class CreateProjectRequest(BaseModel):
    """创建项目请求模型"""

    name: str
    description: Optional[str] = None


class CreateConversationRequest(BaseModel):
    """创建对话请求模型"""

    name: Optional[str] = None


class ConversationChatRequest(BaseModel):
    """对话聊天请求模型"""

    message: str
    attachments: Optional[List[Dict[str, Any]]] = None


class UpdateConversationRequest(BaseModel):
    """更新对话请求模型"""

    title: str


class AutoTitleRequest(BaseModel):
    """自动标题请求模型"""

    conversation_id: str


class GetMessagesRequest(BaseModel):
    """获取对话消息请求模型"""

    conversation_id: str


class DeleteConversationRequest(BaseModel):
    """删除对话请求模型"""

    conversation_id: str
