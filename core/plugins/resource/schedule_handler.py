"""Schedule 创建工具的可组合处理器。"""

from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass
from typing import Any, Dict, Iterable, List, Optional, Sequence, Set, Tuple

import jmespath
import jsonpatch

from core.services.agent_sets_service import AgentSetsService, DEFAULT_LIST_PAGE_SIZE
from core.services.environment_assets_service import EnvironmentAssetsService
from core.services.environments_service import EnvironmentsService
from core.services.logics_service import LogicsService
from core.services.schedules_service import SchedulesService

from .handler_types import Issue, Correction, ValidationResult

_CHANGED_PATHS_ON_CREATE = ["/"]


@dataclass
class DependencyBundle:
    persisted: Dict[str, Any]
    resolved: Dict[str, Any]
    module_names: Set[str]


async def process_schedule_creation(
    *,
    name: str,
    schedule_data: Dict[str, Any],
    running_steps: Iterable[str],
    dependencies: Dict[str, Any],
    schedules_service: SchedulesService,
    logics_service: LogicsService,
    agent_sets_service: AgentSetsService,
    environment_assets_service: EnvironmentAssetsService,
    environments_service: EnvironmentsService,
) -> Dict[str, Any]:
    """主 orchestrator：校验 -> 解析 -> 自动修复 -> 调用服务 -> 格式化结果。"""

    _ = environments_service  # 保留以便后续扩展环境能力校验

    validation = _validate_inputs(
        name=name,
        schedule_data=schedule_data,
        running_steps=running_steps,
        dependencies=dependencies,
    )
    if not validation.is_valid:
        return _build_failure_payload(
            name=name,
            errors=validation.errors,
            warnings=validation.warnings,
            message=_format_failure_message("参数校验失败", validation.errors),
            issues=[],
        )

    normalized_steps = _normalize_running_steps(running_steps)

    try:
        dependency_bundle, dependency_issues = await _resolve_dependencies(
            dependencies=dependencies,
            logics_service=logics_service,
            agent_sets_service=agent_sets_service,
            environment_assets_service=environment_assets_service,
        )
    except ValueError as exc:
        issue = Issue(
            type="dependency_resolution_error",
            severity="fatal",
            message=str(exc),
            location="dependencies",
            auto_correctable=False,
        )
        return _build_failure_payload(
            name=name,
            errors=[issue.message],
            warnings=[],
            message=_format_failure_message("依赖解析失败", [issue.message]),
            issues=[issue],
        )

    schedule_payload = deepcopy(schedule_data or {})
    schedule_payload["name"] = name
    schedule_payload["running_steps"] = normalized_steps
    schedule_payload["dependencies"] = deepcopy(dependency_bundle.persisted)

    corrections: List[Correction] = []
    issues: List[Issue] = list(dependency_issues)

    node_ids = _collect_node_ids(schedule_payload)
    issues.extend(_detect_node_id_issues(node_ids))

    op_duplicates = _detect_duplicate_operator_ids(schedule_payload)
    if op_duplicates:
        issues.append(
            Issue(
                type="duplicate_operator_id",
                severity="fatal",
                message=f"operator.id 必须全局唯一，重复值：{', '.join(sorted(op_duplicates))}",
                location="nodes[].operators[].id",
                auto_correctable=False,
            )
        )

    corrections.extend(_auto_fill_linear_dependencies(schedule_payload))
    corrections.extend(_normalize_operator_names(schedule_payload))
    corrections.extend(_default_converter_expression(schedule_payload))

    modules_in_use, logic_ref_issues = _collect_logic_usage(schedule_payload)
    issues.extend(logic_ref_issues)
    logic_corrections, logic_auto_issues = _auto_add_logic_modules(
        schedule_payload,
        dependency_bundle,
        modules_in_use,
    )
    corrections.extend(logic_corrections)
    issues.extend(logic_auto_issues)

    cycle_issue = _detect_dependency_cycles(schedule_payload, node_ids)
    if cycle_issue:
        issues.append(cycle_issue)

    missing_refs = _detect_missing_dependency_targets(schedule_payload, node_ids)
    issues.extend(missing_refs)

    selector_issues = _detect_custom_selector_issues(schedule_payload)
    issues.extend(selector_issues)

    jmespath_issues = _collect_jmespath_issues(schedule_payload)
    issues.extend(jmespath_issues)

    steps_issue = _compare_steps_and_nodes(normalized_steps, schedule_payload)
    if steps_issue:
        issues.append(steps_issue)

    fatal_blockers = [issue for issue in issues if issue.severity == "fatal" and not issue.auto_correctable]
    if fatal_blockers:
        return _build_failure_payload(
            name=name,
            errors=[issue.message for issue in fatal_blockers],
            warnings=_collect_warning_messages(issues),
            message=_format_failure_message("发现阻断性问题", [issue.message for issue in fatal_blockers]),
            issues=issues,
        )

    try:
        summary = await schedules_service.create_async(name, schedule_payload)
    except FileExistsError:
        issue = Issue(
            type="schedule_exists",
            severity="fatal",
            message=f"Schedule '{name}' 已存在，建议改用 patch 或 diff。",
            location="name",
            auto_correctable=False,
        )
        return _build_failure_payload(
            name=name,
            errors=[issue.message],
            warnings=_collect_warning_messages(issues),
            message=_format_failure_message("资源已存在", [issue.message]),
            issues=issues + [issue],
        )
    except ValueError as exc:
        issue = Issue(
            type="service_validation_error",
            severity="fatal",
            message=str(exc),
            location=None,
            auto_correctable=False,
        )
        return _build_failure_payload(
            name=name,
            errors=[issue.message],
            warnings=_collect_warning_messages(issues),
            message=_format_failure_message("底层校验失败", [issue.message]),
            issues=issues + [issue],
        )
    except Exception as exc:  # pragma: no cover
        issue = Issue(
            type="unknown_error",
            severity="fatal",
            message=f"创建 Schedule 失败：{exc}",
            location=None,
            auto_correctable=False,
        )
        return _build_failure_payload(
            name=name,
            errors=[issue.message],
            warnings=_collect_warning_messages(issues),
            message="Schedule 创建失败：出现未知错误。",
            issues=issues + [issue],
        )

    message = _format_success_message(summary, dependency_bundle.resolved, issues)
    return _build_success_payload(
        summary=summary,
        message=message,
        warnings=_collect_warning_messages(issues),
        issues=issues,
        corrections=corrections,
    )


