"""Data 资产管理 API（项目作用域）。

路由前缀：/api/projects/{project_id}/data
"""

from __future__ import annotations

import io
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from starlette.responses import StreamingResponse

from api.core.dependencies import CommonDependencies, get_space_manager
from core.space_manager import SpaceManager, Space, SpaceError


router = APIRouter(tags=["data_assets"])

DATA_UPLOAD_MAX_SIZE = 10 * 1024 * 1024  # 10MB


async def _resolve_space(
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
) -> Space:
    return await space_manager.get_space(deps.project_id)


@router.get("/data/assets")
async def list_data_assets(
    path: Optional[str] = Query(default=None, description="相对路径，默认为根目录"),
    space: Space = Depends(_resolve_space),
):
    result = await space.list_data_assets(path)
    return {
        "kind": "data_assets",
        "path": result.get("path"),
        "exists": result.get("exists", False),
        "entries": result.get("entries", []),
    }


@router.get("/data/assets/{asset_path:path}")
async def get_data_asset(
    asset_path: str,
    max_lines: Optional[int] = Query(None, ge=1, le=1000),
    chunk_offset: Optional[int] = Query(None, ge=0),
    sample_mode: Optional[str] = Query(None),
    space: Space = Depends(_resolve_space),
):
    detail = await space.get_data_asset_detail(
        asset_path,
        max_lines=max_lines,
        chunk_offset=chunk_offset,
        sample_mode=sample_mode,
    )
    if not detail.get("exists"):
        raise HTTPException(status_code=404, detail="数据资产不存在")
    return {
        "kind": "data_asset",
        "asset": detail,
    }


@router.post("/data/assets/upload")
async def upload_data_assets(
    files: list[UploadFile] = File(...),
    directory: str = Form("", description="目标目录，相对于 assets/data"),
    space: Space = Depends(_resolve_space),
):
    if not files:
        raise HTTPException(status_code=400, detail="未提供上传文件")

    created = []
    for upload in files:
        try:
            payload = await upload.read()
            size = len(payload)
            if size == 0:
                raise HTTPException(status_code=400, detail=f"文件 {upload.filename} 为空")
            if size > DATA_UPLOAD_MAX_SIZE:
                raise HTTPException(status_code=413, detail=f"文件 {upload.filename} 超过 10MB 限制")
            record = await space.create_data_asset(
                upload.filename or "data",
                payload,
                directory=directory or None,
            )
            created.append(record)
        except SpaceError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        finally:
            await upload.close()

    return {"kind": "data_assets", "uploaded": created}


@router.delete("/data/assets/{asset_path:path}")
async def delete_data_asset(
    asset_path: str,
    space: Space = Depends(_resolve_space),
):
    result = await space.delete_data_asset(asset_path)
    if not result.get("deleted"):
        raise HTTPException(status_code=404, detail="数据资产不存在或已删除")
    return {"kind": "data_asset", "result": result}


@router.get("/data/assets/{asset_path:path}/download")
async def download_data_asset(
    asset_path: str,
    space: Space = Depends(_resolve_space),
):
    try:
        data = await space.read_data_asset_raw(asset_path)
    except SpaceError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    filename = asset_path.split("/")[-1] if asset_path else "data"
    headers = {
        "Content-Disposition": f'attachment; filename="{filename}"',
    }
    return StreamingResponse(io.BytesIO(data), media_type="application/octet-stream", headers=headers)
