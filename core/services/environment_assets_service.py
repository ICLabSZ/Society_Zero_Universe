"""
EnvironmentAssetsService - 项目内环境资产（YAML）的CRUD服务。

设计约束：
- 顶层字段固定：name, description, tags, author, version, type, config, state_schema
- 由服务自动添加：id, created_at, updated_at（顶层）
- 校验：
  - type 必须存在于 EnvRegistry
  - config 按对应类型的 config_schema 校验
  - state_schema 仅允许常规字段（禁止 $defs/$ref/oneOf/anyOf/allOf/if/then/else 等）
- 组合根注入：通过构造函数接收 workspace_path 与 EnvRegistry，不做全局查找
"""
from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple, TypeVar

import yaml
import jsonschema

from core.utils import async_fs

try:
    from simengine.env_discovery import EnvRegistry
except Exception:  # pragma: no cover
    EnvRegistry = object  # type: ignore


T = TypeVar("T")


def _utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _slugify(value: str, default: str = "item") -> str:
    raw = (value or "").strip()
    if not raw:
        return default
    out = []
    for ch in raw:
        if ch.isascii() and (ch.isalnum() or ch in "-_."):
            out.append(ch)
        else:
            out.append("_")
    candidate = "".join(out).strip("_")
    return candidate or default


def _disallow_advanced_schema(schema: Dict[str, Any]) -> None:
    """拒绝 state_schema 与 config_schema 使用高级特性。

    注：用户要求 config_schema/state_schema 都不要使用 $defs 等高级特性。
    这里统一在创建/更新时做防御性检查。
    """
    banned_keys = {"$defs", "$ref", "oneOf", "anyOf", "allOf", "if", "then", "else"}
    stack = [schema]
    while stack:
        node = stack.pop()
        if not isinstance(node, dict):
            continue
        for k, v in node.items():
            if k in banned_keys:
                raise ValueError(f"JSON Schema 不允许包含高级关键字: {k}")
            if isinstance(v, dict):
                stack.append(v)
            elif isinstance(v, list):
                for item in v:
                    if isinstance(item, (dict, list)):
                        stack.append(item)


@dataclass
class EnvAssetSummary:
    name: str
    type: str
    id: str
    version: str
    updated_at: str


