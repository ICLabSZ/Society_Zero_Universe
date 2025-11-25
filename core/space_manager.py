"""SpaceManager - 项目级工作空间注册中心与空间操作实现。"""

from __future__ import annotations

import asyncio
import csv
from collections import deque
import hashlib
import json
import logging
import random
import textwrap
from dataclasses import dataclass, asdict
from datetime import datetime, timezone
from pathlib import Path, PurePath
from typing import Any, Callable, Dict, Iterable, List, Mapping, Optional

import aiofiles
from markitdown import MarkItDown
import yaml

from core.execution_service import ExecutionService
from core.experiments.coordinator import ExperimentCoordinator
from core.experiments.models import ExperimentPreparationResult, ExperimentSpecification
from core.file_preview import FilePreviewer, PLAIN_TEXT_EXTENSIONS, DEFAULT_MAX_PREVIEW_CHARS

__all__ = ["SpaceManager", "Space", "SpaceError", "SpaceManagerError"]


logger = logging.getLogger(__name__)

class SpaceError(RuntimeError):
    """工作空间相关错误。"""


class SpaceManagerError(SpaceError):
    """空间管理器相关错误。"""


_WORKSPACE_SUBDIR = "sandbox"
_DEFAULT_DIRS = (
    "assets",
    "assets/agents",
    "assets/environments",
    "assets/schedules",
    "assets/docs",  # 用于存放项目级文档
    "assets/data",  # 统一存放所有文件：脚本、上传文件、文档
    "experiments",
)
_LOG_TAIL_LINES = 40
_DATA_PREVIEW_DEFAULT_MAX_LINES = 200
_DATA_PREVIEW_MAX_LINES_LIMIT = 1000
_DATA_FILE_EXTENSIONS = {".csv", ".tsv"}
_SCRIPT_OUTPUT_MAX_CHARS = 4000
_DATA_METADATA_FILENAME = "metadata.json"


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _utc_iso() -> str:
    return _utc_now().isoformat().replace("+00:00", "Z")


@dataclass(slots=True)
class FileEntry:
    name: str
    path: str
    is_dir: bool
    size: Optional[int]


