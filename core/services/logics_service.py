"""LogicsService：负责 Logic 模块的物理文件与元数据管理。"""

from __future__ import annotations

import asyncio
import ast
import json
import hashlib
import subprocess
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, Iterable, List, Optional, Tuple, TypeVar, Set

from core.utils import async_fs

LOGIC_DECORATOR_KINDS = {"rule", "behavior", "action", "fov", "selector"}
INJECTION_TYPE_HINTS = {
    "EnvironmentAPI",
    "AgentSetAPI",
    "AgentSetManager",
    "SpaceAPI",
    "ExecutionContext",
}
INJECTION_NAME_HINTS = {"env", "environment", "environment_api", "agent_set"}


T = TypeVar("T")


class LogicModuleValidationError(ValueError):
    """Logic 模块源码未通过语法或语义校验时抛出的异常。"""


@dataclass(frozen=True)
class _ModulePaths:
    module_name: str
    code_path: Path
    meta_path: Path


@dataclass
class _ModuleCacheEntry:
    payload: Optional[Dict[str, Any]]
    code: Optional[str]
    code_mtime: Optional[float]
    meta_mtime: Optional[float]
    source_hash: Optional[str]


class LogicsService:
    """管理工作空间中的 Logic 代码文件与元数据。"""

    def __init__(self, workspace_path: Path) -> None:
        self._workspace_path = workspace_path
        self._logics_dir = self._workspace_path / "assets" / "logics"
        self._logics_dir.mkdir(parents=True, exist_ok=True)
        self._cache: Dict[str, _ModuleCacheEntry] = {}
        # 记录每个 Logic 函数的短 ID -> 模块名，用于快速检测冲突
        self._function_id_registry: Dict[str, str] = {}

    def _run_sync(self, coro_factory: Callable[[], Awaitable[T]]) -> T:
        """在同步上下文中运行异步实现，禁止在事件循环内调用。"""
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return asyncio.run(coro_factory())
        raise RuntimeError("LogicsService 同步方法不允许在事件循环中调用，请使用对应的 async 方法。")

    # ------------------------------------------------------------------
    # 公共 API
    # ------------------------------------------------------------------
    def list_modules(self) -> List[Dict[str, Any]]:
        """返回模块级摘要信息列表（同步包装）。"""
        return self._run_sync(self.list_modules_async)

    async def list_modules_async(self) -> List[Dict[str, Any]]:
        """返回模块级摘要信息列表。"""
        module_names = self._list_module_names()
        if not module_names:
            return []
        summaries = await asyncio.gather(
            *(self._build_module_summary(name) for name in module_names)
        )
        return [summary for summary in summaries if summary is not None]

    def list_all_functions_meta(self) -> List[Dict[str, Any]]:
        """返回所有 Logic 函数的元数据列表（同步包装）。"""
        return self._run_sync(self.list_all_functions_meta_async)

    async def list_all_functions_meta_async(self) -> List[Dict[str, Any]]:
        """返回所有 Logic 函数的元数据列表，用于批量构建上下文。"""
        module_names = self._list_module_names()
        if not module_names:
            return []
        results = await asyncio.gather(
            *(self._load_functions_meta(name) for name in module_names)
        )
        functions: List[Dict[str, Any]] = []
        for items in results:
            functions.extend(items)
        return functions

    def get_module(self, module_name: str) -> Dict[str, Any]:
        """返回单个 Logic 模块的完整信息（同步包装）。"""
        return self._run_sync(lambda: self.get_module_async(module_name))

    async def get_module_async(self, module_name: str) -> Dict[str, Any]:
        """返回单个 Logic 模块的完整信息（代码 + 元数据）。"""
        module_name = self._normalize_module_name(module_name)
        paths = self._resolve_paths(module_name)
        payload, code, cache_entry = await self._ensure_metadata_async(paths)

        if code is None and payload is None:
            raise FileNotFoundError(f"Logic module '{module_name}' 不存在")

        if payload is None:
            raise FileNotFoundError(f"Logic module '{module_name}' 没有可用的元数据")

        payload = dict(payload)
        payload["module_name"] = module_name
        source_hash = cache_entry.source_hash if cache_entry else payload.get("source_hash")
        if code is None and cache_entry and cache_entry.code is not None:
            code = cache_entry.code
        current_hash = self._compute_hash(code or "")
        payload["has_divergence"] = bool(
            (source_hash and source_hash != current_hash) or payload.get("has_divergence")
        )

        return {
            "module_name": module_name,
            "code": code or "",
            "metadata": payload.get("metadata", {}),
            "functions": payload.get("functions", []),
            "dependencies": payload.get("dependencies", {}),
            "generated_at": payload.get("generated_at"),
            "meta_mtime": payload.get("meta_mtime"),
            "source_mtime": payload.get("source_mtime"),
            "meta_source": payload.get("meta_source", "unknown"),
            "has_divergence": payload["has_divergence"],
        }

    def load_module_payload(self, identifier: str) -> Tuple[str, Dict[str, Any]]:
        """同步包装：按标识解析并返回模块 payload。"""
        return self._run_sync(lambda: self.load_module_payload_async(identifier))

    async def load_module_payload_async(self, identifier: str) -> Tuple[str, Dict[str, Any]]:
        """按模块名或展示名加载模块。

        返回 `(module_name, payload)`，其中 `module_name` 为规范化后的模块名。
        """
        normalized = (identifier or "").strip()
        if not normalized:
            raise ValueError("Logic 模块标识不能为空")

        try:
            payload = await self.get_module_async(normalized)
            canonical = payload.get("module_name") or normalized
            return str(canonical), payload
        except (FileNotFoundError, ValueError):
            summaries = await self.list_modules_async()
            candidates: Dict[str, str] = {}
            for entry in summaries:
                module_name = entry.get("module_name")
                display_name = entry.get("display_name")
                if isinstance(module_name, str) and module_name.strip():
                    candidates[module_name] = module_name
                    if isinstance(display_name, str) and display_name.strip():
                        candidates[display_name.strip()] = module_name
            canonical = candidates.get(normalized)
            if not canonical:
                raise FileNotFoundError(f"Logic 模块 '{identifier}' 不存在")
            payload = await self.get_module_async(canonical)
            return canonical, payload

    def create_module(
        self,
        module_name: str,
        code: str,
        *,
        display_name: Optional[str] = None,
        description: Optional[str] = None,
        tags: Optional[Iterable[str]] = None,
        author: Optional[str] = None,
        version: Optional[str] = None,
        dependencies: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """创建新的 Logic 模块（同步包装）。"""
        return self._run_sync(
            lambda: self.create_module_async(
                module_name,
                code,
                display_name=display_name,
                description=description,
                tags=tags,
                author=author,
                version=version,
                dependencies=dependencies,
            )
        )

    async def create_module_async(
        self,
        module_name: str,
        code: str,
        *,
        display_name: Optional[str] = None,
        description: Optional[str] = None,
        tags: Optional[Iterable[str]] = None,
        author: Optional[str] = None,
        version: Optional[str] = None,
        dependencies: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """创建新的 Logic 模块。"""
        requested_name = self._normalize_module_name(module_name)
        final_name, renamed_from = self._allocate_unique_module_name(requested_name)
        paths = self._resolve_paths(final_name)

        await async_fs.write_text(paths.code_path, code, encoding="utf-8")
        try:
            code_mtime = paths.code_path.stat().st_mtime
            payload = await self._build_payload_from_code_async(
                final_name,
                code,
                meta_source="code",
                code_mtime=code_mtime,
            )
        except LogicModuleValidationError as exc:
            if paths.code_path.exists():
                paths.code_path.unlink()
            raise exc

        payload["metadata"] = self._merge_metadata_fields(
            payload.get("metadata", {}),
            {
                "display_name": display_name,
                "description": description,
                "tags": tags,
                "author": author,
                "version": version,
            },
            prefer_new=True,
        )
        payload["dependencies"] = json.loads(json.dumps(dependencies or {}))
        await self._write_metadata_async(paths.meta_path, payload)
        await self._update_cache(
            final_name,
            payload=payload,
            code=code,
            code_mtime=code_mtime,
            meta_mtime=paths.meta_path.stat().st_mtime if paths.meta_path.exists() else None,
        )
        result = await self.get_module_async(final_name)
        if renamed_from:
            result["renamed_from"] = renamed_from
        return result

    def update_module(self, module_name: str, diff_text: str) -> Dict[str, Any]:
        """通过统一差异（unified diff）更新 Logic 模块代码（同步包装）。"""
        return self._run_sync(lambda: self.update_module_async(module_name, diff_text))

    async def update_module_async(self, module_name: str, diff_text: str) -> Dict[str, Any]:
        """通过统一差异（unified diff）更新 Logic 模块代码。"""
        module_name = self._normalize_module_name(module_name)
        paths = self._resolve_paths(module_name)
        if not paths.code_path.exists():
            raise FileNotFoundError(f"Logic module '{module_name}' 不存在")

        original_code = paths.code_path.read_text(encoding="utf-8")
        await asyncio.to_thread(self._apply_patch, module_name, diff_text)
        code = paths.code_path.read_text(encoding="utf-8")
        code_mtime = paths.code_path.stat().st_mtime
        try:
            payload = await self._build_payload_from_code_async(
                module_name,
                code,
                meta_source="code",
                code_mtime=code_mtime,
            )
        except LogicModuleValidationError as exc:
            paths.code_path.write_text(original_code, encoding="utf-8")
            raise exc

        existing_payload = await self._load_metadata_async(module_name) or {}
        payload["metadata"] = self._merge_metadata_fields(
            payload.get("metadata", {}),
            existing_payload.get("metadata"),
        )
        payload["dependencies"] = json.loads(json.dumps(existing_payload.get("dependencies") or {}))
        await self._write_metadata_async(paths.meta_path, payload)
        await self._update_cache(
            module_name,
            payload=payload,
            code=code,
            code_mtime=code_mtime,
            meta_mtime=paths.meta_path.stat().st_mtime if paths.meta_path.exists() else None,
        )
        return await self.get_module_async(module_name)

    def update_module_metadata(
        self,
        module_name: str,
        *,
        display_name: Optional[str] = None,
        description: Optional[str] = None,
        tags: Optional[Iterable[str]] = None,
        author: Optional[str] = None,
        version: Optional[str] = None,
    ) -> Dict[str, Any]:
        """更新模块级元数据（同步包装）。"""
        return self._run_sync(
            lambda: self.update_module_metadata_async(
                module_name,
                display_name=display_name,
                description=description,
                tags=tags,
                author=author,
                version=version,
            )
        )

    async def update_module_metadata_async(
        self,
        module_name: str,
        *,
        display_name: Optional[str] = None,
        description: Optional[str] = None,
        tags: Optional[Iterable[str]] = None,
        author: Optional[str] = None,
        version: Optional[str] = None,
    ) -> Dict[str, Any]:
        """更新模块级元数据（只写 JSON，不改代码）。"""
        module_name = self._normalize_module_name(module_name)
        paths = self._resolve_paths(module_name)
        payload = await self._load_metadata_async(module_name) or {
            "module_name": module_name,
            "metadata": {},
            "functions": [],
        }

        meta = dict(payload.get("metadata", {}))
        if display_name is not None:
            meta["display_name"] = display_name
        if description is not None:
            meta["description"] = description
        if tags is not None:
            meta["tags"] = [str(tag).strip() for tag in tags if str(tag).strip()]
        if author is not None:
            meta["author"] = author
        if version is not None:
            meta["version"] = version

        now_iso = self._utc_iso()
        payload.update(
            metadata=meta,
            meta_source="json",
            meta_mtime=now_iso,
            generated_at=now_iso,
        )
        if paths.code_path.exists():
            code_hash = await self._compute_file_hash_async(paths.code_path)
            payload.setdefault("source_hash", code_hash)
            payload.setdefault("source_mtime", now_iso)
        await self._write_metadata_async(paths.meta_path, payload)
        await self._update_cache(
            module_name,
            payload=payload,
            code=None,
            code_mtime=paths.code_path.stat().st_mtime if paths.code_path.exists() else None,
            meta_mtime=paths.meta_path.stat().st_mtime if paths.meta_path.exists() else None,
        )
        return await self.get_module_async(module_name)

    def delete_module(self, module_name: str) -> None:
        self._run_sync(lambda: self.delete_module_async(module_name))

    async def delete_module_async(self, module_name: str) -> None:
        module_name = self._normalize_module_name(module_name)
        paths = self._resolve_paths(module_name)
        if paths.code_path.exists():
            paths.code_path.unlink()
        if paths.meta_path.exists():
            paths.meta_path.unlink()
        self._cache.pop(module_name, None)

    # ------------------------------------------------------------------
    # 内部实现
    # ------------------------------------------------------------------
    def _list_module_names(self) -> List[str]:
        """返回当前工作区内可识别的模块名称列表。"""
        module_names = {
            path.stem
            for path in self._logics_dir.glob("*.py")
        } | {
            path.stem
            for path in self._logics_dir.glob("*.json")
        }
        return sorted(module_names)

    def _resolve_paths(self, module_name: str) -> _ModulePaths:
        return _ModulePaths(
            module_name=module_name,
            code_path=self._logics_dir / f"{module_name}.py",
            meta_path=self._logics_dir / f"{module_name}.json",
        )

    def _allocate_unique_module_name(self, base_name: str) -> Tuple[str, Optional[str]]:
        candidate = base_name
        suffix = 1
        while True:
            paths = self._resolve_paths(candidate)
            if not paths.code_path.exists() and not paths.meta_path.exists():
                renamed_from = base_name if candidate != base_name else None
                return candidate, renamed_from
            candidate = f"{base_name}_{suffix}"
            suffix += 1

    async def _build_module_summary(self, module_name: str) -> Optional[Dict[str, Any]]:
        paths = self._resolve_paths(module_name)
        payload, _, cache_entry = await self._ensure_metadata_async(paths)
        if payload is None:
            return None

        logic_kinds = sorted(
            kind
            for kind in {fn.get("logic_kind") for fn in payload.get("functions", []) if isinstance(fn, dict)}
            if kind
        )
        metadata = payload.get("metadata", {})
        return {
            "module_name": module_name,
            "display_name": metadata.get("display_name", module_name),
            "description": metadata.get("description", ""),
            "tags": metadata.get("tags", []),
            "logic_kinds": logic_kinds,
            "dependencies": payload.get("dependencies", {}),
            "functions_count": len(payload.get("functions", [])),
            "updated_at": payload.get("meta_mtime") or payload.get("generated_at"),
            "has_divergence": bool(payload.get("has_divergence")),
        }

    async def _load_functions_meta(self, module_name: str) -> List[Dict[str, Any]]:
        paths = self._resolve_paths(module_name)
        payload, _, _ = await self._ensure_metadata_async(paths)
        if payload is None:
            return []
        result: List[Dict[str, Any]] = []
        for fn in payload.get("functions", []):
            if not isinstance(fn, dict):
                continue
            enriched = dict(fn)
            enriched["module_name"] = module_name
            # 兼容历史数据，如果缺失 canonical_id 则就地补齐
            if "canonical_id" not in enriched or not enriched["canonical_id"]:
                enriched["canonical_id"] = f"{module_name}.{enriched.get('func_name', '')}".rstrip(".")
            result.append(enriched)
        return result

    async def _load_metadata_async(self, module_name: str) -> Optional[Dict[str, Any]]:
        paths = self._resolve_paths(module_name)
        if not paths.meta_path.exists():
            return None
        try:
            payload = await async_fs.read_json(paths.meta_path)
            return payload or None
        except json.JSONDecodeError:
            return None

    async def _ensure_metadata_async(
        self, paths: _ModulePaths
    ) -> Tuple[Optional[Dict[str, Any]], Optional[str], Optional[_ModuleCacheEntry]]:
        module_name = paths.module_name
        cache_entry = self._cache.get(module_name)

        code_exists = paths.code_path.exists()
        meta_exists = paths.meta_path.exists()
        if not code_exists and not meta_exists:
            self._cache.pop(module_name, None)
            return None, None, None

        code_mtime = paths.code_path.stat().st_mtime if code_exists else None
        meta_mtime = paths.meta_path.stat().st_mtime if meta_exists else None

        if (
            cache_entry
            and cache_entry.code_mtime == code_mtime
            and cache_entry.meta_mtime == meta_mtime
        ):
            return cache_entry.payload, cache_entry.code, cache_entry

        payload: Optional[Dict[str, Any]] = None
        code: Optional[str] = None

        prefer_code = code_exists and (not meta_exists or (code_mtime or 0) >= (meta_mtime or 0))

        if prefer_code:
            if cache_entry and cache_entry.code_mtime == code_mtime and cache_entry.code is not None:
                code = cache_entry.code
            else:
                code = await async_fs.read_text(paths.code_path)
            payload = await self._build_payload_from_code_async(
                module_name,
                code or "",
                meta_source="code",
                code_mtime=code_mtime,
            )
            await self._write_metadata_async(paths.meta_path, payload)
            meta_mtime = paths.meta_path.stat().st_mtime if paths.meta_path.exists() else meta_mtime
        else:
            payload = await self._load_metadata_async(module_name)
            if payload is None:
                if not code_exists:
                    return None, None, None
                code = cache_entry.code if cache_entry and cache_entry.code_mtime == code_mtime else await async_fs.read_text(paths.code_path)
                payload = await self._build_payload_from_code_async(
                    module_name,
                    code,
                    meta_source="code",
                    code_mtime=code_mtime,
                )
                await self._write_metadata_async(paths.meta_path, payload)
                meta_mtime = paths.meta_path.stat().st_mtime if paths.meta_path.exists() else meta_mtime
            else:
                payload = dict(payload)
                payload["meta_source"] = "json"
                payload["meta_mtime"] = self._iso_from_timestamp(meta_mtime or 0.0)
                source_hash = payload.get("source_hash")
                if code_exists:
                    if cache_entry and cache_entry.code_mtime == code_mtime and cache_entry.source_hash:
                        current_hash = cache_entry.source_hash
                        code = cache_entry.code
                    else:
                        code = await async_fs.read_text(paths.code_path)
                        current_hash = self._compute_hash(code or "")
                    payload["has_divergence"] = bool(source_hash and source_hash != current_hash)
                    payload.setdefault("source_hash", current_hash)
                    payload.setdefault("source_mtime", self._iso_from_timestamp(code_mtime or 0.0))
                await self._write_metadata_async(paths.meta_path, payload)

        await self._update_cache(
            module_name,
            payload=payload,
            code=code,
            code_mtime=code_mtime,
            meta_mtime=meta_mtime,
        )
        cache_entry = self._cache.get(module_name)
        return payload, code, cache_entry

    async def _update_cache(
        self,
        module_name: str,
        *,
        payload: Optional[Dict[str, Any]],
        code: Optional[str],
        code_mtime: Optional[float],
        meta_mtime: Optional[float],
    ) -> None:
        if payload is None and code is None:
            self._cache.pop(module_name, None)
            return
        cached_payload = dict(payload) if isinstance(payload, dict) else payload
        self._cache[module_name] = _ModuleCacheEntry(
            payload=cached_payload,
            code=code,
            code_mtime=code_mtime,
            meta_mtime=meta_mtime,
            source_hash=(payload or {}).get("source_hash") if payload else None,
        )

    async def _build_payload_from_code_async(
        self,
        module_name: str,
        code: str,
        *,
        meta_source: str,
        code_mtime: Optional[float] = None,
    ) -> Dict[str, Any]:
        try:
            tree = await asyncio.to_thread(ast.parse, code)
        except SyntaxError as exc:
            line = exc.lineno if exc.lineno is not None else "unknown"
            column = exc.offset if exc.offset is not None else "unknown"
            raise LogicModuleValidationError(
                f"Logic 模块 '{module_name}' 存在 Python 语法错误（行 {line}, 列 {column}）：{exc.msg}"
            ) from exc
        module_doc = ast.get_docstring(tree) or ""

        functions: List[Dict[str, Any]] = []
        collected_tags: List[str] = []
        module_display_name: Optional[str] = None
        module_description: str = module_doc.strip()
        module_author: Optional[str] = None
        module_version: Optional[str] = None
        code_lines = code.splitlines()

        for node in tree.body:
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                logic_info = self._extract_logic_declaration(node)
                if logic_info is None:
                    continue
                logic_kind, decorator_kwargs = logic_info
                func_meta = self._build_function_metadata(
                    node,
                    logic_kind,
                    decorator_kwargs,
                    code_lines,
                )
                if func_meta is None:
                    continue
                functions.append(func_meta)
                collected_tags.extend(func_meta.get("tags", []))
                if module_display_name is None:
                    module_display_name = func_meta.get("name") or module_name
                if not module_description:
                    module_description = func_meta.get("description", "")
                if module_author is None and func_meta.get("author"):
                    module_author = func_meta.get("author")
                if module_version is None and func_meta.get("version"):
                    module_version = func_meta.get("version")

        if not functions:
            raise LogicModuleValidationError(
                f"Logic 模块 '{module_name}' 未检测到任何合法的 Logic 函数，请确认装饰器使用 "
                "`@logic.behavior/@logic.rule/@logic.action/@logic.fov/@logic.selector` 并确保函数已正确定义。"
            )

        self._register_function_ids(module_name, functions)

        metadata = {
            "display_name": module_display_name or module_name,
            "description": module_description,
            "tags": sorted({tag for tag in collected_tags if isinstance(tag, str) and tag.strip()}),
        }
        if module_author:
            metadata["author"] = module_author
        if module_version:
            metadata["version"] = module_version

        now_iso = self._utc_iso()
        if code_mtime is not None:
            source_mtime_iso = self._iso_from_timestamp(code_mtime)
        else:
            source_mtime_iso = now_iso
        payload: Dict[str, Any] = {
            "module_name": module_name,
            "metadata": metadata,
            "functions": functions,
            "generated_at": now_iso,
            "meta_mtime": now_iso,
            "source_mtime": source_mtime_iso,
            "meta_source": meta_source,
            "source_hash": self._compute_hash(code),
            "has_divergence": False,
        }
        # print(f"      [DEBUG][{time.time():.2f}] _build_payload: Finished for {module_name}")
        return payload

    def _extract_logic_declaration(self, node: ast.AST) -> Optional[Tuple[str, Dict[str, Any]]]:
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            return None
        for decorator in node.decorator_list:
            kind, kwargs = self._match_logic_decorator(decorator)
            if kind:
                return kind, kwargs
        return None

    def _match_logic_decorator(self, decorator: ast.AST) -> Tuple[Optional[str], Dict[str, Any]]:
        func = decorator
        args: List[ast.expr] = []
        keywords: List[ast.keyword] = []

        if isinstance(decorator, ast.Call):
            func = decorator.func
            args = list(decorator.args)
            keywords = list(decorator.keywords)
        if isinstance(func, ast.Attribute) and isinstance(func.value, ast.Name):
            if func.value.id != "logic" or func.attr not in LOGIC_DECORATOR_KINDS:
                return None, {}
            kind = func.attr
        else:
            return None, {}

        kwargs: Dict[str, Any] = {}
        for keyword in keywords:
            if keyword.arg is None:
                continue
            kwargs[keyword.arg] = self._safe_literal_eval(keyword.value)

        if args and "name" not in kwargs:
            kwargs["name"] = self._safe_literal_eval(args[0])
        return kind, kwargs

    def _build_function_metadata(
        self,
        node: ast.AST,
        logic_kind: str,
        decorator_kwargs: Dict[str, Any],
        code_lines: List[str],
    ) -> Optional[Dict[str, Any]]:
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            return None

        func_name = node.name
        doc = ast.get_docstring(node) or ""
        name = decorator_kwargs.get("name") or func_name
        description = decorator_kwargs.get("description") or doc.strip()
        tags = decorator_kwargs.get("tags") or []
        if isinstance(tags, str):
            tags = [tags]
        tags = [tag for tag in tags if isinstance(tag, str)]

        function_meta: Dict[str, Any] = {
            "func_name": func_name,
            "logic_kind": logic_kind,
            "name": name,
            "description": description,
            "docstring": doc,
            "tags": tags,
            "canonical_id": "",  # 将在注册阶段填充
        }
        if "author" in decorator_kwargs:
            function_meta["author"] = decorator_kwargs["author"]
        if "version" in decorator_kwargs:
            function_meta["version"] = decorator_kwargs["version"]
        if "target_env_type" in decorator_kwargs:
            function_meta["target_env_type"] = decorator_kwargs["target_env_type"]
        if logic_kind == "behavior" and "target_agent_type" in decorator_kwargs:
            function_meta["target_agent_type"] = decorator_kwargs["target_agent_type"]

        parameters = self._build_parameters_metadata(node, decorator_kwargs.get("inputs"), logic_kind)
        function_meta["parameters"] = parameters

        start_line = getattr(node, "lineno", None)
        end_line = getattr(node, "end_lineno", None)
        if start_line is not None:
            function_meta["start_line"] = int(start_line)
        if end_line is not None:
            function_meta["end_line"] = int(end_line)
        if isinstance(node, ast.AsyncFunctionDef):
            function_meta["is_async"] = True

        if start_line is not None and end_line is not None and start_line <= end_line:
            snippet = self._extract_source_snippet(code_lines, start_line, end_line)
            if snippet:
                function_meta["source"] = snippet

        return function_meta

    def _register_function_ids(self, module_name: str, functions: List[Dict[str, Any]]) -> None:
        """确保以 module_name.func_name 组合后的短 ID 全局唯一。"""
        for fn in functions:
            func_name = fn.get("func_name")
            if not isinstance(func_name, str) or not func_name:
                continue
            short_id = f"{module_name}.{func_name}"
            owner = self._function_id_registry.get(short_id)
            if owner and owner != module_name:
                raise LogicModuleValidationError(
                    f"Logic 函数短 ID 冲突：'{short_id}' 同时存在于模块 '{owner}' 与 '{module_name}'。"
                )
            self._function_id_registry[short_id] = module_name
            fn["canonical_id"] = short_id

    def _build_parameters_metadata(
        self,
        node: ast.AST,
        inputs_config: Any,
        logic_kind: str,
    ) -> List[Dict[str, Any]]:
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            return []
        inputs_map: Dict[str, Any] = {}
        if isinstance(inputs_config, dict):
            inputs_map = inputs_config

        params: List[Dict[str, Any]] = []
        convention_params: Set[str] = {"self", "cls"}
        if logic_kind in {"behavior", "action"}:
            convention_params.update({"agent", "env"})
        elif logic_kind == "rule":
            convention_params.add("env")
        elif logic_kind == "fov":
            convention_params.update({"agent", "env"})
        elif logic_kind == "selector":
            convention_params.update({"agents", "env"})

        fn_args = node.args

        positional_only = list(fn_args.posonlyargs)
        positional_or_keyword = list(fn_args.args)
        positional = positional_only + positional_or_keyword
        defaults = [None] * (len(positional) - len(fn_args.defaults)) + list(fn_args.defaults)

        for index, (arg_node, default_node) in enumerate(zip(positional, defaults)):
            if index < len(positional_only):
                kind = "positional_only"
            else:
                kind = "positional_or_keyword"
            if arg_node.arg not in convention_params:
                params.append(self._build_single_param(arg_node, default_node, kind, inputs_map))

        if fn_args.vararg:
            if fn_args.vararg.arg not in convention_params:
                params.append(self._build_single_param(fn_args.vararg, None, "var_positional", inputs_map))

        for kwarg_node, default_node in zip(fn_args.kwonlyargs, fn_args.kw_defaults):
            if kwarg_node.arg not in convention_params:
                params.append(self._build_single_param(kwarg_node, default_node, "keyword_only", inputs_map))

        if fn_args.kwarg:
            if fn_args.kwarg.arg not in convention_params:
                params.append(self._build_single_param(fn_args.kwarg, None, "var_keyword", inputs_map))

        return [param for param in params if param]

    def _build_single_param(self, arg_node: ast.arg, default_node: Optional[ast.expr], kind: str,
                            inputs_map: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        name = arg_node.arg
        annotation = self._annotation_to_string(arg_node.annotation)
        default_repr, has_default = self._default_to_string(default_node)

        info = inputs_map.get(name)
        description = None
        is_injected = False
        injection_provider = None

        if isinstance(info, dict):
            description = info.get("description")
            if info.get("injection") or info.get("kind") == "injection":
                is_injected = True
                injection_provider = info.get("provider") or annotation
        elif isinstance(info, str):
            description = info

        if not is_injected:
            if (annotation and annotation in INJECTION_TYPE_HINTS) or (
                not annotation and name in INJECTION_NAME_HINTS
            ):
                is_injected = True
                injection_provider = annotation or name

        param_meta: Dict[str, Any] = {
            "name": name,
            "type": annotation or "Any",
            "kind": kind,
            "optional": has_default or self._annotation_is_optional(annotation),
        }
        if description:
            param_meta["description"] = description
        if has_default:
            param_meta["default"] = default_repr
        if is_injected:
            param_meta["is_injected"] = True
            if injection_provider:
                param_meta["injection_provider"] = injection_provider
        return param_meta

    def _extract_source_snippet(
        self,
        code_lines: List[str],
        start_line: int,
        end_line: int,
    ) -> Optional[str]:
        if start_line <= 0 or end_line <= 0 or not code_lines:
            return None
        start_index = max(start_line - 1, 0)
        end_index = min(end_line, len(code_lines))
        if start_index >= len(code_lines) or start_index >= end_index:
            return None
        snippet_lines = code_lines[start_index:end_index]
        snippet = "\n".join(snippet_lines).rstrip()
        return snippet or None

    def _merge_metadata_fields(
        self,
        base: Dict[str, Any],
        candidate: Optional[Any],
        *,
        prefer_new: bool = False,
    ) -> Dict[str, Any]:
        result = dict(base)
        base_tags = self._sanitize_tags(result.get("tags"))
        result["tags"] = base_tags

        if not candidate:
            return result

        if isinstance(candidate, dict):
            candidate_dict = candidate
        else:
            candidate_dict = {"tags": candidate}

        for key in ("display_name", "description", "author", "version"):
            value = self._sanitize_string(candidate_dict.get(key))
            if value is not None:
                result[key] = value

        if "tags" in candidate_dict:
            override_raw = candidate_dict.get("tags")
            override_tags = self._sanitize_tags(override_raw)
            if prefer_new:
                result["tags"] = override_tags
            elif override_tags:
                result["tags"] = self._merge_unique_lists(override_tags, base_tags)
            elif override_raw is not None:
                result["tags"] = []
        return result

    def _sanitize_string(self, value: Any) -> Optional[str]:
        if value is None:
            return None
        text = str(value).strip()
        return text or None

    def _sanitize_tags(self, tags: Any) -> List[str]:
        if not tags:
            return []
        result: List[str] = []
        seen = set()
        if isinstance(tags, (list, tuple, set)):
            iterable = tags
        else:
            iterable = [tags]
        for item in iterable:
            text = str(item).strip()
            if text and text not in seen:
                seen.add(text)
                result.append(text)
        return result

    def _merge_unique_lists(self, primary: Iterable[str], secondary: Iterable[str]) -> List[str]:
        merged: List[str] = []
        seen = set()
        for collection in (primary, secondary):
            for item in collection:
                if item not in seen:
                    seen.add(item)
                    merged.append(item)
        return merged

    def _annotation_is_optional(self, annotation: Optional[str]) -> bool:
        if not annotation:
            return False
        lowered = annotation.lower()
        return "optional" in lowered or "none" in lowered

    def _annotation_to_string(self, annotation: Optional[ast.expr]) -> Optional[str]:
        if annotation is None:
            return None
        try:
            return ast.unparse(annotation)
        except Exception:
            return None

    def _default_to_string(self, node: Optional[ast.expr]) -> Tuple[Optional[Any], bool]:
        if node is None:
            return None, False
        value = self._safe_literal_eval(node)
        if value is not None:
            return value, True
        try:
            return ast.unparse(node), True
        except Exception:
            return repr(node), True

    def _safe_literal_eval(self, node: ast.AST) -> Any:
        try:
            return ast.literal_eval(node)
        except Exception:
            if isinstance(node, ast.Constant):
                return node.value
            return None

    async def _write_metadata_async(self, path: Path, payload: Dict[str, Any]) -> None:
        await async_fs.write_json(
            path,
            payload,
            ensure_ascii=False,
            indent=2,
        )

    def _apply_patch(self, module_name: str, diff_text: str) -> None:
        if not diff_text.strip():
            return
        expected = {f"{module_name}.py"}
        targets = self._extract_patch_targets(diff_text)
        if not targets:
            raise ValueError("补丁中未找到目标文件信息")
        invalid = targets - expected
        if invalid:
            raise ValueError("补丁包含非法文件目标，仅允许修改自身模块")
        process = subprocess.run(
            ["patch", "-p0", "--batch", "--silent"],
            input=diff_text,
            text=True,
            cwd=str(self._logics_dir),
            capture_output=True,
        )
        if process.returncode != 0:
            raise ValueError(
                f"应用补丁失败：{process.stderr.strip() or process.stdout.strip() or 'unknown error'}"
            )

    def _extract_patch_targets(self, diff_text: str) -> set[str]:
        targets: set[str] = set()
        for raw_line in diff_text.splitlines():
            line = raw_line.strip()
            if line.startswith("---") or line.startswith("+++"):
                parts = line.split(maxsplit=1)
                if len(parts) < 2:
                    continue
                candidate = parts[1].strip()
                candidate = candidate.replace("a/", "", 1).replace("b/", "", 1)
                if candidate == "/dev/null":
                    continue
                targets.add(candidate)
        return targets

    def _normalize_module_name(self, module_name: str) -> str:
        normalized = (module_name or "").strip()
        if normalized.endswith(".py"):
            normalized = normalized[:-3]
        if not normalized:
            raise ValueError("module_name 不能为空")
        if not normalized.replace("_", "").isalnum():
            raise ValueError("module_name 只能包含字母、数字或下划线")
        return normalized

    def _compute_hash(self, text: str) -> str:
        return hashlib.sha256(text.encode("utf-8")).hexdigest()

    async def _compute_file_hash_async(self, path: Path) -> Optional[str]:
        if not path.exists():
            return None
        text = await async_fs.read_text(path, encoding="utf-8")
        return self._compute_hash(text)

    def _compute_file_hash(self, path: Path) -> Optional[str]:
        if not path.exists():
            return None
        return self._compute_hash(path.read_text(encoding="utf-8"))

    def _utc_iso(self) -> str:
        return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")

    def _iso_from_timestamp(self, timestamp: float) -> str:
        return datetime.fromtimestamp(timestamp, tz=timezone.utc).isoformat().replace("+00:00", "Z")
