"""工作流相关 API 端点"""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, ConfigDict

from api.core.dependencies import CommonDependencies

router = APIRouter(tags=["workflows"])


class WorkflowNextRequest(BaseModel):
    """工作流下一步请求"""

    conversation_id: str = Field(..., alias="conversationId")
    target_state: Optional[str] = Field(default=None, alias="targetState")

    model_config = ConfigDict(populate_by_name=True)


@router.post(
    "/projects/{project_id}/workflows/next",
    summary="触发工作流进入下一个状态",
    description="用户通过 UI 按钮触发工作流状态转换，无需 Agent 调用工具",
)
async def trigger_workflow_next(
    project_id: str,
    body: WorkflowNextRequest,
    deps: CommonDependencies = Depends(),
):
    """
    触发工作流状态转换。

    流程：
    1. 获取 GuidedWorkflowPlugin 实例
    2. 将 conversation_id 映射到 session_id
    3. 调用 plugin.trigger_next_state_from_ui()
    4. 返回新状态的完整 payload
    """
    # 1. 获取 GuidedWorkflowPlugin 实例
    workflow_plugin = await deps.agent_manager.get_guided_workflow_plugin(project_id)
    if workflow_plugin is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="工作流插件未找到或未初始化",
        )

    # 2. 获取 session_id
    session_id = await deps.agent_manager.get_or_create_session_id(
        project_id, body.conversation_id
    )

    # 3. 触发状态转换
    try:
        new_state_payload = await workflow_plugin.trigger_next_state_from_ui(
            session_id=session_id,
            target_state=body.target_state,
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"状态转换失败: {str(e)}",
        )

    # 4. 返回新状态 payload
    return new_state_payload
