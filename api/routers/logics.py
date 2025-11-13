"""Logics API 路由：提供 Logic 模块的 CRUD 接口。"""

from typing import Any, Dict, Iterable, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from api.core.dependencies import CommonDependencies
from api.services.logics_service import LogicsService, LogicModuleValidationError

router = APIRouter(tags=["logics"])


class CreateLogicModuleRequest(BaseModel):
    module_name: str = Field(..., description="Logic 模块名称（不包含 .py 后缀）")
    code: str = Field(..., description="完整的 Python 源码字符串")
    display_name: Optional[str] = Field(
        default=None,
        description="模块对外显示名称，可选",
    )
    description: Optional[str] = Field(
        default=None,
        description="模块说明，可选",
    )
    tags: Optional[Iterable[str]] = Field(
        default=None,
        description="模块标签，可选",
    )
    author: Optional[str] = Field(default=None, description="作者，可选")
    version: Optional[str] = Field(default=None, description="版本，可选")


class UpdateLogicModuleDiffRequest(BaseModel):
    diff: str = Field(..., description="统一差异（unified diff）格式的补丁文本")


class UpdateLogicMetadataRequest(BaseModel):
    display_name: Optional[str] = None
    description: Optional[str] = None
    tags: Optional[Iterable[str]] = None
    author: Optional[str] = None
    version: Optional[str] = None


async def _get_service(
    deps: CommonDependencies = Depends(),
) -> LogicsService:
    return await deps.agent_manager.get_logics_service(deps.project_id)


@router.get("/logics")
async def list_logics(service: LogicsService = Depends(_get_service)) -> Dict[str, Any]:
    modules = await service.list_modules_async()
    return {
        "kind": "logics",
        "modules": modules,
        "count": len(modules),
    }


@router.post("/logics", status_code=201)
async def create_logic_module(
    body: CreateLogicModuleRequest,
    service: LogicsService = Depends(_get_service),
) -> Dict[str, Any]:
    try:
        module = await service.create_module_async(
            body.module_name,
            body.code,
            display_name=body.display_name,
            description=body.description,
            tags=body.tags,
            author=body.author,
            version=body.version,
        )
        return {
            "kind": "logics",
            "module": module,
        }
    except LogicModuleValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except (ValueError, FileExistsError) as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/logics/{module_name}")
async def get_logic_module(
    module_name: str,
    service: LogicsService = Depends(_get_service),
) -> Dict[str, Any]:
    try:
        module = await service.get_module_async(module_name)
        return {
            "kind": "logics",
            "module": module,
        }
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail=f"Logic module '{module_name}' not found")


@router.patch("/logics/{module_name}")
async def update_logic_module(
    module_name: str,
    body: UpdateLogicModuleDiffRequest,
    service: LogicsService = Depends(_get_service),
) -> Dict[str, Any]:
    try:
        module = await service.update_module_async(module_name, body.diff)
        return {
            "kind": "logics",
            "module": module,
        }
    except LogicModuleValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail=f"Logic module '{module_name}' not found")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.patch("/logics/{module_name}/meta")
async def update_logic_metadata(
    module_name: str,
    body: UpdateLogicMetadataRequest,
    service: LogicsService = Depends(_get_service),
) -> Dict[str, Any]:
    try:
        module = await service.update_module_metadata_async(
            module_name,
            display_name=body.display_name,
            description=body.description,
            tags=body.tags,
            author=body.author,
            version=body.version,
        )
        return {
            "kind": "logics",
            "module": module,
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.delete("/logics/{module_name}", status_code=204)
async def delete_logic_module(
    module_name: str,
    service: LogicsService = Depends(_get_service),
) -> None:
    await service.delete_module_async(module_name)
