"""Agent Sets 服务：负责智能体集合的持久化、校验与分页访问。"""

from __future__ import annotations

import asyncio
import json
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, Iterable, List, Optional, Tuple, TypeVar
from uuid import uuid4

import jsonpatch
import jsonschema

from core.utils import async_fs

T = TypeVar("T")

DEFAULT_LIST_PAGE_SIZE = 20
DEFAULT_TYPES_PAGE_SIZE = 100
DEFAULT_AGENTS_PAGE_SIZE = 20


class AgentSetsService:
    """管理工作空间内的智能体集合（Agent Set）。"""

    def __init__(self, workspace_path: Path) -> None:
        self._workspace_path = workspace_path
        self._sets_dir = self._workspace_path / "assets" / "agent_sets"
        self._sets_dir.mkdir(parents=True, exist_ok=True)
        self._name_index: Dict[str, str] = {}
        self._name_index_loaded = False
        self._name_index_lock: Optional[asyncio.Lock] = None

    def _run_sync(self, coro_factory: Callable[[], Awaitable[T]]) -> T:
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return asyncio.run(coro_factory())
        raise RuntimeError("AgentSetsService 同步方法不允许在事件循环中调用，请使用对应的 async 方法。")

    # ------------------------------------------------------------------
    # 公开 API
    # ------------------------------------------------------------------
    @property
    def sets_dir(self) -> Path:
        """暴露底层目录，便于调试与测试。"""
        return self._sets_dir

    def list_set_summaries(
        self,
        *,
        page: int = 0,
        page_size: int = DEFAULT_LIST_PAGE_SIZE,
    ) -> Tuple[List[Dict[str, Any]], int]:
        """分页返回 Agent Set 摘要列表。"""
        return self._run_sync(
            lambda: self.list_set_summaries_async(page=page, page_size=page_size)
        )

    async def list_set_summaries_async(
        self,
        *,
        page: int = 0,
        page_size: int = DEFAULT_LIST_PAGE_SIZE,
    ) -> Tuple[List[Dict[str, Any]], int]:
        payloads = await self._iter_set_payloads_async(include_body=True)
        total = len(payloads)
        start = max(page, 0) * max(page_size, 1)
        end = start + page_size
        slice_payloads = payloads[start:end]
        summaries = [self._build_summary(payload) for payload in slice_payloads]
        return summaries, total

    def get_set_detail(
        self,
        set_id: str,
        *,
        types_page: int = 0,
        types_page_size: int = DEFAULT_TYPES_PAGE_SIZE,
        agents_page: int = 0,
        agents_page_size: int = DEFAULT_AGENTS_PAGE_SIZE,
    ) -> Dict[str, Any]:
        """读取 Agent Set 的详情，并对 types/agents 做分页切片。"""
        return self._run_sync(
            lambda: self.get_set_detail_async(
                set_id,
                types_page=types_page,
                types_page_size=types_page_size,
                agents_page=agents_page,
                agents_page_size=agents_page_size,
            )
        )

    async def get_set_detail_async(
        self,
        set_id: str,
        *,
        types_page: int = 0,
        types_page_size: int = DEFAULT_TYPES_PAGE_SIZE,
        agents_page: int = 0,
        agents_page_size: int = DEFAULT_AGENTS_PAGE_SIZE,
    ) -> Dict[str, Any]:
        payload = await self._read_set_payload_async(set_id)
        types = payload.get("types", []) or []
        agents = payload.get("agents", []) or []

        types_slice, types_total = self._slice_list(types, types_page, types_page_size)
        agents_slice, agents_total = self._slice_list(agents, agents_page, agents_page_size)

        return {
            "version": deepcopy(payload.get("version", {})),
            "metadata": deepcopy(payload.get("metadata", {})),
            "counts": {
                "types": types_total,
                "agents": agents_total,
            },
            "types_page": {
                "page": types_page,
                "page_size": types_page_size,
                "items": deepcopy(types_slice),
                "has_more": (types_page + 1) * types_page_size < types_total,
                "next_page": ((types_page + 1) if (types_page + 1) * types_page_size < types_total else None),
            },
            "agents_page": {
                "page": agents_page,
                "page_size": agents_page_size,
                "items": deepcopy(agents_slice),
                "has_more": (agents_page + 1) * agents_page_size < agents_total,
                "next_page": ((agents_page + 1) if (agents_page + 1) * agents_page_size < agents_total else None),
            },
        }

    def create_set_with_components(
        self,
        *,
        name: str,
        description: str,
        tags: Optional[Iterable[str]],
        types: List[Dict[str, Any]],
        agents: List[Dict[str, Any]],
        set_id: Optional[str] = None,
        if_exists: str = "error",
        upsert_by: str = "name",
    ) -> Dict[str, Any]:
        return self._run_sync(
            lambda: self.create_set_with_components_async(
                name=name,
                description=description,
                tags=tags,
                types=types,
                agents=agents,
                set_id=set_id,
                if_exists=if_exists,
                upsert_by=upsert_by,
            )
        )

    async def create_set_with_components_async(
        self,
        *,
        name: str,
        description: str,
        tags: Optional[Iterable[str]],
        types: List[Dict[str, Any]],
        agents: List[Dict[str, Any]],
        set_id: Optional[str] = None,
        if_exists: str = "error",
        upsert_by: str = "name",
    ) -> Dict[str, Any]:
        """创建或根据策略覆盖现有 Agent Set，返回摘要。"""
        normalized_name = (name or "").strip()
        if not normalized_name:
            raise ValueError("Agent Set 的 name 不能为空")

        normalized_tags = [str(tag).strip() for tag in (tags or []) if str(tag).strip()]
        normalized_types = self._normalize_types(types)
        normalized_blueprints = self._normalize_agent_blueprint(agents)

        existing_payload = await self._find_existing_set_async(
            name=normalized_name,
            set_id=set_id,
            upsert_by=upsert_by,
        )

        mode = if_exists.lower() if existing_payload else "create"
        if existing_payload is None:
            mode = "create"
        elif mode not in {"error", "replace", "merge"}:
            raise ValueError("if_exists 仅支持 error / replace / merge")

        if existing_payload is not None and mode == "error":
            raise ValueError(f"Agent Set '{normalized_name}' 已存在")

        if mode == "create":
            set_identifier = set_id or f"set_{uuid4().hex[:12]}"
            now = self._utc_iso()
            payload = {
                "version": {
                    "id": set_identifier,
                    "name": normalized_name,
                    "description": description.strip() if description else "",
                    "created_at": now,
                    "updated_at": now,
                },
                "metadata": {
                    "tags": normalized_tags,
                },
                "types": normalized_types,
                "agents": self._materialize_agents(
                    set_identifier,
                    normalized_types,
                    normalized_blueprints,
                    start_index=0,
                ),
            }
        else:
            payload = await self._merge_with_existing_async(
                existing_payload,
                name=normalized_name,
                description=description,
                tags=normalized_tags,
                types=normalized_types,
                blueprints=normalized_blueprints,
                mode=mode,
            )

        self._validate_all_agents(payload)
        await self._write_set_file_async(payload["version"]["id"], payload)
        await self._invalidate_name_index_async()
        return self._build_summary(payload)

    def apply_patches(
        self,
        set_id: str,
        patches: List[Dict[str, Any]],
        *,
        return_detail: bool = False,
        types_page: int = 0,
        types_page_size: int = DEFAULT_TYPES_PAGE_SIZE,
        agents_page: int = 0,
        agents_page_size: int = DEFAULT_AGENTS_PAGE_SIZE,
    ) -> Dict[str, Any]:
        return self._run_sync(
            lambda: self.apply_patches_async(
                set_id,
                patches,
                return_detail=return_detail,
                types_page=types_page,
                types_page_size=types_page_size,
                agents_page=agents_page,
                agents_page_size=agents_page_size,
            )
        )

    async def apply_patches_async(
        self,
        set_id: str,
        patches: List[Dict[str, Any]],
        *,
        return_detail: bool = False,
        types_page: int = 0,
        types_page_size: int = DEFAULT_TYPES_PAGE_SIZE,
        agents_page: int = 0,
        agents_page_size: int = DEFAULT_AGENTS_PAGE_SIZE,
    ) -> Dict[str, Any]:
        """应用 JSON Patch，并返回摘要或详情。"""
        payload = await self._read_set_payload_async(set_id)
        patch = jsonpatch.JsonPatch(patches)
        updated = patch.apply(payload)
        self._normalize_types_in_place(updated)
        self._validate_all_agents(updated)
        updated_version = updated.setdefault("version", {})
        updated_version["updated_at"] = self._utc_iso()
        await self._write_set_file_async(set_id, updated)
        await self._invalidate_name_index_async()

        if return_detail:
            return await self.get_set_detail_async(
                set_id,
                types_page=types_page,
                types_page_size=types_page_size,
                agents_page=agents_page,
                agents_page_size=agents_page_size,
            )
        return self._build_summary(updated)

    def delete_set(self, set_id: str) -> None:
        self._run_sync(lambda: self.delete_set_async(set_id))

    async def delete_set_async(self, set_id: str) -> None:
        path = self._resolve_set_path(set_id)
        if not path.exists():
            raise FileNotFoundError(f"Agent Set '{set_id}' not found")
        path.unlink()
        await self._invalidate_name_index_async()

    def resolve_set_identity(
        self,
        identifier: str,
    ) -> Tuple[str, str]:
        """同步包装，便于在无事件循环环境中调用。"""
        return self._run_sync(lambda: self.resolve_set_identity_async(identifier))

    async def resolve_set_identity_async(
        self,
        identifier: str,
    ) -> Tuple[str, str]:
        """根据外部提供的标识解析 Agent Set 的 (id, name)。

        - 若标识本身是合法的 ID，则直接返回；
        - 否则按名称索引，返回匹配到的 ID。
        """
        normalized = (identifier or "").strip()
        if not normalized:
            raise ValueError("Agent Set 标识不能为空")

        try:
            payload = await self._read_set_payload_async(normalized)
        except FileNotFoundError:
            await self._ensure_name_index_async()
            set_id = self._name_index.get(normalized)
            if not set_id:
                # 尝试重新构建索引，兼容并发写入导致的脏读
                await self._rebuild_name_index_async()
                set_id = self._name_index.get(normalized)
            if not set_id:
                raise FileNotFoundError(f"未找到名称为 '{normalized}' 的 Agent Set")
            payload = await self._read_set_payload_async(set_id)
        else:
            set_id = normalized

        version = payload.get("version") or {}
        display_name = str(version.get("name") or set_id)
        await self._update_name_index_async(set_id, display_name)
        return set_id, display_name

    # ------------------------------------------------------------------
    # 内部工具方法
    # ------------------------------------------------------------------
    def _acquire_name_index_lock(self) -> asyncio.Lock:
        lock = self._name_index_lock
        if lock is None:
            lock = asyncio.Lock()
            self._name_index_lock = lock
        return lock

    async def _ensure_name_index_async(self) -> None:
        lock = self._acquire_name_index_lock()
        async with lock:
            if self._name_index_loaded:
                return
            await self._rebuild_name_index_unlocked_async()

    async def _invalidate_name_index_async(self) -> None:
        lock = self._acquire_name_index_lock()
        async with lock:
            self._name_index_loaded = False

    async def _update_name_index_async(self, set_id: str, name: str) -> None:
        lock = self._acquire_name_index_lock()
        normalized_name = name.strip()
        if not normalized_name:
            return
        async with lock:
            self._name_index[normalized_name] = set_id
            self._name_index_loaded = True

    async def _rebuild_name_index_async(self) -> None:
        lock = self._acquire_name_index_lock()
        async with lock:
            await self._rebuild_name_index_unlocked_async()

    async def _rebuild_name_index_unlocked_async(self) -> None:
        index: Dict[str, str] = {}
        for path in sorted(self._sets_dir.glob("*.json")):
            try:
                text = await async_fs.read_text(path, encoding="utf-8")
                payload = json.loads(text)
            except (json.JSONDecodeError, OSError, FileNotFoundError):
                continue
            version = payload.get("version") or {}
            set_id = str(version.get("id") or path.stem).strip()
            name = str(version.get("name") or "").strip()
            if set_id and name:
                index[name] = set_id
        self._name_index = index
        self._name_index_loaded = True


    # ------------------------------------------------------------------
    # 内部工具方法
    # ------------------------------------------------------------------
    async def _find_existing_set_async(
        self,
        *,
        name: str,
        set_id: Optional[str],
        upsert_by: str,
    ) -> Optional[Dict[str, Any]]:
        criterion = upsert_by.lower()
        if criterion not in {"name", "id"}:
            raise ValueError("upsert_by 仅支持 name 或 id")

        if criterion == "id" and set_id:
            try:
                return await self._read_set_file_async(self._resolve_set_path(set_id))
            except FileNotFoundError:
                return None

        for payload in await self._iter_set_payloads_async(include_body=True):
            version = payload.get("version", {})
            if criterion == "id" and version.get("id") == set_id:
                return payload
            if criterion == "name" and version.get("name") == name:
                return payload
        return None

    async def _merge_with_existing_async(
        self,
        existing: Dict[str, Any],
        *,
        name: str,
        description: str,
        tags: List[str],
        types: List[Dict[str, Any]],
        blueprints: List[Dict[str, Any]],
        mode: str,
    ) -> Dict[str, Any]:
        payload = deepcopy(existing)
        version = payload.setdefault("version", {})
        version["name"] = name
        if description:
            version["description"] = description.strip()
        metadata = payload.setdefault("metadata", {})
        current_tags = set(metadata.get("tags", []) or [])
        current_tags.update(tags)
        metadata["tags"] = sorted({tag for tag in current_tags if tag})

        if mode == "replace":
            payload["types"] = types
            payload["agents"] = self._materialize_agents(
                version.get("id") or f"set_{uuid4().hex[:12]}",
                types,
                blueprints,
                start_index=0,
            )
            return payload

        # merge 模式：types 覆盖/追加，agents 追加
        existing_types = payload.get("types", []) or []
        payload["types"] = self._merge_types(existing_types, types)

        existing_agents = payload.get("agents", []) or []
        start_index = len(existing_agents)
        new_agents = self._materialize_agents(
            version.get("id") or f"set_{uuid4().hex[:12]}",
            payload["types"],
            blueprints,
            start_index=start_index,
        )
        payload["agents"] = existing_agents + new_agents
        return payload

    def _merge_types(
        self,
        original: List[Dict[str, Any]],
        incoming: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        merged: List[Dict[str, Any]] = []
        index_map = {item.get("id"): idx for idx, item in enumerate(original) if item.get("id")}
        merged = [deepcopy(item) for item in original]
        for item in incoming:
            type_id = item.get("id")
            if not type_id:
                continue
            if type_id in index_map:
                merged[index_map[type_id]] = deepcopy(item)
            else:
                index_map[type_id] = len(merged)
                merged.append(deepcopy(item))
        return merged

    async def _iter_set_payloads_async(self, *, include_body: bool) -> List[Dict[str, Any]]:
        items: List[Dict[str, Any]] = []
        paths = sorted(self._sets_dir.glob("*.json"))
        for path in paths:
            try:
                payload = await self._read_set_file_async(path)
            except (json.JSONDecodeError, OSError, FileNotFoundError):
                continue
            if include_body:
                items.append(payload)
            else:
                items.append({"version": payload.get("version", {}), "metadata": payload.get("metadata", {})})

        items.sort(key=lambda data: data.get("version", {}).get("updated_at", ""), reverse=True)
        return items

    def _build_summary(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        version = payload.get("version", {})
        metadata = payload.get("metadata", {}) or {}
        types = payload.get("types", []) or []
        agents = payload.get("agents", []) or []
        return {
            "id": version.get("id", ""),
            "name": version.get("name", ""),
            "description": version.get("description", ""),
            "tags": list(metadata.get("tags", []) or []),
            "num_types": len(types),
            "num_agents": len(agents),
            "updated_at": version.get("updated_at"),
        }

    def _slice_list(
        self,
        items: List[Dict[str, Any]],
        page: int,
        page_size: int,
    ) -> Tuple[List[Dict[str, Any]], int]:
        total = len(items)
        if page_size <= 0:
            return items, total
        start = max(page, 0) * page_size
        end = start + page_size
        return items[start:end], total

    async def _read_set_payload_async(self, set_id: str) -> Dict[str, Any]:
        path = self._resolve_set_path(set_id)
        return await self._read_set_file_async(path)

    def _resolve_set_path(self, set_id: str) -> Path:
        return self._sets_dir / f"{set_id}.json"

    async def _read_set_file_async(self, path: Path) -> Dict[str, Any]:
        if not path.exists():
            raise FileNotFoundError(f"Agent Set 文件不存在: {path.name}")
        text = await async_fs.read_text(path, encoding="utf-8")
        return json.loads(text)

    async def _write_set_file_async(self, set_id: str, payload: Dict[str, Any]) -> None:
        path = self._resolve_set_path(set_id)
        tmp = path.with_suffix(".json.tmp")
        await async_fs.write_text(
            tmp,
            json.dumps(payload, ensure_ascii=False, indent=2)
        )
        tmp.replace(path)

    def _normalize_types(self, raw_types: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """严格校验并规范化类型列表。

        约束与 docs/tool_schemas_for_agent_creation.md 保持一致：
        - 必须提供 id、name、archetype、persona、state_schema。
        - id 必须非空；禁止根据 name 推导 id。
        - archetype 推荐为 "llm"|"rule"（此处仅校验非空字符串，避免过度收紧）。
        - state_schema 必须为对象；允许对简写进行规范化（提升容错）。
        """
        normalized: List[Dict[str, Any]] = []
        seen_ids: set[str] = set()

        for item in raw_types or []:
            if not isinstance(item, dict):
                raise ValueError("types 列表中的每一项必须是对象")
            clone = deepcopy(item)

            # id 必填且非空
            type_id = clone.get("id")
            if not isinstance(type_id, str) or not type_id.strip():
                raise ValueError("每个类型必须提供非空的 id")
            if type_id in seen_ids:
                raise ValueError(f"类型 id 重复: {type_id}")
            seen_ids.add(type_id)

            # 其他必填字段
            name = clone.get("name")
            if not isinstance(name, str) or not name.strip():
                raise ValueError(f"类型 {type_id} 缺少有效的 name")
            archetype = clone.get("archetype")
            if not isinstance(archetype, str) or not archetype.strip():
                raise ValueError(f"类型 {type_id} 缺少有效的 archetype")
            persona = clone.get("persona")
            if not isinstance(persona, str) or not persona.strip():
                raise ValueError(f"类型 {type_id} 缺少有效的 persona")

            if "state_schema" not in clone or clone.get("state_schema") is None:
                raise ValueError(f"类型 {type_id} 必须提供 state_schema")
            clone["state_schema"] = self._normalize_state_schema(
                clone["state_schema"], type_id=type_id
            )

            # 校验 reasoning_stages（可选字段）
            if "reasoning_stages" in clone and clone["reasoning_stages"] is not None:
                clone["reasoning_stages"] = self._normalize_reasoning_stages(
                    clone["reasoning_stages"], type_id=type_id
                )

            if "model" in clone:
                model_value = clone.get("model")
                if model_value is None:
                    clone.pop("model", None)
                elif isinstance(model_value, str):
                    stripped = model_value.strip()
                    if stripped:
                        clone["model"] = stripped
                    else:
                        clone.pop("model", None)
                else:
                    raise ValueError(f"类型 {type_id} 的 model 字段必须是字符串")

            normalized.append(clone)
        return normalized

    def _normalize_types_in_place(self, payload: Dict[str, Any]) -> None:
        types = payload.get("types")
        if not isinstance(types, list):
            return
        for item in types:
            if not isinstance(item, dict):
                continue
            type_id = item.get("id") or "<unknown>"
            schema = item.get("state_schema")
            if schema is not None:
                item["state_schema"] = self._normalize_state_schema(schema, type_id=type_id)
            if "model" in item:
                model_value = item.get("model")
                if model_value is None:
                    item.pop("model", None)
                elif isinstance(model_value, str):
                    stripped = model_value.strip()
                    if stripped:
                        item["model"] = stripped
                    else:
                        item.pop("model", None)
                else:
                    raise ValueError(f"类型 {type_id} 的 model 字段必须是字符串")

    def _normalize_state_schema(self, schema: Any, *, type_id: Optional[str] = None) -> Dict[str, Any]:
        if not isinstance(schema, dict):
            raise ValueError(
                f"类型 {type_id or ''} 的 state_schema 必须是对象（JSON Schema），当前为: {type(schema).__name__}"
            )

        data = deepcopy(schema)
        if "type" not in data and isinstance(data.get("properties"), dict):
            data["type"] = "object"

        def _alias_to_type(s: str) -> Optional[str]:
            mapping = {
                "str": "string",
                "string": "string",
                "text": "string",
                "bool": "boolean",
                "boolean": "boolean",
                "int": "integer",
                "integer": "integer",
                "float": "number",
                "double": "number",
                "number": "number",
                "object": "object",
                "dict": "object",
                "array": "array",
                "list": "array",
            }
            return mapping.get(s.strip().lower())

        def _parse_array_shorthand(s: str) -> Optional[Dict[str, Any]]:
            txt = s.strip().lower()
            if txt.startswith("array<") and txt.endswith(">"):
                inner = txt[len("array<") : -1]
                base = _alias_to_type(inner) or inner
                if isinstance(base, str):
                    return {"type": "array", "items": {"type": base}}
            if txt.startswith("list<") and txt.endswith(">"):
                inner = txt[len("list<") : -1]
                base = _alias_to_type(inner) or inner
                if isinstance(base, str):
                    return {"type": "array", "items": {"type": base}}
            return None

        if data.get("type") == "object" and isinstance(data.get("properties"), dict):
            props: Dict[str, Any] = data["properties"]
            for key, val in list(props.items()):
                if isinstance(val, bool):
                    continue
                if isinstance(val, str):
                    parsed = _parse_array_shorthand(val)
                    if parsed is not None:
                        props[key] = parsed
                        continue
                    base = _alias_to_type(val)
                    props[key] = {"type": base or val}
                    continue
                if isinstance(val, dict) and isinstance(val.get("type"), str):
                    base = _alias_to_type(val["type"]) or val["type"]
                    val["type"] = base

        try:
            try:
                from jsonschema import Draft202012Validator as _Validator  # type: ignore
            except Exception:  # pragma: no cover
                from jsonschema import Draft7Validator as _Validator  # type: ignore
            _Validator.check_schema(data)
        except jsonschema.SchemaError as exc:
            msg = (
                f"类型 {type_id or ''} 的 state_schema 非法：{exc.message}. "
                "请将 properties.* 写为对象形式的 JSON Schema（例如 {\"type\":\"string\"}）。"
            )
            raise jsonschema.SchemaError(msg) from exc

        return data

    def _normalize_reasoning_stages(
        self, stages: Any, *, type_id: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """
        规范化并校验 reasoning_stages 配置。

        Args:
            stages: 推理阶段列表（可以是字符串列表或字典列表）
            type_id: 用于错误消息的类型标识符

        Returns:
            规范化后的推理阶段列表

        Raises:
            ValueError: 如果格式无效
        """
        if not isinstance(stages, list):
            raise ValueError(
                f"类型 {type_id or ''} 的 reasoning_stages 必须是列表，当前为: {type(stages).__name__}"
            )

        normalized = []
        for idx, stage in enumerate(stages):
            if isinstance(stage, str):
                # 向后兼容：字符串转为字典
                if not stage.strip():
                    raise ValueError(
                        f"类型 {type_id or ''} 的 reasoning_stages[{idx}] 不能是空字符串"
                    )
                normalized.append({"name": stage.strip(), "desc": ""})
            elif isinstance(stage, dict):
                # 验证必需字段
                if "name" not in stage:
                    raise ValueError(
                        f"类型 {type_id or ''} 的 reasoning_stages[{idx}] 必须包含 'name' 字段"
                    )
                if not isinstance(stage["name"], str) or not stage["name"].strip():
                    raise ValueError(
                        f"类型 {type_id or ''} 的 reasoning_stages[{idx}].name 必须是非空字符串"
                    )

                # 规范化
                stage_dict = {
                    "name": stage["name"].strip(),
                    "desc": stage.get("desc", "").strip() if isinstance(stage.get("desc"), str) else "",
                }

                # 保留其他字段（允许 additionalProperties）
                for key, value in stage.items():
                    if key not in ["name", "desc"]:
                        stage_dict[key] = value

                normalized.append(stage_dict)
            else:
                raise ValueError(
                    f"类型 {type_id or ''} 的 reasoning_stages[{idx}] 必须是字符串或对象，当前为: {type(stage).__name__}"
                )

        return normalized

    def _normalize_agent_blueprint(self, raw_agents: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """规范化 agents 蓝图。

        约束与 docs/tool_schemas_for_agent_creation.md 保持一致：
        - 必须提供 type；可选 persona、state、id。
        - 不再支持 attributes 字段。
        - 若提供 id，则保留该 id；否则在 materialize 阶段生成。
        """
        blueprints: List[Dict[str, Any]] = []
        for item in raw_agents or []:
            if not isinstance(item, dict):
                raise ValueError("agents 列表中的每一项必须是对象")
            clone = deepcopy(item)
            agent_type = clone.get("type")
            if not isinstance(agent_type, str) or not agent_type.strip():
                raise ValueError("每个智能体实例必须指定 type")
            if "attributes" in clone:
                raise ValueError("agent 实例不支持 attributes 字段，请使用 state")
            if "model" in clone:
                model_value = clone.get("model")
                if model_value is None:
                    clone.pop("model", None)
                elif isinstance(model_value, str):
                    stripped = model_value.strip()
                    if stripped:
                        clone["model"] = stripped
                    else:
                        clone.pop("model", None)
                else:
                    raise ValueError("agent 实例的 model 字段必须是字符串")
            blueprints.append(clone)
        return blueprints

    def _materialize_agents(
        self,
        set_id: str,
        types: List[Dict[str, Any]],
        blueprints: List[Dict[str, Any]],
        *,
        start_index: int = 0,
    ) -> List[Dict[str, Any]]:
        type_ids = {item.get("id") for item in types}
        materialized: List[Dict[str, Any]] = []
        existing_ids: set[str] = set()
        for idx, blueprint in enumerate(blueprints):
            type_ref = blueprint.get("type")
            if type_ref not in type_ids:
                raise ValueError(f"智能体实例引用了未定义的类型: {type_ref}")
            agent_payload = deepcopy(blueprint)
            # id 可选：保留来访 id；否则生成
            incoming_id = agent_payload.get("id")
            if isinstance(incoming_id, str) and incoming_id.strip():
                if incoming_id in existing_ids:
                    raise ValueError(f"重复的 agent id: {incoming_id}")
                existing_ids.add(incoming_id)
            else:
                gen_id = f"{set_id}_agent_{start_index + idx + 1}_{uuid4().hex[:6]}"
                agent_payload["id"] = gen_id
                existing_ids.add(gen_id)
            materialized.append(agent_payload)
        return materialized

    def _validate_all_agents(self, payload: Dict[str, Any]) -> None:
        types_map = {item.get("id"): item for item in payload.get("types", [])}
        for agent in payload.get("agents", []):
            agent_id = agent.get("id", "unknown")
            type_id = agent.get("type")
            if type_id not in types_map:
                raise ValueError(f"Agent '{agent_id}' references undefined type '{type_id}'")
            if "model" in agent and agent["model"] is not None:
                if not isinstance(agent["model"], str) or not agent["model"].strip():
                    raise ValueError(f"Agent '{agent_id}' 的 model 字段必须是非空字符串")
                agent["model"] = agent["model"].strip()
            if "state" in agent:
                schema = types_map[type_id].get("state_schema")
                if schema:
                    try:
                        normalized_schema = self._normalize_state_schema(schema, type_id=type_id)
                        jsonschema.validate(instance=agent["state"], schema=normalized_schema)
                    except jsonschema.ValidationError as exc:
                        raise jsonschema.ValidationError(
                            f"Agent '{agent_id}' state validation failed: {exc.message}"
                        )
                    except jsonschema.SchemaError as exc:
                        raise jsonschema.SchemaError(
                            (
                                f"类型 '{type_id}' 的 state_schema 非法，导致 Agent '{agent_id}' 校验失败：{exc.message}. "
                                "请将 properties.* 从字符串简写改为对象形式，例如 {\"type\":\"string\"}。"
                            )
                        ) from exc

    @staticmethod
    def _utc_iso() -> str:
        return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
