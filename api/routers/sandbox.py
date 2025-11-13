"""Sandbox API 已废弃，占位文件保持路由兼容。"""

from fastapi import APIRouter, HTTPException

router = APIRouter(tags=["sandbox"])

_DEPRECATED_MESSAGE = (
    "沙箱 REST API 已废弃，请使用 SpacePlugin 提供的高层工具接口。"
)


@router.post("/execute")
async def execute_command():  # pragma: no cover - 占位兼容
    raise HTTPException(status_code=410, detail=_DEPRECATED_MESSAGE)


@router.post("/run-python")
async def run_python_code():  # pragma: no cover - 占位兼容
    raise HTTPException(status_code=410, detail=_DEPRECATED_MESSAGE)


@router.post("/files")
async def create_file():  # pragma: no cover - 占位兼容
    raise HTTPException(status_code=410, detail=_DEPRECATED_MESSAGE)


@router.get("/files/tree")
async def get_file_tree():  # pragma: no cover - 占位兼容
    raise HTTPException(status_code=410, detail=_DEPRECATED_MESSAGE)


@router.post("/files/read")
async def read_file():  # pragma: no cover - 占位兼容
    raise HTTPException(status_code=410, detail=_DEPRECATED_MESSAGE)


@router.delete("/files")
async def delete_file():  # pragma: no cover - 占位兼容
    raise HTTPException(status_code=410, detail=_DEPRECATED_MESSAGE)


@router.post("/files/rename")
async def rename_file():  # pragma: no cover - 占位兼容
    raise HTTPException(status_code=410, detail=_DEPRECATED_MESSAGE)


@router.post("/directories")
async def create_directory():  # pragma: no cover - 占位兼容
    raise HTTPException(status_code=410, detail=_DEPRECATED_MESSAGE)


@router.get("/status")
async def sandbox_status():  # pragma: no cover - 占位兼容
    raise HTTPException(status_code=410, detail=_DEPRECATED_MESSAGE)


@router.get("/stream-log")
async def stream_log():  # pragma: no cover - 占位兼容
    raise HTTPException(status_code=410, detail=_DEPRECATED_MESSAGE)
