"""Agent Set 创建/更新工具的可组合处理函数。"""

from __future__ import annotations

import json
from copy import deepcopy
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple, Set

import jsonpatch

from core.services.agent_sets_service import AgentSetsService
from core.services.model_configuration_service import ModelConfigurationService
from core.utils import async_fs

from .handler_types import Correction, Issue, ValidationResult

_CHANGED_PATHS_ON_CREATE = ["/"]


async def process_agent_set_creation(
    *,
    name: str,
    types: List[Dict[str, Any]],
    agents: Optional[List[Dict[str, Any]]],
    description: str,
    tags: Optional[Iterable[str]],
    if_exists: str,
    upsert_by: str,
    set_id: Optional[str],
    service: AgentSetsService,
    model_config_service: Optional[ModelConfigurationService] = None,
) -> Dict[str, Any]:
    """封装 create_agent_set 的主要执行流程，便于测试与复用。"""
    validation = validate_agent_set_params(
        name=name,
        types=types,
        agents=agents,
        if_exists=if_exists,
        upsert_by=upsert_by,
        set_id=set_id,
    )
    if not validation.is_valid:
        message = _format_failure_message("参数校验失败", validation.errors)
        return _build_failure_payload(
            name=name,
            set_id=set_id,
            errors=validation.errors,
            warnings=validation.warnings,
            message=message,
            issues=[],
        )

    available_model_ids = _resolve_available_model_ids(model_config_service)
    issues = detect_potential_issues(
        types=types,
        agents=agents,
        available_model_ids=available_model_ids,
    )
    fatal_blockers = [
        issue for issue in issues if issue.severity == "fatal" and not issue.auto_correctable
    ]
    if fatal_blockers:
        errors = [issue.message for issue in fatal_blockers]
        message = _format_failure_message("发现阻断性问题", errors)
        return _build_failure_payload(
            name=name,
            set_id=set_id,
            errors=errors,
            warnings=_collect_warning_messages(validation.warnings, issues),
            message=message,
            issues=issues,
        )

    corrected_types, corrected_agents, corrections = auto_correct_issues(
        types=types,
        agents=agents,
        issues=issues,
        available_model_ids=available_model_ids,
    )

    try:
        summary = await service.create_set_with_components_async(
            name=name,
            description=description,
            tags=tags,
            types=corrected_types,
            agents=corrected_agents,
            set_id=set_id,
            if_exists=if_exists,
            upsert_by=upsert_by,
        )
    except ValueError as exc:
        errors = [str(exc)]
        message = _format_failure_message("底层服务拒绝了请求", errors)
        return _build_failure_payload(
            name=name,
            set_id=set_id,
            errors=errors,
            warnings=_collect_warning_messages(validation.warnings, issues),
            message=message,
            issues=issues,
        )

    message = format_creation_response(
        summary=summary,
        original_name=name,
        issues=issues,
        corrections=corrections,
    )
    warnings = _collect_warning_messages(validation.warnings, issues)
    return _build_success_payload(
        summary=summary,
        message=message,
        warnings=warnings,
        issues=issues,
        corrections=corrections,
    )


def validate_agent_set_params(
    *,
    name: str,
    types: List[Dict[str, Any]],
    agents: Optional[List[Dict[str, Any]]],
    if_exists: str,
    upsert_by: str,
    set_id: Optional[str],
) -> ValidationResult:
    """对最基础的参数进行快速校验，提前捕捉通用错误。"""
    errors: List[str] = []
    warnings: List[str] = []

    normalized_name = (name or "").strip()
    if not normalized_name:
        errors.append("Agent Set 的 name 不能为空")

    if not isinstance(types, list) or not types:
        errors.append("types 必须是非空列表")

    if agents is not None and not isinstance(agents, list):
        errors.append("agents 必须是列表")

    if if_exists not in {"error", "merge", "replace"}:
        errors.append("if_exists 仅支持 error / merge / replace")

    if upsert_by not in {"name", "id"}:
        errors.append("upsert_by 仅支持 name / id")

    if set_id is not None and not str(set_id).strip():
        errors.append("set_id 若提供必须是非空字符串")

    return ValidationResult(is_valid=not errors, errors=errors, warnings=warnings)


