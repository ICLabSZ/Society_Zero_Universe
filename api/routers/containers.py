"""Container Management API - 提供容器生命周期管理接口。"""

import logging
from typing import Dict, List, Optional, Any
from fastapi import APIRouter, HTTPException, Depends

logger = logging.getLogger(__name__)
router = APIRouter(tags=["containers"])


def get_execution_service() -> "ExecutionService":
    """获取 ExecutionService 实例的依赖注入。"""
    from fastapi import Request
    def _get_service(request: Request):
        if not hasattr(request.app.state, "execution_service"):
            raise HTTPException(status_code=500, detail="ExecutionService 未初始化")
        return request.app.state.execution_service
    return _get_service


@router.get("/list")
async def list_containers(
    include_stopped: bool = False,
    execution_service = Depends(get_execution_service())
) -> Dict[str, List[Dict]]:
    """
    列出所有沙箱容器及其状态。

    Args:
        include_stopped: 是否包含已停止的容器
    """
    try:
        await execution_service._ensure_ready()

        # 获取所有容器
        containers = []
        for project_id in execution_service._active_sandboxes:
            try:
                instance = await execution_service._sandbox.get_or_create(project_id)
                container_info = await instance.container.show()

                if include_stopped or container_info.get("State", {}).get("Status") != "exited":
                    containers.append({
                        "project_id": project_id,
                        "container_id": instance.id,
                        "status": container_info.get("State", {}).get("Status"),
                        "created": container_info.get("Created"),
                        "image": container_info.get("Config", {}).get("Image"),
                    })
            except Exception as exc:
                logger.warning(f"获取容器 {project_id} 状态失败: {exc}")
                if include_stopped:
                    containers.append({
                        "project_id": project_id,
                        "container_id": project_id,
                        "status": "unknown",
                        "error": str(exc),
                    })

        return {
            "containers": containers,
            "total": len(containers)
        }

    except Exception as exc:
        logger.exception("列出容器失败")
        raise HTTPException(status_code=500, detail=f"列出容器失败: {str(exc)}")


@router.delete("/cleanup-stopped")
async def cleanup_stopped_containers(
    execution_service = Depends(get_execution_service())
) -> Dict[str, int]:
    """
    清理已停止的容器。

    Returns:
        清理的容器数量统计
    """
    try:
        await execution_service._ensure_ready()

        cleaned_count = 0
        error_count = 0

        # 获取所有容器并清理已停止的
        for project_id in list(execution_service._active_sandboxes):
            try:
                instance = await execution_service._sandbox.get_or_create(project_id)
                container_info = await instance.container.show()

                status = container_info.get("State", {}).get("Status")
                if status == "exited":
                    await execution_service.destroy(project_id, clean_volume=False)
                    cleaned_count += 1
                    logger.info(f"已清理已停止的容器: {project_id}")

            except Exception as exc:
                logger.warning(f"清理容器 {project_id} 失败: {exc}")
                error_count += 1

        return {
            "cleaned": cleaned_count,
            "errors": error_count,
            "message": f"已清理 {cleaned_count} 个容器，{error_count} 个错误"
        }

    except Exception as exc:
        logger.exception("清理容器失败")
        raise HTTPException(status_code=500, detail=f"清理容器失败: {str(exc)}")


@router.delete("/cleanup-all")
async def cleanup_all_containers(
    force: bool = False,
    execution_service = Depends(get_execution_service())
) -> Dict[str, str]:
    """
    清理所有容器（谨慎使用！）。

    Args:
        force: 强制清理所有容器，包括运行中的
    """
    if not force:
        raise HTTPException(
            status_code=400,
            detail="必须提供 force=true 参数才能清理所有容器"
        )

    try:
        await execution_service._ensure_ready()

        # 记录需要清理的容器
        containers_to_clean = list(execution_service._active_sandboxes)

        # 执行清理
        for project_id in containers_to_clean:
            try:
                await execution_service.destroy(project_id, clean_volume=False)
                logger.info(f"已强制清理容器: {project_id}")
            except Exception as exc:
                logger.warning(f"强制清理容器 {project_id} 失败: {exc}")

        return {
            "message": f"已尝试清理 {len(containers_to_clean)} 个容器",
            "containers": containers_to_clean
        }

    except Exception as exc:
        logger.exception("强制清理容器失败")
        raise HTTPException(status_code=500, detail=f"强制清理容器失败: {str(exc)}")


@router.get("/health")
async def containers_health(
    execution_service = Depends(get_execution_service())
) -> Dict[str, Any]:
    """检查容器系统健康状态。"""
    try:
        await execution_service._ensure_ready()

        active_containers = len(execution_service._active_sandboxes)

        # 检查 Docker 连接
        docker_connected = execution_service._sandbox._docker_client is not None

        return {
            "status": "healthy" if docker_connected else "unhealthy",
            "docker_connected": docker_connected,
            "active_containers": active_containers,
            "service_initialized": execution_service._initialized
        }

    except Exception as exc:
        logger.exception("健康检查失败")
        return {
            "status": "unhealthy",
            "error": str(exc),
            "docker_connected": False,
            "active_containers": 0,
            "service_initialized": False
        }