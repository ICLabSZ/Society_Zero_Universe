"""
环境类型只读 API 路由。

提供：
- GET /api/environments/types         -> 列出可用环境类型（简要信息）
- GET /api/environments/{type}/schema -> 返回指定类型的 config/state JSON Schema
- GET /api/environments/schemas       -> 聚合返回所有环境类型的完整 schema
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request

from core.services.environments_service import EnvironmentsService


router = APIRouter(prefix="/api/environments", tags=["environments"])


def get_env_service(request: Request) -> EnvironmentsService:
    svc = getattr(request.app.state, "environments_service", None)
    if svc is None:
        # 兼容服务未注入的情况
        raise HTTPException(status_code=503, detail="EnvironmentsService 未就绪")
    return svc


@router.get("/types")
def list_environment_types(svc: EnvironmentsService = Depends(get_env_service)):
    types = svc.list_types()
    # 序列化为原始 dict
    return {k: v.__dict__ for k, v in types.items()}


@router.get("/{type_name}/schema")
def get_environment_schema(type_name: str, svc: EnvironmentsService = Depends(get_env_service)):
    data = svc.get_schema(type_name)
    if not data:
        raise HTTPException(status_code=404, detail=f"环境类型不存在: {type_name}")
    return data


@router.get("/schemas")
def list_all_environment_schemas(svc: EnvironmentsService = Depends(get_env_service)):
    return svc.list_all_schemas()