def detect_potential_issues(
    *,
    types: List[Dict[str, Any]],
    agents: Optional[List[Dict[str, Any]]],
    available_model_ids: Optional[Set[str]] = None,
) -> List[Issue]:
    """执行额外的引用与业务规则检测。"""
    issues: List[Issue] = []
    seen_type_ids: Dict[str, int] = {}
    type_ids: Set[str] = set()

    for index, item in enumerate(types or []):
        if not isinstance(item, dict):
            issues.append(
                Issue(
                    type="invalid_type_structure",
                    severity="fatal",
                    message=f"types[{index}] 不是合法对象",
                    location=f"types[{index}]",
                    auto_correctable=False,
                )
            )
            continue
        type_id = str(item.get("id") or "").strip()
        if not type_id:
            issues.append(
                Issue(
                    type="missing_type_id",
                    severity="fatal",
                    message=f"types[{index}] 缺少 id 字段",
                    location=f"types[{index}].id",
                    auto_correctable=False,
                )
            )
            continue
        if type_id in seen_type_ids:
            issues.append(
                Issue(
                    type="duplicate_type_id",
                    severity="fatal",
                    message=f"类型 id '{type_id}' 重复，请保持唯一。",
                    location=f"types[{index}].id",
                    auto_correctable=False,
                )
            )
        else:
            seen_type_ids[type_id] = index
            type_ids.add(type_id)

        archetype = str(item.get("archetype") or "").strip().lower()
        persona = item.get("persona")
        if archetype == "rule" and isinstance(persona, str) and persona.strip():
            issues.append(
                Issue(
                    type="rule_persona_warning",
                    severity="warning",
                    message=f"rule 类型 '{type_id}' 不应配置 persona，该字段将被忽视。",
                    location=f"types[{index}].persona",
                    auto_correctable=False,
                )
            )

        if isinstance(item.get("agents"), list):
            issues.append(
                Issue(
                    type="nested_agents",
                    severity="warning",
                    message=f"类型 '{type_id}' 内嵌了 agents，将自动迁移到顶层。",
                    location=f"types[{index}].agents",
                    auto_correctable=True,
                )
            )

        if available_model_ids is not None:
            model_id = item.get("model")
            if isinstance(model_id, str) and model_id.strip() and model_id not in available_model_ids:
                issues.append(
                    Issue(
                        type="invalid_model_reference",
                        severity="warning",
                        message=f"类型 '{type_id}' 引用了不存在的模型 '{model_id}'，将移除。",
                        location=f"types[{index}].model",
                        auto_correctable=True,
                    )
                )

    for index, agent in enumerate(agents or []):
        if not isinstance(agent, dict):
            issues.append(
                Issue(
                    type="invalid_agent_structure",
                    severity="fatal",
                    message=f"agents[{index}] 不是合法对象",
                    location=f"agents[{index}]",
                    auto_correctable=False,
                )
            )
            continue
        agent_type = str(agent.get("type") or "").strip()
        if not agent_type:
            issues.append(
                Issue(
                    type="missing_agent_type",
                    severity="fatal",
                    message=f"agents[{index}] 缺少 type 字段",
                    location=f"agents[{index}].type",
                    auto_correctable=False,
                )
            )
            continue
        if agent_type not in type_ids:
            issues.append(
                Issue(
                    type="unknown_agent_type",
                    severity="fatal",
                    message=f"Agent 引用了未定义的类型 '{agent_type}'",
                    location=f"agents[{index}].type",
                    auto_correctable=False,
                )
            )

        if available_model_ids is not None:
            model_id = agent.get("model")
            if isinstance(model_id, str) and model_id.strip() and model_id not in available_model_ids:
                issues.append(
                    Issue(
                        type="invalid_model_reference",
                        severity="warning",
                        message=f"Agent 引用了不存在的模型 '{model_id}'，将移除。",
                        location=f"agents[{index}].model",
                        auto_correctable=True,
                    )
                )

    return issues


def auto_correct_issues(
    *,
    types: List[Dict[str, Any]],
    agents: Optional[List[Dict[str, Any]]],
    issues: Sequence[Issue],
    available_model_ids: Optional[Set[str]] = None,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Correction]]:
    """根据检测信息执行自动纠错，尽量保证输入结构可被 service 接受。"""
    corrected_types = deepcopy(types or [])
    corrected_agents = deepcopy(list(agents or []))
    corrections: List[Correction] = []

    relocated_agents, relocation_corrections = _relocate_nested_agents(corrected_types)
    if relocated_agents:
        corrected_agents.extend(relocated_agents)
    corrections.extend(relocation_corrections)

    if available_model_ids:
        corrections.extend(
            _strip_invalid_models_from_types(corrected_types, available_model_ids)
        )
        corrections.extend(
            _strip_invalid_models_from_agents(corrected_agents, available_model_ids)
        )

    return corrected_types, corrected_agents, corrections


