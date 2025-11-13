"""
Environment 资产CRUD API（项目作用域）。

路由前缀：/api/projects/{project_id}/environments

说明：
- 依赖注入：沿用 AgentManager 单例化服务的风格
- 校验：服务内部按类型的 config_schema 校验 config，并限制 state_schema 特性
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from api.core.dependencies import CommonDependencies

router = APIRouter(tags=["environments_assets"])


class CreateEnvironmentRequest(BaseModel):
    name: str
    type: str
    config: Dict[str, Any]
    state_schema: Dict[str, Any] = Field(default_factory=lambda: {"type": "object", "properties": {}})
    description: str = ""
    author: str = ""
    version: str = "1.0"
    tags: Optional[List[str]] = None


class UpdateEnvironmentRequest(BaseModel):
    description: str = ""
    author: str = ""
    version: str = "1.0"
    config: Dict[str, Any]
    state_schema: Dict[str, Any] = Field(default_factory=lambda: {"type": "object", "properties": {}})
    tags: Optional[List[str]] = None


class PatchOperation(BaseModel):
    """JSON Patch operation (RFC 6902)"""
    op: str  # "replace", "add", "remove"
    path: str
    value: Any = None


class PatchEnvironmentRequest(BaseModel):
    """JSON Patch request for incremental updates"""
    patches: List[PatchOperation]


async def _get_assets_service(deps: CommonDependencies = Depends()):
    # 通过 AgentManager 获取项目级单例服务
    try:
        return await deps.agent_manager.get_environment_assets_service(deps.project_id)
    except Exception as exc:  # pragma: no cover
        raise HTTPException(status_code=500, detail=f"无法获取环境资产服务: {exc}")


@router.get("/environments")
async def list_environments(
    service=Depends(_get_assets_service),
):
    items = await service.list_envs_async()
    return {"kind": "environments", "items": items}


@router.get("/environments/{name}")
async def get_environment(
    name: str,
    service=Depends(_get_assets_service),
):
    try:
        env = await service.get_env_async(name)
        return {"kind": "environments", "env": env}
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail=f"Environment '{name}' not found")


@router.post("/environments", status_code=201)
async def create_environment(
    body: CreateEnvironmentRequest,
    service=Depends(_get_assets_service),
):
    try:
        summary = await service.create_env_async(body.model_dump())
        return {"kind": "environments", "summary": summary}
    except (ValueError, FileExistsError) as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.put("/environments/{name}")
async def update_environment(
    name: str,
    body: UpdateEnvironmentRequest,
    service=Depends(_get_assets_service),
):
    try:
        payload = await service.update_env_async(name, body.model_dump())
        return {"kind": "environments", "env": payload}
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail=f"Environment '{name}' not found")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.delete("/environments/{identifier}", status_code=204)
async def delete_environment(
    identifier: str,
    service=Depends(_get_assets_service),
):
    try:
        await service.delete_env_async(identifier)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail=f"Environment '{identifier}' not found")


@router.patch("/environments/{name}")
async def patch_environment(
    name: str,
    body: PatchEnvironmentRequest,
    service=Depends(_get_assets_service),
):
    """
    使用 JSON Patch 增量更新环境配置

    优势：
    - 减少网络传输（只传输变更部分）
    - 降低并发冲突风险
    - 支持原子操作
    """
    try:
        import jsonpatch
    except ImportError:
        raise HTTPException(
            status_code=500,
            detail="jsonpatch library not installed"
        )

    try:
        # 1. 加载当前环境
        current_env = await service.get_env_async(name)

        # 2. 应用 patches
        env_dict = current_env
        patch_list = [p.model_dump(exclude_none=True) for p in body.patches]
        patch_obj = jsonpatch.JsonPatch(patch_list)
        patched_dict = patch_obj.apply(env_dict)

        # 3. 使用更新方法保存（会自动进行 schema 验证）
        updated_env = await service.update_env_async(name, patched_dict)

        return {"kind": "environments", "env": updated_env}

    except FileNotFoundError:
        raise HTTPException(status_code=404, detail=f"Environment '{name}' not found")
    except jsonpatch.JsonPatchException as exc:
        raise HTTPException(status_code=400, detail=f"Invalid patch: {str(exc)}")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=f"Validation failed: {str(exc)}")