class Space:
    """代表单个项目工作空间的操作集合。"""

    def __init__(
        self,
        project_id: str,
        base_dir: Path,
        execution: ExecutionService,
        project_root_path: Path,
    ) -> None:
        self.project_id = project_id
        self._execution = execution
        self._project_root_path = project_root_path
        self._project_root = base_dir / project_id
        self._workspace_root = self._project_root / _WORKSPACE_SUBDIR
        self._default_mounts = self._build_default_mounts()
        print(
            f"[Space] 初始化 project_id={project_id} workspace_root={self._workspace_root}",
            flush=True,
        )
        print(
            f"[Space] 默认挂载: {self._default_mounts or '无'}",
            flush=True,
        )
        self._markitdown = MarkItDown()
        self._file_previewer = FilePreviewer(self._markitdown)
        self._ensure_structure()
        self._data_dir = self._workspace_root / "assets" / "data"
        self._data_lock = asyncio.Lock()

    # ------------------------------------------------------------------
    # 基础路径处理
    # ------------------------------------------------------------------
    @property
    def workspace_root(self) -> Path:
        return self._workspace_root

    def _ensure_structure(self) -> None:
        self._workspace_root.mkdir(parents=True, exist_ok=True)
        for relative in _DEFAULT_DIRS:
            (self._workspace_root / relative).mkdir(parents=True, exist_ok=True)

        # 复制 Logics 编写指南到 assets/docs/
        self._copy_builtin_docs()
        print(
            f"[Space] 目录结构就绪: {self._workspace_root}",
            flush=True,
        )

    def _copy_builtin_docs(self) -> None:
        """复制内置文档到沙箱的 assets/docs/ 目录"""
        builtin_docs = [
            ("docs/08_logics_script_guide_for_llm.md", "logics_script_guide.md"),
            # 未来可以添加更多文档
        ]

        assets_docs_dir = self._workspace_root / "assets" / "docs"
        assets_docs_dir.mkdir(parents=True, exist_ok=True)

        for source_relative, target_name in builtin_docs:
            source_path = self._project_root_path / source_relative
            target_path = assets_docs_dir / target_name

            # 如果源文件存在且目标文件不存在或需要更新
            if source_path.exists():
                # 简单策略：每次都覆盖，确保文档是最新的
                try:
                    import shutil
                    shutil.copy2(source_path, target_path)
                    logger.debug(f"Copied builtin doc: {source_relative} -> {target_path}")
                except Exception as e:
                    logger.warning(f"Failed to copy builtin doc {source_relative}: {e}")
            else:
                logger.debug(f"Builtin doc not found: {source_path}")

    def _build_default_mounts(self) -> list[tuple[str, str]]:
        mounts: list[tuple[str, str]] = []
        libs_path = self._project_root_path / "libs"
        if libs_path.exists():
            mounts.append((str(libs_path), "/workspace/libs"))
        return mounts

    @property
    def default_mounts(self) -> list[tuple[str, str]]:
        return list(self._default_mounts)

    def _resolve_path(self, path: str) -> Path:
        if not path or path == ".":
            target = self._workspace_root
        else:
            candidate = path.strip()
            if candidate.startswith("/workspace/"):
                candidate = candidate[len("/workspace/") :]
            elif candidate.startswith("/"):
                raise SpaceError("只允许访问 /workspace 内部的路径")
            target = (self._workspace_root / candidate).resolve()
        try:
            target.relative_to(self._workspace_root)
        except ValueError as exc:  # pragma: no cover - 防御性代码
            raise SpaceError("路径超出 workspace 范围") from exc
        return target

    def _to_workspace_str(self, path: Path) -> str:
        try:
            relative = path.relative_to(self._workspace_root)
            if not relative.parts:
                return "/workspace"
            return f"/workspace/{relative.as_posix()}"
        except ValueError:
            return str(path)

    def _slugify(self, value: str, default: str = "item") -> str:
        raw = (value or "").strip()
        if not raw:
            return default

        parts = PurePath(raw).parts
        if len(parts) > 1 or any(part in {"..", "."} for part in parts if part):
            raise SpaceError("名称包含非法路径片段，可能存在路径遍历风险")

        name = parts[0]
        # 保留 Unicode 字符，只替换真正危险的字符
        forbidden_chars = set('<>:"|?*\x00\x01\x02\x03\x04\x05\x06\x07\x08\x09\x0a\x0b\x0c\x0d\x0e\x0f\x10\x11\x12\x13\x14\x15\x16\x17\x18\x19\x1a\x1b\x1c\x1d\x1e\x1f')
        normalized = []
        for ch in name:
            if ch in forbidden_chars:
                normalized.append("_")
            else:
                normalized.append(ch)

        candidate = "".join(normalized).strip("_")
        if not candidate:
            return default

        return candidate

    # ------------------------------------------------------------------
    # 基础文件操作
    # ------------------------------------------------------------------
    async def list_files(self, path: str = '.') -> Dict[str, Any]:
        target = self._resolve_path(path)

        def _scan() -> Dict[str, Any]:
            if not target.exists():
                return {
                    'path': self._to_workspace_str(target),
                    'exists': False,
                    'entries': [],
                }
            entries: List[FileEntry] = []
            for child in sorted(target.iterdir(), key=lambda p: p.name.lower()):
                try:
                    size = child.stat().st_size if child.is_file() else None
                except OSError:
                    size = None
                entries.append(
                    FileEntry(
                        name=child.name,
                        path=self._to_workspace_str(child),
                        is_dir=child.is_dir(),
                        size=size,
                    )
                )
            return {
                'path': self._to_workspace_str(target),
                'exists': True,
                'entries': [asdict(entry) for entry in entries],
            }

        return await asyncio.to_thread(_scan)

    async def read_file_content(
        self,
        path: str,
        *,
        max_lines: Optional[int] = None,
        chunk_offset: Optional[int] = None,
        sample_mode: Optional[str] = None,
    ) -> Dict[str, Any]:
        target = self._resolve_path(path)
        workspace_path = self._to_workspace_str(target)

        if not target.exists():
            return {
                "path": workspace_path,
                "exists": False,
                "kind": "missing",
                "size": 0,
                "content": "",
                "meta": {
                    "message": "文件或目录不存在。",
                },
            }

        if target.is_dir():
            return {
                "path": workspace_path,
                "exists": True,
                "kind": "directory",
                "size": 0,
                "content": "",
                "meta": {
                    "message": "这是一个目录，无法预览内容。",
                },
            }

        try:
            size = target.stat().st_size
        except OSError:
            size = 0

        normalized_max_lines, normalized_offset, normalized_mode = self._normalize_preview_params(
            max_lines,
            chunk_offset,
            sample_mode,
        )

        suffix = target.suffix.lower()
        if suffix in _DATA_FILE_EXTENSIONS:
            preview = await self._preview_csv_file(
                target,
                max_lines=normalized_max_lines,
                chunk_offset=normalized_offset,
                sample_mode=normalized_mode,
            )
            content = preview["content"]
            meta = {
                "content_format": "markdown",
                "lines_read": preview["lines_read"],
                "total_lines": preview["total_lines"],
                "start_line": preview["start_line"],
                "max_lines": normalized_max_lines,
                "chunk_offset": normalized_offset,
                "sample_mode": normalized_mode,
                "is_truncated": preview["truncated"],
                "encoding": preview["encoding"],
                "columns": preview.get("columns"),
                "char_truncated": preview.get("char_truncated", False),
            }
        elif suffix in PLAIN_TEXT_EXTENSIONS or not suffix:
            preview = await self._preview_text_file(
                target,
                max_lines=normalized_max_lines,
                chunk_offset=normalized_offset,
                sample_mode=normalized_mode,
            )
            content = preview["content"]
            meta = {
                "content_format": "text",
                "lines_read": preview["lines_read"],
                "total_lines": preview["total_lines"],
                "start_line": preview["start_line"],
                "max_lines": normalized_max_lines,
                "chunk_offset": normalized_offset,
                "sample_mode": normalized_mode,
                "is_truncated": preview["truncated"],
                "encoding": preview["encoding"],
                "char_truncated": preview.get("char_truncated", False),
            }
        else:
            preview_payload = await self._file_previewer.preview(target)
            content = preview_payload.get("content") or ""
            meta = {
                "content_format": preview_payload.get("preview_type"),
                "message": preview_payload.get("message"),
                "is_truncated": preview_payload.get("truncated", False),
            }

        return {
            "path": workspace_path,
            "exists": True,
            "kind": "file",
            "size": size,
            "content": content,
            "meta": meta,
        }

    async def read_file_raw(self, path: str) -> bytes:
        target = self._resolve_path(path)
        if not target.exists() or not target.is_file():
            raise SpaceError("文件不存在")
        async with aiofiles.open(target, "rb") as fp:
            return await fp.read()

    async def write_document(self, title: str, content: str) -> Dict[str, Any]:
        safe_title = (title or "未命名文档").strip() or "未命名文档"
        # 统一写入到 data 目录
        base_slug = self._slugify(safe_title, "document")
        slug_candidate = base_slug
        suffix = 1
        original_title = safe_title
        final_title = safe_title
        renamed_from: Optional[str] = None
        while (self._data_dir / f"{slug_candidate}.md").exists():
            renamed_from = renamed_from or original_title
            slug_candidate = f"{base_slug}_{suffix}"
            final_title = f"{original_title}_{suffix}"
            suffix += 1
        safe_title = final_title
        filename = f"{slug_candidate}.md"
        target = self._data_dir / filename
        target.parent.mkdir(parents=True, exist_ok=True)
        async with aiofiles.open(target, "w", encoding="utf-8") as fp:
            await fp.write(f"# {safe_title}\n\n{content.rstrip()}\n")
        result = {
            "title": safe_title,
            "path": self._to_workspace_str(target),
        }
        if renamed_from:
            result["renamed_from"] = renamed_from
        return result

    async def write_text_file(self, path: str, content: str) -> Dict[str, Any]:
        target = self._resolve_path(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        async with aiofiles.open(target, "w", encoding="utf-8") as fp:
            await fp.write(content)
        return {"path": self._to_workspace_str(target)}

    async def write_binary_file(self, path: str, data: bytes) -> Dict[str, Any]:
        target = self._resolve_path(path)
        target.parent.mkdir(parents=True, exist_ok=True)
        async with aiofiles.open(target, "wb") as fp:
            await fp.write(data)
        return {"path": self._to_workspace_str(target)}

    async def save_uploaded_file(self, filename: str, data: bytes) -> Dict[str, Any]:
        if not filename:
            raise SpaceError("文件名不能为空")

        safe_name = self._slugify(filename, default="upload")
        target = self._data_dir / safe_name
        suffix = target.suffix
        if target.exists():
            stem = target.stem
            counter = 1
            while target.exists():
                candidate = f"{stem}_{counter}{suffix}" if suffix else f"{stem}_{counter}"
                target = self._data_dir / candidate
                safe_name = candidate
                counter += 1

        target.parent.mkdir(parents=True, exist_ok=True)
        md5 = hashlib.md5()
        md5.update(data)
        size = len(data)
        async with aiofiles.open(target, "wb") as fp:
            await fp.write(data)

        record = {
            "original_name": filename,
            "stored_name": safe_name,
            "path": self._to_workspace_str(target),
            "relative_path": target.relative_to(self._data_dir).as_posix(),
            "directory": self._to_workspace_str(self._data_dir),
            "size": size,
            "md5": md5.hexdigest(),
            "uploaded_at": _utc_iso(),
        }
        await self._append_data_metadata(record)
        return record

    async def write_script(self, filename: str, content: str, description: str) -> Dict[str, Any]:
        base_name = filename.strip() or "script"
        base_name = self._slugify(base_name, "script")
        if not base_name.endswith(".py"):
            base_name = f"{base_name}.py"
        # 统一存储到 data 目录
        target = self._data_dir / base_name
        header = textwrap.dedent(
            f"""
            \"""自动生成的脚本
            描述: {(description or '无').strip()}
            更新时间: {_utc_iso()}
            \"""
            """
        ).strip()
        payload = f"{header}\n\n{content.rstrip()}\n"
        target.parent.mkdir(parents=True, exist_ok=True)
        async with aiofiles.open(target, "w", encoding="utf-8") as fp:
            await fp.write(payload)
        return {
            "path": self._to_workspace_str(target),
            "filename": base_name,
        }

    async def run_script(self, filename: str, *, env: Mapping[str, str] | None = None) -> Dict[str, Any]:
        script_name = filename if filename.endswith(".py") else f"{filename}.py"
        # 从 data 目录读取脚本
        target = self._data_dir / script_name
        if not target.exists():
            raise SpaceError(f"脚本不存在: {script_name}")
        container_dir = self._to_workspace_str(self._data_dir)
        result = await self._execution.execute_in_sandbox_detailed(
            self.project_id,
            ["python", script_name],
            working_dir=container_dir,
            env=env,
            timeout=600,
            mounts=self.default_mounts,
        )
        stdout_text, stdout_truncated = self._truncate_output_middle(result.get("stdout", ""))
        stderr_text, stderr_truncated = self._truncate_output_middle(result.get("stderr", ""))
        exit_code = result.get("exit_code", 1)
        return {
            "exit_code": exit_code,
            "success": exit_code == 0,
            "stdout": stdout_text,
            "stdout_truncated": stdout_truncated,
            "stderr": stderr_text,
            "stderr_truncated": stderr_truncated,
            "execution_time": result.get("duration"),
            "script_name": script_name,
            "script_path": self._to_workspace_str(target),
            "working_directory": container_dir,
        }

    async def create_asset(self, asset_type: str, asset_name: str, content: str) -> Dict[str, Any]:
        normalized_type = asset_type.strip()
        if normalized_type not in {"agents", "environments", "schedules"}:
            raise SpaceError("asset_type 必须是 agents/environments/schedules 之一")
        filename = f"{self._slugify(asset_name, 'asset')}.yaml"
        target = self._workspace_root / "assets" / normalized_type / filename
        target.parent.mkdir(parents=True, exist_ok=True)
        async with aiofiles.open(target, "w", encoding="utf-8") as fp:
            await fp.write(content.rstrip() + "\n")
        return {
            "path": self._to_workspace_str(target),
            "asset_type": normalized_type,
            "name": filename,
        }

    async def list_assets(self, asset_type: str) -> Dict[str, Any]:
        return await self.list_files(f"assets/{asset_type}")

    async def list_scripts(self) -> Dict[str, Any]:
        return await self.list_files("assets/data")

    def _normalize_data_relative_path(self, path: Optional[str]) -> str:
        """将用户提供的路径规约为 assets/data 下的相对位置。"""
        if not path:
            return ""
        candidate = path.strip()
        if not candidate:
            return ""
        if candidate.startswith("/workspace/"):
            candidate = candidate[len("/workspace/") :]
        if candidate.startswith("assets/data/"):
            candidate = candidate[len("assets/data/") :]
        candidate = candidate.lstrip("/")
        if not candidate:
            return ""
        normalized = PurePath(candidate)
        if any(part in {"..", "", "."} for part in normalized.parts):
            raise SpaceError("路径包含非法片段")
        return normalized.as_posix()

    def _resolve_data_path(self, path: Optional[str] = None) -> Path:
        """解析到 assets/data 内部的绝对路径。"""
        relative = self._normalize_data_relative_path(path)
        target = self._data_dir if not relative else (self._data_dir / relative)
        target = target.resolve()
        try:
            target.relative_to(self._data_dir)
        except ValueError as exc:
            raise SpaceError("路径超出数据目录范围") from exc
        return target

    def _normalize_metadata_entries(self, payload: Any) -> Dict[str, Dict[str, Any]]:
        """兼容不同格式的 metadata 文件，统一转换为 path->entry 的字典。"""
        entries: Dict[str, Dict[str, Any]] = {}
        if isinstance(payload, list):
            for item in payload:
                if not isinstance(item, dict):
                    continue
                path_value = item.get("path")
                if isinstance(path_value, str):
                    entries[path_value] = dict(item)
        elif isinstance(payload, dict):
            for path_value, item in payload.items():
                if not isinstance(path_value, str) or not isinstance(item, dict):
                    continue
                snapshot = dict(item)
                snapshot.setdefault("path", path_value)
                entries[path_value] = snapshot
        return entries

    async def _read_data_metadata(self) -> Dict[str, Dict[str, Any]]:
        """读取 metadata.json，返回 path->entry。"""
        metadata_path = self._data_dir / _DATA_METADATA_FILENAME
        raw = ""
        async with self._data_lock:
            if not metadata_path.exists():
                return {}
            try:
                async with aiofiles.open(metadata_path, "r", encoding="utf-8") as fp:
                    raw = await fp.read()
            except OSError:
                return {}
        if not raw.strip():
            return {}
        try:
            payload = json.loads(raw)
        except json.JSONDecodeError:
            return {}
        return self._normalize_metadata_entries(payload)

    async def _mutate_data_metadata(
        self,
        mutator: Callable[[Dict[str, Dict[str, Any]]], None],
    ) -> Dict[str, Dict[str, Any]]:
        """在持锁状态下读取-修改-持久化 metadata。"""
        metadata_path = self._data_dir / _DATA_METADATA_FILENAME
        metadata_path.parent.mkdir(parents=True, exist_ok=True)
        async with self._data_lock:
            raw = ""
            if metadata_path.exists():
                try:
                    async with aiofiles.open(metadata_path, "r", encoding="utf-8") as fp:
                        raw = await fp.read()
                except OSError:
                    raw = ""
            if raw.strip():
                try:
                    payload = json.loads(raw)
                except json.JSONDecodeError:
                    payload = []
                entries = self._normalize_metadata_entries(payload)
            else:
                entries = {}

            mutator(entries)

            serialized: List[Dict[str, Any]] = []
            for path_value, item in entries.items():
                if not isinstance(item, dict):
                    continue
                snapshot = dict(item)
                snapshot["path"] = path_value
                serialized.append(snapshot)
            serialized.sort(key=lambda item: item.get("uploaded_at") or "")

            tmp_path = metadata_path.with_suffix(".json.tmp")
            async with aiofiles.open(tmp_path, "w", encoding="utf-8") as fp:
                await fp.write(json.dumps(serialized, ensure_ascii=False, indent=2))
            await asyncio.to_thread(tmp_path.replace, metadata_path)
            return entries

    async def _append_data_metadata(self, entry: Dict[str, Any]) -> None:
        """追加或更新单个数据文件的 metadata。"""
        path_value = entry.get("path")
        if not isinstance(path_value, str):
            return

        def _mutate(entries: Dict[str, Dict[str, Any]]) -> None:
            entries[path_value] = dict(entry)

        await self._mutate_data_metadata(_mutate)

    async def list_data_assets(self, path: Optional[str] = None) -> Dict[str, Any]:
        """列出指定目录下的数据资产。"""
        target = self._resolve_data_path(path)
        workspace_path = self._to_workspace_str(target)
        metadata_map = await self._read_data_metadata()

        def _scan() -> Dict[str, Any]:
            if not target.exists():
                return {
                    "path": workspace_path,
                    "exists": False,
                    "entries": [],
                }

            try:
                entries = sorted(
                    list(target.iterdir()),
                    key=lambda p: (0 if p.is_dir() else 1, p.name.lower()),
                )
            except OSError:
                return {
                    "path": workspace_path,
                    "exists": False,
                    "entries": [],
                }

            results: List[Dict[str, Any]] = []
            for child in entries:
                # 跳过 metadata.json 文件，不在前端显示
                if child.name == _DATA_METADATA_FILENAME:
                    continue
                child_path = self._to_workspace_str(child)
                is_dir = child.is_dir()
                base: Dict[str, Any] = {
                    "name": child.name,
                    "path": child_path,
                    "kind": "directory" if is_dir else "file",
                    "size": None,
                    "updated_at": None,
                }
                try:
                    stat = child.stat()
                    if not is_dir:
                        base["size"] = stat.st_size
                    updated_at = datetime.fromtimestamp(stat.st_mtime, timezone.utc)
                    base["updated_at"] = updated_at.isoformat().replace("+00:00", "Z")
                except OSError:
                    pass

                if is_dir:
                    try:
                        base["children_count"] = sum(1 for _ in child.iterdir())
                    except OSError:
                        base["children_count"] = 0
                    try:
                        base["relative_path"] = child.relative_to(self._data_dir).as_posix()
                    except ValueError:
                        base["relative_path"] = child.name
                else:
                    metadata = metadata_map.get(child_path)
                    if metadata:
                        base["original_name"] = metadata.get("original_name")
                        base["stored_name"] = metadata.get("stored_name", child.name)
                        base["uploaded_at"] = metadata.get("uploaded_at")
                        base["md5"] = metadata.get("md5")
                        base["relative_path"] = metadata.get("relative_path")
                    else:
                        base["stored_name"] = child.name
                        try:
                            base["relative_path"] = child.relative_to(self._data_dir).as_posix()
                        except ValueError:
                            base["relative_path"] = child.name
                    suffix = child.suffix.lower()
                    base["preview_available"] = suffix in _DATA_FILE_EXTENSIONS or suffix in PLAIN_TEXT_EXTENSIONS
                results.append(base)

            return {
                "path": workspace_path,
                "exists": True,
                "entries": results,
            }

        return await asyncio.to_thread(_scan)

    async def get_data_asset_detail(
        self,
        path: str,
        *,
        max_lines: Optional[int] = None,
        chunk_offset: Optional[int] = None,
        sample_mode: Optional[str] = None,
    ) -> Dict[str, Any]:
        """获取单个数据资产详情（含预览）。"""
        target = self._resolve_data_path(path)
        workspace_path = self._to_workspace_str(target)
        metadata_map = await self._read_data_metadata()
        metadata = metadata_map.get(workspace_path)

        if not target.exists():
            return {
                "path": workspace_path,
                "exists": False,
                "kind": "missing",
            }

        if target.is_dir():
            listing = await self.list_data_assets(path)
            return {
                "path": workspace_path,
                "exists": True,
                "kind": "directory",
                "entries": listing.get("entries", []),
            }

        try:
            size = target.stat().st_size
        except OSError:
            size = None

        relative = self._normalize_data_relative_path(path)
        preview = await self.read_file_content(
            f"assets/data/{relative}",
            max_lines=max_lines,
            chunk_offset=chunk_offset,
            sample_mode=sample_mode,
        )
        detail = {
            "path": workspace_path,
            "exists": True,
            "kind": "file",
            "size": size,
            "metadata": metadata,
            "preview": preview,
        }
        return detail

    async def create_data_asset(
        self,
        filename: str,
        data: bytes,
        *,
        directory: Optional[str] = None,
    ) -> Dict[str, Any]:
        """在 assets/data 下创建文件，支持目录。"""
        if not filename:
            raise SpaceError("文件名不能为空")

        target_dir = self._resolve_data_path(directory)
        if target_dir.exists() and not target_dir.is_dir():
            raise SpaceError("目标路径不是有效目录")
        target_dir.mkdir(parents=True, exist_ok=True)

        safe_name = self._slugify(filename, default="data")
        target = target_dir / safe_name
        suffix = target.suffix
        if target.exists():
            stem = target.stem
            counter = 1
            while target.exists():
                candidate = f"{stem}_{counter}{suffix}" if suffix else f"{stem}_{counter}"
                target = target_dir / candidate
                counter += 1

        md5 = hashlib.md5()
        md5.update(data)
        size = len(data)
        async with aiofiles.open(target, "wb") as fp:
            await fp.write(data)

        workspace_path = self._to_workspace_str(target)
        relative_path = target.relative_to(self._data_dir).as_posix()
        record = {
            "original_name": filename,
            "stored_name": target.name,
            "path": workspace_path,
            "relative_path": relative_path,
            "directory": self._to_workspace_str(target_dir),
            "size": size,
            "md5": md5.hexdigest(),
            "uploaded_at": _utc_iso(),
        }
        await self._append_data_metadata(record)
        return record

    async def delete_data_asset(self, path: str) -> Dict[str, Any]:
        """删除数据资产，目录会递归删除并同步 metadata。"""
        target = self._resolve_data_path(path)
        workspace_path = self._to_workspace_str(target)

        if not target.exists():
            return {
                "deleted": False,
                "reason": "not_found",
                "path": workspace_path,
            }

        if target.is_dir():
            await asyncio.to_thread(self._remove_tree, target)

            def _remove(entries: Dict[str, Dict[str, Any]]) -> None:
                keys = [key for key in entries if key.startswith(f"{workspace_path}/") or key == workspace_path]
                for key in keys:
                    entries.pop(key, None)

            await self._mutate_data_metadata(_remove)
            return {"deleted": True, "path": workspace_path, "kind": "directory"}

        await asyncio.to_thread(target.unlink)

        def _remove_file(entries: Dict[str, Dict[str, Any]]) -> None:
            entries.pop(workspace_path, None)

        await self._mutate_data_metadata(_remove_file)
        return {"deleted": True, "path": workspace_path, "kind": "file"}

    async def read_data_asset_raw(self, path: str) -> bytes:
        """以二进制方式读取数据文件。"""
        relative = self._normalize_data_relative_path(path)
        if not relative:
            raise SpaceError("路径不能为空")
        self._resolve_data_path(path)
        return await self.read_file_raw(f"assets/data/{relative}")

    def _normalize_preview_params(
        self,
        max_lines: Optional[int],
        chunk_offset: Optional[int],
        sample_mode: Optional[str],
    ) -> tuple[int, int, str]:
        normalized_max = max_lines if max_lines is not None else _DATA_PREVIEW_DEFAULT_MAX_LINES
        if normalized_max <= 0:
            normalized_max = _DATA_PREVIEW_DEFAULT_MAX_LINES
        normalized_max = min(normalized_max, _DATA_PREVIEW_MAX_LINES_LIMIT)

        normalized_offset = chunk_offset if chunk_offset is not None else 0
        if normalized_offset < 0:
            normalized_offset = 0

        normalized_mode = (sample_mode or "head").lower()
        if normalized_mode not in {"head", "tail", "random"}:
            normalized_mode = "head"

        if normalized_mode == "random":
            normalized_offset = 0

        return normalized_max, normalized_offset, normalized_mode

    async def _preview_text_file(
        self,
        target: Path,
        *,
        max_lines: int,
        chunk_offset: int,
        sample_mode: str,
    ) -> Dict[str, Any]:
        encoding = "utf-8"

        def worker() -> Dict[str, Any]:
            total_lines = 0
            truncated = False
            start_line: Optional[int] = None

            if sample_mode == "random":
                reservoir: List[str] = []
                rng = random.Random()
                with open(target, "r", encoding=encoding, errors="ignore") as fp:
                    for raw in fp:
                        total_lines += 1
                        value = raw.rstrip("\n")
                        if len(reservoir) < max_lines:
                            reservoir.append(value)
                        else:
                            idx = rng.randrange(total_lines)
                            if idx < max_lines:
                                reservoir[idx] = value
                truncated = total_lines > max_lines
                return {
                    "lines": reservoir,
                    "total_lines": total_lines,
                    "start_line": None,
                    "truncated": truncated,
                }

            if sample_mode == "tail":
                window: deque[str] = deque(maxlen=max_lines + chunk_offset)
                with open(target, "r", encoding=encoding, errors="ignore") as fp:
                    for raw in fp:
                        total_lines += 1
                        window.append(raw.rstrip("\n"))
                if chunk_offset:
                    cutoff = max(len(window) - chunk_offset, 0)
                    selected = list(window)[:cutoff]
                else:
                    selected = list(window)

                if selected:
                    start_line = max(total_lines - len(window), 0)
                    if chunk_offset:
                        start_line = max(total_lines - chunk_offset - len(selected), 0)
                else:
                    start_line = total_lines

                truncated = total_lines > len(window)
                return {
                    "lines": selected,
                    "total_lines": total_lines,
                    "start_line": start_line,
                    "truncated": truncated,
                }

            lines: List[str] = []
            with open(target, "r", encoding=encoding, errors="ignore") as fp:
                for idx, raw in enumerate(fp):
                    total_lines = idx + 1
                    if idx < chunk_offset:
                        continue
                    if len(lines) < max_lines:
                        lines.append(raw.rstrip("\n"))
                    else:
                        truncated = True

            if lines:
                start_line = min(chunk_offset, max(total_lines - len(lines), 0))
            else:
                start_line = min(chunk_offset, total_lines)

            if total_lines - chunk_offset > len(lines):
                truncated = True

            return {
                "lines": lines,
                "total_lines": total_lines,
                "start_line": start_line,
                "truncated": truncated,
            }

        preview = await asyncio.to_thread(worker)
        content = "\n".join(preview["lines"])
        char_truncated = False
        if len(content) > DEFAULT_MAX_PREVIEW_CHARS:
            char_truncated = True
            content = f"{content[:DEFAULT_MAX_PREVIEW_CHARS]}\n...(内容已截断)"

        return {
            "content": content,
            "lines_read": len(preview["lines"]),
            "total_lines": preview["total_lines"],
            "start_line": preview["start_line"],
            "truncated": preview["truncated"] or char_truncated,
            "char_truncated": char_truncated,
            "encoding": encoding,
        }

    async def _preview_csv_file(
        self,
        target: Path,
        *,
        max_lines: int,
        chunk_offset: int,
        sample_mode: str,
    ) -> Dict[str, Any]:
        encoding = "utf-8"
        delimiter = "\t" if target.suffix.lower() == ".tsv" else ","

        def worker() -> Dict[str, Any]:
            header: Optional[List[str]] = None
            total_rows = 0
            truncated = False

            if sample_mode == "random":
                reservoir: List[List[str]] = []
                rng = random.Random()
                with open(target, "r", encoding=encoding, errors="ignore", newline="") as fp:
                    reader = csv.reader(fp, delimiter=delimiter)
                    for idx, row in enumerate(reader):
                        if idx == 0:
                            header = row
                            continue
                        total_rows += 1
                        if len(reservoir) < max_lines:
                            reservoir.append(row)
                        else:
                            pick = rng.randrange(total_rows)
                            if pick < max_lines:
                                reservoir[pick] = row
                truncated = total_rows > max_lines
                rows: List[List[str]] = []
                if header:
                    rows.append(header)
                rows.extend(reservoir)
                return {
                    "rows": rows,
                    "total_lines": total_rows + (1 if header else 0),
                    "start_line": None,
                    "truncated": truncated,
                    "columns": header,
                }

            if sample_mode == "tail":
                data_window: deque[List[str]] = deque(maxlen=max_lines + chunk_offset)
                with open(target, "r", encoding=encoding, errors="ignore", newline="") as fp:
                    reader = csv.reader(fp, delimiter=delimiter)
                    for idx, row in enumerate(reader):
                        if idx == 0:
                            header = row
                            continue
                        total_rows += 1
                        data_window.append(row)

                if chunk_offset:
                    cutoff = max(len(data_window) - chunk_offset, 0)
                    selected_data = list(data_window)[:cutoff]
                else:
                    selected_data = list(data_window)

                if selected_data:
                    start_line_data = max(total_rows - len(data_window), 0)
                    if chunk_offset:
                        start_line_data = max(total_rows - chunk_offset - len(selected_data), 0)
                else:
                    start_line_data = total_rows

                truncated = total_rows > len(data_window)
                rows = []
                if header:
                    rows.append(header)
                rows.extend(selected_data)
                start_line = start_line_data + (1 if header else 0)
                return {
                    "rows": rows,
                    "total_lines": total_rows + (1 if header else 0),
                    "start_line": start_line,
                    "truncated": truncated,
                    "columns": header,
                }

            data_rows: List[List[str]] = []
            with open(target, "r", encoding=encoding, errors="ignore", newline="") as fp:
                reader = csv.reader(fp, delimiter=delimiter)
                for idx, row in enumerate(reader):
                    if idx == 0:
                        header = row
                        continue
                    data_index = idx - 1
                    total_rows = data_index + 1
                    if data_index < chunk_offset:
                        continue
                    if len(data_rows) < max_lines:
                        data_rows.append(row)
                    else:
                        truncated = True

            if total_rows - chunk_offset > len(data_rows):
                truncated = True

            rows = []
            if header:
                rows.append(header)
            rows.extend(data_rows)

            start_line_data = min(chunk_offset, total_rows)
            start_line = start_line_data + (1 if header else 0)

            return {
                "rows": rows,
                "total_lines": total_rows + (1 if header else 0),
                "start_line": start_line,
                "truncated": truncated,
                "columns": header,
            }

        preview = await asyncio.to_thread(worker)

        rows = preview["rows"]
        if rows and preview.get("columns") is None:
            inferred_header = [f"列{i+1}" for i in range(len(rows[0]))]
            rows = [inferred_header] + rows
            preview["columns"] = inferred_header

        content = self._rows_to_markdown(rows)
        char_truncated = False
        if len(content) > DEFAULT_MAX_PREVIEW_CHARS:
            char_truncated = True
            content = f"{content[:DEFAULT_MAX_PREVIEW_CHARS]}\n...(内容已截断)"

        return {
            "content": content,
            "lines_read": len(rows),
            "total_lines": preview["total_lines"],
            "start_line": preview["start_line"],
            "truncated": preview["truncated"] or char_truncated,
            "char_truncated": char_truncated,
            "encoding": encoding,
            "columns": preview.get("columns"),
        }

    def _rows_to_markdown(self, rows: List[List[Any]]) -> str:
        if not rows:
            return ""

        header = rows[0]
        body = rows[1:]
        header_cells = [self._format_table_cell(cell) for cell in header]
        lines = ["| " + " | ".join(header_cells) + " |"]
        lines.append("| " + " | ".join("---" for _ in header_cells) + " |")

        for row in body:
            padded = list(row) + [""] * (len(header_cells) - len(row))
            trimmed = padded[: len(header_cells)]
            lines.append("| " + " | ".join(self._format_table_cell(cell) for cell in trimmed) + " |")

        return "\n".join(lines)

    @staticmethod
    def _format_table_cell(value: Any) -> str:
        text = str(value).strip()
        text = text.replace("|", "\\|").replace("\n", " ")
        return text

    @staticmethod
    def _truncate_output_middle(text: str, limit: int = _SCRIPT_OUTPUT_MAX_CHARS) -> tuple[str, bool]:
        if limit <= 0:
            limit = _SCRIPT_OUTPUT_MAX_CHARS
        if len(text) <= limit:
            return text, False
        marker = "\n...(内容已截断)...\n"
        available = max(limit - len(marker), 0)
        head = available // 2
        tail = available - head
        prefix = text[:head] if head > 0 else ""
        suffix = text[-tail:] if tail > 0 else ""
        truncated = f"{prefix}{marker}{suffix}".strip()
        return truncated, True



    # ------------------------------------------------------------------
    # 实验生命周期
    # ------------------------------------------------------------------
    async def setup_experiment(
        self,
        description: str,
        config_template: Dict[str, Any],
        custom_script_files: Iterable[str] | None = None,
    ) -> str:
        experiment_id = _utc_now().strftime("exp_%Y%m%d_%H%M%S_%f")
        root = self._workspace_root / "experiments" / experiment_id
        results_dir = root / "results"
        root.mkdir(parents=True, exist_ok=True)
        results_dir.mkdir(parents=True, exist_ok=True)

        async with aiofiles.open(root / "config.yaml", "w", encoding="utf-8") as fp:
            await fp.write(
                yaml.safe_dump(
                    config_template,
                    allow_unicode=True,
                    sort_keys=False,
                )
            )

        scripts = custom_script_files or []
        if isinstance(scripts, str):
            scripts = [scripts]

        metadata = {
            "experiment_id": experiment_id,
            "description": description,
            "custom_scripts": list(scripts),
            "created_at": _utc_iso(),
        }
        async with aiofiles.open(root / "metadata.json", "w", encoding="utf-8") as fp:
            await fp.write(json.dumps(metadata, ensure_ascii=False, indent=2))

        run_script = self._render_run_script(scripts)
        async with aiofiles.open(root / "run.py", "w", encoding="utf-8") as fp:
            await fp.write(run_script)

        return experiment_id

    def _render_run_script(self, custom_scripts: Iterable[str]) -> str:
        scripts_literal = json.dumps(list(custom_scripts), ensure_ascii=False)
        # FIX: Changed f-string to .format() to avoid parsing issues.
        template = textwrap.dedent(
            """
            #!/usr/bin/env python3
            \"\"\"自动生成的实验运行脚本.\"\"\"

            import argparse
            import asyncio
            import importlib.util
            import inspect
            import json
            import sys
            from datetime import datetime, timezone
            from pathlib import Path

            import yaml

            WORKSPACE_ROOT = Path("/workspace")
            EXPERIMENT_ROOT = Path(__file__).resolve().parent
            RESULTS_DIR = EXPERIMENT_ROOT / "results"
            CUSTOM_SCRIPTS = {scripts_literal}

            def _utc_iso() -> str:
                return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

            if str(WORKSPACE_ROOT) not in sys.path:
                sys.path.insert(0, str(WORKSPACE_ROOT))
            simengine_src = WORKSPACE_ROOT / "libs" / "simengine" / "src"
            if simengine_src.exists():
                sys.path.insert(0, str(simengine_src))

            from simengine import SimEngine

            def _load_config():
                with open(EXPERIMENT_ROOT / "config.yaml", "r", encoding="utf-8") as fh:
                    return yaml.safe_load(fh)

            def _register_custom(engine):
                for script_name in CUSTOM_SCRIPTS:
                    # 从 data 目录读取脚本
                    script_path = WORKSPACE_ROOT / "assets" / "data" / script_name
                    if not script_path.exists():
                        continue
                    spec = importlib.util.spec_from_file_location(script_path.stem, script_path)
                    if spec is None or spec.loader is None:
                        continue
                    module = importlib.util.module_from_spec(spec)
                    module_name = spec.name
                    previous = sys.modules.get(module_name)
                    sys.modules[module_name] = module
                    try:
                        spec.loader.exec_module(module)

                        if hasattr(module, "register") and callable(module.register):
                            module.register(engine)
                            continue

                        for name, obj in inspect.getmembers(module, inspect.isfunction):
                            if name.startswith("_"):
                                continue
                            entry = {{
                                "function": obj,
                                "description": inspect.getdoc(obj) or "",
                                "signature": inspect.signature(obj),
                            }}
                            if name.endswith("_rule") and hasattr(engine.register, "rules"):
                                engine.register.rules[name] = entry
                            elif hasattr(engine.register, "behaviors"):
                                engine.register.behaviors[name] = entry
                    finally:
                        if previous is None:
                            sys.modules.pop(module_name, None)
                        else:
                            sys.modules[module_name] = previous

            async def _run(steps: int):
                config = _load_config()
                RESULTS_DIR.mkdir(parents=True, exist_ok=True)
                status_path = RESULTS_DIR / "status.json"
                progress_path = RESULTS_DIR / "progress.json"

                status = {{
                    "status": "running",
                    "steps": steps,
                    "started_at": _utc_iso(),
                }}
                status_path.write_text(json.dumps(status, indent=2))

                engine = SimEngine(save_dir=str(RESULTS_DIR), base_config=config)
                _register_custom(engine)

                try:
                    await engine.run(steps=steps)
                    status.update(
                        {{
                            "status": "completed",
                            "completed_at": _utc_iso(),
                        }}
                    )
                    progress_path.write_text(
                        json.dumps({{"completed": True, "steps": steps}}, indent=2)
                    )
                except Exception as exc:
                    status.update(
                        {{
                            "status": "failed",
                            "error": str(exc),
                            "completed_at": _utc_iso(),
                        }}
                    )
                    raise
                finally:
                    status_path.write_text(json.dumps(status, indent=2))

            def main() -> None:
                parser = argparse.ArgumentParser()
                parser.add_argument("--steps", type=int, default=10)
                args = parser.parse_args()
                asyncio.run(_run(args.steps))

            if __name__ == "__main__":
                main()
            """
        )
        return template.format(scripts_literal=scripts_literal)

    async def run_experiment(
        self,
        experiment_id: str,
        steps: int = 10,
        *,
        env_overrides: Mapping[str, str] | None = None,
    ) -> Dict[str, Any]:
        experiment_path = self._workspace_root / "experiments" / experiment_id
        if not experiment_path.exists():
            raise SpaceError(f"实验不存在: {experiment_id}")
        results_dir = experiment_path / "results"
        results_dir.mkdir(parents=True, exist_ok=True)

        # 临时兜底：确保 Chroma 依赖就位，避免实验启动时因缺包直接失败。
        # install_exit_code, install_output = await self._execution.execute_in_sandbox(
        #     self.project_id,
        #     "pip install -U chromadb",
        #     working_dir="/workspace",
        #     mounts=self.default_mounts,
        # )
        # if install_exit_code != 0:
        #     raise SpaceError(
        #         f"安装 Milvus Lite 依赖失败: {install_output or install_exit_code}"
        #     )

        runtime_env = {
            key: str(value) for key, value in (env_overrides or {}).items()
        }

        command = (
            f"nohup python run.py --steps {steps} >> results/log.txt 2>&1 & echo $!"
        )
        exit_code, output = await self._execution.execute_in_sandbox(
            self.project_id,
            command,
            working_dir=self._to_workspace_str(experiment_path),
            mounts=self.default_mounts,
            env=runtime_env or None,
        )
        if exit_code != 0:
            raise SpaceError(output or "启动实验失败")

        pid = None
        for line in output.splitlines()[::-1]:
            candidate = line.strip()
            if candidate.isdigit():
                pid = int(candidate)
                break
        if pid is None:
            raise SpaceError(f"未能获取 PID: {output}")

        metadata_path = experiment_path / "metadata.json"
        experiment_name = experiment_id
        if metadata_path.exists():
            try:
                async with aiofiles.open(metadata_path, "r", encoding="utf-8") as fp:
                    metadata = json.loads(await fp.read())
                if isinstance(metadata, dict):
                    candidate = metadata.get("experiment_name")
                    if isinstance(candidate, str) and candidate.strip():
                        experiment_name = candidate.strip()
            except Exception:  # pragma: no cover - 元数据缺失时退回默认值
                experiment_name = experiment_id

        task_info = {
            "experiment_id": experiment_id,
            "task_id": f"{experiment_id}:{pid}",
            "pid": pid,
            "steps": steps,
            "started_at": _utc_iso(),
            "experiment_name": experiment_name,
        }

        async with aiofiles.open(results_dir / "task.json", "w", encoding="utf-8") as fp:
            await fp.write(json.dumps(task_info, indent=2))

        return task_info

    async def get_experiment_status(self, experiment_id: str) -> Dict[str, Any]:
        experiment_path = self._workspace_root / "experiments" / experiment_id
        results_dir = experiment_path / "results"
        payload = {
            "experiment_id": experiment_id,
            "exists": experiment_path.exists(),
            "metadata": None,
            "results": {},
        }
        if not experiment_path.exists():
            return payload

        async def _read_json(path: Path) -> Optional[Any]:
            if not path.exists():
                return None
            async with aiofiles.open(path, "r", encoding="utf-8") as fp:
                return json.loads(await fp.read())

        metadata = await _read_json(experiment_path / "metadata.json")
        if metadata is not None:
            payload["metadata"] = metadata

        results: Dict[str, Any] = {}
        status_data = await _read_json(results_dir / "status.json")
        if status_data is not None:
            results["status"] = status_data
        progress_data = await _read_json(results_dir / "progress.json")
        if progress_data is not None:
            results["progress"] = progress_data
        task_data = await _read_json(results_dir / "task.json")
        if task_data is not None:
            results["task"] = task_data

        log_path = results_dir / "log.txt"
        if log_path.exists():
            def _tail() -> List[str]:
                try:
                    with log_path.open("r", encoding="utf-8", errors="ignore") as fp:
                        lines = fp.readlines()
                    return lines[-_LOG_TAIL_LINES :]
                except Exception:
                    return []
            results["log_tail"] = [line.rstrip("\n") for line in await asyncio.to_thread(_tail)]

        def _list_artifacts() -> List[Dict[str, Any]]:
            artifacts: List[Dict[str, Any]] = []
            if not results_dir.exists():
                return artifacts
            for child in sorted(results_dir.iterdir(), key=lambda p: p.name.lower()):
                if child.name in {"status.json", "progress.json", "task.json", "log.txt"}:
                    continue
                artifacts.append(
                    {
                        "name": child.name,
                        "is_dir": child.is_dir(),
                        "path": self._to_workspace_str(child),
                    }
                )
            return artifacts

        results["artifacts"] = await asyncio.to_thread(_list_artifacts)
        payload["results"] = results
        return payload

    async def list_experiments(self) -> List[Dict[str, Any]]:
        experiments_dir = self._workspace_root / "experiments"

        def _collect() -> List[Dict[str, Any]]:
            if not experiments_dir.exists():
                return []
            items: List[Dict[str, Any]] = []
            for child in sorted(experiments_dir.iterdir(), key=lambda p: p.name.lower()):
                if not child.is_dir():
                    continue
                metadata_path = child / "metadata.json"
                metadata = None
                if metadata_path.exists():
                    try:
                        metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
                    except Exception:
                        metadata = None
                items.append(
                    {
                        "experiment_id": child.name,
                        "path": self._to_workspace_str(child),
                        "metadata": metadata,
                    }
                )
            return items

        return await asyncio.to_thread(_collect)

    async def terminate_experiment(self, experiment_id: str) -> Dict[str, Any]:
        status = await self.get_experiment_status(experiment_id)
        task = status.get("results", {}).get("task") if status.get("results") else None
        if not task:
            return {"terminated": False, "reason": "未找到运行中的任务"}
        pid = task.get("pid")
        if not pid:
            return {"terminated": False, "reason": "任务信息缺少 PID"}
        exit_code, output = await self._execution.terminate_process(self.project_id, int(pid))
        return {
            "terminated": exit_code == 0,
            "exit_code": exit_code,
            "output": output,
        }

    async def delete_experiment(self, experiment_id: str) -> None:
        await self.terminate_experiment(experiment_id)

        experiment_path = self._workspace_root / "experiments" / experiment_id
        if experiment_path.exists():
            await asyncio.to_thread(self._remove_tree, experiment_path)

    async def delete_path(self, path: str) -> None:
        target = self._resolve_path(path)
        if not target.exists():
            return
        await asyncio.to_thread(self._remove_tree, target)

    def _remove_tree(self, path: Path) -> None:
        if path.is_dir():
            for child in path.iterdir():
                self._remove_tree(child)
            path.rmdir()
        else:
            path.unlink(missing_ok=True)

    async def shutdown(self) -> None:
        """释放所有空间并销毁对应沙箱。"""

        async with self._lock:
            project_entries = list(self._spaces.items())
            self._spaces.clear()

        if not project_entries:
            logger.info("SpaceManager 无活动空间，跳过关闭")
            return

        logger.info(
            "SpaceManager 开始关闭，项目列表: %s",
            [project_id for project_id, _ in project_entries],
        )

        for project_id, _space in project_entries:
            try:
                await self._execution.destroy(project_id, clean_volume=False)
            except Exception as exc:  # pragma: no cover - 防御
                logger.exception("销毁项目 %s 的沙箱失败: %s", project_id, exc)

        logger.info("SpaceManager 已完成关闭流程")


class SpaceManager:
    """管理多个项目空间的注册中心。"""

    def __init__(
        self,
        execution_service: ExecutionService,
        *,
        base_dir: Path | str,
        project_root_path: Optional[Path | str] = None,
        experiment_coordinator: ExperimentCoordinator | None = None,
    ) -> None:
        self._execution = execution_service
        self._base_dir = Path(base_dir)
        self._project_root_path = Path(project_root_path) if project_root_path else Path.cwd()
        self._base_dir.mkdir(parents=True, exist_ok=True)
        self._spaces: Dict[str, Space] = {}
        self._lock = asyncio.Lock()
        self._experiment_coordinator = experiment_coordinator
        self._experiment_env_overrides: Dict[str, Dict[str, str]] = {}
        self._env_overrides_lock = asyncio.Lock()
        print(
            "[SpaceManager] 初始化完成: "
            f"base_dir={self._base_dir}, project_root_path={self._project_root_path}",
            flush=True,
        )

    async def get_space(self, project_id: str) -> Space:
        if project_id in self._spaces:
            return self._spaces[project_id]
        async with self._lock:
            if project_id not in self._spaces:
                space = Space(
                    project_id,
                    self._base_dir,
                    self._execution,
                    self._project_root_path,
                )
                await self._execution.ensure_sandbox(
                    project_id, mounts=space.default_mounts
                )
                self._spaces[project_id] = space
                print(
                    f"[SpaceManager] Space 已创建并沙箱就绪: {project_id}",
                    flush=True,
                )
            return self._spaces[project_id]

    async def remove_space(self, project_id: str, *, delete_files: bool = False) -> None:
        async with self._lock:
            space = self._spaces.pop(project_id, None)
        if delete_files:
            project_root = self._base_dir / project_id
            if project_root.exists():
                await asyncio.to_thread(self._remove_tree, project_root)
        if space:
            await self._execution.destroy(project_id, clean_volume=False)

    async def _run_python_json(self, project_id: str, code: str) -> Dict[str, Any]:
        # Automatically inject 'import json' to be safe
        safe_code = f'import json\n{code}'
        exit_code, output = await self._execution.run_python(project_id, safe_code)
        if exit_code != 0:
            raise SpaceManagerError(output or 'Python execution failed')
        output = output.strip()
        if not output:
            return {}
        try:
            return json.loads(output)
        except json.JSONDecodeError as exc:
            raise SpaceManagerError(f'Python output is not valid JSON: {output}') from exc

    def _remove_tree(self, path: Path) -> None:
        if path.is_dir():
            for child in path.iterdir():
                self._remove_tree(child)
            path.rmdir()
        else:
            path.unlink(missing_ok=True)

    async def prepare_experiment(
        self,
        project_id: str,
        *,
        specification: ExperimentSpecification,
        user_id: str,
    ) -> ExperimentPreparationResult:
        if self._experiment_coordinator is None:
            raise SpaceManagerError("ExperimentCoordinator 未初始化，无法静态化实验")

        space = await self.get_space(project_id)
        result = await self._experiment_coordinator.prepare_experiment(
            project_id=project_id,
            workspace_root=space.workspace_root,
            specification=specification,
            user_id=user_id,
        )
        if result.env_overrides:
            async with self._env_overrides_lock:
                self._experiment_env_overrides[result.experiment_id] = dict(result.env_overrides)
            result.env_overrides = {}
        return result

    async def run_experiment(
        self,
        project_id: str,
        experiment_id: str,
        *,
        steps: int = 10,
    ) -> Dict[str, Any]:
        async with self._env_overrides_lock:
            env_overrides = dict(self._experiment_env_overrides.get(experiment_id, {}))

        space = await self.get_space(project_id)
        return await space.run_experiment(
            experiment_id,
            steps=steps,
            env_overrides=env_overrides or None,
        )

    def set_experiment_coordinator(self, coordinator: ExperimentCoordinator) -> None:
        """供组合根在初始化后注入 ExperimentCoordinator。"""

        self._experiment_coordinator = coordinator
