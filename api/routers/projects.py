"""
项目管理API路由
"""

import logging
import time
import uuid
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException, Request
from api.models.requests import CreateProjectRequest
from api.core.dependencies import CommonDependencies, get_space_manager
import sys
import shutil
import asyncio


# 添加项目根目录到Python路径
project_root = Path(__file__).resolve().parent.parent.parent
if str(project_root) not in sys.path:
    sys.path.insert(0, str(project_root))

from core.project_manager import ProjectManager

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/projects", tags=["projects"])


async def verify_project_ownership(project_id: str, request: Request) -> bool:
    """验证用户是否拥有项目的访问权限"""
    try:
        # 从请求状态中获取用户ID
        user_id = getattr(request.state, 'user_id', None)

        if not user_id:
            raise HTTPException(status_code=401, detail="用户未认证")

        # 获取项目元数据
        metadata = await ProjectManager.get_project_metadata(project_id)

        if not metadata:
            raise HTTPException(status_code=404, detail=f"项目 {project_id} 不存在")

        # 检查项目所有者
        if metadata.get("user_id") != user_id:
            raise HTTPException(status_code=403, detail="无权访问此项目")

        return True
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"验证项目权限失败: {e}")
        raise HTTPException(status_code=500, detail="验证项目权限失败")


@router.get("")
async def list_projects(request: Request):
    """获取当前用户的项目列表"""
    try:
        # 从请求状态中获取用户ID
        user_id = getattr(request.state, 'user_id', None)

        if not user_id:
            raise HTTPException(status_code=401, detail="用户未认证")

        # 使用 ProjectManager 获取用户项目
        user_projects = await ProjectManager.get_user_projects(user_id)

        # 转换为响应格式
        projects = []
        for metadata in user_projects:
            project_id = metadata.get("project_id", "")
            projects.append({
                "id": project_id,
                "name": metadata.get("name", f"项目 {project_id[-8:]}"),
                "user_id": metadata.get("user_id"),
                "is_default_name": metadata.get("is_default_name", True),
                "created_at": metadata.get("created_at", 0),
                "last_updated": metadata.get("last_updated", 0),
            })

        return {"projects": projects}

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"获取项目列表失败: {e}")
        raise HTTPException(status_code=500, detail=f"获取项目列表失败: {str(e)}")


@router.post("")
async def create_project(request: Request):
    """创建新项目"""
    try:
        # 从请求状态中获取用户ID
        user_id = getattr(request.state, 'user_id', None)

        if not user_id:
            raise HTTPException(status_code=401, detail="用户未认证")

        # 生成新的项目ID
        project_id = f"project_{uuid.uuid4().hex[:8]}"

        # 创建项目元数据 - 传递用户ID
        metadata = await ProjectManager.create_project_metadata(
            project_id, f"项目 {project_id[-8:]}", user_id
        )

        if metadata:
            return {
                "project_id": metadata["project_id"],
                "name": metadata["name"],
                "user_id": metadata["user_id"],
                "is_default_name": metadata["is_default_name"],
                "created_at": metadata["created_at"],
                "last_updated": metadata["last_updated"],
                "success": True
            }
        else:
            raise HTTPException(status_code=500, detail="创建项目失败")

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"创建项目失败: {e}")
        raise HTTPException(status_code=500, detail=f"创建项目失败: {str(e)}")


@router.get("/{project_id}/status")
async def get_project_status(
    project_id: str,
    request: Request,
    deps: CommonDependencies = Depends(),
):
    """获取项目状态"""
    # 验证项目权限
    await verify_project_ownership(project_id, request)

    stats = deps.agent_manager.get_stats()
    return {
        "project_id": project_id,
        "status": "active" if project_id in stats["projects"] else "inactive",
        "has_session": project_id in stats["projects"],
        "timestamp": time.time(),
    }


@router.put("/{project_id}")
async def update_project(
    project_id: str,
    payload: dict,
    request: Request,
):
    """更新项目元数据（如名称、描述等）"""
    try:
        # 验证项目权限
        await verify_project_ownership(project_id, request)

        # 获取用户ID用于名称唯一性检查
        user_id = getattr(request.state, 'user_id', None)

        # 更新项目名称
        if "name" in payload:
            name = payload["name"]
            if not name or not isinstance(name, str) or not name.strip():
                raise HTTPException(status_code=400, detail="项目名称不能为空")

            # 检查名称是否已被其他项目使用（限制在同一用户范围内）
            name_exists = await ProjectManager.check_project_name_exists(
                name.strip(), exclude_project_id=project_id, user_id=user_id
            )
            if name_exists:
                raise HTTPException(
                    status_code=409,
                    detail=f"项目名称 '{name.strip()}' 已被使用，请使用其他名称"
                )

            success = await ProjectManager.update_project_name(project_id, name.strip())
            if not success:
                raise HTTPException(status_code=500, detail="更新项目名称失败")

        # 获取更新后的元数据
        metadata = await ProjectManager.get_project_metadata(project_id)
        if not metadata:
            raise HTTPException(status_code=500, detail="获取项目元数据失败")

        return {
            "project_id": metadata["project_id"],
            "name": metadata["name"],
            "user_id": metadata.get("user_id"),
            "is_default_name": metadata.get("is_default_name", False),
            "created_at": metadata.get("created_at", 0),
            "last_updated": metadata.get("last_updated", 0),
            "success": True
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"更新项目失败: {e}")
        raise HTTPException(status_code=500, detail=f"更新项目失败: {str(e)}")


@router.post("/{project_id}/clear")
async def clear_conversation(
    project_id: str,
    request: Request,
    deps: CommonDependencies = Depends(),
):
    """清空指定项目的对话记录"""
    try:
        # 验证项目权限
        await verify_project_ownership(project_id, request)

        success = await deps.agent_manager.clear_conversation(project_id)
        return {
            "success": success,
            "message": "对话记录已清空" if success else "清空失败",
        }
    except Exception as e:
        logger.error(f"清空对话记录时发生错误: {str(e)}")
        raise HTTPException(status_code=500, detail=f"清空失败: {str(e)}")


@router.delete("/{project_id}")
async def delete_project(
    project_id: str,
    request: Request,
    deps: CommonDependencies = Depends(),
    space_manager = Depends(get_space_manager),
):
    """删除指定项目并清理其沙箱与资源。"""

    # 验证项目权限
    await verify_project_ownership(project_id, request)

    exists = await ProjectManager.project_exists(project_id)
    if not exists:
        raise HTTPException(status_code=404, detail=f"项目 {project_id} 不存在")

    try:
        # 1. 移除内存中的 Agent 实例与会话缓存
        await deps.agent_manager.remove_agent(project_id)

        # 2. 销毁沙箱并清理工作空间
        await space_manager.remove_space(project_id, delete_files=True)

        # 3. 删除残留的项目目录/元数据（若仍存在）
        await ProjectManager.delete_project(project_id)

        # 4. 新增：删除 API 运行时数据目录
        api_projects_dir = Path(__file__).resolve().parent.parent / "data" / "projects"
        api_project_dir = api_projects_dir / project_id
        if api_project_dir.exists():
            def _remove_api_data():
                shutil.rmtree(api_project_dir, ignore_errors=True)
            await asyncio.to_thread(_remove_api_data)
            logger.info(f"Deleted API project directory for {project_id}")

        return {"success": True, "project_id": project_id}
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("删除项目失败 %s: %s", project_id, exc, exc_info=True)
        raise HTTPException(status_code=500, detail=f"删除项目失败: {exc}")