# ---------------------------------------------------------------------------
# 输入校验 / 解析
# ---------------------------------------------------------------------------
def _validate_inputs(
    *,
    name: str,
    schedule_data: Optional[Dict[str, Any]],
    running_steps: Iterable[str],
    dependencies: Optional[Dict[str, Any]],
) -> ValidationResult:
    errors: List[str] = []
    warnings: List[str] = []

    if not isinstance(name, str) or not name.strip():
        errors.append("name 不能为空")
    if not isinstance(schedule_data, dict):
        errors.append("schedule_data 必须是对象")
    if not isinstance(running_steps, Iterable):
        errors.append("running_steps 必须是可迭代的字符串列表")
    else:
        normalized = _normalize_running_steps(running_steps)
        if not normalized:
            errors.append("running_steps 至少包含一个步骤描述")
    if not isinstance(dependencies, dict):
        errors.append("dependencies 必须是对象")
    else:
        agent_set = dependencies.get("agent_set")
        environment = dependencies.get("environment")
        if not isinstance(agent_set, str) or not agent_set.strip():
            errors.append("dependencies.agent_set 必须是非空字符串")
        if not isinstance(environment, str) or not environment.strip():
            errors.append("dependencies.environment 必须是非空字符串")
        logics = dependencies.get("logics")
        if logics is not None and not isinstance(logics, list):
            errors.append("dependencies.logics 若提供必须是字符串列表")

    return ValidationResult(is_valid=not errors, errors=errors, warnings=warnings)


def _normalize_running_steps(steps: Iterable[str]) -> List[str]:
    normalized: List[str] = []
    for step in steps or []:
        if not isinstance(step, str):
            continue
        cleaned = step.strip()
        if cleaned:
            normalized.append(cleaned)
    return normalized


