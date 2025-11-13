"""异步文件 I/O 工具函数集合。"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, Iterable, Optional

import aiofiles
import json


async def read_text(path: Path, *, encoding: str = "utf-8") -> str:
    async with aiofiles.open(path, "r", encoding=encoding) as fp:
        return await fp.read()


async def write_text(path: Path, content: str, *, encoding: str = "utf-8") -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    async with aiofiles.open(path, "w", encoding=encoding) as fp:
        await fp.write(content)


async def read_json(path: Path, *, encoding: str = "utf-8") -> Optional[Dict[str, Any]]:
    if not path.exists():
        return None
    text = await read_text(path, encoding=encoding)
    return json.loads(text)


async def write_json(
    path: Path,
    payload: Dict[str, Any],
    *,
    encoding: str = "utf-8",
    ensure_ascii: bool = False,
    indent: int = 2,
) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, ensure_ascii=ensure_ascii, indent=indent)
    await write_text(path, f"{text}\n")


async def append_lines(path: Path, lines: Iterable[str], *, encoding: str = "utf-8") -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    async with aiofiles.open(path, "a", encoding=encoding) as fp:
        for line in lines:
            await fp.write(line + "\n")
