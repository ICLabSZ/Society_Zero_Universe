"""
项目管理API路由
"""

import logging
import time
import uuid
from pathlib import Path
from fastapi import APIRouter, Depends, HTTPException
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
router = APIRouter(prefix="/api/projects", tags=["projects"])


@router.get("")
async def list_projects():
    """获取所有项目列表"""
    try:
        # 使用绝对路径避免工作目录问题
        base_dir = Path(
            __file__
        ).parent.parent.parent  # 从 api/routers/projects.py 回到项目根目录
        projects_dir = base_dir / "data" / "projects"

        if not projects_dir.exists():
            return {"projects": []}

        projects = []
        for project_path in projects_dir.iterdir():
            if project_path.is_dir():
                project_id = project_path.name

                # 获取项目元数据
                metadata = await ProjectManager.get_project_metadata(project_id)

                if metadata:
                    # 使用元数据中的信息
                    project_name = metadata.get("name", f"项目 {project_id[-8:]}")
                    is_default_name = metadata.get("is_default_name", True)
                    created_at = metadata.get("created_at", 0)
                    last_updated = metadata.get("last_updated", 0)
                else:
                    # 回退到默认值
                    project_name = f"项目 {project_id[-8:]}"
                    is_default_name = True
                    created_at = 0
                    last_updated = 0

                projects.append(
                    {
                        "id": project_id,
                        "name": project_name,
                        "is_default_name": is_default_name,
                        "created_at": created_at,
                        "last_updated": last_updated,
                    }
                )

        # 按最后更新时间排序
        projects.sort(key=lambda x: x["last_updated"], reverse=True)

        return {"projects": projects}

    except Exception as e:
        logger.error(f"获取项目列表失败: {e}")
        raise HTTPException(status_code=500, detail=f"获取项目列表失败: {str(e)}")


@router.post("")
async def create_project():
    """创建新项目"""
    try:
        # 生成新的项目ID
        project_id = f"project_{uuid.uuid4().hex[:8]}"

        # 创建项目元数据 - 返回完整的元数据
        metadata = await ProjectManager.create_project_metadata(
            project_id, f"项目 {project_id[-8:]}"
        )

        if metadata:
            return {
                "project_id": metadata["project_id"],
                "name": metadata["name"],
                "is_default_name": metadata["is_default_name"],
                "created_at": metadata["created_at"],
                "last_updated": metadata["last_updated"],
                "success": True
            }
        else:
            raise HTTPException(status_code=500, detail="创建项目失败")

    except Exception as e:
        logger.error(f"创建项目失败: {e}")
        raise HTTPException(status_code=500, detail=f"创建项目失败: {str(e)}")


@router.get("/{project_id}/status")
async def get_project_status(
    project_id: str,
    deps: CommonDependencies = Depends(),
):
    """获取项目状态"""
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
):
    """更新项目元数据（如名称、描述等）"""
    try:
        # 检查项目是否存在
        exists = await ProjectManager.project_exists(project_id)
        if not exists:
            raise HTTPException(status_code=404, detail=f"项目 {project_id} 不存在")

        # 更新项目名称
        if "name" in payload:
            name = payload["name"]
            if not name or not isinstance(name, str) or not name.strip():
                raise HTTPException(status_code=400, detail="项目名称不能为空")

            # 检查名称是否已被其他项目使用
            name_exists = await ProjectManager.check_project_name_exists(
                name.strip(), exclude_project_id=project_id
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
    deps: CommonDependencies = Depends(),
):
    """清空指定项目的对话记录"""
    try:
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
    deps: CommonDependencies = Depends(),
    space_manager = Depends(get_space_manager),
):
    """删除指定项目并清理其沙箱与资源。"""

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