def format_creation_response(
    *,
    summary: Dict[str, Any],
    original_name: str,
    issues: Sequence[Issue],
    corrections: Sequence[Correction],
) -> str:
    """格式化成功提示文本，包含警告与自动修复摘要。"""
    set_name = summary.get("name") or original_name or summary.get("id") or "(未命名)"
    set_identifier = summary.get("id") or "(未知ID)"
    renamed_from = summary.get("renamed_from")
    rename_hint = ""
    if renamed_from and renamed_from != set_name:
        rename_hint = (
            f"（原始请求名称 '{renamed_from}' 已被占用，系统自动改用 '{set_name}'）"
        )

    message_lines = [
        f"Agent Set '{set_name}' 创建成功（ID：{set_identifier}）。{rename_hint}".rstrip(),
        "接下来可为该集合规划 Logic 或 Schedule。",
    ]

    warning_messages = [issue.message for issue in issues if issue.severity == "warning"]
    if warning_messages:
        message_lines.append("⚠️ 警告：")
        message_lines.extend(f"- {item}" for item in warning_messages)

    if corrections:
        message_lines.append("🛠️ 自动修复：")
        for correction in corrections:
            message_lines.append(f"- {correction.description}")

    return "\n".join(message_lines).strip()


def _collect_warning_messages(
    validation_warnings: Sequence[str],
    issues: Sequence[Issue],
) -> List[str]:
    warnings = list(validation_warnings)
    warnings.extend(issue.message for issue in issues if issue.severity == "warning")
    # 去重以减少重复提示
    unique: List[str] = []
    seen: Set[str] = set()
    for item in warnings:
        if item in seen:
            continue
        seen.add(item)
        unique.append(item)
    return unique


def _resolve_available_model_ids(
    model_config_service: Optional[ModelConfigurationService],
) -> Optional[Set[str]]:
    if model_config_service is None:
        return None
    try:
        available = model_config_service.get_available_models()
    except Exception:
        # 模型服务属于辅助能力，读取失败时降级为 None
        return None
    return set(available.keys())


def _relocate_nested_agents(types: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], List[Correction]]:
    """将误放在类型内部的 agents 迁出到顶层。"""
    relocated: List[Dict[str, Any]] = []
    corrections: List[Correction] = []

    for index, item in enumerate(types):
        if not isinstance(item, dict):
            continue
        embedded = item.pop("agents", None)
        if not isinstance(embedded, list) or not embedded:
            continue
        type_id = item.get("id")
        migrated_count = 0
        for agent in embedded:
            if not isinstance(agent, dict):
                continue
            migrated = deepcopy(agent)
            if not migrated.get("type") and type_id:
                migrated["type"] = type_id
            relocated.append(migrated)
            migrated_count += 1
        corrections.append(
            Correction(
                type="agents_relocated",
                original={"type_index": index},
                corrected={"moved_agents": migrated_count},
                description=f"已将类型 '{type_id or index}' 中的 {migrated_count} 个 agents 迁移到顶层。",
            )
        )
    return relocated, corrections


def _strip_invalid_models_from_types(
    types: List[Dict[str, Any]],
    available_model_ids: Set[str],
) -> List[Correction]:
    corrections: List[Correction] = []
    for index, item in enumerate(types):
        if not isinstance(item, dict):
            continue
        model_id = item.get("model")
        if not isinstance(model_id, str) or not model_id.strip():
            continue
        if model_id in available_model_ids:
            continue
        item.pop("model", None)
        corrections.append(
            Correction(
                type="model_removed",
                original={"type_index": index, "model": model_id},
                corrected={"model": None},
                description=f"类型 '{item.get('id')}' 使用的非法模型 '{model_id}' 已移除。",
            )
        )
    return corrections


def _strip_invalid_models_from_agents(
    agents: List[Dict[str, Any]],
    available_model_ids: Set[str],
) -> List[Correction]:
    corrections: List[Correction] = []
    for index, agent in enumerate(agents):
        if not isinstance(agent, dict):
            continue
        model_id = agent.get("model")
        if not isinstance(model_id, str) or not model_id.strip():
            continue
        if model_id in available_model_ids:
            continue
        agent.pop("model", None)
        corrections.append(
            Correction(
                type="model_removed",
                original={"agent_index": index, "model": model_id},
                corrected={"model": None},
                description=f"Agent（index={index}）使用的非法模型 '{model_id}' 已移除。",
            )
        )
    return corrections


