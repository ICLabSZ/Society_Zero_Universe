"""
SchedulesService：项目内 Schedule 资产（YAML）的基础 CRUD 服务。

设计约束（遵循仓库原则）：
- 顶层直接是调度对象（不包裹 extra 层）。
- 不做深度业务校验，仅校验 YAML 语法与顶层对象类型为 dict；文件层面原子覆盖。
- 组合根/DI：通过构造函数注入关联服务（Logics/Environment/AgentSet 等），不做全局查找。
"""
from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, List, Optional, Set, Tuple, TypeVar

import yaml

from core.services.logics_service import LogicsService
from core.services.environments_service import EnvironmentsService
from core.services.agent_sets_service import AgentSetsService, DEFAULT_LIST_PAGE_SIZE
from core.services.environment_assets_service import EnvironmentAssetsService
from core.utils import async_fs

T = TypeVar("T")
from core.utils import async_fs


def _utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _slugify(value: str, default: str = "item") -> str:
    raw = (value or "").strip()
    if not raw:
        return default
    out = []
    for ch in raw:
        if ch.isalnum() or ch in "-_.":
            out.append(ch)
        else:
            out.append("_")
    candidate = "".join(out).strip("_")
    return candidate or default


@dataclass(frozen=True)
class ScheduleSummary:
    name: str
    id: str
    updated_at: str
    path: str


