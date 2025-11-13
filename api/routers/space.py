"""空间操作API路由"""

import io
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from pydantic import BaseModel
from starlette.responses import StreamingResponse

from api.core.dependencies import CommonDependencies, get_space_manager
from core.space_manager import SpaceManager, Space, SpaceError


class ListFilesRequest(BaseModel):
    path: Optional[str] = None


class WriteFileRequest(BaseModel):
    content: str


class WriteBinaryRequest(BaseModel):
    data: bytes


class ScriptRequest(BaseModel):
    filename: str
    content: str
    description: Optional[str] = None


class CreateAssetRequest(BaseModel):
    asset_name: str
    content: str


MAX_UPLOAD_SIZE = 10 * 1024 * 1024
MAX_PREVIEW_LINES = 1000


router = APIRouter(tags=["space"])


async def _resolve_space(project_id: str, manager: SpaceManager) -> Space:
    """基于项目ID获取对应的空间实例。"""
    return await manager.get_space(project_id)


@router.post("/files/list")
async def list_files(
    body: ListFilesRequest,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    space = await _resolve_space(deps.project_id, space_manager)
    target = body.path or "."
    return await space.list_files(target)


@router.post("/files/upload")
async def upload_files(
    files: list[UploadFile] = File(...),
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    if not files:
        raise HTTPException(status_code=400, detail="未提供上传文件")

    space = await _resolve_space(deps.project_id, space_manager)
    saved_entries = []
    for upload in files:
        try:
            payload = await upload.read()
            size = len(payload)
            if size == 0:
                raise HTTPException(status_code=400, detail=f"文件 {upload.filename} 为空")
            if size > MAX_UPLOAD_SIZE:
                raise HTTPException(status_code=413, detail=f"文件 {upload.filename} 超过 10MB 限制")

            try:
                entry = await space.save_uploaded_file(upload.filename or "upload", payload)
            except SpaceError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            saved_entries.append(entry)
        finally:
            await upload.close()

    filenames = ", ".join(entry["stored_name"] for entry in saved_entries)
    reminder = (
        f"系统提醒：{len(saved_entries)} 个文件已上传至 /workspace/assets/data —— {filenames}."
        if saved_entries
        else ""
    )
    if reminder:
        await deps.agent_manager.enqueue_reminder(deps.project_id, reminder)

    return {"uploaded": saved_entries}


@router.get("/files/{path:path}")
async def get_file(
    path: str,
    mode: str = Query("list", enum=["list", "markdown", "binary"]),
    max_lines: Optional[int] = Query(None, ge=1, le=MAX_PREVIEW_LINES),
    chunk_offset: Optional[int] = Query(None, ge=0),
    sample_mode: Optional[Literal["head", "tail", "random"]] = Query(None),
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    space = await _resolve_space(deps.project_id, space_manager)
    if mode == "list":
        return await space.list_files(path or ".")
    if mode == "markdown":
        return await space.read_file_content(
            path,
            max_lines=max_lines,
            chunk_offset=chunk_offset,
            sample_mode=sample_mode,
        )
    if mode == "binary":
        data = await space.read_file_raw(path)
        return StreamingResponse(io.BytesIO(data), media_type="application/octet-stream")
    raise HTTPException(status_code=400, detail="Unsupported mode")


@router.post("/files/{path:path}")
async def write_file(
    path: str,
    body: WriteFileRequest,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    space = await _resolve_space(deps.project_id, space_manager)
    return await space.write_text_file(path, body.content)


@router.post("/files/{path:path}/binary")
async def write_binary_file(
    path: str,
    body: WriteBinaryRequest,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    space = await _resolve_space(deps.project_id, space_manager)
    return await space.write_binary_file(path, body.data)


@router.delete("/files/{path:path}")
async def delete_path(
    path: str,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    space = await _resolve_space(deps.project_id, space_manager)
    await space.delete_path(path)
    return Response(status_code=204)


@router.get("/scripts")
async def list_scripts(
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    space = await _resolve_space(deps.project_id, space_manager)
    return await space.list_scripts()


@router.post("/scripts")
async def create_script(
    body: ScriptRequest,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    space = await _resolve_space(deps.project_id, space_manager)
    description = body.description or ""
    return await space.write_script(
        filename=body.filename,
        content=body.content,
        description=description,
    )


@router.post("/scripts/{filename}/run")
async def run_script(
    filename: str,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    space = await _resolve_space(deps.project_id, space_manager)
    return await space.run_script(filename)


@router.get("/assets/{asset_type}")
async def list_assets(
    asset_type: str,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    space = await _resolve_space(deps.project_id, space_manager)
    return await space.list_assets(asset_type)


@router.post("/assets/{asset_type}")
async def create_asset(
    asset_type: str,
    body: CreateAssetRequest,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    space = await _resolve_space(deps.project_id, space_manager)
    return await space.create_asset(asset_type, body.asset_name, body.content)


class ListFilesRequest(BaseModel):
    path: Optional[str] = None


class WriteFileRequest(BaseModel):
    content: str


class WriteBinaryRequest(BaseModel):
    data: bytes


class ScriptRequest(BaseModel):
    filename: str
    content: str
    description: Optional[str] = None