async def _resolve_dependencies(
    *,
    dependencies: Dict[str, Any],
    logics_service: LogicsService,
    agent_sets_service: AgentSetsService,
    environment_assets_service: EnvironmentAssetsService,
) -> Tuple[DependencyBundle, List[Issue]]:
    issues: List[Issue] = []
    agent_identifier = str(dependencies.get("agent_set")).strip()
    environment_identifier = str(dependencies.get("environment")).strip()
    declared_logics = dependencies.get("logics") or []
    if declared_logics is None:
        declared_logics = []

    agent_id, agent_name = await _resolve_agent_set(agent_identifier, agent_sets_service)
    env_payload = await _resolve_environment(environment_identifier, environment_assets_service)
    env_id = env_payload.get("id") or env_payload.get("name") or environment_identifier
    env_name = env_payload.get("name") or env_payload.get("id") or environment_identifier

    modules = await logics_service.list_modules_async()
    available_modules: Dict[str, Dict[str, Any]] = {}
    for module in modules:
        module_name = module.get("module_name")
        if isinstance(module_name, str) and module_name:
            available_modules[module_name] = module
    normalized_logics: List[str] = []
    for idx, item in enumerate(declared_logics):
        if not isinstance(item, str) or not item.strip():
            issues.append(
                Issue(
                    type="invalid_logic_module",
                    severity="fatal",
                    message=f"dependencies.logics[{idx}] 必须是非空字符串",
                    location=f"dependencies.logics[{idx}]",
                    auto_correctable=False,
                )
            )
            continue
        normalized = item.strip()
        if normalized not in available_modules:
            issues.append(
                Issue(
                    type="logic_module_not_found",
                    severity="fatal",
                    message=f"Logic 模块 '{normalized}' 不存在，无法在 dependencies.logics 中声明。",
                    location=f"dependencies.logics[{idx}]",
                    auto_correctable=False,
                )
            )
            continue
        normalized_logics.append(normalized)

    persisted = {
        "agent_set": agent_name,
        "environment": env_name,
    }
    if normalized_logics:
        persisted["logics"] = list(dict.fromkeys(normalized_logics))

    resolved = {
        "agent_set": {"id": agent_id, "name": agent_name},
        "environment": {"id": env_id, "name": env_name},
        "logics": [
            {
                "id": module,
                "name": available_modules[module].get("display_name") or module,
            }
            for module in persisted.get("logics", [])
        ],
    }

    bundle = DependencyBundle(
        persisted=persisted,
        resolved=resolved,
        module_names=set(persisted.get("logics", [])),
    )
    return bundle, issues


async def _resolve_agent_set(identifier: str, service: AgentSetsService) -> Tuple[str, str]:
    if not identifier:
        raise ValueError("必须提供有效的 Agent Set 标识")
    try:
        detail = await service.get_set_detail_async(identifier)
        version = detail.get("version") or {}
        return str(version.get("id") or identifier), str(version.get("name") or identifier)
    except Exception:
        pass

    page = 0
    while True:
        summaries, total = await service.list_set_summaries_async(page=page, page_size=DEFAULT_LIST_PAGE_SIZE)
        for item in summaries:
            if identifier in {str(item.get("id")), str(item.get("name"))}:
                return str(item.get("id") or identifier), str(item.get("name") or identifier)
        if (page + 1) * DEFAULT_LIST_PAGE_SIZE >= total:
            break
        page += 1
    raise ValueError(f"未找到 Agent Set '{identifier}'")


async def _resolve_environment(identifier: str, service: EnvironmentAssetsService) -> Dict[str, Any]:
    if not identifier:
        raise ValueError("必须提供有效的 Environment 标识")
    try:
        return await service.get_env_async(identifier)
    except Exception:
        pass

    items = await service.list_envs_async()
    for item in items:
        if identifier in {str(item.get("id")), str(item.get("name"))}:
            try:
                return await service.get_env_async(item.get("name", identifier))
            except FileNotFoundError:
                continue
    raise ValueError(f"未找到 Environment 资产 '{identifier}'")


# ---------------------------------------------------------------------------
# 自动纠错 / 检测
# ---------------------------------------------------------------------------
def _collect_node_ids(payload: Dict[str, Any]) -> List[str]:
    nodes = payload.get("nodes") or []
    ids: List[str] = []
    for node in nodes:
        if not isinstance(node, dict):
            continue
        node_id = node.get("id")
        if isinstance(node_id, str) and node_id.strip():
            ids.append(node_id.strip())
    return ids


def _detect_node_id_issues(node_ids: List[str]) -> List[Issue]:
    seen: Set[str] = set()
    duplicates: Set[str] = set()
    for node_id in node_ids:
        if node_id in seen:
            duplicates.add(node_id)
        seen.add(node_id)
    if not duplicates:
        return []
    return [
        Issue(
            type="duplicate_node_id",
            severity="fatal",
            message=f"schedule.nodes 中存在重复 id：{', '.join(sorted(duplicates))}",
            location="nodes[].id",
            auto_correctable=False,
        )
    ]


