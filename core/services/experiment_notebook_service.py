"""Experiment Notebook 服务：从冻结快照构建易读的实验摘要。"""

from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

import yaml


def _ensure_exists(path: Path) -> None:
    if not path.exists():
        raise FileNotFoundError(f"实验快照缺少必要文件: {path.name}")


def _read_text(path: Path) -> str:
    with path.open("r", encoding="utf-8") as fh:
        return fh.read()


async def _read_json(path: Path) -> Dict[str, Any]:
    _ensure_exists(path)

    def _load() -> Dict[str, Any]:
        payload = json.loads(_read_text(path))
        if not isinstance(payload, dict):
            raise ValueError(f"{path.name} 必须是 JSON 对象")
        return payload

    return await asyncio.to_thread(_load)


async def _read_yaml(path: Path) -> Dict[str, Any]:
    _ensure_exists(path)

    def _load() -> Dict[str, Any]:
        payload = yaml.safe_load(_read_text(path)) or {}
        if not isinstance(payload, dict):
            raise ValueError(f"{path.name} 必须是 YAML 对象")
        return payload

    return await asyncio.to_thread(_load)


def _format_datetime(value: Optional[str]) -> Optional[str]:
    if not value or not isinstance(value, str):
        return None
    candidate = value.strip()
    if not candidate:
        return None
    try:
        if candidate.endswith("Z"):
            candidate = candidate[:-1] + "+00:00"
        dt = datetime.fromisoformat(candidate)
        localized = dt.astimezone(timezone.utc)
        return localized.strftime("%Y-%m-%d %H:%M")
    except Exception:
        return value


def _slug(value: Optional[str]) -> str:
    if not value:
        return ""
    return value.strip()


def _friendly_selector(selector: Dict[str, Any], *, type_lookup: Dict[str, str]) -> str:
    selector_type = selector.get("type")
    if selector_type == "all_agents":
        return "所有参与者"
    if selector_type == "environment":
        return "环境系统"
    if selector_type == "by_type":
        agent_type = selector.get("agent_type")
        if isinstance(agent_type, str) and agent_type.strip():
            display = type_lookup.get(agent_type.strip(), agent_type.strip())
            return f"所有{display}"
    if selector_type == "by_archetype":
        archetype = selector.get("archetype")
        if isinstance(archetype, str) and archetype.strip():
            return f"{archetype.strip()} 原型成员"
    if selector_type == "by_id":
        ids = selector.get("agent_ids") or []
        if isinstance(ids, list):
            readable = ", ".join(str(item) for item in ids[:3])
            suffix = "…" if len(ids) > 3 else ""
            return f"指定角色: {readable}{suffix}"
    return "未识别对象"


def _friendly_operator(operator: Dict[str, Any]) -> Tuple[str, str]:
    op_type = operator.get("type")
    if op_type == "instruct":
        return "进行指令任务", str(operator.get("instruction") or operator.get("content") or "")
    if op_type == "interview":
        survey = operator.get("survey") or operator.get("question")
        detail = f"问卷：{survey}" if survey else ""
        return "完成问卷调查", detail
    if op_type == "rule":
        name = operator.get("name")
        detail = f"执行规则：{name}" if name else ""
        return "执行规则", detail
    if isinstance(op_type, str):
        return op_type, ""
    return "未知操作", ""


def _default_icon(type_name: str) -> str:
    mapping = {
        "journalist": "📰",
        "influencer": "⭐",
        "ordinary_user": "👤",
    }
    normalized = (type_name or "").strip().lower()
    return mapping.get(normalized, "👤")


def _pick_examples(agent_ids: Iterable[str], limit: int = 3) -> List[str]:
    ids: List[str] = []
    for agent_id in agent_ids:
        if not isinstance(agent_id, str):
            continue
        candidate = agent_id.strip()
        if not candidate:
            continue
        ids.append(candidate)
        if len(ids) >= limit:
            break
    return ids


@dataclass(slots=True)
class NotebookAsset:
    key: str
    path: str
    label: str
    format: str