def _build_failure_payload(
    *,
    name: str,
    set_id: Optional[str],
    errors: Sequence[str],
    warnings: Sequence[str],
    message: str,
    issues: Sequence[Issue],
) -> Dict[str, Any]:
    return {
        "kind": "agent_sets",
        "status": "failed",
        "set_id": set_id,
        "name": name,
        "message": message,
        "errors": list(errors),
        "warnings": list(warnings),
        "summary": None,
        "details": {
            "issues": [issue.to_dict() for issue in issues],
            "corrections": [],
            "changed_paths": [],
        },
    }


def _build_success_payload(
    *,
    summary: Dict[str, Any],
    message: str,
    warnings: Sequence[str],
    issues: Sequence[Issue],
    corrections: Sequence[Correction],
) -> Dict[str, Any]:
    return {
        "kind": "agent_sets",
        "status": "success",
        "set_id": summary.get("id"),
        "name": summary.get("name"),
        "message": message,
        "errors": [],
        "warnings": list(warnings),
        "summary": summary,
        "details": {
            "issues": [issue.to_dict() for issue in issues],
            "corrections": [correction.to_dict() for correction in corrections],
            "changed_paths": list(_CHANGED_PATHS_ON_CREATE),
        },
    }


def _format_failure_message(reason: str, errors: Sequence[str]) -> str:
    lines = [f"Agent Set 创建失败：{reason}。"]
    for error in errors:
        lines.append(f"- {error}")
    return "\n".join(lines).strip()


# ---------------------------------------------------------------------------
# Patch 处理
# ---------------------------------------------------------------------------
async def process_agent_set_patch(
    *,
    set_id: str,
    name_hint: Optional[str],
    patches: List[Dict[str, Any]],
    service: AgentSetsService,
    model_config_service: Optional[ModelConfigurationService],
    return_detail: bool,
    types_page: int,
    types_page_size: int,
    agents_page: int,
    agents_page_size: int,
) -> Dict[str, Any]:
    try:
        current_payload = await _load_full_agent_set(service, set_id)
    except FileNotFoundError:
        not_found = f"Agent Set '{set_id}' 不存在。"
        message = _format_patch_failure_message("目标不存在", [not_found])
        return _build_failure_payload(
            name=name_hint or set_id,
            set_id=set_id,
            errors=[not_found],
            warnings=[],
            message=message,
            issues=[],
        )

    try:
        patch_obj = jsonpatch.JsonPatch(list(patches or []))
    except (jsonpatch.JsonPatchException, ValueError) as exc:
        message = _format_patch_failure_message("补丁解析失败", [str(exc)])
        return _build_failure_payload(
            name=name_hint or set_id,
            set_id=set_id,
            errors=[str(exc)],
            warnings=[],
            message=message,
            issues=[],
        )

    try:
        patched_payload = patch_obj.apply(deepcopy(current_payload), in_place=False)
    except Exception as exc:
        message = _format_patch_failure_message("补丁应用失败", [str(exc)])
        return _build_failure_payload(
            name=name_hint or set_id,
            set_id=set_id,
            errors=[str(exc)],
            warnings=[],
            message=message,
            issues=[],
        )

    if not isinstance(patched_payload, dict):
        error_msg = "Agent Set payload 必须是对象。"
        message = _format_patch_failure_message("结构非法", [error_msg])
        return _build_failure_payload(
            name=name_hint or set_id,
            set_id=set_id,
            errors=[error_msg],
            warnings=[],
            message=message,
            issues=[],
        )

    structure_issues: List[Issue] = []
    types_payload = patched_payload.get("types")
    if not isinstance(types_payload, list):
        structure_issues.append(
            Issue(
                type="invalid_types",
                severity="fatal",
                message="types 字段必须是数组。",
                location="types",
                auto_correctable=False,
            )
        )
        types_payload = []

    agents_payload_raw = patched_payload.get("agents")
    if agents_payload_raw is None:
        agents_payload: List[Dict[str, Any]] = []
    elif isinstance(agents_payload_raw, list):
        agents_payload = agents_payload_raw
    else:
        structure_issues.append(
            Issue(
                type="invalid_agents",
                severity="fatal",
                message="agents 字段必须是数组。",
                location="agents",
                auto_correctable=False,
            )
        )
        agents_payload = []

    if structure_issues:
        message = _format_patch_failure_message("结构校验失败", [issue.message for issue in structure_issues])
        return _build_failure_payload(
            name=name_hint or set_id,
            set_id=set_id,
            errors=[issue.message for issue in structure_issues],
            warnings=[],
            message=message,
            issues=structure_issues,
        )

    available_model_ids = _resolve_available_model_ids(model_config_service)
    detected_issues = detect_potential_issues(
        types=list(types_payload or []),
        agents=list(agents_payload or []),
        available_model_ids=available_model_ids,
    )
    all_issues: List[Issue] = structure_issues + detected_issues
    fatal_blockers = [issue for issue in all_issues if issue.severity == "fatal" and not issue.auto_correctable]
    if fatal_blockers:
        message = _format_patch_failure_message("发现阻断性问题", [issue.message for issue in fatal_blockers])
        return _build_failure_payload(
            name=name_hint or set_id,
            set_id=set_id,
            errors=[issue.message for issue in fatal_blockers],
            warnings=[],
            message=message,
            issues=all_issues,
        )

    corrected_types, corrected_agents, corrections = auto_correct_issues(
        types=list(types_payload or []),
        agents=list(agents_payload or []),
        issues=all_issues,
        available_model_ids=available_model_ids,
    )

    corrected_payload = deepcopy(patched_payload)
    corrected_payload["types"] = corrected_types
    corrected_payload["agents"] = corrected_agents

    correction_ops: List[Dict[str, Any]] = []
    if corrected_payload != patched_payload:
        correction_ops = jsonpatch.make_patch(patched_payload, corrected_payload).patch

    combined_patches = list(patches or [])
    if correction_ops:
        combined_patches.extend(correction_ops)

    try:
        service_result = await service.apply_patches_async(
            set_id,
            combined_patches,
            return_detail=return_detail,
            types_page=types_page,
            types_page_size=types_page_size,
            agents_page=agents_page,
            agents_page_size=agents_page_size,
        )
    except Exception as exc:
        message = _format_patch_failure_message("服务更新失败", [str(exc)])
        return _build_failure_payload(
            name=name_hint or set_id,
            set_id=set_id,
            errors=[str(exc)],
            warnings=[],
            message=message,
            issues=all_issues,
        )

    detail_payload: Optional[Dict[str, Any]] = None
    if return_detail:
        detail_payload = service_result
        summary_payload = _derive_summary_from_detail(service_result)
    else:
        summary_payload = service_result

    message = _format_patch_success_message(summary_payload, combined_patches)
    warnings = _collect_warning_messages([], all_issues)
    payload = _build_success_payload(
        summary=summary_payload,
        message=message,
        warnings=warnings,
        issues=all_issues,
        corrections=corrections,
    )
    if detail_payload is not None:
        payload["detail"] = detail_payload
    payload["details"] = {
        "issues": [issue.to_dict() for issue in all_issues],
        "corrections": [correction.to_dict() for correction in corrections],
        "changed_paths": list(_CHANGED_PATHS_ON_CREATE),
    }
    return payload