def _detect_duplicate_operator_ids(payload: Dict[str, Any]) -> Set[str]:
    seen: Set[str] = set()
    duplicates: Set[str] = set()
    nodes = payload.get("nodes") or []
    for node in nodes:
        if not isinstance(node, dict):
            continue
        operators = node.get("operators") or []
        for op in operators:
            if not isinstance(op, dict):
                continue
            op_id = op.get("id")
            if not isinstance(op_id, str) or not op_id.strip():
                continue
            normalized = op_id.strip()
            if normalized in seen:
                duplicates.add(normalized)
            seen.add(normalized)
    return duplicates


def _auto_fill_linear_dependencies(payload: Dict[str, Any]) -> List[Correction]:
    nodes = payload.get("nodes") or []
    if not isinstance(nodes, list) or not nodes:
        return []
    all_empty = True
    nonfirst_empty = True
    for idx, node in enumerate(nodes):
        deps = node.get("dependencies")
        if deps:
            all_empty = False
            if idx > 0:
                nonfirst_empty = False
    if not (all_empty or nonfirst_empty):
        return []

    corrections: List[Correction] = []
    for idx, node in enumerate(nodes):
        if not isinstance(node, dict):
            continue
        if idx == 0:
            if node.get("dependencies") not in ([], None):
                node["dependencies"] = []
                corrections.append(
                    Correction(
                        type="dependencies_auto_filled",
                        original={"node_index": idx},
                        corrected={"dependencies": []},
                        description="首个节点缺少依赖，已自动设为空列表。",
                    )
                )
            continue
        prev_id = nodes[idx - 1].get("id") if isinstance(nodes[idx - 1], dict) else None
        prev_id_str = prev_id.strip() if isinstance(prev_id, str) else None
        if prev_id_str:
            node["dependencies"] = [prev_id_str]
            corrections.append(
                Correction(
                    type="dependencies_auto_filled",
                    original={"node_index": idx},
                    corrected={"dependencies": [prev_id_str]},
                    description=f"节点 '{node.get('id') or idx}' 缺少依赖，已自动串联前一个节点。",
                )
            )
    return corrections


def _normalize_operator_names(payload: Dict[str, Any]) -> List[Correction]:
    corrections: List[Correction] = []
    nodes = payload.get("nodes") or []
    for node_idx, node in enumerate(nodes):
        if not isinstance(node, dict):
            continue
        operators = node.get("operators") or []
        for op_idx, op in enumerate(operators):
            if not isinstance(op, dict):
                continue
            name = op.get("name")
            if not isinstance(name, str):
                continue
            normalized = _normalize_logic_name(name)
            if normalized and normalized != name:
                op["name"] = normalized
                corrections.append(
                    Correction(
                        type="logic_name_normalized",
                        original={"node_index": node_idx, "operator_index": op_idx, "value": name},
                        corrected={"value": normalized},
                        description=f"已将 operator.name '{name}' 归一化为 '{normalized}'。",
                    )
                )
    return corrections


def _default_converter_expression(payload: Dict[str, Any]) -> List[Correction]:
    nodes = payload.get("nodes") or []
    corrections: List[Correction] = []
    for idx, node in enumerate(nodes):
        if not isinstance(node, dict):
            continue
        converter = node.get("converter")
        if not isinstance(converter, dict):
            continue
        if "expression" not in converter:
            converter["expression"] = "j:@"
            corrections.append(
                Correction(
                    type="converter_expression_defaulted",
                    original={"node_index": idx},
                    corrected={"expression": "j:@"},
                    description="converter 缺少 expression，已默认使用 'j:@'。",
                )
            )
    return corrections


def _collect_logic_usage(payload: Dict[str, Any]) -> Tuple[Set[str], List[Issue]]:
    modules: Set[str] = set()
    issues: List[Issue] = []
    nodes = payload.get("nodes") or []
    for node_idx, node in enumerate(nodes):
        if not isinstance(node, dict):
            continue
        operators = node.get("operators") or []
        for op_idx, op in enumerate(operators):
            if not isinstance(op, dict):
                continue
            op_type = op.get("type")
            if op_type not in {"rule", "behavior"}:
                continue
            name = op.get("name")
            if not isinstance(name, str) or not name.strip():
                issues.append(
                    Issue(
                        type="missing_logic_name",
                        severity="fatal",
                        message=f"节点 {node.get('id') or node_idx} 的 rule/behavior 缺少 name。",
                        location=f"nodes[{node_idx}].operators[{op_idx}].name",
                        auto_correctable=False,
                    )
                )
                continue
            normalized = _normalize_logic_name(name)
            if "." not in normalized:
                issues.append(
                    Issue(
                        type="invalid_logic_name",
                        severity="fatal",
                        message=f"逻辑引用 '{name}' 应使用 '<module>.<func>' 格式。",
                        location=f"nodes[{node_idx}].operators[{op_idx}].name",
                        auto_correctable=False,
                    )
                )
                continue
            if normalized.startswith("env."):
                continue
            module = normalized.split(".", 1)[0]
            modules.add(module)
    return modules, issues


