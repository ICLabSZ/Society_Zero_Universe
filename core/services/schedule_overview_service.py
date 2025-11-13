"""Schedule Overview 聚合服务。

职责：
- 读取 Schedule 及其依赖资产（Agent Set、Environment、Logics）。
- 聚合 Agent/Environment/Logics 维度的结构化信息。
- 分析 Schedule 中的能力使用关系，输出便于前端展示的摘要。
"""
from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple

from core.services.agent_sets_service import AgentSetsService, DEFAULT_LIST_PAGE_SIZE
from core.services.environment_assets_service import EnvironmentAssetsService
from core.services.environments_service import EnvironmentsService, PublicEnvInfo
from core.services.logics_service import LogicsService
from core.services.schedule_context_service import ScheduleContextService
from core.services.schedules_service import SchedulesService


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


def _schema_field_type(schema: Dict[str, Any]) -> str:
    if not isinstance(schema, dict):
        return "unknown"
    value = schema.get("type")
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        return "/".join(sorted(str(item) for item in value))
    return "unknown"


def _extract_schema_fields(
    schema: Dict[str, Any],
    *,
    source: str,
    type_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    properties = schema.get("properties")
    if not isinstance(properties, dict):
        return []
    fields: List[Dict[str, Any]] = []
    for name, definition in properties.items():
        if not isinstance(name, str):
            continue
        definition = definition or {}
        entry = {
            "name": name,
            "type": _schema_field_type(definition),
            "source": source,
        }
        if type_id:
            entry["type_id"] = type_id
        for key in ("agent_visible", "agent_editable", "env_managed", "description"):
            if key in definition:
                entry[key] = definition[key]
        fields.append(entry)
    return fields


def _extract_config_key_fields(
    schema: Dict[str, Any],
    current_values: Optional[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    if not isinstance(schema, dict):
        return []
    properties = schema.get("properties")
    if not isinstance(properties, dict):
        return []
    result: List[Dict[str, Any]] = []
    for name, definition in properties.items():
        if not isinstance(name, str):
            continue
        entry: Dict[str, Any] = {
            "name": name,
            "json_type": _schema_field_type(definition),
        }
        description = definition.get("description")
        if isinstance(description, str):
            entry["description"] = description
        if isinstance(current_values, dict) and name in current_values:
            entry["current_value"] = current_values[name]
        result.append(entry)
    return result


def _python_annotation_to_json(annotation: Optional[str]) -> str:
    if not annotation:
        return "string"
    lowered = annotation.lower()
    if lowered in {"str", "string"}:
        return "string"
    if lowered in {"int", "integer"}:
        return "integer"
    if lowered in {"float", "double", "decimal", "number"}:
        return "number"
    if lowered in {"bool", "boolean"}:
        return "boolean"
    if "list" in lowered or "tuple" in lowered or "sequence" in lowered:
        return "array"
    if "dict" in lowered or "mapping" in lowered:
        return "object"
    return "string"


def _build_parameters_schema_from_metadata(params: List[Dict[str, Any]]) -> Dict[str, Any]:
    properties: Dict[str, Any] = {}
    required: List[str] = []
    for param in params or []:
        if param.get("is_injected"):
            continue
        name = param.get("name")
        if not isinstance(name, str) or not name:
            continue
        schema_entry: Dict[str, Any] = {
            "type": _python_annotation_to_json(param.get("type")),
        }
        if "description" in param and isinstance(param["description"], str):
            schema_entry["description"] = param["description"]
        if "default" in param:
            schema_entry["default"] = param["default"]
        properties[name] = schema_entry
        if not param.get("optional", False):
            required.append(name)
    schema: Dict[str, Any] = {
        "type": "object",
        "properties": properties,
        "additionalProperties": True,
    }
    if required:
        schema["required"] = required
    return schema


def _index_logic_functions(
    module_payloads: List[Dict[str, Any]]
) -> Dict[str, Dict[str, Any]]:
    index: Dict[str, Dict[str, Any]] = {}
    for payload in module_payloads:
        module = payload.get("module_name")
        for fn in payload.get("functions", []):
            func_name = fn.get("func_name")
            if not module or not func_name:
                continue
            canonical = f"{module}.{func_name}"
            entry = dict(fn)
            entry["parameters_schema"] = _build_parameters_schema_from_metadata(fn.get("parameters", []))
            index[canonical] = entry
    return index


def _memory_actions_meta() -> List[Dict[str, Any]]:
    return [
        {
            "canonical_id": "memory.remember",
            "name": "remember",
            "description": "Store information into episodic memory.",
            "parameters_schema": {
                "type": "object",
                "properties": {
                    "content": {"type": "string"},
                    "importance": {"type": "number", "default": 3.0},
                    "metadata": {"type": "object"},
                },
                "required": ["content"],
                "additionalProperties": False,
            },
            "tags": ["memory", "storage"],
            "source": "builtin",
        },
        {
            "canonical_id": "memory.recall",
            "name": "recall",
            "description": "Retrieve relevant memories based on a query.",
            "parameters_schema": {
                "type": "object",
                "properties": {
                    "query": {"type": "string"},
                    "top_k": {"type": "integer", "default": 5},
                },
                "required": ["query"],
                "additionalProperties": False,
            },
            "tags": ["memory", "retrieval"],
            "source": "builtin",
        },
    ]


@dataclass(frozen=True)
class _ScheduleDependencies:
    agent_set: str
    environment: str
    logics: List[str]


class ScheduleOverviewService:
    """聚合 Schedule 所需的全景视图。"""

    def __init__(
        self,
        schedules_service: SchedulesService,
        agent_sets_service: AgentSetsService,
        environments_service: EnvironmentsService,
        environment_assets_service: EnvironmentAssetsService,
        logics_service: LogicsService,
        schedule_context_service: ScheduleContextService,
    ) -> None:
        self._schedules = schedules_service
        self._agent_sets = agent_sets_service
        self._environments = environments_service
        self._environment_assets = environment_assets_service
        self._logics = logics_service
        self._schedule_context = schedule_context_service

    async def get_schedule_overview_async(self, schedule_name: str) -> Dict[str, Any]:
        schedule = await self._schedules.get_async(schedule_name)
        deps = self._parse_dependencies(schedule.get("dependencies"))

        agent_set_detail = await self._load_agent_set(deps.agent_set)
        environment_asset = await self._environment_assets.load_env_payload_async(deps.environment)
        environment_meta = self._find_environment_meta(environment_asset.get("type"))
        logic_modules = await self._load_logic_modules(deps.logics)
        logic_index = _index_logic_functions(logic_modules)

        context = await self._schedule_context.get_schedule_context_async()

        schedule_info = self._build_schedule_info(schedule, deps)
        agents_info = self._build_agents_info(agent_set_detail, environment_meta, context, logic_index)
        environment_info = self._build_environment_info(environment_asset, environment_meta)
        logics_info = self._build_logics_info(logic_modules)
        usage_analysis = self._build_usage_analysis(schedule, agents_info, environment_info, logic_index)

        return {
            "schedule": schedule_info,
            "agents": agents_info,
            "environment": environment_info,
            "logics": logics_info,
            "usage_analysis": usage_analysis,
        }

    # ------------------------------------------------------------------ #
    # 依赖加载
    # ------------------------------------------------------------------ #

    def _parse_dependencies(self, raw: Any) -> _ScheduleDependencies:
        if not isinstance(raw, dict):
            raise ValueError("schedule.dependencies 必须为对象")
        agent_set = raw.get("agent_set")
        environment = raw.get("environment")
        logics = raw.get("logics", [])
        if not isinstance(agent_set, str) or not agent_set.strip():
            raise ValueError("schedule.dependencies.agent_set 必须是非空字符串")
        if not isinstance(environment, str) or not environment.strip():
            raise ValueError("schedule.dependencies.environment 必须是非空字符串")
        if logics is None:
            logics = []
        if not isinstance(logics, list) or any(not isinstance(item, str) for item in logics):
            raise ValueError("schedule.dependencies.logics 必须为字符串列表")
        normalized_logics = [item.strip() for item in logics if isinstance(item, str) and item.strip()]
        return _ScheduleDependencies(
            agent_set=agent_set.strip(),
            environment=environment.strip(),
            logics=normalized_logics,
        )

    async def _load_agent_set(self, identifier: str) -> Dict[str, Any]:
        async def _load(set_id: str) -> Dict[str, Any]:
            detail = await self._agent_sets.get_set_detail_async(
                set_id,
                types_page_size=0,
                agents_page_size=0,
            )
            return detail

        try:
            return await _load(identifier)
        except FileNotFoundError:
            pass

        page = 0
        page_size = DEFAULT_LIST_PAGE_SIZE
        candidates: List[str] = []
        while True:
            page_items, total = await self._agent_sets.list_set_summaries_async(page=page, page_size=page_size)
            for item in page_items:
                item_id = item.get("id")
                item_name = item.get("name")
                if identifier == item_id or identifier == item_name:
                    if isinstance(item_id, str) and item_id.strip():
                        candidates.append(item_id.strip())
            if page_size <= 0 or (page + 1) * page_size >= total:
                break
            page += 1
        for candidate in candidates:
            try:
                return await _load(candidate)
            except FileNotFoundError:
                continue
        raise FileNotFoundError(f"Agent Set '{identifier}' not found")

    def _find_environment_meta(self, type_name: Any) -> PublicEnvInfo:
        if not isinstance(type_name, str) or not type_name.strip():
            raise ValueError("Environment 资产缺少有效的 type 字段")
        type_key = type_name.strip()
        types = self._environments.list_types()
        info = types.get(type_key)
        if info is None:
            raise ValueError(f"Environment 类型 '{type_key}' 未注册")
        return info

    async def _load_logic_modules(self, identifiers: Iterable[str]) -> List[Dict[str, Any]]:
        modules: List[Dict[str, Any]] = []
        seen: Set[str] = set()
        for identifier in identifiers:
            try:
                canonical, payload = await self._logics.load_module_payload_async(identifier)
            except FileNotFoundError:
                raise ValueError(f"Logic 模块 '{identifier}' 不存在")
            if canonical in seen:
                continue
            seen.add(canonical)
            modules.append(payload)
        return modules

    # ------------------------------------------------------------------ #
    # 维度组装
    # ------------------------------------------------------------------ #

    def _build_schedule_info(self, schedule: Dict[str, Any], deps: _ScheduleDependencies) -> Dict[str, Any]:
        name = str(schedule.get("name") or deps.agent_set or "schedule")
        schedule_id = schedule.get("id") or f"schedule_{_slugify(name)}"
        nodes = schedule.get("nodes") or []
        return {
            "name": name,
            "id": schedule_id,
            "nodes_count": len(nodes) if isinstance(nodes, list) else 0,
            "dependencies": {
                "agent_set": deps.agent_set,
                "environment": deps.environment,
                "logics": deps.logics,
            },
        }

    def _build_agents_info(
        self,
        agent_set_detail: Dict[str, Any],
        environment_meta: PublicEnvInfo,
        context: Dict[str, Any],
        logic_index: Dict[str, Dict[str, Any]],
    ) -> Dict[str, Any]:
        types_data = agent_set_detail.get("types_page", {}).get("items", []) or []
        agents_data = agent_set_detail.get("agents_page", {}).get("items", []) or []

        type_counts = Counter(agent.get("type") for agent in agents_data if isinstance(agent, dict))
        types_view: List[Dict[str, Any]] = []

        for type_def in types_data:
            type_id = type_def.get("id")
            if not isinstance(type_id, str):
                continue
            types_view.append(
                {
                    "id": type_id,
                    "name": type_def.get("name"),
                    "archetype": type_def.get("archetype"),
                    "persona": type_def.get("persona"),
                    "count": int(type_counts.get(type_id, 0)),
                }
            )

        type_schema_map: Dict[str, Dict[str, Any]] = {}
        for type_def in types_data:
            type_id = type_def.get("id")
            schema = type_def.get("state_schema") or {}
            if isinstance(type_id, str) and isinstance(schema, dict):
                type_schema_map[type_id] = schema

        env_managed_schema = environment_meta.agent_managed_fields_schema or {}

        from_type: Dict[str, Dict[str, Any]] = {}
        all_fields: List[Dict[str, Any]] = []
        for type_id, schema in type_schema_map.items():
            fields = _extract_schema_fields(schema, source="type", type_id=type_id)
            from_type[type_id] = {
                "schema": schema,
                "fields": [field["name"] for field in fields],
            }
            all_fields.extend(fields)

        env_fields = _extract_schema_fields(env_managed_schema, source="environment")
        all_fields.extend(env_fields)

        actions = self._collect_agent_actions(context, environment_meta.type, logic_index)

        return {
            "types": types_view,
            "state_schema": {
                "from_type": from_type,
                "from_environment": {
                    "schema": env_managed_schema,
                    "fields": [field["name"] for field in env_fields],
                    "environment_type": environment_meta.type,
                },
                "all_fields": all_fields,
            },
            "actions": actions,
        }

    def _collect_agent_actions(
        self,
        context: Dict[str, Any],
        environment_type: str,
        logic_index: Dict[str, Dict[str, Any]],
    ) -> Dict[str, Any]:
        memory_actions = _memory_actions_meta()

        env_actions: List[Dict[str, Any]] = []
        for action in context.get("actions", []):
            if action.get("source") != "environment":
                continue
            if action.get("environment_type") != environment_type:
                continue
            entry = {
                "canonical_id": action.get("canonical_id"),
                "name": action.get("name"),
                "description": action.get("description"),
                "parameters_schema": action.get("schema", {}),
                "tags": action.get("tags", []),
                "source": "environment",
            }
            env_actions.append(entry)

        logic_actions: List[Dict[str, Any]] = []
        for canonical, fn in logic_index.items():
            if fn.get("logic_kind") != "action":
                continue
            logic_actions.append(
                {
                    "canonical_id": canonical,
                    "name": fn.get("name"),
                    "description": fn.get("description"),
                    "parameters_schema": fn.get("parameters_schema") or {},
                    "tags": fn.get("tags", []),
                    "source": "logic",
                }
            )

        total_count = len(memory_actions) + len(env_actions) + len(logic_actions)
        return {
            "from_memory": memory_actions,
            "from_environment": env_actions,
            "from_logics": logic_actions,
            "total_count": total_count,
        }

    def _build_environment_info(
        self,
        environment_asset: Dict[str, Any],
        environment_meta: PublicEnvInfo,
    ) -> Dict[str, Any]:
        declared_schema = environment_asset.get("state_schema") or {}
        declared_fields = _extract_schema_fields(declared_schema, source="declared")

        builtin_fields = []
        for item in environment_meta.builtin_state_fields or []:
            if not isinstance(item, dict):
                continue
            builtin_fields.append(
                {
                    "name": item.get("name"),
                    "type": item.get("type"),
                    "description": item.get("description"),
                    "source": "builtin",
                }
            )

        all_fields = [
            {
                "name": field.get("name"),
                "type": field.get("type"),
                "source": "declared",
                "description": field.get("description"),
            }
            for field in declared_fields
        ] + builtin_fields

        capabilities = environment_meta.capabilities
        current_config = environment_asset.get("config")
        config_schema = environment_meta.config_schema

        return {
            "name": environment_asset.get("name"),
            "type": environment_asset.get("type"),
            "display_name": environment_meta.display_name,
            "config": {
                "schema": config_schema,
                "current_values": current_config,
                "key_fields": _extract_config_key_fields(config_schema, current_config if isinstance(current_config, dict) else None),
            },
            "state_schema": {
                "declared": {"schema": declared_schema, "fields": [field["name"] for field in declared_fields]},
                "builtin": {"fields": environment_meta.builtin_state_fields or []},
                "all_fields": all_fields,
            },
            "capabilities": {
                "actions": capabilities.get("actions", []),
                "fovs": capabilities.get("fovs", []),
                "rules": capabilities.get("rules", []),
                "behaviors": capabilities.get("behaviors", []),
            },
        }

    def _build_logics_info(self, logic_modules: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        modules: List[Dict[str, Any]] = []
        for payload in logic_modules:
            module_name = payload.get("module_name")
            metadata = payload.get("metadata", {}) or {}
            buckets = {
                "rules": [],
                "behaviors": [],
                "actions": [],
                "fovs": [],
                "selectors": [],
            }
            for fn in payload.get("functions", []) or []:
                kind = fn.get("logic_kind")
                target = buckets.get(f"{kind}s") if kind else None
                if target is None:
                    if kind == "behavior":
                        target = buckets["behaviors"]
                    elif kind == "rule":
                        target = buckets["rules"]
                    elif kind == "action":
                        target = buckets["actions"]
                    elif kind == "fov":
                        target = buckets["fovs"]
                    elif kind == "selector":
                        target = buckets["selectors"]
                if target is None:
                    continue
                target.append(
                    {
                        "canonical_id": f"{module_name}.{fn.get('func_name')}",
                        "name": fn.get("name"),
                        "description": fn.get("description"),
                        "parameters_schema": fn.get("parameters_schema") or {},
                        "tags": fn.get("tags", []),
                    }
                )
            modules.append(
                {
                    "module_name": module_name,
                    "display_name": metadata.get("display_name") or module_name,
                    "functions": buckets,
                }
            )
        return modules

    # ------------------------------------------------------------------ #
    # 使用关系分析
    # ------------------------------------------------------------------ #

    def _build_usage_analysis(
        self,
        schedule: Dict[str, Any],
        agents_info: Dict[str, Any],
        environment_info: Dict[str, Any],
        logic_index: Dict[str, Dict[str, Any]],
    ) -> Dict[str, Any]:
        nodes = schedule.get("nodes") or []
        if not isinstance(nodes, list):
            nodes = []

        action_lookup = self._index_actions(agents_info)
        fov_lookup = self._index_environment_capabilities(environment_info, "fovs")
        rule_lookup = self._index_environment_capabilities(environment_info, "rules")
        behavior_lookup = self._index_environment_capabilities(environment_info, "behaviors")
        logic_fov_lookup = {
            canonical: {
                "canonical_id": canonical,
                "name": fn.get("name"),
                "description": fn.get("description"),
                "source": "logic",
                "parameters_schema": fn.get("parameters_schema") or {},
            }
            for canonical, fn in logic_index.items()
            if fn.get("logic_kind") == "fov"
        }
        logic_rule_ids = {cid for cid, fn in logic_index.items() if fn.get("logic_kind") == "rule"}
        logic_behavior_ids = {cid for cid, fn in logic_index.items() if fn.get("logic_kind") == "behavior"}
        used_actions: Set[str] = set()
        used_fovs: Set[str] = set()
        used_rules: Set[str] = set()
        used_behaviors: Set[str] = set()
        used_selectors: Dict[str, int] = defaultdict(int)

        nodes_summary: List[Dict[str, Any]] = []

        all_action_ids = list(action_lookup.keys())

        for node in nodes:
            node_id = node.get("id")
            selector = node.get("selector", {}) or {}
            selector_type = selector.get("type")
            if isinstance(selector_type, str):
                used_selectors[selector_type] += 1

            operators_view: List[Dict[str, Any]] = []
            for op in node.get("operators", []) or []:
                op_type = op.get("type")
                op_id = op.get("id")
                entry: Dict[str, Any] = {
                    "id": op_id,
                    "type": op_type,
                }

                if op_type in {"instruct", "interview"}:
                    fovs = [
                        fov_id for fov_id in op.get("fovs", []) or [] if isinstance(fov_id, str)
                    ]
                    for fov_id in fovs:
                        used_fovs.add(fov_id)
                    if fovs:
                        entry["uses_fovs"] = fovs

                    action_tags = op.get("action_tags")
                    if not action_tags:
                        used_actions.update(all_action_ids)
                        entry["actions_unrestricted"] = True
                    else:
                        matched = self._match_actions_by_tags(action_tags, action_lookup)
                        used_actions.update(matched)
                        entry["uses_actions"] = sorted(matched)
                    if action_tags:
                        entry["action_tags"] = action_tags

                elif op_type == "rule":
                    func_ref = op.get("name")
                    if isinstance(func_ref, str):
                        normalized = func_ref.strip()
                        used_rules.add(normalized)
                        entry["function_ref"] = normalized

                elif op_type == "behavior":
                    func_ref = op.get("name")
                    if isinstance(func_ref, str):
                        normalized = func_ref.strip()
                        used_behaviors.add(normalized)
                        entry["function_ref"] = normalized

                operators_view.append(entry)

            nodes_summary.append(
                {
                    "node_id": node_id,
                    "selector_type": selector_type,
                    "operators": operators_view,
                }
            )

        unused_actions = sorted(set(all_action_ids) - used_actions)
        all_fov_ids = set(fov_lookup.keys()) | set(logic_fov_lookup.keys())
        unused_fovs = sorted(all_fov_ids - used_fovs)
        all_rule_ids = set(rule_lookup.keys()) | logic_rule_ids
        unused_rules = sorted(all_rule_ids - used_rules)
        all_behavior_ids = set(behavior_lookup.keys()) | logic_behavior_ids
        unused_behaviors = sorted(all_behavior_ids - used_behaviors)

        return {
            "used_capabilities": {
                "actions": [action_lookup[aid] for aid in sorted(used_actions) if aid in action_lookup],
                "fovs": [
                    (fov_lookup.get(fid) or logic_fov_lookup.get(fid))
                    for fid in sorted(used_fovs)
                    if (fov_lookup.get(fid) or logic_fov_lookup.get(fid))
                ],
                "rules": [self._resolve_rule_metadata(rule_lookup, logic_index, rid) for rid in sorted(used_rules)],
                "behaviors": [self._resolve_behavior_metadata(behavior_lookup, logic_index, bid) for bid in sorted(used_behaviors)],
                "selectors": [
                    {"type": selector, "used_count": count} for selector, count in sorted(used_selectors.items())
                ],
            },
            "unused_capabilities": {
                "actions": [action_lookup[aid] for aid in unused_actions],
                "fovs": [
                    (fov_lookup.get(fid) or logic_fov_lookup.get(fid))
                    for fid in unused_fovs
                    if (fov_lookup.get(fid) or logic_fov_lookup.get(fid))
                ],
                "rules": [self._resolve_rule_metadata(rule_lookup, logic_index, rid) for rid in unused_rules],
                "behaviors": [self._resolve_behavior_metadata(behavior_lookup, logic_index, bid) for bid in unused_behaviors],
            },
            "nodes_summary": nodes_summary,
        }

    def _index_actions(self, agents_info: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
        index: Dict[str, Dict[str, Any]] = {}
        for source_key in ("from_memory", "from_environment", "from_logics"):
            for action in agents_info.get("actions", {}).get(source_key, []) or []:
                cid = action.get("canonical_id")
                if isinstance(cid, str):
                    entry = dict(action)
                    entry["source"] = action.get("source") or source_key.replace("from_", "")
                    index[cid] = entry
        return index

    def _index_environment_capabilities(self, environment_info: Dict[str, Any], kind: str) -> Dict[str, Dict[str, Any]]:
        capabilities = environment_info.get("capabilities", {}).get(kind, []) or []
        index: Dict[str, Dict[str, Any]] = {}
        for cap in capabilities:
            canonical = cap.get("canonical_id") or f"env.{cap.get('func_name')}"
            if not isinstance(canonical, str):
                continue
            entry = dict(cap)
            entry["canonical_id"] = canonical
            entry.setdefault("source", "environment")
            index[canonical] = entry
        return index

    def _match_actions_by_tags(
        self,
        tags: Iterable[str],
        lookup: Dict[str, Dict[str, Any]],
    ) -> Set[str]:
        normalized = {tag.strip() for tag in tags if isinstance(tag, str) and tag.strip()}
        if not normalized:
            return set()
        matched: Set[str] = set()
        for canonical, meta in lookup.items():
            action_tags = {tag.strip() for tag in meta.get("tags", []) if isinstance(tag, str)}
            if action_tags & normalized:
                matched.add(canonical)
        return matched

    def _resolve_rule_metadata(
        self,
        env_rules: Dict[str, Dict[str, Any]],
        logic_index: Dict[str, Dict[str, Any]],
        canonical: str,
    ) -> Dict[str, Any]:
        if canonical in env_rules:
            return env_rules[canonical]
        if canonical in logic_index:
            fn = logic_index[canonical]
            return {
                "canonical_id": canonical,
                "name": fn.get("name"),
                "description": fn.get("description"),
                "source": "logic",
            }
        return {"canonical_id": canonical, "name": canonical, "source": "unknown"}

    def _resolve_behavior_metadata(
        self,
        env_behaviors: Dict[str, Dict[str, Any]],
        logic_index: Dict[str, Dict[str, Any]],
        canonical: str,
    ) -> Dict[str, Any]:
        if canonical in env_behaviors:
            return env_behaviors[canonical]
        if canonical in logic_index:
            fn = logic_index[canonical]
            return {
                "canonical_id": canonical,
                "name": fn.get("name"),
                "description": fn.get("description"),
                "source": "logic",
            }
        return {"canonical_id": canonical, "name": canonical, "source": "unknown"}