async def _load_full_agent_set(service: AgentSetsService, set_id: str) -> Dict[str, Any]:
    path = service.sets_dir / f"{set_id}.json"
    if not path.exists():
        raise FileNotFoundError(set_id)
    text = await async_fs.read_text(path)
    return json.loads(text)


def _derive_summary_from_detail(detail: Dict[str, Any]) -> Dict[str, Any]:
    version = detail.get("version") or {}
    metadata = detail.get("metadata") or {}
    types_total = detail.get("counts", {}).get("types")
    agents_total = detail.get("counts", {}).get("agents")
    return {
        "id": version.get("id"),
        "name": version.get("name"),
        "description": version.get("description"),
        "tags": list(metadata.get("tags", []) or []),
        "num_types": types_total,
        "num_agents": agents_total,
        "updated_at": version.get("updated_at"),
    }


def _format_patch_failure_message(reason: str, errors: Sequence[str]) -> str:
    lines = [f"Agent Set 更新失败：{reason}。"]
    for error in errors:
        lines.append(f"- {error}")
    return "\n".join(lines).strip()


def _format_patch_success_message(
    summary: Dict[str, Any],
    patches: Sequence[Dict[str, Any]],
) -> str:
    set_name = summary.get("name") or summary.get("id") or "(unknown)"
    changed_paths = _collect_patch_paths(patches)
    changed_desc = f"修改路径：{', '.join(changed_paths)}" if changed_paths else ""
    lines = [f"Agent Set '{set_name}' 更新成功。{changed_desc}".rstrip()]
    return "\n".join(line for line in lines if line).strip()


def _collect_patch_paths(patches: Sequence[Dict[str, Any]]) -> List[str]:
    paths: Set[str] = set()
    for patch in patches:
        if not isinstance(patch, dict):
            continue
        path = patch.get("path")
        if isinstance(path, str) and path:
            paths.add(path)
        if patch.get("op") in {"move", "copy"}:
            from_path = patch.get("from")
            if isinstance(from_path, str) and from_path:
                paths.add(from_path)
    return sorted(paths)