def _auto_add_logic_modules(
    payload: Dict[str, Any],
    bundle: DependencyBundle,
    modules_in_use: Set[str],
) -> Tuple[List[Correction], List[Issue]]:
    corrections: List[Correction] = []
    issues: List[Issue] = []
    missing = [module for module in modules_in_use if module not in bundle.module_names]
    if not missing:
        return corrections, issues

    dependencies = payload.setdefault("dependencies", {})
    existing = dependencies.get("logics") or []
    if existing is None:
        existing = []
    if not isinstance(existing, list):
        issues.append(
            Issue(
                type="dependencies_logics_structure",
                severity="fatal",
                message="dependencies.logics 必须是字符串列表。",
                location="dependencies.logics",
                auto_correctable=False,
            )
        )
        return corrections, issues

    for module in missing:
        existing.append(module)
        bundle.module_names.add(module)
        corrections.append(
            Correction(
                type="dependencies_logics_appended",
                original=None,
                corrected={"module": module},
                description=f"自动将 Logic 模块 '{module}' 加入 dependencies.logics。",
            )
        )
    dependencies["logics"] = list(dict.fromkeys(existing))
    bundle.persisted["logics"] = dependencies["logics"]
    return corrections, issues


def _detect_dependency_cycles(payload: Dict[str, Any], node_ids: List[str]) -> Optional[Issue]:
    id_set = set(node_ids)
    edges: Dict[str, List[str]] = {node_id: [] for node_id in node_ids}
    for node in payload.get("nodes") or []:
        if not isinstance(node, dict):
            continue
        node_id = node.get("id")
        if not isinstance(node_id, str) or node_id.strip() not in id_set:
            continue
        deps = node.get("dependencies") or []
        for dep in deps:
            if isinstance(dep, str) and dep.strip() in id_set:
                edges[node_id.strip()].append(dep.strip())

    visited: Set[str] = set()
    stack: Set[str] = set()

    def _dfs(node_id: str) -> bool:
        if node_id in stack:
            return True
        if node_id in visited:
            return False
        visited.add(node_id)
        stack.add(node_id)
        for dep in edges.get(node_id, []):
            if _dfs(dep):
                return True
        stack.remove(node_id)
        return False

    for node_id in node_ids:
        if _dfs(node_id):
            return Issue(
                type="dependency_cycle",
                severity="fatal",
                message="schedule.nodes.dependencies 存在循环引用，请确保依赖图无环。",
                location="nodes[].dependencies",
                auto_correctable=False,
            )
    return None


def _detect_missing_dependency_targets(payload: Dict[str, Any], node_ids: List[str]) -> List[Issue]:
    id_set = set(node_ids)
    issues: List[Issue] = []
    for idx, node in enumerate(payload.get("nodes") or []):
        if not isinstance(node, dict):
            continue
        deps = node.get("dependencies") or []
        if deps is None:
            continue
        for dep_idx, dep in enumerate(deps):
            if not isinstance(dep, str) or dep.strip() not in id_set:
                issues.append(
                    Issue(
                        type="unknown_dependency_target",
                        severity="fatal",
                        message=f"nodes[{idx}].dependencies[{dep_idx}] 引用了不存在的节点 '{dep}'.",
                        location=f"nodes[{idx}].dependencies[{dep_idx}]",
                        auto_correctable=False,
                    )
                )
    return issues


def _detect_custom_selector_issues(payload: Dict[str, Any]) -> List[Issue]:
    issues: List[Issue] = []
    nodes = payload.get("nodes") or []
    for idx, node in enumerate(nodes):
        if not isinstance(node, dict):
            continue
        selector = node.get("selector")
        if not isinstance(selector, dict):
            continue
        selector_type = selector.get("type")
        if selector_type != "custom":
            continue
        function = selector.get("function")
        if not isinstance(function, str) or not function.strip():
            issues.append(
                Issue(
                    type="custom_selector_missing_function",
                    severity="warning",
                    message=f"nodes[{idx}] 使用 custom selector 但缺少 function 字段。",
                    location=f"nodes[{idx}].selector.function",
                    auto_correctable=False,
                )
            )
    return issues