class EnvironmentAssetsService:
    def __init__(self, workspace_path: Path, registry: 'EnvRegistry') -> None:
        self._root = Path(workspace_path)
        self._dir = self._root / "assets" / "environments"
        self._dir.mkdir(parents=True, exist_ok=True)
        self._registry = registry
        self._identity_index: Dict[str, Tuple[str, str, str]] = {}
        self._index_loaded = False
        self._index_lock: Optional[asyncio.Lock] = None

    def _run_sync(self, coro_factory: Callable[[], Awaitable[T]]) -> T:
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return asyncio.run(coro_factory())
        raise RuntimeError("EnvironmentAssetsService 同步方法不允许在事件循环内调用，请使用 async 版本。")

    # -------------------------- Public API --------------------------
    def list_envs(self) -> List[Dict[str, Any]]:
        return self._run_sync(self.list_envs_async)

    async def list_envs_async(self) -> List[Dict[str, Any]]:
        items: List[Dict[str, Any]] = []
        for path in sorted(self._dir.glob("*.yaml")):
            try:
                payload = await self._read_yaml_async(path)
                items.append(self._build_summary(payload))
            except Exception:
                continue
        return items

    def get_env(self, name: str) -> Dict[str, Any]:
        return self._run_sync(lambda: self.get_env_async(name))

    async def get_env_async(self, identifier: str) -> Dict[str, Any]:
        return await self.load_env_payload_async(identifier)

    def create_env(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        return self._run_sync(lambda: self.create_env_async(payload))

    async def create_env_async(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        normalized = self._normalize_payload(payload, creating=True)
        requested_name = normalized["name"]
        final_name, renamed_from = self._allocate_unique_name(requested_name)
        if renamed_from:
            normalized["name"] = final_name
            normalized["id"] = f"env_{_slugify(final_name)}"
        path = self._resolve_path(final_name)
        await self._write_yaml_async(path, normalized)
        summary = self._build_summary(normalized)
        if renamed_from:
            summary["renamed_from"] = renamed_from
        await self._invalidate_index_async()
        return summary

    def update_env(self, name: str, new_payload: Dict[str, Any]) -> Dict[str, Any]:
        return self._run_sync(lambda: self.update_env_async(name, new_payload))

    async def update_env_async(self, name: str, new_payload: Dict[str, Any]) -> Dict[str, Any]:
        path = self._resolve_path(name)
        if not path.exists():
            raise FileNotFoundError(f"Environment '{name}' not found")
        existing = await self._read_yaml_async(path)
        # 补全必要字段：允许请求体不提供 name/type
        payload = dict(new_payload)
        payload.setdefault("name", existing.get("name", name))
        payload.setdefault("type", existing.get("type", ""))
        # 保留 id/created_at，更新时间
        merged = self._normalize_payload(payload, creating=False)
        merged["id"] = existing.get("id") or merged.get("id") or f"env_{_slugify(name)}"
        merged["created_at"] = existing.get("created_at") or _utc_iso()
        merged["updated_at"] = _utc_iso()
        # 文件名按 name 不变，如需改名应由上层执行“删除+创建”
        await self._write_yaml_async(path, merged)
        await self._invalidate_index_async()
        return merged

    def delete_env(self, identifier: str) -> None:
        self._run_sync(lambda: self.delete_env_async(identifier))

    async def delete_env_async(self, identifier: str) -> None:
        _env_id, _env_name, slug = await self._resolve_env_entry_async(identifier)
        path = self._dir / f"{slug}.yaml"
        if not path.exists():
            # 理论上 _resolve_env_entry_async 成功后不会出现此分支，但为了防御性仍保留
            raise FileNotFoundError(f"Environment '{identifier}' not found")
        path.unlink()
        await self._invalidate_index_async()

    async def resolve_env_identity_async(self, identifier: str) -> Tuple[str, str]:
        env_id, env_name, _ = await self._resolve_env_entry_async(identifier)
        return env_id, env_name

    async def load_env_payload_async(self, identifier: str) -> Dict[str, Any]:
        env_id, env_name, slug = await self._resolve_env_entry_async(identifier)
        path = self._dir / f"{slug}.yaml"
        if not path.exists():
            raise FileNotFoundError(f"Environment '{identifier}' not found")
        payload = await self._read_yaml_async(path)
        if "id" not in payload:
            payload["id"] = env_id
        if "name" not in payload:
            payload["name"] = env_name
        return payload

    # -------------------------- Internals --------------------------
    def _resolve_path(self, name: str) -> Path:
        slug = _slugify(name)
        return self._dir / f"{slug}.yaml"

    def _allocate_unique_name(self, base_name: str) -> Tuple[str, Optional[str]]:
        candidate = base_name
        suffix = 1
        while self._resolve_path(candidate).exists():
            candidate = f"{base_name}_{suffix}"
            suffix += 1
        renamed_from = base_name if candidate != base_name else None
        return candidate, renamed_from

    async def _read_yaml_async(self, path: Path) -> Dict[str, Any]:
        text = await async_fs.read_text(path, encoding="utf-8")
        data = yaml.safe_load(text) if text else None
        return data or {}

    async def _write_yaml_async(self, path: Path, payload: Dict[str, Any]) -> None:
        dumped = yaml.safe_dump(payload, sort_keys=False, allow_unicode=True)
        await async_fs.write_text(path, dumped, encoding="utf-8")

    def _normalize_payload(self, payload: Dict[str, Any], *, creating: bool) -> Dict[str, Any]:
        if not isinstance(payload, dict):
            raise ValueError("payload 必须是对象")

        # 提取字段
        name = (payload.get("name") or "").strip()
        type_name = (payload.get("type") or "").strip()
        config = payload.get("config") or {}
        state_schema = payload.get("state_schema") or {}

        if not name:
            raise ValueError("name 不能为空")
        if not type_name:
            raise ValueError("type 不能为空")
        if not isinstance(config, dict):
            raise ValueError("config 必须为对象")
        if not isinstance(state_schema, dict):
            raise ValueError("state_schema 必须为对象")

        # 类型存在性检查
        meta = getattr(self._registry, "items", {}).get(type_name)  # type: ignore[attr-defined]
        if not meta:
            raise ValueError(f"未知的环境类型: {type_name}")

        # 校验 config（并拒绝高级关键字）
        _disallow_advanced_schema(meta.config_schema)
        try:
            jsonschema.validate(instance=config, schema=meta.config_schema)
        except jsonschema.ValidationError as exc:
            raise ValueError(f"config 校验失败: {exc.message}") from exc

        # 校验 state_schema（并拒绝高级关键字）
        _disallow_advanced_schema(state_schema)
        if state_schema.get("type") not in (None, "object"):
            raise ValueError("state_schema.type 只能为 'object' 或省略")

        normalized: Dict[str, Any] = {
            "name": name,
            "description": (payload.get("description") or "").strip(),
            "tags": [str(t).strip() for t in (payload.get("tags") or []) if str(t).strip()],
            "author": (payload.get("author") or "").strip(),
            "version": str(payload.get("version") or "1.0"),
            "type": type_name,
            "config": config,
            "state_schema": state_schema or {"type": "object", "properties": {}},
        }

        if creating:
            normalized["id"] = f"env_{_slugify(name)}"
            normalized["created_at"] = _utc_iso()
        normalized["updated_at"] = _utc_iso()
        return normalized

    async def _resolve_env_entry_async(self, identifier: str) -> Tuple[str, str, str]:
        normalized = (identifier or "").strip()
        if not normalized:
            raise ValueError("Environment 标识不能为空")

        await self._ensure_index_async()
        entry = self._identity_index.get(normalized)
        if entry:
            return entry

        slug = _slugify(normalized)
        if slug != normalized:
            entry = self._identity_index.get(slug)
            if entry:
                return entry

        path = self._dir / f"{slug}.yaml"
        if path.exists():
            payload = await self._read_yaml_async(path)
            env_id = str(payload.get("id") or f"env_{slug}")
            env_name = str(payload.get("name") or normalized)
            await self._register_identity_async(env_id, env_name, slug)
            return env_id, env_name, slug

        raise FileNotFoundError(f"Environment '{identifier}' not found")

    def _acquire_index_lock(self) -> asyncio.Lock:
        lock = self._index_lock
        if lock is None:
            lock = asyncio.Lock()
            self._index_lock = lock
        return lock

    async def _ensure_index_async(self) -> None:
        lock = self._acquire_index_lock()
        async with lock:
            if self._index_loaded:
                return
            await self._rebuild_index_unlocked_async()

    async def _invalidate_index_async(self) -> None:
        lock = self._acquire_index_lock()
        async with lock:
            self._index_loaded = False

    async def _register_identity_async(self, env_id: str, env_name: str, slug: str) -> None:
        lock = self._acquire_index_lock()
        normalized_id = env_id.strip()
        normalized_name = env_name.strip()
        normalized_slug = slug.strip()
        async with lock:
            if normalized_id:
                self._identity_index[normalized_id] = (env_id, env_name, slug)
            if normalized_name:
                self._identity_index[normalized_name] = (env_id, env_name, slug)
            if normalized_slug:
                self._identity_index[normalized_slug] = (env_id, env_name, slug)
            self._index_loaded = True

    async def _rebuild_index_async(self) -> None:
        lock = self._acquire_index_lock()
        async with lock:
            await self._rebuild_index_unlocked_async()

    async def _rebuild_index_unlocked_async(self) -> None:
        index: Dict[str, Tuple[str, str, str]] = {}
        for path in sorted(self._dir.glob("*.yaml")):
            try:
                payload = await self._read_yaml_async(path)
            except Exception:
                continue
            slug = path.stem
            env_id = str(payload.get("id") or f"env_{slug}")
            env_name = str(payload.get("name") or slug)
            for key in {env_id, env_name, slug}:
                normalized = key.strip()
                if normalized:
                    index[normalized] = (env_id, env_name, slug)
        self._identity_index = index
        self._index_loaded = True

    def _build_summary(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "name": payload.get("name", ""),
            "type": payload.get("type", ""),
            "version": payload.get("version", ""),
            "id": payload.get("id", ""),
            "updated_at": payload.get("updated_at", ""),
            "tags": payload.get("tags", []) or [],
            "author": payload.get("author", ""),
            "description": payload.get("description", ""),
        }
