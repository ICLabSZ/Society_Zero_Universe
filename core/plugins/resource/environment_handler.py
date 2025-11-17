"""Environment 创建工具的可组合处理器。"""

from __future__ import annotations

from copy import deepcopy
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

import jsonschema
import jsonpatch

from core.services.environment_assets_service import EnvironmentAssetsService
from core.services.environments_service import EnvironmentsService

from .handler_types import Correction, Issue, ValidationResult

_CHANGED_PATHS_ON_CREATE = ["/"]
_BANNED_SCHEMA_KEYS = {"$defs", "$ref", "oneOf", "anyOf", "allOf", "if", "then", "else"}


async def process_environment_creation(
    *,
    name: str,
    type_name: str,
    config: Dict[str, Any],
    state_schema: Optional[Dict[str, Any]],
    description: str,
    author: str,
    version: str,
    tags: Optional[Iterable[str]],
    service: EnvironmentAssetsService,
    env_schema_service: EnvironmentsService,
) -> Dict[str, Any]:
    """统一 orchestrator：校验 -> issue 检测 -> 自动修复 -> 调用服务。"""
    validation = validate_environment_params(
        name=name,
        type_name=type_name,
        config=config,
        state_schema=state_schema,
    )
    if not validation.is_valid:
        message = _format_failure_message("参数校验失败", validation.errors)
        return _build_failure_payload(
            name=name,
            env_id=None,
            errors=validation.errors,
            warnings=validation.warnings,
            message=message,
            issues=[],
        )

    registry_schema = env_schema_service.get_schema(type_name) or {}
    if not registry_schema:
        issues = detect_environment_issues(
            type_name=type_name,
            config=config,
            state_schema=state_schema,
            registry_schema=registry_schema,
            env_schema_service=env_schema_service,
        )
        errors = [issue.message for issue in issues]
        message = _format_failure_message("发现阻断性问题", errors)
        return _build_failure_payload(
            name=name,
            env_id=None,
            errors=errors,
            warnings=_collect_warnings(validation.warnings, issues),
            message=message,
            issues=issues,
        )

    normalized_config, normalized_state_schema, corrections = auto_correct_environment_payload(
        config=config,
        state_schema=state_schema,
        registry_schema=registry_schema,
    )
    issues = detect_environment_issues(
        type_name=type_name,
        config=normalized_config,
        state_schema=normalized_state_schema,
        registry_schema=registry_schema,
        env_schema_service=env_schema_service,
    )
    fatal_blockers = [issue for issue in issues if issue.severity == "fatal" and not issue.auto_correctable]
    if fatal_blockers:
        errors = [issue.message for issue in fatal_blockers]
        message = _format_failure_message("发现阻断性问题", errors)
        return _build_failure_payload(
            name=name,
            env_id=None,
            errors=errors,
            warnings=_collect_warnings(validation.warnings, issues),
            message=message,
            issues=issues,
        )

    try:
        summary = await service.create_env_async(
            {
                "name": name,
                "type": type_name,
                "config": normalized_config,
                "state_schema": normalized_state_schema,
                "description": description,
                "author": author,
                "version": version,
                "tags": list(tags or []),
            }
        )
    except ValueError as exc:
        errors = [str(exc)]
        message = _format_failure_message("底层服务拒绝了请求", errors)
        return _build_failure_payload(
            name=name,
            env_id=None,
            errors=errors,
            warnings=_collect_warnings(validation.warnings, issues),
            message=message,
            issues=issues,
        )

    message = format_creation_response(
        summary=summary,
        original_name=name,
        issues=issues,
        corrections=corrections,
    )
    warnings = _collect_warnings(validation.warnings, issues)
    return _build_success_payload(
        summary=summary,
        message=message,
        warnings=warnings,
        issues=issues,
        corrections=corrections,
    )


def validate_environment_params(
    *,
    name: str,
    type_name: str,
    config: Optional[Dict[str, Any]],
    state_schema: Optional[Dict[str, Any]],
) -> ValidationResult:
    errors: List[str] = []
    warnings: List[str] = []

    if not (name or "").strip():
        errors.append("environment name 不能为空")
    if not (type_name or "").strip():
        errors.append("environment type 不能为空")
    if not isinstance(config, dict):
        errors.append("config 必须是对象")
    if state_schema is not None and not isinstance(state_schema, dict):
        errors.append("state_schema 必须是对象或 None")

    return ValidationResult(is_valid=not errors, errors=errors, warnings=warnings)