class SchedulesService:
    """管理 /assets/schedules 下的 YAML 资产。"""

    def __init__(
        self,
        workspace_path: Path,
        *,
        logics_service: Optional[LogicsService] = None,
        environments_service: Optional[EnvironmentsService] = None,
        agent_sets_service: Optional[AgentSetsService] = None,
        environment_assets_service: Optional[EnvironmentAssetsService] = None,
    ) -> None:
        self._root = Path(workspace_path)
        self._dir = self._root / "assets" / "schedules"
        self._dir.mkdir(parents=True, exist_ok=True)
        self._logics_service = logics_service
        self._environments_service = environments_service
        self._agent_sets_service = agent_sets_service
        self._environment_assets_service = environment_assets_service

    def _run_sync(self, coro_factory: Callable[[], Awaitable[T]]) -> T:
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return asyncio.run(coro_factory())
        raise RuntimeError("SchedulesService 同步方法不允许在事件循环内调用，请使用 async 版本。")

    # -------------------------- Public API --------------------------
    def list(self) -> List[Dict[str, Any]]:
        """返回调度资产摘要列表。"""
        return self._run_sync(self.list_async)

    async def list_async(self) -> List[Dict[str, Any]]:
        items: List[Dict[str, Any]] = []
        for path in sorted(self._dir.glob("*.yaml")):
            try:
                payload = await self._read_yaml_async(path)
                name = str(payload.get("name") or path.stem)
                items.append(
                    {
                        "name": name,
                        "id": f"schedule_{_slugify(name)}",
                        "updated_at": self._iso_from_timestamp(path.stat().st_mtime),
                        "path": self._workspace_path_for(path),
                    }
                )
            except Exception:
                continue
        return items

    def get(self, name: str) -> Dict[str, Any]:
        return self._run_sync(lambda: self.get_async(name))

    async def get_async(self, name: str) -> Dict[str, Any]:
        path = await self._locate_existing_path_async(name)
        if not path:
            raise FileNotFoundError(f"Schedule '{name}' not found")
        return await self._read_yaml_async(path)

    def create(self, name: str, schedule: Dict[str, Any]) -> Dict[str, Any]:
        return self._run_sync(lambda: self.create_async(name, schedule))

    async def create_async(self, name: str, schedule: Dict[str, Any]) -> Dict[str, Any]:
        payload = await self._validate_payload_async(schedule, expected_name=name)
        final_name, renamed_from = self._allocate_unique_name(payload["name"])
        if renamed_from:
            payload["name"] = final_name
        path = self._storage_path_for(final_name)
        await self._write_yaml_async(path, payload)
        summary = {
            "name": payload["name"],
            "id": f"schedule_{_slugify(payload['name'])}",
            "updated_at": self._iso_from_timestamp(path.stat().st_mtime),
            "path": self._workspace_path_for(path),
        }
        if renamed_from:
            summary["renamed_from"] = renamed_from
        return summary

    def update(self, name: str, schedule: Dict[str, Any]) -> Dict[str, Any]:
        return self._run_sync(lambda: self.update_async(name, schedule))

    async def update_async(self, name: str, schedule: Dict[str, Any]) -> Dict[str, Any]:
        current_path = await self._locate_existing_path_async(name)
        if not current_path:
            raise FileNotFoundError(f"Schedule '{name}' not found")

        payload = await self._validate_payload_async(schedule)
        new_name = payload["name"]
        target_path = self._storage_path_for(new_name)

        if target_path != current_path and target_path.exists():
            raise FileExistsError(f"Schedule '{new_name}' already exists")

        await self._write_yaml_async(target_path, payload)
        if target_path != current_path:
            current_path.unlink()
        return {
            "name": new_name,
            "id": f"schedule_{_slugify(new_name)}",
            "updated_at": self._iso_from_timestamp(target_path.stat().st_mtime),
            "path": self._workspace_path_for(target_path),
            "schedule": payload,
        }

    def delete(self, name: str) -> None:
        self._run_sync(lambda: self.delete_async(name))

    async def delete_async(self, name: str) -> None:
        path = await self._locate_existing_path_async(name)
        if not path:
            raise FileNotFoundError(f"Schedule '{name}' not found")
        path.unlink()

    # -------------------------- Internals --------------------------
    async def _locate_existing_path_async(self, identifier: str) -> Optional[Path]:
        normalized = (identifier or "").strip()
        if not normalized:
            return None

        candidates: List[Path] = []

        slug = _slugify(normalized, default="")
        if slug:
            candidates.append(self._dir / f"{slug}.yaml")

        safe_name = self._safe_filename(normalized)
        candidates.append(self._dir / f"{safe_name}.yaml")

        if normalized.endswith(".yaml"):
            direct = self._dir / normalized
            candidates.append(direct)
            stem = Path(normalized).stem
            stem_slug = _slugify(stem, default="")
            if stem_slug:
                candidates.append(self._dir / f"{stem_slug}.yaml")
            if stem:
                candidates.append(self._dir / f"{self._safe_filename(stem)}.yaml")

        legacy_prefix = "schedule_"
        if normalized.startswith(legacy_prefix):
            legacy_slug = normalized[len(legacy_prefix) :]
            if legacy_slug:
                candidates.append(self._dir / f"{legacy_slug}.yaml")

        seen: Set[Path] = set()
        for path in candidates:
            if path in seen:
                continue
            seen.add(path)
            if path.exists():
                return path

        for path in self._dir.glob("*.yaml"):
            try:
                payload = await self._read_yaml_async(path)
            except Exception:
                continue
            payload_name = payload.get("name")
            if isinstance(payload_name, str) and payload_name.strip() == normalized:
                return path
        return None

    def _storage_path_for(self, name: str) -> Path:
        normalized = (name or "").strip()
        if not normalized:
            normalized = "item"
        slug = _slugify(normalized, default="")
        if slug:
            return self._dir / f"{slug}.yaml"
        safe = self._safe_filename(normalized)
        return self._dir / f"{safe}.yaml"

    def _safe_filename(self, value: str) -> str:
        cleaned = (value or "").strip()
        if not cleaned:
            return "item"
        cleaned = cleaned.replace("\\", "/")
        cleaned = cleaned.replace("/", "_")
        cleaned = cleaned.lstrip(".")
        cleaned = cleaned or "item"
        as_name = Path(cleaned).name
        return as_name or "item"

    def _allocate_unique_name(self, base_name: str) -> Tuple[str, Optional[str]]:
        candidate = base_name
        suffix = 1
        while True:
            candidate_path = self._storage_path_for(candidate)
            legacy_path = self._dir / f"{_slugify(candidate)}.yaml"
            if not candidate_path.exists() and not legacy_path.exists():
                break
            candidate = f"{base_name}_{suffix}"
            suffix += 1
        renamed_from = base_name if candidate != base_name else None
        return candidate, renamed_from

    async def _read_yaml_async(self, path: Path) -> Dict[str, Any]:
        text = await async_fs.read_text(path, encoding="utf-8")
        data = yaml.safe_load(text)
        if data is None:
            data = {}
        if not isinstance(data, dict):
            raise ValueError("Schedule 文件顶层必须是对象（dict）")
        return data

    async def _write_yaml_async(self, path: Path, payload: Dict[str, Any]) -> None:
        dumped = yaml.safe_dump(payload, sort_keys=False, allow_unicode=True)
        await async_fs.write_text(path, dumped, encoding="utf-8")

    def _iso_from_timestamp(self, ts: float) -> str:
        return datetime.fromtimestamp(ts, tz=timezone.utc).isoformat().replace("+00:00", "Z")

    def _workspace_path_for(self, path: Path) -> str:
        try:
            relative = path.relative_to(self._root)
            return f"/workspace/{relative.as_posix()}" if relative.parts else "/workspace"
        except ValueError:
            return str(path)

    def _normalize_payload_structure(
        self,
        schedule: Dict[str, Any],
        *,
        expected_name: Optional[str] = None,
    ) -> Dict[str, Any]:
        """校验并标准化 Schedule 负载。

        约束：
        - 顶层必须为对象，且包含 name/dependencies/nodes；
        - 统一字段名：将顶层与节点中的 description 归一为 desc；
        - 节点必须包含 selector（且 selector.type 在白名单内）与 operators（允许空数组）；
        - 操作符 type 必须在白名单内；
        - converter 若存在，其 type 必须在白名单内；
        - dependencies 块负责声明 Agent Set / Environment / Logic 依赖，后续会做交叉校验。
        """
        # 枚举白名单（与前端/上下文保持一致）
        ALLOWED_SELECTOR_TYPES: Set[str] = {
            "all_agents",
            "by_type",
            "by_archetype",
            "by_id",
            "environment",
        }
        ALLOWED_OPERATOR_TYPES: Set[str] = {
            "instruct",
            "interview",
            "rule",
            "behavior",
        }
        ALLOWED_CONVERTER_TYPES: Set[str] = {"jmespath", "summary", "passthrough"}

        if not isinstance(schedule, dict):
            raise ValueError("schedule 必须是对象（顶层为 dict）")

        # 浅拷贝后进行标准化
        payload: Dict[str, Any] = dict(schedule)

        # 顶层字段名统一：description -> desc
        top_desc = payload.get("desc")
        if (top_desc is None) and isinstance(payload.get("description"), str):
            payload["desc"] = payload["description"]
            try:
                del payload["description"]
            except Exception:
                pass

        name = payload.get("name")
        if not isinstance(name, str) or not name.strip():
            raise ValueError("schedule.name 必须是非空字符串")
        payload["name"] = name.strip()

        if expected_name is not None and payload["name"] != expected_name:
            raise ValueError("schedule.name 必须与请求中的 name 一致")

        running_steps = payload.get("running_steps")
        if running_steps is None:
            raise ValueError("schedule.running_steps 必须提供并按照执行顺序描述步骤")
        if not isinstance(running_steps, list):
            raise ValueError("schedule.running_steps 必须是字符串列表")
        normalized_steps: List[str] = []
        for index, raw_step in enumerate(running_steps):
            if not isinstance(raw_step, str):
                raise ValueError(f"schedule.running_steps[{index}] 必须是字符串")
            cleaned = raw_step.strip()
            if not cleaned:
                raise ValueError(f"schedule.running_steps[{index}] 不能为空或仅包含空白字符")
            normalized_steps.append(cleaned)
        if not normalized_steps:
            raise ValueError("schedule.running_steps 至少包含一个步骤描述")
        payload["running_steps"] = normalized_steps

        nodes = payload.get("nodes")
        if not isinstance(nodes, list):
            raise ValueError("schedule.nodes 必须是列表")

        seen_ids = set()
        for index, node in enumerate(nodes):
            if not isinstance(node, dict):
                raise ValueError(f"schedule.nodes[{index}] 必须是对象")

            # 节点字段名统一：description -> desc
            if node.get("desc") is None and isinstance(node.get("description"), str):
                node["desc"] = node["description"]
                try:
                    del node["description"]
                except Exception:
                    pass

            node_id = node.get("id")
            if not isinstance(node_id, str) or not node_id.strip():
                raise ValueError(f"schedule.nodes[{index}].id 必须是非空字符串")
            node_id = node_id.strip()
            if node_id in seen_ids:
                raise ValueError(f"schedule.nodes 中存在重复 id '{node_id}'")
            seen_ids.add(node_id)

            deps = node.get("dependencies", [])
            if deps is not None and not isinstance(deps, list):
                raise ValueError(f"schedule.nodes[{index}].dependencies 必须是列表或缺省")
            if isinstance(deps, list):
                for dep_index, dep in enumerate(deps):
                    if not isinstance(dep, str) or not dep.strip():
                        raise ValueError(
                            f"schedule.nodes[{index}].dependencies[{dep_index}] 必须是非空字符串"
                        )

            # selector 必须存在，且 type 在白名单内
            selector = node.get("selector")
            if not isinstance(selector, dict):
                raise ValueError(f"schedule.nodes[{index}].selector 必须为对象")
            selector_type = selector.get("type")
            if not isinstance(selector_type, str) or not selector_type.strip():
                raise ValueError(f"schedule.nodes[{index}].selector.type 必须是非空字符串")
            selector_type = selector_type.strip()
            if selector_type not in ALLOWED_SELECTOR_TYPES:
                raise ValueError(
                    f"schedule.nodes[{index}].selector.type 非法，必须为 {sorted(ALLOWED_SELECTOR_TYPES)}"
                )

            # operators 必须为列表（允许空数组）；每项的 type 在白名单内
            operators = node.get("operators")
            if not isinstance(operators, list):
                raise ValueError(f"schedule.nodes[{index}].operators 必须为列表")
            for op_index, op in enumerate(operators):
                if not isinstance(op, dict):
                    raise ValueError(
                        f"schedule.nodes[{index}].operators[{op_index}] 必须为对象"
                    )
                op_type = op.get("type")
                if not isinstance(op_type, str) or not op_type.strip():
                    raise ValueError(
                        f"schedule.nodes[{index}].operators[{op_index}].type 必须是非空字符串"
                    )
                op_type = op_type.strip()
                if op_type not in ALLOWED_OPERATOR_TYPES:
                    raise ValueError(
                        f"schedule.nodes[{index}].operators[{op_index}].type 非法，必须为 {sorted(ALLOWED_OPERATOR_TYPES)}"
                    )

            # converter（如存在）
            converter = node.get("converter")
            if converter is not None:
                if not isinstance(converter, dict):
                    raise ValueError(f"schedule.nodes[{index}].converter 必须为对象或缺省")
                conv_type = converter.get("type")
                if not isinstance(conv_type, str) or not conv_type.strip():
                    raise ValueError(
                        f"schedule.nodes[{index}].converter.type 必须是非空字符串"
                    )
                conv_type = conv_type.strip()
                if conv_type not in ALLOWED_CONVERTER_TYPES:
                    raise ValueError(
                        f"schedule.nodes[{index}].converter.type 非法，必须为 {sorted(ALLOWED_CONVERTER_TYPES)}"
                    )

        # 如果满足“所有节点（或全部非首节点）缺省 dependencies”的条件，则进行线性依赖补全
        # 规则：
        # - 当所有节点都未提供依赖（None 或 []），或仅首节点可能存在声明、其余节点均未提供依赖时，
        #   自动将第 i 个节点（i>0）的 dependencies 设为 [nodes[i-1].id]；首节点补为空数组。
        def _deps_is_empty(value: Any) -> bool:
            return value is None or (isinstance(value, list) and len(value) == 0)

        if isinstance(nodes, list) and len(nodes) >= 2:
            all_nodes_empty = all(_deps_is_empty(n.get("dependencies")) for n in nodes if isinstance(n, dict))
            nonfirst_empty = all(
                _deps_is_empty(nodes[i].get("dependencies"))
                for i in range(1, len(nodes))
                if isinstance(nodes[i], dict)
            )

            if all_nodes_empty or nonfirst_empty:
                for i in range(len(nodes)):
                    if not isinstance(nodes[i], dict):
                        continue
                    if i == 0:
                        # 起始节点无依赖
                        nodes[i]["dependencies"] = []
                    else:
                        prev_id = nodes[i - 1].get("id")
                        if isinstance(prev_id, str) and prev_id.strip():
                            nodes[i]["dependencies"] = [prev_id.strip()]
                        else:
                            # 如果前一个节点未通过校验（理论上不可能走到这里），仍兜底为空
                            nodes[i]["dependencies"] = []

        return payload

    async def _validate_payload_async(
        self,
        schedule: Dict[str, Any],
        *,
        expected_name: Optional[str] = None,
    ) -> Dict[str, Any]:
        payload = self._normalize_payload_structure(schedule, expected_name=expected_name)
        await self._validate_asset_dependencies_async(payload)
        return payload

    async def _validate_asset_dependencies_async(self, payload: Dict[str, Any]) -> None:
        """交叉校验 dependencies 与节点引用，并确认资产存在。"""

        dependencies = payload.get("dependencies") or {}
        if not isinstance(dependencies, dict):
            raise ValueError("schedule.dependencies 必须为对象")

        logics_decl = dependencies.get("logics", [])
        if logics_decl is not None and not isinstance(logics_decl, list):
            raise ValueError("schedule.dependencies.logics 必须为字符串列表")

        agent_set_name = dependencies.get("agent_set")
        if not isinstance(agent_set_name, str) or not agent_set_name.strip():
            raise ValueError("schedule.dependencies.agent_set 必须是非空字符串")
        agent_set_name = agent_set_name.strip()

        environment_name = dependencies.get("environment")
        if not isinstance(environment_name, str) or not environment_name.strip():
            raise ValueError("schedule.dependencies.environment 必须是非空字符串")
        environment_name = environment_name.strip()

        agent_set_profile = await self._fetch_agent_set_profile_async(agent_set_name)
        environment_payload = await self._ensure_environment_exists_async(environment_name)

        env_type = environment_payload.get("type") if environment_payload else None
        if not isinstance(env_type, str) or not env_type.strip():
            raise ValueError("Environment 资产缺少有效的 type 字段")
        env_type = env_type.strip()

        allowed_logic_refs = await self._gather_allowed_logic_refs_async(dependencies)
        logic_fov_refs = await self._gather_logic_fov_refs_async(dependencies, allowed_logic_refs)
        allowed_fov_refs = self._gather_allowed_fov_refs(env_type, logic_fov_refs)
        env_capability_refs = self._gather_environment_capability_refs(env_type)
        env_rule_refs = env_capability_refs["rules"]
        env_behavior_refs = env_capability_refs["behaviors"]

        type_archetypes: Dict[str, str] = {}
        type_display_names: Dict[str, str] = {}
        for item in agent_set_profile.get("types", []):
            type_id = item.get("id")
            archetype = item.get("archetype")
            if isinstance(type_id, str) and type_id.strip():
                canonical_id = type_id.strip()
                type_display_names[canonical_id] = item.get("name") or canonical_id
                if isinstance(archetype, str) and archetype.strip():
                    type_archetypes[canonical_id] = archetype.strip().lower()

        agent_type_map: Dict[str, str] = {}
        agent_archetypes: Dict[str, str] = {}
        for agent in agent_set_profile.get("agents", []):
            agent_id = agent.get("id")
            type_id = agent.get("type")
            if not isinstance(agent_id, str) or not agent_id.strip():
                continue
            canonical_agent_id = agent_id.strip()
            if isinstance(type_id, str) and type_id.strip():
                canonical_type_id = type_id.strip()
                agent_type_map[canonical_agent_id] = canonical_type_id
                archetype = type_archetypes.get(canonical_type_id)
                if archetype:
                    agent_archetypes[canonical_agent_id] = archetype

        logic_reference_seen = False

        for node_index, node in enumerate(payload.get("nodes", [])):
            operators = node.get("operators") or []
            if not isinstance(operators, list):
                raise ValueError(f"schedule.nodes[{node_index}].operators 必须为列表")

            selector = node.get("selector") or {}
            if not isinstance(selector, dict):
                raise ValueError(f"schedule.nodes[{node_index}].selector 必须为对象")

            self._validate_instruct_interview_constraints(
                node_index=node_index,
                selector=selector,
                operators=operators,
                type_archetypes=type_archetypes,
                type_display_names=type_display_names,
                agent_type_map=agent_type_map,
                agent_archetypes=agent_archetypes,
            )

            for op_index, op in enumerate(operators):
                if not isinstance(op, dict):
                    raise ValueError(
                        f"schedule.nodes[{node_index}].operators[{op_index}] 必须为对象"
                    )

                op_type = op.get("type")
                if op_type == "rule":
                    canonical = self._normalize_operator_name(op.get("name"))
                    if canonical in env_rule_refs:
                        continue
                    logic_reference_seen = True
                    self._validate_logic_reference(
                        canonical,
                        allowed_logic_refs["rules"],
                        allowed_logic_refs["modules"],
                        f"schedule.nodes[{node_index}].operators[{op_index}].name",
                        "rule",
                    )
                elif op_type == "behavior":
                    canonical = self._normalize_operator_name(op.get("name"))
                    if canonical in env_behavior_refs:
                        continue
                    logic_reference_seen = True
                    self._validate_logic_reference(
                        canonical,
                        allowed_logic_refs["behaviors"],
                        allowed_logic_refs["modules"],
                        f"schedule.nodes[{node_index}].operators[{op_index}].name",
                        "behavior",
                    )

                if op_type in {"instruct", "interview"}:
                    fovs = op.get("fovs", [])
                    if fovs is None:
                        continue
                    if not isinstance(fovs, list):
                        raise ValueError(
                            f"schedule.nodes[{node_index}].operators[{op_index}].fovs 必须为列表"
                        )
                    for fov_index, fov_name in enumerate(fovs):
                        if not isinstance(fov_name, str) or not fov_name.strip():
                            raise ValueError(
                                f"schedule.nodes[{node_index}].operators[{op_index}].fovs[{fov_index}] 必须是非空字符串"
                            )
                        canonical = self._normalize_operator_name(fov_name)
                        if canonical not in allowed_fov_refs:
                            raise ValueError(
                                f"FoV 引用 '{canonical}' 未在环境 '{env_type}' 中注册"
                            )

        if logic_reference_seen and not allowed_logic_refs["modules"]:
            if self._logics_service is not None:
                raise ValueError("存在 rule/behavior 引用，但 dependencies.logics 未声明任何模块")

    async def _fetch_agent_set_profile_async(self, identifier: str) -> Dict[str, Any]:
        """加载 Agent Set 的类型与实例元数据，用于执行 selector/operator 约束校验。"""

        if self._agent_sets_service is None:
            raise ValueError("AgentSetsService 未初始化，无法校验 dependencies.agent_set")

        async def _load(set_id: str) -> Dict[str, Any]:
            detail = await self._agent_sets_service.get_set_detail_async(
                set_id,
                types_page_size=0,
                agents_page_size=0,
            )
            version = detail.get("version", {}) or {}
            return {
                "id": version.get("id") or set_id,
                "name": version.get("name") or version.get("id") or set_id,
                "types": detail.get("types_page", {}).get("items", []) or [],
                "agents": detail.get("agents_page", {}).get("items", []) or [],
            }

        try:
            return await _load(identifier)
        except FileNotFoundError:
            pass
        except Exception:
            # 回退到遍历
            pass

        candidate_ids = await self._find_agent_set_ids_async(identifier)
        for set_id in candidate_ids:
            try:
                return await _load(set_id)
            except FileNotFoundError:
                continue
        raise ValueError(f"schedule.dependencies.agent_set 引用了不存在的 Agent Set: {identifier}")

    async def _find_agent_set_ids_async(self, identifier: str) -> List[str]:
        """根据名称或 ID 搜索匹配的 Agent Set，返回候选 ID 列表。"""

        if self._agent_sets_service is None:
            return []

        normalized = (identifier or "").strip()
        if not normalized:
            return []

        matches: List[str] = []
        page = 0
        page_size = DEFAULT_LIST_PAGE_SIZE
        while True:
            summaries, total = await self._agent_sets_service.list_set_summaries_async(
                page=page,
                page_size=page_size,
            )
            for item in summaries:
                item_id = item.get("id")
                item_name = item.get("name")
                if normalized == item_id or normalized == item_name:
                    if isinstance(item_id, str) and item_id.strip():
                        matches.append(item_id.strip())
            if page_size <= 0 or (page + 1) * page_size >= total:
                break
            page += 1
        return matches

    def _validate_instruct_interview_constraints(
        self,
        *,
        node_index: int,
        selector: Dict[str, Any],
        operators: List[Dict[str, Any]],
        type_archetypes: Dict[str, str],
        type_display_names: Dict[str, str],
        agent_type_map: Dict[str, str],
        agent_archetypes: Dict[str, str],
    ) -> None:
        """校验 instruct/interview operator 的 selector 搭配与 archetype 约束。"""

        llm_ops = [
            (op_index, op)
            for op_index, op in enumerate(operators)
            if isinstance(op, dict) and op.get("type") in {"instruct", "interview"}
        ]
        if not llm_ops:
            return

        selector_type = selector.get("type")
        if not isinstance(selector_type, str):
            raise ValueError(f"schedule.nodes[{node_index}].selector.type 必须是字符串")
        normalized_selector_type = selector_type.strip()

        if normalized_selector_type == "environment":
            raise ValueError(
                f"schedule.nodes[{node_index}] selector=environment 时禁止配置 instruct/interview operator"
            )

        if normalized_selector_type not in {"all_agents", "by_type", "by_archetype", "by_id"}:
            raise ValueError(
                f"schedule.nodes[{node_index}] 使用了未知或不受支持的 selector 类型 '{normalized_selector_type}'，无法与 instruct/interview 搭配"
            )

        if normalized_selector_type == "all_agents":
            non_llm_agents = [
                agent_id for agent_id, archetype in agent_archetypes.items() if archetype != "llm"
            ]
            if non_llm_agents:
                preview = ", ".join(non_llm_agents[:3])
                suffix = "..." if len(non_llm_agents) > 3 else ""
                raise ValueError(
                    f"schedule.nodes[{node_index}] selector=all_agents 仅支持 archetype 为 'llm' 的智能体，但 Agent Set 中存在非 llm 智能体：{preview}{suffix}"
                )
            return

        if normalized_selector_type == "by_type":
            agent_type = selector.get("agent_type")
            if not isinstance(agent_type, str) or not agent_type.strip():
                raise ValueError(
                    f"schedule.nodes[{node_index}].selector.agent_type 必须是非空字符串"
                )
            canonical_type = agent_type.strip()
            archetype = type_archetypes.get(canonical_type)
            if archetype != "llm":
                display = type_display_names.get(canonical_type, canonical_type)
                raise ValueError(
                    f"schedule.nodes[{node_index}] selector=by_type 指向的类型 '{display}' archetype='{archetype or '未知'}'，无法执行 instruct/interview"
                )
            return

        if normalized_selector_type == "by_archetype":
            archetype = selector.get("archetype")
            if not isinstance(archetype, str) or archetype.strip().lower() != "llm":
                raise ValueError(
                    f"schedule.nodes[{node_index}] selector=by_archetype 仅允许配置 archetype='llm' 时使用 instruct/interview"
                )
            return

        # selector = by_id
        agent_ids = selector.get("agent_ids")
        if not isinstance(agent_ids, list) or not agent_ids:
            raise ValueError(
                f"schedule.nodes[{node_index}].selector.agent_ids 必须是包含 Agent ID 的非空列表"
            )

        invalid_agents: List[str] = []
        missing_agents: List[str] = []
        for idx, raw_agent_id in enumerate(agent_ids):
            if not isinstance(raw_agent_id, str) or not raw_agent_id.strip():
                raise ValueError(
                    f"schedule.nodes[{node_index}].selector.agent_ids[{idx}] 必须是非空字符串"
                )
            agent_id = raw_agent_id.strip()
            agent_type = agent_type_map.get(agent_id)
            if agent_type is None:
                missing_agents.append(agent_id)
                continue
            archetype = type_archetypes.get(agent_type)
            if archetype != "llm":
                invalid_agents.append(agent_id)

        if missing_agents:
            preview = ", ".join(missing_agents[:3])
            suffix = "..." if len(missing_agents) > 3 else ""
            raise ValueError(
                f"schedule.nodes[{node_index}] selector=by_id 引用了不存在的智能体：{preview}{suffix}"
            )

        if invalid_agents:
            preview = ", ".join(invalid_agents[:3])
            suffix = "..." if len(invalid_agents) > 3 else ""
            raise ValueError(
                f"schedule.nodes[{node_index}] selector=by_id 仅支持 archetype='llm' 的智能体，但发现非 llm 实例：{preview}{suffix}"
            )
    async def _gather_allowed_logic_refs_async(self, dependencies: Dict[str, Any]) -> Dict[str, Any]:
        """根据 dependencies.logics 收集允许引用的 rule/behavior canonical id。"""

        if self._logics_service is None:
            return {"rules": set(), "behaviors": set(), "modules": set()}

        raw_modules = dependencies.get("logics", []) if isinstance(dependencies, dict) else []
        if raw_modules is None:
            raw_modules = []
        if not isinstance(raw_modules, list):
            raise ValueError("schedule.dependencies.logics 必须为字符串列表")

        modules: Set[str] = set()
        for idx, item in enumerate(raw_modules):
            if not isinstance(item, str) or not item.strip():
                raise ValueError(f"schedule.dependencies.logics[{idx}] 必须是非空字符串")
            modules.add(item.strip())

        rules: Set[str] = set()
        behaviors: Set[str] = set()
        functions_meta = await self._logics_service.list_all_functions_meta_async()
        for fn in functions_meta:
            module = fn.get("module_name")
            if modules and module not in modules:
                continue
            kind = fn.get("logic_kind")
            func_name = fn.get("func_name")
            if not module or not func_name or kind not in {"rule", "behavior"}:
                continue
            canonical = self._build_logic_canonical(module, kind, func_name)
            if canonical:
                target = rules if kind == "rule" else behaviors
                target.add(canonical)

        return {"rules": rules, "behaviors": behaviors, "modules": modules}

    def _gather_environment_capability_refs(self, env_type: str) -> Dict[str, Set[str]]:
        """根据环境类型收集可用的 env.* 能力引用。"""

        if self._environments_service is None or not env_type:
            return {"rules": set(), "behaviors": set(), "fovs": set(), "actions": set()}

        capabilities = self._environments_service.get_capabilities(env_type)
        rules = {
            f"env.{item['func_name']}"
            for item in capabilities.get("rules", [])
            if isinstance(item.get("func_name"), str) and item["func_name"].strip()
        }
        behaviors = {
            f"env.{item['func_name']}"
            for item in capabilities.get("behaviors", [])
            if isinstance(item.get("func_name"), str) and item["func_name"].strip()
        }
        fovs = {
            f"env.{item['func_name']}"
            for item in capabilities.get("fovs", [])
            if isinstance(item.get("func_name"), str) and item["func_name"].strip()
        }
        actions = {
            f"env.{item['func_name']}"
            for item in capabilities.get("actions", [])
            if isinstance(item.get("func_name"), str) and item["func_name"].strip()
        }
        return {"rules": rules, "behaviors": behaviors, "fovs": fovs, "actions": actions}

    async def _ensure_environment_exists_async(self, name: str) -> Optional[Dict[str, Any]]:
        if self._environment_assets_service is None:
            raise ValueError("EnvironmentAssetsService 未初始化，无法校验 dependencies.environment")
        try:
            return await self._environment_assets_service.get_env_async(name)
        except FileNotFoundError:
            pass

        # 回退到按 id/name 遍历
        env_summaries = await self._environment_assets_service.list_envs_async()
        for item in env_summaries:
            if item.get("name") == name or item.get("id") == name:
                try:
                    return await self._environment_assets_service.get_env_async(item.get("name", name))
                except FileNotFoundError:
                    continue
        raise ValueError(f"schedule.dependencies.environment 引用了不存在的 Environment 资产: {name}")

    async def _gather_logic_fov_refs_async(
        self,
        dependencies: Dict[str, Any],
        allowed_logic_refs: Dict[str, Set[str]],
    ) -> Dict[str, Set[str]]:
        """根据 dependencies.logics 收集可引用的 Logic FoV。"""

        if self._logics_service is None:
            return {"canonical": set(), "short": set()}

        declared_modules = set(allowed_logic_refs.get("modules") or set())
        if not declared_modules:
            raw_modules = dependencies.get("logics", []) if isinstance(dependencies, dict) else []
            if raw_modules is None:
                raw_modules = []
            if not isinstance(raw_modules, list):
                raise ValueError("schedule.dependencies.logics 必须为字符串列表")
            for item in raw_modules:
                if isinstance(item, str) and item.strip():
                    declared_modules.add(item.strip())

        functions_meta = await self._logics_service.list_all_functions_meta_async()
        canonical_ids: Set[str] = set()
        short_ids: Set[str] = set()

        for fn in functions_meta:
            if fn.get("logic_kind") != "fov":
                continue
            module_name = fn.get("module_name")
            if declared_modules and module_name not in declared_modules:
                continue
            canonical_id = fn.get("canonical_id") or ""
            func_name = fn.get("func_name") or ""
            if canonical_id:
                canonical_ids.add(canonical_id)
            if func_name:
                short_ids.add(func_name)

        return {"canonical": canonical_ids, "short": short_ids}

    def _gather_allowed_fov_refs(
        self,
        env_type: str,
        logic_fov_refs: Optional[Dict[str, Set[str]]] = None,
    ) -> Set[str]:
        """收集指定环境类型允许引用的 FoV canonical id，并合并 Logic FoV。"""

        if self._environments_service is None:
            allowed: Set[str] = set()
        else:
            schema = self._environments_service.get_schema(env_type)
            if not schema:
                raise ValueError(f"未知的环境类型: {env_type}")

            allowed = set()
            for item in schema.get("fovs", []):
                canonical_id = item.get("canonical_id")
                if isinstance(canonical_id, str) and canonical_id:
                    allowed.add(canonical_id)
                    # 支持短名引用
                    short_name = canonical_id.rsplit(".", maxsplit=1)[-1]
                    if short_name:
                        allowed.add(short_name)

            capabilities = self._environments_service.get_capabilities(env_type)
            for item in capabilities.get("fovs", []):
                func_name = item.get("func_name")
                if isinstance(func_name, str) and func_name.strip():
                    allowed.add(f"env.{func_name.strip()}")
                    allowed.add(func_name.strip())
        if logic_fov_refs:
            allowed.update(logic_fov_refs.get("canonical", set()))
            allowed.update(logic_fov_refs.get("short", set()))

        return allowed

    def _validate_logic_reference(
        self,
        canonical: str,
        allowed: Set[str],
        declared_modules: Set[str],
        field_path: str,
        logic_kind: str,
    ) -> None:
        if not canonical:
            raise ValueError(f"{field_path} 必须是非空字符串，格式应为 '<logic_module>.<func_name>'。")

        if canonical in allowed:
            return

        if allowed or declared_modules:
            raise ValueError(
                f"{logic_kind} 引用 '{canonical}' 未在 dependencies.logics 声明或模块不存在"
            )
        # 当没有 declared_modules 且没有 logics 服务信息时，跳过严格校验
        return

    @staticmethod
    def _normalize_operator_name(raw: Any) -> str:
        """统一 operator.name 写法；兼容历史 logics.* 路径。"""
        if not isinstance(raw, str):
            return ""
        normalized = raw.strip()
        if not normalized:
            return ""
        if normalized.startswith("logics."):
            parts = normalized.split(".")
            if len(parts) >= 4 and parts[2] in {"behaviors", "rules"}:
                module = parts[1]
                func_name = parts[-1]
                if module and func_name:
                    return f"{module}.{func_name}"
        return normalized

    @staticmethod
    def _build_logic_canonical(module: str, kind: str, func_name: str) -> str:
        if not module or not func_name:
            return ""
        return f"{module}.{func_name}"
