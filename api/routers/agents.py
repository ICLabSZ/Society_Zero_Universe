"""Agent Sets API 路由
提供分页列表、详情读取、创建、更新与删除接口。
"""

from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from jsonpatch import JsonPatchException
from jsonschema import ValidationError

from api.core.dependencies import CommonDependencies
from api.services.agent_sets_service import AgentSetsService

router = APIRouter(tags=["agent_sets"])


# ==================== Pydantic 模型定义 ====================

class PatchOperation(BaseModel):
    op: Literal["add", "remove", "replace"]
    path: str
    value: Optional[Any] = None


class CreateAgentSetRequest(BaseModel):
    name: str = Field(..., description="Agent Set 名称（唯一）")
    types: List[Dict[str, Any]] = Field(..., description="类型定义列表")
    agents: List[Dict[str, Any]] = Field(..., description="智能体实例蓝图列表")
    description: str = ""
    tags: Optional[List[str]] = None
    if_exists: Literal["error", "merge", "replace"] = "error"
    upsert_by: Literal["name", "id"] = "name"
    set_id: Optional[str] = None


# ==================== 依赖注入 ====================

async def _get_service(
    deps: CommonDependencies = Depends(),
) -> AgentSetsService:
    return await deps.agent_manager.get_agent_sets_service(deps.project_id)


# ==================== API 端点 ====================

@router.get("/sets")
async def list_agent_sets(
    page: int = Query(0, ge=0),
    page_size: int = Query(100, gt=0, le=500),
    service: AgentSetsService = Depends(_get_service),
):
    summaries, total = await service.list_set_summaries_async(
        page=page,
        page_size=page_size,
    )
    return {
        "kind": "agent_sets",
        "page": page,
        "page_size": page_size,
        "total": total,
        "has_more": (page + 1) * page_size < total,
        "next_page": ((page + 1) if (page + 1) * page_size < total else None),
        "sets": summaries,
    }


@router.get("/sets/{set_id}")
async def get_agent_set_detail(
    set_id: str,
    types_page: int = Query(0, ge=0),
    types_page_size: int = Query(100, gt=0, le=1000),
    agents_page: int = Query(0, ge=0),
    agents_page_size: int = Query(100, gt=0, le=1000),
    service: AgentSetsService = Depends(_get_service),
):
    try:
        detail = await service.get_set_detail_async(
            set_id,
            types_page=types_page,
            types_page_size=types_page_size,
            agents_page=agents_page,
            agents_page_size=agents_page_size,
        )
        return {
            "kind": "agent_sets",
            "detail": detail,
        }
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail=f"Agent set '{set_id}' not found")


@router.post("/sets", status_code=201)
async def create_agent_set(
    body: CreateAgentSetRequest,
    service: AgentSetsService = Depends(_get_service),
):
    try:
        summary = await service.create_set_with_components_async(
            name=body.name,
            description=body.description,
            tags=body.tags,
            types=body.types,
            agents=body.agents,
            set_id=body.set_id,
            if_exists=body.if_exists,
            upsert_by=body.upsert_by,
        )
        return {
            "kind": "agent_sets",
            "summary": summary,
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.patch("/sets/{set_id}")
async def update_agent_set(
    set_id: str,
    patches: List[PatchOperation],
    return_detail: bool = Query(False),
    types_page: int = Query(0, ge=0),
    types_page_size: int = Query(100, gt=0, le=500),
    agents_page: int = Query(0, ge=0),
    agents_page_size: int = Query(20, gt=0, le=200),
    service: AgentSetsService = Depends(_get_service),
):
    try:
        payload = await service.apply_patches_async(
            set_id,
            [p.model_dump(exclude_none=False) for p in patches],
            return_detail=return_detail,
            types_page=types_page,
            types_page_size=types_page_size,
            agents_page=agents_page,
            agents_page_size=agents_page_size,
        )
        response: Dict[str, Any] = {
            "kind": "agent_sets",
            "set_id": set_id,
            "result": payload,
            "changed_paths": [p.path for p in patches],
        }
        return response
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail=f"Agent set '{set_id}' not found")
    except (JsonPatchException, ValidationError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.delete("/sets/{set_id}", status_code=204)
async def delete_agent_set(
    set_id: str,
    service: AgentSetsService = Depends(_get_service),
):
    try:
        await service.delete_set_async(set_id)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail=f"Agent set '{set_id}' not found")
