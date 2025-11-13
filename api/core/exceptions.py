"""
自定义异常类
"""

from typing import Optional, Any, Dict


class APIException(Exception):
    """API基础异常类"""
    
    def __init__(
        self,
        message: str,
        status_code: int = 500,
        error_code: Optional[str] = None,
        details: Optional[Dict[str, Any]] = None
    ):
        self.message = message
        self.status_code = status_code
        self.error_code = error_code or self.__class__.__name__
        self.details = details or {}
        super().__init__(self.message)


class ProjectNotFoundError(APIException):
    """项目不存在异常"""
    
    def __init__(self, project_id: str):
        super().__init__(
            message=f"项目不存在: {project_id}",
            status_code=404,
            error_code="PROJECT_NOT_FOUND",
            details={"project_id": project_id}
        )


class ConversationNotFoundError(APIException):
    """对话不存在异常"""
    
    def __init__(self, conversation_id: str, project_id: Optional[str] = None):
        super().__init__(
            message=f"对话不存在: {conversation_id}",
            status_code=404,
            error_code="CONVERSATION_NOT_FOUND",
            details={
                "conversation_id": conversation_id,
                "project_id": project_id
            }
        )


class ConversationCreateError(APIException):
    """对话创建失败异常"""
    
    def __init__(self, reason: str, project_id: Optional[str] = None):
        super().__init__(
            message=f"创建对话失败: {reason}",
            status_code=400,
            error_code="CONVERSATION_CREATE_ERROR",
            details={"reason": reason, "project_id": project_id}
        )


class ChatError(APIException):
    """聊天功能异常"""
    
    def __init__(self, reason: str, project_id: Optional[str] = None):
        super().__init__(
            message=f"聊天功能错误: {reason}",
            status_code=500,
            error_code="CHAT_ERROR",
            details={"reason": reason, "project_id": project_id}
        )


class AutoNamingError(APIException):
    """自动命名异常"""
    
    def __init__(self, reason: str, conversation_id: Optional[str] = None):
        super().__init__(
            message=f"自动命名失败: {reason}",
            status_code=500,
            error_code="AUTO_NAMING_ERROR",
            details={"reason": reason, "conversation_id": conversation_id}
        )


class ValidationError(APIException):
    """数据验证异常"""
    
    def __init__(self, field: str, reason: str):
        super().__init__(
            message=f"数据验证失败: {field} - {reason}",
            status_code=422,
            error_code="VALIDATION_ERROR",
            details={"field": field, "reason": reason}
        )


class ServiceUnavailableError(APIException):
    """服务不可用异常"""
    
    def __init__(self, service: str, reason: str):
        super().__init__(
            message=f"服务不可用: {service} - {reason}",
            status_code=503,
            error_code="SERVICE_UNAVAILABLE",
            details={"service": service, "reason": reason}
        )


class SpaceError(APIException):
    """工作空间操作异常"""
    
    def __init__(self, reason: str, project_id: Optional[str] = None):
        super().__init__(
            message=f"工作空间错误: {reason}",
            status_code=500,
            error_code="SPACE_ERROR",
            details={"reason": reason, "project_id": project_id}
        )