def _collect_jmespath_issues(payload: Any) -> List[Issue]:
    issues: List[Issue] = []

    def _escape(token: str) -> str:
        return token.replace("~", "~0").replace("/", "~1")

    def _pointer(path: str, token: str) -> str:
        escaped = _escape(token)
        return f"{path}/{escaped}" if path else f"/{escaped}"

    def _walk(value: Any, path: str) -> None:
        if isinstance(value, dict):
            for key, nested in value.items():
                _walk(nested, _pointer(path, str(key)))
        elif isinstance(value, list):
            for index, nested in enumerate(value):
                _walk(nested, _pointer(path, str(index)))
        elif isinstance(value, str) and value.strip().lower().startswith("j:"):
            expression = value.split(":", 1)[1].strip() if ":" in value else ""
            if not expression:
                issues.append(
                    Issue(
                        type="jmespath_empty_expression",
                        severity="warning",
                        message="JMESPath 表达式缺少内容",
                        location=path or "/",
                        auto_correctable=False,
                    )
                )
                return
            try:
                jmespath.compile(expression)
            except Exception as exc:
                issues.append(
                    Issue(
                        type="jmespath_syntax_error",
                        severity="warning",
                        message=f"JMESPath 解析失败：{exc}",
                        location=path or "/",
                        auto_correctable=False,
                    )
                )

    _walk(payload, "")
    return issues


def _compare_steps_and_nodes(steps: Sequence[str], payload: Dict[str, Any]) -> Optional[Issue]:
    nodes = payload.get("nodes") or []
    if not isinstance(nodes, list):
        return None
    if abs(len(steps) - len(nodes)) <= 1:
        return None
    return Issue(
        type="running_steps_mismatch",
        severity="suggestion",
        message=(
            f"running_steps 数量 ({len(steps)}) 与 nodes 数量 ({len(nodes)}) 相差较大，"
            "建议保持概述步骤与实际节点数基本一致。"
        ),
        location="running_steps",
        auto_correctable=False,
    )


# ---------------------------------------------------------------------------
# 格式化
# ---------------------------------------------------------------------------
def _format_success_message(summary: Dict[str, Any], resolved: Dict[str, Any], issues: Sequence[Issue]) -> str:
    schedule_name = summary.get("name") or summary.get("id") or "(unknown)"
    renamed_from = summary.get("renamed_from")
    rename_hint = ""
    if renamed_from and renamed_from != schedule_name:
        rename_hint = f"（原始名称 '{renamed_from}' 已被占用，系统改为 '{schedule_name}'）"
    agent_set = (resolved.get("agent_set") or {}).get("name") or "(unknown)"
    environment = (resolved.get("environment") or {}).get("name") or "(unknown)"
    logic_count = len(resolved.get("logics") or [])

    lines = [
        f"Schedule '{schedule_name}' 创建成功。{rename_hint}".rstrip(),
        f"已绑定 Agent Set：{agent_set}，Environment：{environment}，引用 Logic 数量：{logic_count}。",
    ]

    warnings = [issue.message for issue in issues if issue.severity == "warning"]
    suggestions = [issue.message for issue in issues if issue.severity == "suggestion"]
    if warnings:
        lines.append("⚠️ 警告：")
        lines.extend(f"- {item}" for item in warnings)
    if suggestions:
        lines.append("💡 建议：")
        lines.extend(f"- {item}" for item in suggestions)
    return "\n".join(lines).strip()


def _format_failure_message(reason: str, errors: Sequence[str]) -> str:
    lines = [f"Schedule 创建失败：{reason}。"]
    lines.extend(f"- {err}" for err in errors)
    return "\n".join(lines).strip()


def _collect_warning_messages(issues: Sequence[Issue]) -> List[str]:
    messages: List[str] = []
    seen: Set[str] = set()
    for issue in issues:
        if issue.severity in {"warning", "suggestion"} and issue.message not in seen:
            seen.add(issue.message)
            messages.append(issue.message)
    return messages


