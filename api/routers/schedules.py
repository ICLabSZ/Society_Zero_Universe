"""Schedules API 路由：提供 Schedule 资产 CRUD 与上下文只读接口。

路由前缀：/api/projects/{project_id}/schedules

依赖注入：通过 AgentManager 获取项目级 SchedulesService 与 ScheduleContextService。
"""
from __future__ import annotations

from typing import Any, Dict

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field

from api.core.dependencies import CommonDependencies

router = APIRouter(tags=["schedules"])


class CreateScheduleRequest(BaseModel):
    name: str = Field(..., description="Schedule 名称（文件名基准）")
    schedule: Dict[str, Any] = Field(..., description="完整调度对象（顶层即为调度内容）")


class UpdateScheduleRequest(BaseModel):
    schedule: Dict[str, Any] = Field(..., description="完整调度对象（顶层即为调度内容）")


async def _get_schedules_service(deps: CommonDependencies = Depends()):
    try:
        return await deps.agent_manager.get_schedules_service(deps.project_id)
    except Exception as exc:  # pragma: no cover
        raise HTTPException(status_code=500, detail=f"无法获取 SchedulesService: {exc}")


async def _get_context_service(deps: CommonDependencies = Depends()):
    try:
        return await deps.agent_manager.get_schedule_context_service(deps.project_id)
    except Exception as exc:  # pragma: no cover
        raise HTTPException(status_code=500, detail=f"无法获取 ScheduleContextService: {exc}")


async def _get_overview_service(deps: CommonDependencies = Depends()):
    try:
        return await deps.agent_manager.get_schedule_overview_service(deps.project_id)
    except Exception as exc:  # pragma: no cover
        raise HTTPException(status_code=500, detail=f"无法获取 ScheduleOverviewService: {exc}")


@router.get("/schedules")
async def list_schedules(service=Depends(_get_schedules_service)) -> Dict[str, Any]:
    items = await service.list_async()
    return {"kind": "schedules", "items": items, "count": len(items)}


@router.post("/schedules", status_code=201)
async def create_schedule(body: CreateScheduleRequest, service=Depends(_get_schedules_service)) -> Dict[str, Any]:
    try:
        summary = await service.create_async(body.name, body.schedule)
        return {"kind": "schedules", "summary": summary}
    except FileExistsError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/schedules/context")
async def get_schedule_context(service=Depends(_get_context_service)) -> Dict[str, Any]:
    ctx = await service.get_schedule_context_async()
    return {"kind": "schedules", "context": ctx}


@router.get("/schedules/{name}/overview")
async def get_schedule_overview(name: str, service=Depends(_get_overview_service)) -> Dict[str, Any]:
    try:
        overview = await service.get_schedule_overview_async(name)
        return {"kind": "schedule_overview", "overview": overview}
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail=f"Schedule '{name}' not found")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/schedules/{name}")
async def get_schedule(name: str, service=Depends(_get_schedules_service)) -> Dict[str, Any]:
    try:
        spec = await service.get_async(name)
        return {"kind": "schedules", "schedule": spec}
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail=f"Schedule '{name}' not found")


@router.put("/schedules/{name}")
async def update_schedule(name: str, body: UpdateScheduleRequest, service=Depends(_get_schedules_service)) -> Dict[str, Any]:
    try:
        spec = await service.update_async(name, body.schedule)
        return {"kind": "schedules", "schedule": spec}
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail=f"Schedule '{name}' not found")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.delete(
    "/schedules/{name}", status_code=204, response_class=Response
)
async def delete_schedule(
    name: str, service=Depends(_get_schedules_service)
) -> Response:
    try:
        await service.delete_async(name)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail=f"Schedule '{name}' not found")
    return Response(status_code=204)
