"""Logic 模块创建工具的可组合处理器。

设计目标：
- 遵循组合根与依赖注入原则：不在业务逻辑中创建服务实例。
- 纯函数式 orchestrator：参数校验 -> 依赖解析 -> 调用服务 -> 格式化输出。
- 返回统一的结构化结果，便于 UI 与 SSE 消费。
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, Optional, Sequence, Tuple, List

from core.services.logics_service import LogicsService, LogicModuleValidationError

from .handler_types import Issue, Correction, ValidationResult

_CHANGED_PATHS_ON_CREATE = ["/"]


# --------------------------- Orchestrator ---------------------------
async def process_logic_creation(
    *,
    module_name: str,
    code: str,
    dependencies: Dict[str, Any],
    logics_service: LogicsService,
    agent_sets_service: Any,
    environment_assets_service: Any,
) -> Dict[str, Any]:
    """统一 orchestrator：校验 -> 依赖解析 -> 调用服务 -> 结构化输出。

    依赖解析仅做“标识 -> {id,name}”的归一化；AST 校验等深度语义验证交由 LogicsService 完成。
    """
    validation = _validate_params(
        module_name=module_name,
        code=code,
        dependencies=dependencies,
    )
    if not validation.is_valid:
        message = _format_failure_message("参数校验失败", validation.errors)
        return _build_failure_payload(
            module_name=module_name,
            errors=validation.errors,
            warnings=validation.warnings,
            message=message,
            issues=[],
        )

    # 解析/归一化依赖
    issues: List[Issue] = []
    corrections: List[Correction] = []
    raw_agent_set = str((dependencies or {}).get("agent_set") or "").strip()
    raw_environment = str((dependencies or {}).get("environment") or "").strip()

    agent_set_identity = await _resolve_agent_set_identity(agent_sets_service, raw_agent_set)
    if agent_set_identity is None:
        issues.append(
            Issue(
                type="unknown_agent_set",
                severity="fatal",
                message=f"无法解析 Agent Set '{raw_agent_set}'，请提供有效的名称或ID。",
                location="dependencies.agent_set",
                auto_correctable=False,
            )
        )

    environment_identity = await _resolve_environment_identity(environment_assets_service, raw_environment)
    if environment_identity is None:
        issues.append(
            Issue(
                type="unknown_environment",
                severity="fatal",
                message=f"无法解析 Environment '{raw_environment}'，请提供有效的名称或ID。",
                location="dependencies.environment",
                auto_correctable=False,
            )
        )

    if any(issue.severity == "fatal" and not issue.auto_correctable for issue in issues):
        message = _format_failure_message("发现阻断性问题", [i.message for i in issues])
        return _build_failure_payload(
            module_name=module_name,
            errors=[i.message for i in issues],
            warnings=[],
            message=message,
            issues=issues,
        )

    normalized_dependencies = {
        "agent_set": agent_set_identity,
        "environment": environment_identity,
    }
    corrections.append(
        Correction(
            type="dependencies_normalized",
            original={"agent_set": raw_agent_set, "environment": raw_environment},
            corrected=normalized_dependencies,
            description="已将 dependencies 归一化为 {id,name} 结构。",
        )
    )

    # 调用服务
    try:
        module = await logics_service.create_module_async(
            module_name,
            code,
            dependencies=normalized_dependencies,
        )
    except LogicModuleValidationError as exc:
        issue = _issue_from_validation_error(str(exc))
        message = _format_failure_message("源码校验失败", [issue.message])
        return _build_failure_payload(
            module_name=module_name,
            errors=[issue.message],
            warnings=[],
            message=message,
            issues=[issue],
        )
    except ValueError as exc:
        issue = Issue(
            type="invalid_input",
            severity="fatal",
            message=str(exc),
            location=None,
            auto_correctable=False,
        )
        message = _format_failure_message("参数不合法", [issue.message])
        return _build_failure_payload(
            module_name=module_name,
            errors=[issue.message],
            warnings=[],
            message=message,
            issues=[issue],
        )
    except Exception as exc:  # pragma: no cover
        issue = Issue(
            type="unknown_error",
            severity="fatal",
            message=f"创建 Logic 模块失败：{exc}",
            location=None,
            auto_correctable=False,
        )
        return _build_failure_payload(
            module_name=module_name,
            errors=[issue.message],
            warnings=[],
            message="Logic 模块创建失败：出现未知错误。",
            issues=[issue],
        )

    # 成功
    message = _format_success_message(module, normalized_dependencies)
    return _build_success_payload(
        module=module,
        message=message,
        warnings=[],
        issues=issues,
        corrections=corrections,
    )


# --------------------------- Validation ---------------------------
def _validate_params(
    *,
    module_name: str,
    code: str,
    dependencies: Optional[Dict[str, Any]],
) -> ValidationResult:
    errors: List[str] = []
    warnings: List[str] = []

    # 名称校验：与 LogicsService 规则一致
    normalized = (module_name or "").strip()
    if normalized.endswith(".py"):
        normalized = normalized[:-3]
    if not normalized:
        errors.append("module_name 不能为空")
    elif not normalized.replace("_", "").isalnum():
        errors.append("module_name 只能包含字母、数字或下划线")

    if not isinstance(code, str) or not code.strip():
        errors.append("code 不能为空")

    if not isinstance(dependencies, dict):
        errors.append("dependencies 必须是对象")
    else:
        if not isinstance(dependencies.get("agent_set"), str) or not str(dependencies.get("agent_set")).strip():
            errors.append("dependencies.agent_set 必须是非空字符串")
        if not isinstance(dependencies.get("environment"), str) or not str(dependencies.get("environment")).strip():
            errors.append("dependencies.environment 必须是非空字符串")

    return ValidationResult(is_valid=not errors, errors=errors, warnings=warnings)


# --------------------------- Resolution ---------------------------
async def _resolve_agent_set_identity(service: Any, identifier: str) -> Optional[Dict[str, str]]:
    if not isinstance(identifier, str) or not identifier.strip():
        return None
    candidate = identifier.strip()

    # 先按 id 读取
    try:
        detail = await service.get_set_detail_async(candidate)
        version = detail.get("version") or {}
        display_name = str(version.get("name") or candidate)
        return {"id": candidate, "name": display_name}
    except Exception:
        pass

    # 按名称遍历分页
    page = 0
    page_size = 50
    while True:
        try:
            summaries, total = await service.list_set_summaries_async(page=page, page_size=page_size)
        except Exception:
            break
        for item in summaries or []:
            name = str(item.get("name") or "")
            set_id = str(item.get("id") or "")
            if candidate == name:
                if set_id:
                    return {"id": set_id, "name": name}
                return {"id": name, "name": name}
        if (page + 1) * page_size >= (total or 0):
            break
        page += 1
    return None


async def _resolve_environment_identity(service: Any, identifier: str) -> Optional[Dict[str, str]]:
    if not isinstance(identifier, str) or not identifier.strip():
        return None
    candidate = identifier.strip()

    # 先扫描列表（更轻量）
    try:
        items = await service.list_envs_async()
        for entry in items or []:
            env_id = str(entry.get("id") or "")
            name = str(entry.get("name") or "")
            if candidate == env_id or candidate == name:
                resolved_id = env_id or name
                resolved_name = name or env_id
                return {"id": resolved_id, "name": resolved_name}
    except Exception:
        pass

    # 兜底：按标识读取
    try:
        payload = await service.get_env_async(candidate)
        env_id = str(payload.get("id") or candidate)
        env_name = str(payload.get("name") or candidate)
        return {"id": env_id, "name": env_name}
    except Exception:
        return None


# --------------------------- Formatting ---------------------------
def _format_success_message(module: Dict[str, Any], deps: Dict[str, Any]) -> str:
    name = module.get("module_name") or "(unknown)"
    renamed_from = module.get("renamed_from")
    rename_hint = (
        f"（原始请求名称 '{renamed_from}' 已被占用，模块已命名为 '{name}'）" if renamed_from and renamed_from != name else ""
    )
    agent_set_name = (deps.get("agent_set") or {}).get("name") or "(unknown)"
    env_name = (deps.get("environment") or {}).get("name") or "(unknown)"
    lines = [
        f"Logic 模块 '{name}' 创建成功。{rename_hint}".rstrip(),
        f"已绑定 Agent Set：{agent_set_name}，Environment：{env_name}。可在 Schedule 中引用。",
    ]
    return "\n".join(lines).strip()


def _format_failure_message(reason: str, errors: Sequence[str]) -> str:
    lines = [f"Logic 模块创建失败：{reason}。"]
    lines.extend(f"- {err}" for err in errors)
    return "\n".join(lines).strip()


def _issue_from_validation_error(message: str) -> Issue:
    # 尝试解析行列信息（非必须）
    location: Optional[str] = None
    # 常见模式："... 语法错误（行 X, 列 Y）：..."
    try:
        import re

        m = re.search(r"行\s*(\d+)[^\d]+列\s*(\d+)", message)
        if m:
            line = m.group(1)
            col = m.group(2)
            location = f"code:{line}:{col}"
    except Exception:
        location = None

    return Issue(
        type="invalid_logic_module",
        severity="fatal",
        message=message,
        location=location,
        auto_correctable=False,
    )


# --------------------------- Payload builders ---------------------------
def _build_failure_payload(
    *,
    module_name: str,
    errors: Sequence[str],
    warnings: Sequence[str],
    message: str,
    issues: Sequence[Issue],
) -> Dict[str, Any]:
    return {
        "kind": "logics",
        "status": "failed",
        "module": None,
        "module_name": module_name,
        "message": message,
        "errors": list(errors),
        "warnings": list(warnings),
        "details": {
            "issues": [i.to_dict() for i in issues],
            "corrections": [],
            "changed_paths": [],
        },
    }


def _build_success_payload(
    *,
    module: Dict[str, Any],
    message: str,
    warnings: Sequence[str],
    issues: Sequence[Issue],
    corrections: Sequence[Correction],
) -> Dict[str, Any]:
    return {
        "kind": "logics",
        "status": "success",
        "module": module,
        "module_name": module.get("module_name"),
        "message": message,
        "errors": [],
        "warnings": list(warnings),
        "details": {
            "issues": [i.to_dict() for i in issues],
            "corrections": [c.to_dict() for c in corrections],
            "changed_paths": list(_CHANGED_PATHS_ON_CREATE),
        },
    }


async def process_logic_diff_update(
    *,
    module_name: str,
    diff_text: str,
    logics_service: LogicsService,
) -> Dict[str, Any]:
    normalized_name = (module_name or "").strip()
    errors: List[str] = []
    if not normalized_name:
        errors.append("module_name 不能为空")
    if not isinstance(diff_text, str) or not diff_text.strip():
        errors.append("diff 不能为空")
    if errors:
        message = _format_diff_failure_message("参数校验失败", errors)
        return _build_failure_payload(
            module_name=module_name,
            errors=errors,
            warnings=[],
            message=message,
            issues=[],
        )

    normalized_diff = _normalize_unified_diff(normalized_name, diff_text)

    try:
        module = await logics_service.update_module_async(normalized_name, normalized_diff)
    except FileNotFoundError:
        not_found = f"Logic module '{normalized_name}' 不存在。"
        message = _format_diff_failure_message("目标不存在", [not_found])
        return _build_failure_payload(
            module_name=normalized_name,
            errors=[not_found],
            warnings=[],
            message=message,
            issues=[],
        )
    except LogicModuleValidationError as exc:
        issue = _issue_from_validation_error(str(exc))
        message = _format_diff_failure_message("源码校验失败", [issue.message])
        return _build_failure_payload(
            module_name=normalized_name,
            errors=[issue.message],
            warnings=[],
            message=message,
            issues=[issue],
        )
    except ValueError as exc:
        message = _format_diff_failure_message("补丁解析失败", [str(exc)])
        return _build_failure_payload(
            module_name=normalized_name,
            errors=[str(exc)],
            warnings=[],
            message=message,
            issues=[],
        )
    except Exception as exc:  # pragma: no cover
        message = _format_diff_failure_message("未知错误", [str(exc)])
        return _build_failure_payload(
            module_name=normalized_name,
            errors=[str(exc)],
            warnings=[],
            message=message,
            issues=[],
        )

    message = _format_diff_success_message(module)
    payload = _build_success_payload(
        module=module,
        message=message,
        warnings=[],
        issues=[],
        corrections=[],
    )
    return payload


def _format_diff_failure_message(reason: str, errors: Sequence[str]) -> str:
    lines = [f"Logic 模块更新失败：{reason}。"]
    lines.extend(f"- {err}" for err in errors)
    return "\n".join(lines).strip()


def _format_diff_success_message(module: Dict[str, Any]) -> str:
    name = module.get("module_name") or "(unknown)"
    return f"Logic 模块 '{name}' 更新成功。"


def _normalize_unified_diff(module_name: str, diff_text: str) -> str:
    file_name = f"{module_name}.py"
    text = (diff_text or "").rstrip("\n")
    if not text:
        return text
    lines = text.splitlines()
    has_old = any(line.startswith("--- ") for line in lines)
    has_new = any(line.startswith("+++ ") for line in lines)
    if not (has_old and has_new):
        return f"--- {file_name}\n+++ {file_name}\n{text}\n"
    out: List[str] = []
    for line in lines:
        if line.startswith("--- "):
            out.append(f"--- {file_name}")
        elif line.startswith("+++ "):
            out.append(f"+++ {file_name}")
        else:
            out.append(line)
    if out and not out[-1].endswith("\n"):
        return "\n".join(out) + "\n"
    return "\n".join(out)


__all__ = [
    "process_logic_creation",
    "process_logic_diff_update",
]