class ExperimentNotebookService:
    """将实验快照转换为 Notebook 视图的服务。"""

    def __init__(self) -> None:
        self._base_assets = [
            NotebookAsset(key="metadata", path="metadata.json", label="实验元数据", format="json"),
            NotebookAsset(key="schedule", path="schedule.yaml", label="工作流配置", format="yaml"),
            NotebookAsset(key="agent_set", path="agent_set.json", label="智能体配置", format="json"),
            NotebookAsset(key="environment", path="environment.yaml", label="模拟空间配置", format="yaml"),
            NotebookAsset(key="config", path="config.yaml", label="运行配置", format="yaml"),
            NotebookAsset(key="runtime_models", path="runtime_models.json", label="模型配置", format="json"),
        ]

    async def build_notebook(
        self,
        *,
        experiment_root: Path,
        include_raw: bool = False,
        raw_asset_keys: Optional[Iterable[str]] = None,
    ) -> Dict[str, Any]:
        metadata = await _read_json(experiment_root / "metadata.json")
        schedule = await _read_yaml(experiment_root / "schedule.yaml")
        agent_set = await _read_json(experiment_root / "agent_set.json")
        environment = await _read_yaml(experiment_root / "environment.yaml")

        experiment_meta = self._build_meta(metadata, schedule)
        scenario = self._build_scenario(metadata, agent_set, environment)
        workflow = self._build_workflow(schedule, agent_set)
        technical_details = await self._build_technical_details(
            experiment_root,
            include_raw=include_raw,
            raw_asset_keys=set(raw_asset_keys or []),
        )

        data = {
            "experiment_meta": experiment_meta,
            "scenario": scenario,
            "workflow": workflow,
            "technical_details": technical_details,
        }
        # Trail Run 扩展
        if metadata.get("is_trail_run"):
            data["trail_run"] = self._build_trail(metadata, scenario)
        return data

    async def load_raw_asset(self, *, experiment_root: Path, asset_key: str) -> Dict[str, Any]:
        assets = await self._build_technical_details(experiment_root, include_raw=False, raw_asset_keys=set())
        all_assets = {entry["key"]: entry for entry in assets["available_assets"]}
        if asset_key not in all_assets:
            raise FileNotFoundError(f"未注册的实验资产: {asset_key}")
        asset = all_assets[asset_key]
        path = experiment_root / asset["path"]
        _ensure_exists(path)

        def _load() -> str:
            return _read_text(path)

        content = await asyncio.to_thread(_load)
        return {"key": asset_key, "format": asset["format"], "path": asset["path"], "content": content}

    def _build_meta(self, metadata: Dict[str, Any], schedule: Dict[str, Any]) -> Dict[str, Any]:
        desc = metadata.get("desc")
        if not isinstance(desc, str) or not desc.strip():
            candidate = schedule.get("desc")
            desc = candidate if isinstance(candidate, str) else ""
        created_at = metadata.get("created_at")
        created_at_display = _format_datetime(created_at)

        return {
            "experiment_id": _slug(metadata.get("experiment_id")),
            "experiment_name": _slug(metadata.get("experiment_name") or metadata.get("schedule_name")),
            "schedule_name": _slug(metadata.get("schedule_name")),
            "agent_set_name": _slug(metadata.get("agent_set_name")),
            "environment_name": _slug(metadata.get("environment_name")),
            "steps": metadata.get("steps"),
            "created_at": created_at,
            "created_at_display": created_at_display,
            "is_trail_run": bool(metadata.get("is_trail_run", False)),
            "description": desc,
            "trail_config": metadata.get("trail_config"),
            "trail_reduction": metadata.get("trail_reduction"),
        }

    def _build_scenario(
        self,
        metadata: Dict[str, Any],
        agent_set: Dict[str, Any],
        environment: Dict[str, Any],
    ) -> Dict[str, Any]:
        agents = agent_set.get("agents") or []
        types = agent_set.get("types") or []
        total = len([a for a in agents if isinstance(a, dict)])

        type_lookup: Dict[str, Dict[str, Any]] = {}
        for type_entry in types:
            tid = type_entry.get("id")
            if isinstance(tid, str) and tid.strip():
                type_lookup[tid.strip()] = type_entry

        grouped: Dict[str, List[Dict[str, Any]]] = {}
        for agent in agents:
            if not isinstance(agent, dict):
                continue
            t = agent.get("type")
            if not isinstance(t, str) or not t.strip():
                continue
            grouped.setdefault(t.strip(), []).append(agent)

        role_groups: List[Dict[str, Any]] = []
        for type_id, members in grouped.items():
            type_entry = type_lookup.get(type_id, {})
            display_name = type_entry.get("name") if isinstance(type_entry, dict) else None
            description = type_entry.get("description") if isinstance(type_entry, dict) else None
            persona = type_entry.get("persona") if isinstance(type_entry, dict) else None
            icon = _default_icon(type_id)
            examples = _pick_examples(agent.get("id") for agent in members if isinstance(agent, dict))
            role_groups.append(
                {
                    "type": type_id,
                    "display_name": display_name or type_id,
                    "description": description or "",
                    "persona": persona or "",
                    "icon": icon,
                    "count": len(members),
                    "examples": examples,
                }
            )
        role_groups.sort(key=lambda entry: entry["count"], reverse=True)

        env_type = environment.get("type")
        config = environment.get("config") if isinstance(environment.get("config"), dict) else {}
        initial_state = environment.get("initial_state")

        key_config: List[Dict[str, Any]] = []
        for key, value in (config or {}).items():
            key_config.append({"name": str(key), "value": value})

        scenario_title = metadata.get("experiment_name") or environment.get("display_name") or str(env_type or "实验")
        description = metadata.get("desc")
        if not isinstance(description, str) or not description.strip():
            description = environment.get("description") if isinstance(environment.get("description"), str) else ""

        return {
            "title": scenario_title,
            "description": description or "",
            "participants": {
                "total_count": total,
                "role_groups": role_groups,
            },
            "environment": {
                "type": env_type,
                "display_name": environment.get("display_name"),
                "description": environment.get("description") if isinstance(environment.get("description"), str) else "",
                "key_config": key_config,
                "initial_state": initial_state if isinstance(initial_state, dict) else {},
            },
        }

    def _build_workflow(self, schedule: Dict[str, Any], agent_set: Dict[str, Any]) -> Dict[str, Any]:
        nodes = schedule.get("nodes") or []
        types_lookup = {
            t.get("id"): t.get("name") or t.get("id")
            for t in agent_set.get("types") or []
            if isinstance(t, dict) and isinstance(t.get("id"), str)
        }
        steps: List[Dict[str, Any]] = []
        for idx, node in enumerate(nodes):
            if not isinstance(node, dict):
                continue
            selector = node.get("selector") if isinstance(node.get("selector"), dict) else {}
            operators = node.get("operators") if isinstance(node.get("operators"), list) else []
            primary = operators[0] if operators else {}
            action_display, detail_display = _friendly_operator(primary if isinstance(primary, dict) else {})
            steps.append(
                {
                    "step_number": idx + 1,
                    "node_id": node.get("id"),
                    "title": node.get("desc") or node.get("name") or node.get("id") or f"步骤 {idx + 1}",
                    "participants": _friendly_selector(selector, type_lookup=types_lookup),
                    "action": action_display,
                    "details": {
                        "primary_operator": primary,
                        "detail_display": detail_display,
                    },
                }
            )
        running_steps = schedule.get("running_steps")
        return {
            "summary": running_steps if isinstance(running_steps, list) else None,
            "steps": steps,
        }

    async def _build_technical_details(
        self,
        experiment_root: Path,
        *,
        include_raw: bool,
        raw_asset_keys: set[str],
    ) -> Dict[str, Any]:
        available_assets: List[Dict[str, Any]] = []
        for asset in self._base_assets:
            path = experiment_root / asset.path
            if not path.exists():
                continue
            available_assets.append(
                {
                    "key": asset.key,
                    "label": asset.label,
                    "path": asset.path,
                    "format": asset.format,
                }
            )

        logic_dir = experiment_root / "logics"
        if logic_dir.exists():
            for file_path in sorted(logic_dir.glob("*.py")):
                relative = file_path.relative_to(experiment_root)
                available_assets.append(
                    {
                        "key": f"logic:{relative.stem}",
                        "label": f"控制逻辑：{relative.stem}",
                        "path": relative.as_posix(),
                        "format": "python",
                    }
                )

        raw_assets: Dict[str, Any] = {}
        if include_raw:
            targets = raw_asset_keys or {entry["key"] for entry in available_assets}
            for key in targets:
                match = next((entry for entry in available_assets if entry["key"] == key), None)
                if match is None:
                    continue
                path = experiment_root / match["path"]
                _ensure_exists(path)
                raw_assets[key] = await asyncio.to_thread(lambda p=path: _read_text(p))

        return {
            "available_assets": available_assets,
            "raw_assets": raw_assets or None,
        }

    def _build_trail(self, metadata: Dict[str, Any], scenario: Dict[str, Any]) -> Dict[str, Any]:
        reduction = metadata.get("trail_reduction") or {}
        if not isinstance(reduction, dict):
            reduction = {}
        return {
            "summary": {
                "original_agent_count": reduction.get("original_agent_count"),
                "reduced_agent_count": reduction.get("reduced_agent_count"),
                "required_agent_ids": reduction.get("required_agent_ids") or [],
                "required_agent_types": reduction.get("required_agent_types") or [],
                "required_archetypes": reduction.get("required_archetypes") or [],
                "exceed_limit": reduction.get("exceed_limit"),
            },
            "role_groups": scenario.get("participants", {}).get("role_groups", []),
        }