def detect_environment_issues(
    *,
    type_name: str,
    config: Dict[str, Any],
    state_schema: Optional[Dict[str, Any]],
    registry_schema: Dict[str, Any],
    env_schema_service: EnvironmentsService,
) -> List[Issue]:
    issues: List[Issue] = []
    if not registry_schema:
        available = env_schema_service.list_all_schemas()
        candidates = ", ".join(sorted(available.keys())) or "暂无可用类型"
        issues.append(
            Issue(
                type="unknown_environment_type",
                severity="fatal",
                message=f"未知的环境类型 '{type_name}'。可用类型：{candidates}。请先调用 get_available_env_schemas() 查阅。",
                location="type",
                auto_correctable=False,
            )
        )
        return issues

    config_schema = registry_schema.get("config_schema") or {}
    try:
        jsonschema.validate(instance=config, schema=config_schema)
    except jsonschema.ValidationError as exc:
        issues.append(
            Issue(
                type="invalid_config",
                severity="fatal",
                message=f"config 校验失败：{exc.message}",
                location=_format_jsonschema_path(exc.path),
                auto_correctable=False,
            )
        )

    provided_state_schema = state_schema or registry_schema.get("state_schema") or {}
    banned_key = _detect_banned_schema_key(provided_state_schema)
    if banned_key:
        issues.append(
            Issue(
                type="state_schema_unsupported_feature",
                severity="fatal",
                message=f"state_schema 包含禁止的关键字: {banned_key}。请移除 $refs/oneOf 等高级特性。",
                location=f"state_schema/{banned_key}",
                auto_correctable=False,
            )
        )
    elif provided_state_schema.get("type") not in (None, "object"):
        issues.append(
            Issue(
                type="state_schema_invalid_type",
                severity="fatal",
                message="state_schema.type 只能是 'object' 或省略，避免写入非对象结构。",
                location="state_schema/type",
                auto_correctable=False,
            )
        )
    return issues


def auto_correct_environment_payload(
    *,
    config: Dict[str, Any],
    state_schema: Optional[Dict[str, Any]],
    registry_schema: Dict[str, Any],
) -> Tuple[Dict[str, Any], Dict[str, Any], List[Correction]]:
    corrected: Dict[str, Any] = deepcopy(config or {})
    corrections: List[Correction] = []
    config_schema = registry_schema.get("config_schema") or {}
    defaults_applied = _apply_defaults_from_schema(corrected, config_schema)
    corrections.extend(defaults_applied)

    stripped = _strip_additional_properties(corrected, config_schema)
    corrections.extend(stripped)

    registry_state_schema = registry_schema.get("state_schema") or {"type": "object", "properties": {}}
    final_state_schema = deepcopy(state_schema or registry_state_schema)
    if final_state_schema is registry_state_schema:
        corrections.append(
            Correction(
                type="state_schema_defaulted",
                original=None,
                corrected={"source": "registry"},
                description="未提供 state_schema，已自动使用环境类型定义的默认 schema。",
            )
        )
    elif not final_state_schema:
        final_state_schema = {"type": "object", "properties": {}}

    return corrected, final_state_schema, corrections


def format_creation_response(
    *,
    summary: Dict[str, Any],
    original_name: str,
    issues: Sequence[Issue],
    corrections: Sequence[Correction],
) -> str:
    env_name = summary.get("name") or original_name or summary.get("id") or "(未命名)"
    env_id = summary.get("id") or f"env_{env_name}"
    rename_hint = ""
    renamed_from = summary.get("renamed_from")
    if renamed_from and renamed_from != env_name:
        rename_hint = f"（原名 '{renamed_from}' 已占用，系统改为 '{env_name}'）"

    lines = [
        f"Environment '{env_name}' 创建成功（ID：{env_id}）。{rename_hint}".rstrip(),
        "可以继续为相关 Logic/Schedule 指定该环境。",
    ]

    warnings = [issue.message for issue in issues if issue.severity == "warning"]
    if warnings:
        lines.append("⚠️ 警告：")
        lines.extend(f"- {msg}" for msg in warnings)
    if corrections:
        lines.append("🛠️ 自动修复：")
        lines.extend(f"- {item.description}" for item in corrections)
    return "\n".join(lines).strip()