def _build_failure_payload(
    *,
    name: str,
    errors: Sequence[str],
    warnings: Sequence[str],
    message: str,
    issues: Sequence[Issue],
) -> Dict[str, Any]:
    return {
        "kind": "schedules",
        "status": "failed",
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
        "kind": "schedules",
        "status": "success",
        "name": summary.get("name"),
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


def _normalize_logic_name(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    normalized = value.strip()
    if normalized.startswith("logics."):
        parts = normalized.split(".")
        if len(parts) >= 4 and parts[2] in {"rules", "behaviors"}:
            module = parts[1]
            func_name = parts[-1]
            if module and func_name:
                return f"{module}.{func_name}"
    return normalized


async def process_schedule_patch(
    *,
    schedule_name: str,
    patches: List[Dict[str, Any]],
    schedules_service: SchedulesService,
    logics_service: LogicsService,
    agent_sets_service: AgentSetsService,
    environment_assets_service: EnvironmentAssetsService,
) -> Dict[str, Any]:
    try:
        current_payload = await schedules_service.get_async(schedule_name)
    except FileNotFoundError:
        error_msg = f"Schedule '{schedule_name}' 不存在。"
        message = _format_patch_failure_message("目标不存在", [error_msg])
        return _build_failure_payload(
            name=schedule_name,
            errors=[error_msg],
            warnings=[],
            message=message,
            issues=[],
        )

    try:
        patch_obj = jsonpatch.JsonPatch(list(patches or []))
    except (jsonpatch.JsonPatchException, ValueError) as exc:
        message = _format_patch_failure_message("补丁解析失败", [str(exc)])
        return _build_failure_payload(
            name=schedule_name,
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
            name=schedule_name,
            errors=[str(exc)],
            warnings=[],
            message=message,
            issues=[],
        )

    if not isinstance(patched_payload, dict):
        error_msg = "Schedule payload 必须是对象。"
        message = _format_patch_failure_message("结构非法", [error_msg])
        return _build_failure_payload(
            name=schedule_name,
            errors=[error_msg],
            warnings=[],
            message=message,
            issues=[],
        )

    payload_name = str(patched_payload.get("name") or schedule_name)
    schedule_core = {
        key: value
        for key, value in patched_payload.items()
        if key not in {"name", "running_steps", "dependencies"}
    }
    validation = _validate_inputs(
        name=payload_name,
        schedule_data=schedule_core,
        running_steps=patched_payload.get("running_steps") or [],
        dependencies=patched_payload.get("dependencies") or {},
    )
    if not validation.is_valid:
        message = _format_patch_failure_message("参数校验失败", validation.errors)
        return _build_failure_payload(
            name=payload_name,
            errors=validation.errors,
            warnings=validation.warnings,
            message=message,
            issues=[],
        )

    normalized_steps = _normalize_running_steps(patched_payload.get("running_steps") or [])
    patched_payload["running_steps"] = normalized_steps

    try:
        dependency_bundle, dependency_issues = await _resolve_dependencies(
            dependencies=patched_payload.get("dependencies") or {},
            logics_service=logics_service,
            agent_sets_service=agent_sets_service,
            environment_assets_service=environment_assets_service,
        )
    except ValueError as exc:
        issue = Issue(
            type="dependency_resolution_error",
            severity="fatal",
            message=str(exc),
            location="dependencies",
            auto_correctable=False,
        )
        message = _format_patch_failure_message("依赖解析失败", [issue.message])
        return _build_failure_payload(
            name=payload_name,
            errors=[issue.message],
            warnings=[],
            message=message,
            issues=[issue],
        )

    patched_payload["dependencies"] = deepcopy(dependency_bundle.persisted)

    corrections: List[Correction] = []
    issues: List[Issue] = list(dependency_issues)
    node_ids = _collect_node_ids(patched_payload)
    issues.extend(_detect_node_id_issues(node_ids))
    duplicate_ops = _detect_duplicate_operator_ids(patched_payload)
    if duplicate_ops:
        issues.append(
            Issue(
                type="duplicate_operator_id",
                severity="fatal",
                message=f"operator.id 必须全局唯一，重复值：{', '.join(sorted(duplicate_ops))}",
                location="nodes[].operators[].id",
                auto_correctable=False,
            )
        )

    corrections.extend(_auto_fill_linear_dependencies(patched_payload))
    corrections.extend(_normalize_operator_names(patched_payload))
    corrections.extend(_default_converter_expression(patched_payload))

    modules_in_use, logic_ref_issues = _collect_logic_usage(patched_payload)
    issues.extend(logic_ref_issues)
    logic_corrections, logic_auto_issues = _auto_add_logic_modules(
        patched_payload,
        dependency_bundle,
        modules_in_use,
    )
    corrections.extend(logic_corrections)
    issues.extend(logic_auto_issues)

    cycle_issue = _detect_dependency_cycles(patched_payload, node_ids)
    if cycle_issue:
        issues.append(cycle_issue)
    issues.extend(_detect_missing_dependency_targets(patched_payload, node_ids))
    issues.extend(_detect_custom_selector_issues(patched_payload))
    issues.extend(_collect_jmespath_issues(patched_payload))
    suggestion = _compare_steps_and_nodes(normalized_steps, patched_payload)
    if suggestion:
        issues.append(suggestion)

    fatal_blockers = [issue for issue in issues if issue.severity == "fatal" and not issue.auto_correctable]
    if fatal_blockers:
        message = _format_patch_failure_message("发现阻断性问题", [issue.message for issue in fatal_blockers])
        return _build_failure_payload(
            name=payload_name,
            errors=[issue.message for issue in fatal_blockers],
            warnings=_collect_warning_messages(issues),
            message=message,
            issues=issues,
        )

    try:
        update_result = await schedules_service.update_async(schedule_name, patched_payload)
    except FileExistsError as exc:
        message = _format_patch_failure_message("名称冲突", [str(exc)])
        return _build_failure_payload(
            name=payload_name,
            errors=[str(exc)],
            warnings=_collect_warning_messages(issues),
            message=message,
            issues=issues,
        )
    except FileNotFoundError as exc:
        message = _format_patch_failure_message("目标不存在", [str(exc)])
        return _build_failure_payload(
            name=payload_name,
            errors=[str(exc)],
            warnings=_collect_warning_messages(issues),
            message=message,
            issues=issues,
        )
    except ValueError as exc:
        message = _format_patch_failure_message("服务拒绝更新", [str(exc)])
        return _build_failure_payload(
            name=payload_name,
            errors=[str(exc)],
            warnings=_collect_warning_messages(issues),
            message=message,
            issues=issues,
        )

    summary = {
        key: value
        for key, value in update_result.items()
        if key in {"name", "id", "updated_at", "path"}
    }
    schedule_view = dict(update_result.get("schedule", patched_payload))
    schedule_view["resolved_dependencies"] = dependency_bundle.resolved

    warnings = _collect_warning_messages(issues)
    message = _format_patch_success_message(summary, dependency_bundle.resolved, issues)
    payload = {
        "kind": "schedules",
        "status": "success",
        "name": summary.get("name"),
        "summary": summary,
        "schedule": schedule_view,
        "message": message,
        "errors": [],
        "warnings": warnings,
        "details": {
            "issues": [issue.to_dict() for issue in issues],
            "corrections": [correction.to_dict() for correction in corrections],
            "changed_paths": list(_CHANGED_PATHS_ON_CREATE),
        },
    }
    new_name = summary.get("name") or schedule_name
    if new_name != schedule_name:
        payload["renamed_from"] = schedule_name
    return payload


def _format_patch_failure_message(reason: str, errors: Sequence[str]) -> str:
    lines = [f"Schedule 更新失败：{reason}。"]
    lines.extend(f"- {err}" for err in errors)
    return "\n".join(lines).strip()


def _format_patch_success_message(
    summary: Dict[str, Any],
    resolved: Dict[str, Any],
    issues: Sequence[Issue],
) -> str:
    schedule_name = summary.get("name") or summary.get("id") or "(unknown)"
    agent_set = (resolved.get("agent_set") or {}).get("name") or "(unknown)"
    environment = (resolved.get("environment") or {}).get("name") or "(unknown)"
    logic_count = len(resolved.get("logics") or [])
    lines = [
        f"Schedule '{schedule_name}' 更新成功。",
        f"绑定 Agent Set：{agent_set}，Environment：{environment}，引用 Logic 数量：{logic_count}。",
    ]
    warnings = [issue.message for issue in issues if issue.severity == "warning"]
    suggestions = [issue.message for issue in issues if issue.severity == "suggestion"]
    if warnings:
        lines.append("⚠️ 警告：")
        lines.extend(f"- {msg}" for msg in warnings)
    if suggestions:
        lines.append("💡 建议：")
        lines.extend(f"- {msg}" for msg in suggestions)
    return "\n".join(lines).strip()


__all__ = ["process_schedule_creation", "process_schedule_patch"]