def _apply_defaults_from_schema(
    config: Dict[str, Any],
    schema: Dict[str, Any],
    path: Optional[List[str]] = None,
) -> List[Correction]:
    corrections: List[Correction] = []
    properties = schema.get("properties", {})
    for key, definition in properties.items():
        if key in config:
            value = config[key]
            if isinstance(value, dict) and isinstance(definition, dict):
                corrections.extend(
                    _apply_defaults_from_schema(value, definition, (path or []) + [key])
                )
            continue
        if isinstance(definition, dict) and "default" in definition:
            config[key] = deepcopy(definition["default"])
            corrections.append(
                Correction(
                    type="config_default_applied",
                    original={"path": _format_path((path or []) + [key]), "value": None},
                    corrected={"value": definition["default"]},
                    description=f"config.{'.'.join((path or []) + [key])} 缺失，已使用 schema 默认值。",
                )
            )
    return corrections


def _strip_additional_properties(
    config: Dict[str, Any],
    schema: Dict[str, Any],
    path: Optional[List[str]] = None,
) -> List[Correction]:
    corrections: List[Correction] = []
    additional_allowed = schema.get("additionalProperties", True)
    properties = schema.get("properties", {})
    if isinstance(additional_allowed, dict):
        # 递归 schema：允许任意对象但需按子 schema 校验
        for key, value in list(config.items()):
            if isinstance(value, dict):
                corrections.extend(
                    _strip_additional_properties(
                        value,
                        additional_allowed,
                        (path or []) + [key],
                    )
                )
        return corrections

    if additional_allowed:
        return corrections

    for key in list(config.keys()):
        if key in properties:
            value = config[key]
            if isinstance(value, dict) and isinstance(properties.get(key), dict):
                corrections.extend(
                    _strip_additional_properties(
                        value,
                        properties[key],
                        (path or []) + [key],
                    )
                )
            continue
        removed = config.pop(key)
        corrections.append(
            Correction(
                type="config_property_removed",
                original={"path": _format_path((path or []) + [key]), "value": removed},
                corrected={"value": None},
                description=f"config.{'.'.join((path or []) + [key])} 未在 schema 中声明，已自动移除。",
            )
        )
    return corrections


def _detect_banned_schema_key(schema: Dict[str, Any]) -> Optional[str]:
    stack = [schema]
    while stack:
        node = stack.pop()
        if not isinstance(node, dict):
            continue
        for key, value in node.items():
            if key in _BANNED_SCHEMA_KEYS:
                return key
            if isinstance(value, dict):
                stack.append(value)
            elif isinstance(value, list):
                stack.extend(item for item in value if isinstance(item, (dict, list)))
    return None


def _collect_warnings(validation_warnings: Sequence[str], issues: Sequence[Issue]) -> List[str]:
    warnings = list(validation_warnings)
    warnings.extend(issue.message for issue in issues if issue.severity == "warning")
    deduped: List[str] = []
    seen = set()
    for w in warnings:
        if w in seen:
            continue
        seen.add(w)
        deduped.append(w)
    return deduped


def _build_failure_payload(
    *,
    name: str,
    env_id: Optional[str],
    errors: Sequence[str],
    warnings: Sequence[str],
    message: str,
    issues: Sequence[Issue],
) -> Dict[str, Any]:
    return {
        "kind": "environments",
        "status": "failed",
        "name": name,
        "env_id": env_id,
        "summary": None,
        "message": message,
        "errors": list(errors),
        "warnings": list(warnings),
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
        "kind": "environments",
        "status": "success",
        "name": summary.get("name"),
        "env_id": summary.get("id"),
        "summary": summary,
        "message": message,
        "errors": [],
        "warnings": list(warnings),
        "details": {
            "issues": [issue.to_dict() for issue in issues],
            "corrections": [correction.to_dict() for correction in corrections],
            "changed_paths": list(_CHANGED_PATHS_ON_CREATE),
        },
    }


def _format_failure_message(reason: str, errors: Sequence[str]) -> str:
    lines = [f"Environment 创建失败：{reason}。"]
    lines.extend(f"- {err}" for err in errors)
    return "\n".join(lines).strip()


def _format_jsonschema_path(path: Sequence[Any]) -> str:
    if not path:
        return "config"
    return "config." + ".".join(str(p) for p in path)


def _format_path(segments: Sequence[str]) -> str:
    if not segments:
        return ""
    return ".".join(segments)


# ---------------------------------------------------------------------------
# Patch 处理
# ---------------------------------------------------------------------------
async def process_environment_patch(
    *,
    env_name: str,
    patches: List[Dict[str, Any]],
    service: EnvironmentAssetsService,
    env_schema_service: EnvironmentsService,
) -> Dict[str, Any]:
    try:
        current_payload = await service.get_env_async(env_name)
    except FileNotFoundError:
        message = _format_patch_failure_message("目标不存在", [f"Environment '{env_name}' 不存在。"])
        return _build_failure_payload(
            name=env_name,
            env_id=None,
            errors=[f"Environment '{env_name}' 不存在。"],
            warnings=[],
            message=message,
            issues=[],
        )

    try:
        patch_obj = jsonpatch.JsonPatch(list(patches or []))
    except (jsonpatch.JsonPatchException, ValueError) as exc:
        message = _format_patch_failure_message("补丁解析失败", [str(exc)])
        return _build_failure_payload(
            name=env_name,
            env_id=current_payload.get("id"),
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
            name=env_name,
            env_id=current_payload.get("id"),
            errors=[str(exc)],
            warnings=[],
            message=message,
            issues=[],
        )

    if not isinstance(patched_payload, dict):
        message = _format_patch_failure_message("结构非法", ["Environment payload 必须是对象。"])
        return _build_failure_payload(
            name=env_name,
            env_id=current_payload.get("id"),
            errors=["Environment payload 必须是对象。"],
            warnings=[],
            message=message,
            issues=[],
        )

    type_name = str(patched_payload.get("type") or "").strip()
    if not type_name:
        message = _format_patch_failure_message("缺少 type", ["Environment type 不能为空。"])
        return _build_failure_payload(
            name=env_name,
            env_id=current_payload.get("id"),
            errors=["Environment type 不能为空。"],
            warnings=[],
            message=message,
            issues=[],
        )

    registry_schema = env_schema_service.get_schema(type_name) or {}
    normalized_config, normalized_state_schema, corrections = auto_correct_environment_payload(
        config=patched_payload.get("config") or {},
        state_schema=patched_payload.get("state_schema"),
        registry_schema=registry_schema,
    )

    issues = detect_environment_issues(
        type_name=type_name,
        config=normalized_config,
        state_schema=normalized_state_schema,
        registry_schema=registry_schema,
        env_schema_service=env_schema_service,
    )
    fatal_blockers = [issue for issue in issues if issue.severity == "fatal" and not issue.auto_correctable]
    if fatal_blockers:
        message = _format_patch_failure_message("发现阻断性问题", [issue.message for issue in fatal_blockers])
        return _build_failure_payload(
            name=env_name,
            env_id=current_payload.get("id"),
            errors=[issue.message for issue in fatal_blockers],
            warnings=_collect_warnings([], issues),
            message=message,
            issues=issues,
        )

    corrected_payload = deepcopy(patched_payload)
    corrected_payload["config"] = normalized_config
    corrected_payload["state_schema"] = normalized_state_schema

    try:
        updated_payload = await service.update_env_async(env_name, corrected_payload)
    except FileNotFoundError as exc:
        message = _format_patch_failure_message("目标不存在", [str(exc)])
        return _build_failure_payload(
            name=env_name,
            env_id=None,
            errors=[str(exc)],
            warnings=[],
            message=message,
            issues=issues,
        )
    except ValueError as exc:
        message = _format_patch_failure_message("服务拒绝更新", [str(exc)])
        return _build_failure_payload(
            name=env_name,
            env_id=current_payload.get("id"),
            errors=[str(exc)],
            warnings=_collect_warnings([], issues),
            message=message,
            issues=issues,
        )

    summary = _build_env_summary(updated_payload)
    warnings = _collect_warnings([], issues)
    message = _format_patch_success_message(summary)
    payload = _build_success_payload(
        summary=summary,
        message=message,
        warnings=warnings,
        issues=issues,
        corrections=corrections,
    )
    payload["environment"] = updated_payload
    payload["details"] = {
        "issues": [issue.to_dict() for issue in issues],
        "corrections": [correction.to_dict() for correction in corrections],
        "changed_paths": list(_CHANGED_PATHS_ON_CREATE),
    }
    return payload


def _build_env_summary(payload: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": payload.get("id"),
        "name": payload.get("name"),
        "type": payload.get("type"),
        "description": payload.get("description"),
        "tags": list(payload.get("tags", []) or []),
        "author": payload.get("author"),
        "version": payload.get("version"),
        "updated_at": payload.get("updated_at"),
    }


def _format_patch_failure_message(reason: str, errors: Sequence[str]) -> str:
    lines = [f"Environment 更新失败：{reason}。"]
    lines.extend(f"- {err}" for err in errors)
    return "\n".join(lines).strip()


def _format_patch_success_message(summary: Dict[str, Any]) -> str:
    name = summary.get("name") or summary.get("id") or "(unknown)"
    return f"Environment '{name}' 更新成功。"