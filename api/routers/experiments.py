"""
实验静态化与查询 API。
"""

from __future__ import annotations

import asyncio
import errno
import json
import re
import hashlib
import os
import tempfile
import shutil
import zipfile
from pathlib import Path
from collections import OrderedDict
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException, Query, Path as PathParam
from fastapi.responses import StreamingResponse, FileResponse
from pydantic import BaseModel, ConfigDict, Field

from api.core.dependencies import CommonDependencies, get_space_manager
from api.routers.model_configs import get_current_user_id
from core.experiments import ExperimentPreparationResult, ExperimentSpecification
from core.space_manager import SpaceError, SpaceManager, SpaceManagerError
from simengine.streaming import StreamingMessage
from core.services.experiment_notebook_service import ExperimentNotebookService


router = APIRouter(tags=["experiments"])


class ExperimentRequest(BaseModel):
    schedule_name: str = Field(..., description="Schedule 资产名称")
    experiment_name: Optional[str] = Field(default=None, description="（可选）实验名称，不提供时沿用 Schedule 名称")
    steps: Optional[int] = Field(default=None, ge=1, description="仿真步数，可选")
    # Trial Run 扩展
    is_trail_run: Optional[bool] = Field(default=False, description="是否启动 Trial Run（试运行）模式")
    trail_config: Optional[Dict[str, Any]] = Field(default=None, description="Trial Run 配置（如 max_agents/min_agents_per_type/seed）")


class ExperimentResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    experiment_id: str = Field(..., alias="experimentId")
    experiment_name: str = Field(..., alias="experimentName")


class ExperimentPreparationResponse(ExperimentResponse):
    model_config = ConfigDict(populate_by_name=True)

    file_manifest: List[Dict[str, str]] = Field(..., alias="fileManifest")
    root_path: str = Field(..., alias="rootPath")
    steps: Optional[int] = Field(default=None, alias="steps")


class ExperimentRunRequest(BaseModel):
    # 当 steps 缺省时，在路由中回退：优先根 metadata.json 的 steps，否则 10
    steps: Optional[int] = Field(default=None, ge=1, description="仿真步数；缺省则回退到元数据或 10")


def _ensure_results_dir(space, experiment_id: str) -> Path:
    """解析实验结果目录，确保路径合法。"""
    results = Path(space.workspace_root) / "experiments" / experiment_id / "results"
    if not results.exists():
        raise HTTPException(status_code=404, detail=f"实验 {experiment_id} 不存在或尚未生成结果")
    return results


def _ensure_logs_dir(space, experiment_id: str) -> Path:
    """返回日志目录，若不存在则创建空目录结构。"""
    results_dir = _ensure_results_dir(space, experiment_id)
    logs_dir = results_dir / "logs"
    if not logs_dir.exists():
        raise HTTPException(status_code=404, detail=f"实验 {experiment_id} 尚未生成日志")
    return logs_dir


async def _read_json_file(path: Path) -> Optional[Any]:
    """异步读取 JSON 文件，若不存在则返回 None。"""
    if not path.exists():
        return None

    def _load() -> Any:
        with path.open("r", encoding="utf-8") as fp:
            return json.load(fp)

    try:
        return await asyncio.to_thread(_load)
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=500, detail=f"{path.name} 为无效 JSON：{exc}") from exc


_CHECKPOINT_CONVERSION_CACHE_LIMIT = 16
_CHECKPOINT_CONVERSION_CACHE: "OrderedDict[Tuple[str, float], Dict[str, Any]]" = OrderedDict()


def _get_converted_checkpoint(path: Path, mtime: float, raw_data: Any) -> Any:
    """统一转换 checkpoint 数据结构以适配前端视图，带简单的内存缓存。"""
    if not isinstance(raw_data, dict):
        return raw_data

    cache_key = (str(path), mtime)
    cached = _CHECKPOINT_CONVERSION_CACHE.get(cache_key)
    if cached is not None:
        _CHECKPOINT_CONVERSION_CACHE.move_to_end(cache_key)
        return cached

    converted = _convert_checkpoint_payload(raw_data)
    _CHECKPOINT_CONVERSION_CACHE[cache_key] = converted
    _CHECKPOINT_CONVERSION_CACHE.move_to_end(cache_key)
    while len(_CHECKPOINT_CONVERSION_CACHE) > _CHECKPOINT_CONVERSION_CACHE_LIMIT:
        _CHECKPOINT_CONVERSION_CACHE.popitem(last=False)
    return converted


def _convert_checkpoint_payload(raw_data: Dict[str, Any]) -> Dict[str, Any]:
    metrics = raw_data.get("metrics")
    step_metrics = raw_data.get("step_metrics")

    metrics_converted = _convert_metrics_section(metrics)
    step_metrics_converted = (
        _convert_metrics_section(step_metrics) if isinstance(step_metrics, dict) else step_metrics
    )

    updated = False
    converted = dict(raw_data)
    if metrics_converted is not metrics:
        converted["metrics"] = metrics_converted
        updated = True
    if step_metrics_converted is not step_metrics:
        converted["step_metrics"] = step_metrics_converted
        updated = True

    return converted if updated else raw_data


def _convert_metrics_section(section: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    if not isinstance(section, dict):
        return section

    root = section.get("jmespath_root")
    if not isinstance(root, dict):
        return section

    nodes = root.get("nodes")
    if not isinstance(nodes, dict) or not nodes:
        return section

    requires_conversion = any(
        isinstance(operator_payload, dict) and "outputs" in operator_payload
        for node_payload in nodes.values()
        if isinstance(node_payload, dict)
        for operator_payload in (node_payload.get("operators") or {}).values()
    )

    if not requires_conversion:
        return section

    converted_nodes = {
        node_id: _convert_node_payload(node_id, node_payload)
        for node_id, node_payload in nodes.items()
    }

    converted_root = dict(root)
    converted_root["nodes"] = converted_nodes

    converted_section = dict(section)
    converted_section["jmespath_root"] = converted_root
    return converted_section


def _convert_node_payload(node_id: str, payload: Any) -> Any:
    if not isinstance(payload, dict):
        return payload

    converted = dict(payload)
    converted.setdefault("id", node_id)

    operators_payload = payload.get("operators")
    if isinstance(operators_payload, dict):
        converted["operators"] = {
            op_id: _convert_operator_payload(op_id, op_payload)
            for op_id, op_payload in operators_payload.items()
        }

    return converted


def _normalize_execution_payload(record: Dict[str, Any]) -> Dict[str, Any]:
    execution = dict(record)

    # 确保所有关键字段都存在
    execution.setdefault("agent_id", record.get("agent_id", "unknown"))
    execution.setdefault("status", record.get("status", "unknown"))
    execution.setdefault("inputs", record.get("inputs", {}))
    execution.setdefault("output", record.get("output", {}))
    execution.setdefault("error_message", record.get("error_message"))
    execution.setdefault("execution_time", record.get("execution_time"))

    metadata = execution.get("metadata")
    if not isinstance(metadata, dict):
        execution["metadata"] = metadata if metadata is not None else {}

    inputs_payload = execution.get("inputs")
    if isinstance(inputs_payload, dict):
        execution["inputs"] = inputs_payload
    else:
        execution["inputs"] = inputs_payload if inputs_payload is not None else {}

    return execution


def _convert_operator_payload(operator_id: str, payload: Any) -> Any:
    if not isinstance(payload, dict):
        return payload

    converted = dict(payload)
    converted.setdefault("id", operator_id)
    converted.setdefault("type", payload.get("type", "unknown"))

    executions: List[Dict[str, Any]] = []
    candidate_records: List[Any] = []

    existing_executions = payload.get("executions")
    if isinstance(existing_executions, dict):
        candidate_records.extend(existing_executions.values())
    elif isinstance(existing_executions, list):
        candidate_records.extend(existing_executions)

    if not candidate_records:
        outputs = payload.get("outputs")
        if isinstance(outputs, list):
            candidate_records.extend(outputs)

    for record in candidate_records:
        if isinstance(record, dict):
            normalized = _normalize_execution_payload(record)
            if not normalized.get("output") and record:
                # Older checkpoints stored only the raw output payload.
                normalized["output"] = record
            executions.append(normalized)
        else:
            executions.append(
                {
                    "agent_id": "unknown",
                    "status": "unknown",
                    "inputs": {},
                    "output": record,
                    "error_message": None,
                    "execution_time": None,
                    "metadata": {},
                }
            )

    converted["executions"] = executions
    converted.pop("outputs", None)
    return converted


def _extract_step_node(record: Dict[str, Any]) -> Tuple[Optional[str], Optional[str]]:
    """从事件记录中解析 step_id 与 node_id。"""
    step_id = record.get("step_id")
    node_id = record.get("node_id")

    context_stack = record.get("context_stack")
    if isinstance(context_stack, list):
        for frame in reversed(context_stack):
            if step_id is None and frame.get("type") == "step":
                step_id = str(frame.get("id"))
            if node_id is None and frame.get("type") == "node":
                node_id = str(frame.get("id"))
            if step_id is not None and node_id is not None:
                break

    return step_id, node_id


def _build_streaming_message_dict(message_type: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    """复用 StreamingMessage 的结构生成消息字典。"""
    raw = StreamingMessage(message_type, payload).to_bytes().decode("utf-8").rstrip("\n")
    return json.loads(raw)


def _is_terminal_status(status_payload: Optional[Dict[str, Any]]) -> bool:
    """判断实验状态是否处于终态，用于控制事件流连接行为。"""
    if not status_payload:
        return False
    status_value = str(status_payload.get("status", "")).lower()
    return status_value in {"completed", "failed"}


def _parse_step_number(step_id: Optional[str]) -> Optional[int]:
    """尝试从 step_id 中提取数值部分。"""
    if step_id is None:
        return None
    if isinstance(step_id, int):
        return step_id

    candidate = str(step_id).strip()
    if not candidate:
        return None

    match = re.search(r"(\d+)$", candidate)
    if match:
        try:
            return int(match.group(1))
        except ValueError:
            return None

    try:
        return int(candidate)
    except ValueError:
        return None


def _resolve_latest_checkpoint_step(results_dir: Path, metadata: Dict[str, Any]) -> Optional[int]:
    """根据 metadata 与现有文件推断最新的 checkpoint step 编号。"""
    candidate = metadata.get("last_checkpoint_step")
    if isinstance(candidate, int) and candidate >= 0:
        return candidate

    checkpoints_dir = results_dir / "checkpoints"
    if not checkpoints_dir.exists():
        return None

    latest: Optional[int] = None
    for file_path in checkpoints_dir.glob("checkpoint_*.json"):
        match = re.search(r"(\d+)$", file_path.stem)
        if not match:
            continue
        try:
            step_number = int(match.group(1))
        except ValueError:
            continue
        if latest is None or step_number > latest:
            latest = step_number
    return latest


async def _load_latest_snapshot(
    results_dir: Path,
    metadata: Dict[str, Any],
) -> Optional[Tuple[int, Dict[str, Any], Path]]:
    """加载最近一次 checkpoint 的内容。"""
    step_number = _resolve_latest_checkpoint_step(results_dir, metadata)
    if step_number is None:
        return None

    checkpoint_path = results_dir / "checkpoints" / f"checkpoint_{step_number:06d}.json"
    if not checkpoint_path.exists():
        return None

    snapshot_data = await _read_json_file(checkpoint_path)
    if snapshot_data is None:
        return None
    return step_number, snapshot_data, checkpoint_path


async def _load_snapshot_payload_for_step(
    results_dir: Path,
    metadata: Dict[str, Any],
    step_number: int,
    *,
    include_diffs: bool = True,
    max_diff_events: Optional[int] = 1000,
) -> Optional[Tuple[Dict[str, Any], Optional[Dict[str, Any]]]]:
    """按步加载 checkpoint，并返回与实时流结构一致的快照/差异数据。"""
    checkpoint_path = results_dir / "checkpoints" / f"checkpoint_{step_number:06d}.json"
    if not checkpoint_path.exists():
        return None

    snapshot_data = await _read_json_file(checkpoint_path)
    if snapshot_data is None:
        return None

    diff_dir_path = results_dir / "diffs" / f"diffs_from_step_{step_number:06d}.jsonl"
    legacy_diff_path = results_dir / "events" / f"events_from_step_{step_number:06d}.jsonl"
    diff_log_path = diff_dir_path if diff_dir_path.exists() else legacy_diff_path
    diff_log_exists = diff_log_path.exists()

    snapshot_metrics = snapshot_data.get("metrics") or snapshot_data.get("step_metrics")
    if snapshot_metrics is not None and "metrics" not in snapshot_data:
        snapshot_data["metrics"] = snapshot_metrics

    snapshot_payload: Dict[str, Any] = {
        "step_number": step_number,
        "step_label": f"step_{step_number:06d}",
        "checkpoint_path": str(checkpoint_path),
        "snapshot": snapshot_data,
        "diff_log_file": str(diff_log_path),
        "diff_log_exists": diff_log_exists,
    }
    if snapshot_metrics is not None:
        snapshot_payload["metrics"] = snapshot_metrics
    if metadata:
        snapshot_payload["metadata"] = metadata

    diff_payload: Optional[Dict[str, Any]] = None
    if include_diffs and diff_log_exists:
        diff_records, diff_exists = await _load_step_diff_events(
            diff_log_path,
            max_events=max_diff_events,
        )
        if diff_exists:
            diff_payload = {
                "step_number": step_number,
                "step_label": f"step_{step_number:06d}",
                "events": diff_records,
                "diffs": diff_records,
                "log_file": str(diff_log_path),
            }

    return snapshot_payload, diff_payload


async def _load_step_diff_events(
    diff_log_path: Path,
    *,
    max_events: Optional[int] = 1000,
) -> Tuple[List[Dict[str, Any]], bool]:
    """读取指定 diff 日志文件中的差异记录。"""
    if not diff_log_path.exists():
        return [], False

    records: List[Dict[str, Any]] = []
    async for _, record in _iterate_event_records(diff_log_path):
        records.append(record)
        if max_events is not None and len(records) >= max_events:
            break

    return records, True


async def _iterate_event_records(events_path: Path) -> AsyncIterator[Tuple[int, Dict[str, Any]]]:
    """异步逐行读取事件文件，返回 (offset, record)。"""
    if not events_path.exists():
        return

    with events_path.open("r", encoding="utf-8") as fp:
        while True:
            offset = fp.tell()
            line = await asyncio.to_thread(fp.readline)
            if not line:
                break
            stripped = line.strip()
            if not stripped:
                continue
            try:
                record = json.loads(stripped)
            except json.JSONDecodeError:
                continue
            yield offset, record


def _build_specification(payload: ExperimentRequest) -> ExperimentSpecification:
    experiment_name = payload.experiment_name or payload.schedule_name
    return ExperimentSpecification(
        experiment_name=experiment_name,
        schedule_name=payload.schedule_name,
        steps=payload.steps,
        is_trail_run=bool(payload.is_trail_run or False),
        trail_config=payload.trail_config,
    )


async def _prepare_experiment(
    *,
    project_id: str,
    request: ExperimentRequest,
    space_manager: SpaceManager,
    user_id: str,
) -> ExperimentPreparationResult:
    try:
        return await space_manager.prepare_experiment(
            project_id,
            specification=_build_specification(request),
            user_id=user_id,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except SpaceManagerError as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.get("/experiments/prerequisites")
async def check_prerequisites(
    deps: CommonDependencies = Depends(),
) -> Dict[str, Any]:
    project_id = deps.project_id
    try:
        schedules_service = await deps.agent_manager.get_schedules_service(project_id)
        agent_sets_service = await deps.agent_manager.get_agent_sets_service(project_id)
        env_service = await deps.agent_manager.get_environment_assets_service(project_id)
    except Exception as exc:  # pragma: no cover - 依赖获取失败属异常场景
        raise HTTPException(status_code=500, detail=f"无法解析实验依赖：{exc}") from exc

    schedules, agent_sets, environments = await asyncio.gather(
        asyncio.to_thread(schedules_service.list),
        asyncio.to_thread(agent_sets_service.list_set_summaries, page=0, page_size=1),
        asyncio.to_thread(env_service.list_envs),
    )
    agent_set_items, _ = agent_sets
    return {
        "has_schedules": len(schedules) > 0,
        "has_agent_sets": len(agent_set_items) > 0,
        "has_environments": len(environments) > 0,
    }


@router.post("/experiments/prepare", response_model=ExperimentPreparationResponse)
async def prepare_experiment(
    body: ExperimentRequest,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
    user_id: str = Depends(get_current_user_id),
) -> ExperimentPreparationResponse:
    result = await _prepare_experiment(
        project_id=deps.project_id,
        request=body,
        space_manager=space_manager,
        user_id=user_id,
    )
    return ExperimentPreparationResponse(
        experiment_id=result.experiment_id,
        experiment_name=result.experiment_name,
        file_manifest=result.file_manifest,
        root_path=result.root_path,
        steps=result.steps,
    )


@router.post("/experiments", response_model=ExperimentResponse)
async def create_experiment(
    body: ExperimentRequest,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
    user_id: str = Depends(get_current_user_id),
) -> ExperimentResponse:
    result = await _prepare_experiment(
        project_id=deps.project_id,
        request=body,
        space_manager=space_manager,
        user_id=user_id,
    )
    return ExperimentResponse(experiment_id=result.experiment_id, experiment_name=result.experiment_name)


@router.get("/experiments")
async def list_experiments(
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    space = await space_manager.get_space(deps.project_id)
    return await space.list_experiments()


@router.post("/experiments/{experiment_id}/run")
async def run_experiment(
    experiment_id: str,
    body: ExperimentRunRequest,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    space = await space_manager.get_space(deps.project_id)
    # 步数回退策略：优先 body.steps；否则尝试从根 metadata.json 读取；最终回退到 10
    steps: int
    if body.steps is not None:
        steps = body.steps
    else:
        try:
            experiment_root = space.workspace_root / "experiments" / experiment_id
            metadata_path = experiment_root / "metadata.json"
            if metadata_path.exists():
                with metadata_path.open("r", encoding="utf-8") as fp:
                    meta = json.load(fp) or {}
                maybe_steps = meta.get("steps")
                if isinstance(maybe_steps, int) and maybe_steps >= 1:
                    steps = maybe_steps
                else:
                    steps = 10
            else:
                steps = 10
        except Exception:
            steps = 10
    try:
        return await space_manager.run_experiment(
            deps.project_id,
            experiment_id,
            steps=steps,
        )
    except SpaceError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # pragma: no cover - 防御性兜底
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.get("/experiments/{experiment_id}")
async def get_experiment_status(
    experiment_id: str,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    space = await space_manager.get_space(deps.project_id)
    return await space.get_experiment_status(experiment_id)


@router.get("/experiments/{experiment_id}/status")
async def get_experiment_monitoring_status(
    experiment_id: str,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    """读取 status.json 与 progress.json，返回统一的实验状态。"""
    space = await space_manager.get_space(deps.project_id)
    results_dir = _ensure_results_dir(space, experiment_id)

    status_data = await _read_json_file(results_dir / "status.json") or {}
    progress_data = await _read_json_file(results_dir / "progress.json") or {}

    # 尝试从最新的 checkpoint 中提取环境信息
    metadata_path = results_dir / "metadata" / "metadata.json"
    metadata_data = await _read_json_file(metadata_path) or {}
    snapshot_info = await _load_latest_snapshot(results_dir, metadata_data)

    latest_snapshot_payload: Optional[Dict[str, Any]] = None
    environment_info = None
    if snapshot_info is not None:
        snapshot_step, snapshot_data, checkpoint_path = snapshot_info
        env_data = snapshot_data.get("environment_data", {})
        if env_data:
            environment_info = {
                "type": env_data.get("type", "unknown"),
                "state": env_data.get("state", {}),
            }
        diff_log_path = results_dir / "diffs" / f"diffs_from_step_{snapshot_step:06d}.jsonl"
        snapshot_metrics = snapshot_data.get("metrics") or snapshot_data.get("step_metrics")
        if snapshot_metrics is not None and "metrics" not in snapshot_data:
            snapshot_data["metrics"] = snapshot_metrics
        latest_snapshot_payload = {
            "step_number": snapshot_step,
            "step_label": f"step_{snapshot_step:06d}",
            "checkpoint_path": str(checkpoint_path),
            "snapshot": snapshot_data,
            "diff_log_file": str(diff_log_path),
            "diff_log_exists": diff_log_path.exists(),
        }
        if snapshot_metrics is not None:
            latest_snapshot_payload["metrics"] = snapshot_metrics
        if metadata_data:
            latest_snapshot_payload["metadata"] = metadata_data

    return {
        "experiment_id": experiment_id,
        "status": status_data.get("status", "pending"),
        "socket_available": bool(status_data.get("socket_available", False)),
        "socket_path": status_data.get("socket_path"),
        "requested_socket_path": status_data.get("requested_socket_path"),
        "progress": progress_data,
        "lifecycle": status_data.get("lifecycle", {}),
        "error": status_data.get("error"),
        "environment": environment_info,
        "latest_snapshot": latest_snapshot_payload,
    }


@router.get("/experiments/{experiment_id}/snapshots/{step_number}")
async def get_experiment_snapshot_at_step(
    experiment_id: str,
    step_number: int = PathParam(..., ge=0, description="目标仿真步数"),
    include_diffs: bool = Query(True, description="是否返回对应的 diff 记录"),
    diff_limit: int = Query(1000, ge=1, le=5000, description="差异记录的最大返回条数"),
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    """按步读取实验快照，用于时间轴回放。"""
    space = await space_manager.get_space(deps.project_id)
    results_dir = _ensure_results_dir(space, experiment_id)

    metadata_path = results_dir / "metadata" / "metadata.json"
    metadata_data = await _read_json_file(metadata_path) or {}

    payload = await _load_snapshot_payload_for_step(
        results_dir,
        metadata_data,
        step_number,
        include_diffs=include_diffs,
        max_diff_events=diff_limit if include_diffs else None,
    )
    if payload is None:
        raise HTTPException(
            status_code=404,
            detail=f"未找到实验 {experiment_id} 第 {step_number} 步的快照",
        )

    snapshot_payload, diff_payload = payload

    response: Dict[str, Any] = {"snapshot": snapshot_payload}
    if include_diffs and diff_payload is not None:
        response["diff"] = diff_payload

    return response


@router.get("/experiments/{experiment_id}/observations/{step_number}")
async def get_experiment_observation_at_step(
    experiment_id: str,
    step_number: int = PathParam(..., ge=0, description="目标仿真步数"),
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    """获取实验观察页面的专用数据。"""
    space = await space_manager.get_space(deps.project_id)
    results_dir = _ensure_results_dir(space, experiment_id)

    # Load observation data from checkpoint
    checkpoint_path = results_dir / "checkpoints" / f"checkpoint_{step_number:06d}.json"
    if not checkpoint_path.exists():
        raise HTTPException(
            status_code=404,
            detail=f"未找到实验 {experiment_id} 第 {step_number} 步的观察数据",
        )

    checkpoint_data = await _read_json_file(checkpoint_path)
    if checkpoint_data is None:
        raise HTTPException(
            status_code=500,
            detail=f"无法读取实验 {experiment_id} 第 {step_number} 步的快照数据",
        )

    # Check if observation_data exists (new format)
    if "observation_data" not in checkpoint_data:
        raise HTTPException(
            status_code=422,
            detail=f"实验 {experiment_id} 使用旧的数据格式，请重新运行实验以生成观察数据",
        )

    return checkpoint_data["observation_data"]


def _format_sse_payload(data: Dict[str, Any]) -> str:
    """将 JSON 数据格式化为 SSE 数据行。"""
    return f"data: {json.dumps(data, ensure_ascii=False)}\n\n"


async def _get_notebook_service(deps: CommonDependencies = Depends()) -> ExperimentNotebookService:
    try:
        return await deps.agent_manager.get_experiment_notebook_service(deps.project_id)
    except Exception as exc:  # pragma: no cover
        raise HTTPException(status_code=500, detail=f"无法获取 ExperimentNotebookService: {exc}")


@router.get("/experiments/{experiment_id}/notebook")
async def get_experiment_notebook(
    experiment_id: str,
    include_raw: bool = Query(False, description="是否同时返回原始配置内容"),
    raw_assets: Optional[str] = Query(
        None,
        description="需要返回原始内容的资产 key，使用逗号分隔。仅在 include_raw=true 时生效。",
    ),
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
    service: ExperimentNotebookService = Depends(_get_notebook_service),
):
    space = await space_manager.get_space(deps.project_id)
    experiment_root = space.workspace_root / "experiments" / experiment_id
    if not experiment_root.exists():
        raise HTTPException(status_code=404, detail=f"实验 {experiment_id} 不存在")
    raw_keys: List[str] = []
    if raw_assets:
        raw_keys = [item.strip() for item in raw_assets.split(",") if item.strip()]
    try:
        notebook = await service.build_notebook(
            experiment_root=experiment_root,
            include_raw=include_raw,
            raw_asset_keys=raw_keys,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"kind": "experiment_notebook", "notebook": notebook}


@router.get("/experiments/{experiment_id}/notebook/raw/{asset_key}")
async def get_experiment_notebook_asset(
    experiment_id: str,
    asset_key: str,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
    service: ExperimentNotebookService = Depends(_get_notebook_service),
):
    space = await space_manager.get_space(deps.project_id)
    experiment_root = space.workspace_root / "experiments" / experiment_id
    if not experiment_root.exists():
        raise HTTPException(status_code=404, detail=f"实验 {experiment_id} 不存在")
    key = asset_key.strip()
    if not key:
        raise HTTPException(status_code=400, detail="资产标识不能为空")
    try:
        payload = await service.load_raw_asset(experiment_root=experiment_root, asset_key=key)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"kind": "experiment_notebook_asset", "asset": payload}


UNIX_SOCKET_MAX_PATH_BYTES = 100  # 与 StreamingBridge._max_unix_socket_path 保持一致
_SOCKET_PROXY_DIR = Path(tempfile.gettempdir()) / "society0_sockets"


def _compute_socket_proxy_path(original: Path) -> Path:
    digest = hashlib.sha256(str(original).encode("utf-8")).hexdigest()[:16]
    return _SOCKET_PROXY_DIR / f"socket_{digest}.sock"


def _ensure_connectable_socket_path(original: Path) -> Tuple[Path, Optional[Path]]:
    """若 unix socket 路径过长，尝试创建较短的软链接路径。"""
    encoded_length = len(str(original).encode("utf-8"))
    if encoded_length <= UNIX_SOCKET_MAX_PATH_BYTES:
        return original, None

    proxy = _compute_socket_proxy_path(original)
    proxy.parent.mkdir(parents=True, exist_ok=True)

    # 软链接若已存在且指向相同目标，可直接复用
    if proxy.is_symlink():
        try:
            current_target = os.readlink(proxy)
        except OSError:
            current_target = None
        if current_target == str(original):
            return proxy, proxy

    if proxy.exists() or proxy.is_symlink():
        try:
            proxy.unlink()
        except FileNotFoundError:
            pass
    try:
        os.symlink(str(original), proxy)
    except FileExistsError:
        if proxy.is_symlink():
            try:
                current_target = os.readlink(proxy)
            except OSError:
                current_target = None
            if current_target == str(original):
                return proxy, proxy
        try:
            proxy.unlink()
        except FileNotFoundError:
            pass
        os.symlink(str(original), proxy)
    return proxy, proxy


def _cleanup_socket_proxy(proxy: Optional[Path]) -> None:
    if proxy is None:
        return
    try:
        if proxy.is_symlink():
            proxy.unlink()
    except FileNotFoundError:
        pass


def _resolve_socket_path(status_data: Dict[str, Any], results_dir: Path) -> Optional[Path]:
    """根据状态数据解析实际可用的 socket 路径。"""
    for key in ("socket_path", "requested_socket_path"):
        candidate = status_data.get(key)
        if candidate:
            path = Path(candidate)
            if path.exists():
                return path
    fallback = results_dir / "control.sock"
    if fallback.exists():
        return fallback
    return None


@router.get("/experiments/{experiment_id}/stream")
async def stream_experiment_events(
    experiment_id: str,
    include_history: bool = Query(True, description="是否推送历史事件"),
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    """通过 SSE 推送历史事件与实时事件。"""
    # FIXME: 临时禁用SSE流 - 改用前端轮询方案
    # 返回503让前端知道此功能暂时不可用
    raise HTTPException(
        status_code=503,
        detail="实时事件流功能临时禁用，请使用轮询方式（getMonitoringStatus）获取实验状态"
    )

    # 以下代码保留，待SSE问题解决后恢复
    # space = await space_manager.get_space(deps.project_id)
    # results_dir = _ensure_results_dir(space, experiment_id)

    status_path = results_dir / "status.json"
    status_data = await _read_json_file(status_path) or {}
    events_path = results_dir / "events.jsonl"
    progress_path = results_dir / "progress.json"
    metadata_path = results_dir / "metadata" / "metadata.json"

    socket_path = _resolve_socket_path(status_data, results_dir)
    socket_available = bool(status_data.get("socket_available")) and socket_path is not None
    if not socket_available and not include_history:
        raise HTTPException(status_code=410, detail="实验事件流不可用")

    async def event_generator():
        local_status = status_data
        local_socket_path = socket_path
        local_socket_available = socket_available
        terminal_mode = _is_terminal_status(status_data)
        connectable_socket_path: Optional[Path] = None
        proxy_socket_path: Optional[Path] = None

        def _reset_socket_proxy() -> None:
            nonlocal connectable_socket_path, proxy_socket_path
            if proxy_socket_path is not None:
                _cleanup_socket_proxy(proxy_socket_path)
            connectable_socket_path = None
            proxy_socket_path = None

        def _refresh_socket_proxy() -> None:
            nonlocal connectable_socket_path, proxy_socket_path
            if local_socket_path is None:
                _reset_socket_proxy()
                return
            connectable, proxy = _ensure_connectable_socket_path(local_socket_path)
            if proxy_socket_path is not None and proxy_socket_path != proxy:
                _cleanup_socket_proxy(proxy_socket_path)
            connectable_socket_path = connectable
            proxy_socket_path = proxy

        if local_socket_path is not None:
            _refresh_socket_proxy()

        async def _yield_keepalive(reason: str):
            nonlocal local_status, local_socket_path, local_socket_available, terminal_mode, connectable_socket_path, proxy_socket_path

            local_socket_available = False
            local_socket_path = None
            _reset_socket_proxy()

            is_terminal = _is_terminal_status(local_status)
            initial_state = "disconnected" if is_terminal else "connecting"
            message_text = (
                "实验已结束，当前展示历史事件记录。"
                if is_terminal
                else f"实验进程正在准备实时事件流（{reason}）"
            )

            transition_status = dict(local_status or {})
            transition_status["socket_available"] = False
            transition_status.setdefault("status", "pending")
            transition_status["connection_state"] = initial_state
            transition_status["connection_message"] = message_text

            yield _format_sse_payload(
                _build_streaming_message_dict("status", transition_status)
            )

            local_status = transition_status

            if is_terminal:
                terminal_mode = True
                return

            try:
                while True:
                    await asyncio.sleep(2.0)
                    refreshed_status = await _read_json_file(status_path) or {}
                    refreshed_socket = _resolve_socket_path(refreshed_status, results_dir)
                    if refreshed_status.get("socket_available") and refreshed_socket is not None:
                        local_status = dict(refreshed_status)
                        local_socket_path = refreshed_socket
                        local_socket_available = True
                        _refresh_socket_proxy()
                        # 仅更新本地状态，等待实际建连成功后再广播 live，避免状态抖动
                        return
                    if _is_terminal_status(refreshed_status):
                        terminal_mode = True
                        terminal_status = dict(refreshed_status)
                        terminal_status.setdefault("status", "completed")
                        terminal_status["socket_available"] = False
                        terminal_status["connection_state"] = "disconnected"
                        terminal_status["connection_message"] = "实验已结束，当前展示历史事件记录。"
                        local_status = terminal_status
                        _reset_socket_proxy()
                        yield _format_sse_payload(
                            _build_streaming_message_dict("status", terminal_status)
                        )
                        return
                    waiting_status = dict(local_status or {})
                    waiting_status["connection_state"] = "connecting"
                    waiting_status["socket_available"] = False
                    waiting_status.setdefault("status", "initializing")
                    waiting_status.setdefault(
                        "connection_message",
                        f"实验进程正在准备实时事件流（{reason}）",
                    )
                    local_status = waiting_status
                    yield _format_sse_payload(
                        _build_streaming_message_dict("status", waiting_status)
                    )
            except asyncio.CancelledError:
                return

        if include_history:
            if local_status:
                initial_status = dict(local_status)
                initial_status.setdefault("status", "pending")
                initial_status.setdefault(
                    "connection_state",
                    "live" if local_socket_available else "disconnected",
                )
                if not local_socket_available and _is_terminal_status(initial_status):
                    initial_status.setdefault(
                        "connection_message",
                        "实验已结束，当前展示历史事件记录。",
                    )
                yield _format_sse_payload(_build_streaming_message_dict("status", initial_status))

            progress_data = await _read_json_file(progress_path) or {}
            if progress_data:
                yield _format_sse_payload(_build_streaming_message_dict("progress", progress_data))

            metadata_data = await _read_json_file(metadata_path) or {}
            snapshot_info = await _load_latest_snapshot(results_dir, metadata_data)
            if snapshot_info is not None:
                snapshot_step, snapshot_data, checkpoint_path = snapshot_info
                diff_log_path = results_dir / "diffs" / f"diffs_from_step_{snapshot_step:06d}.jsonl"
                diff_records, diff_exists = await _load_step_diff_events(diff_log_path)
                if not diff_exists:
                    legacy_path = results_dir / "events" / f"events_from_step_{snapshot_step:06d}.jsonl"
                    legacy_records, legacy_exists = await _load_step_diff_events(legacy_path)
                    if legacy_exists:
                        diff_log_path = legacy_path
                        diff_records = legacy_records
                        diff_exists = True
                snapshot_metrics = snapshot_data.get("metrics") or snapshot_data.get("step_metrics")
                if snapshot_metrics is not None and "metrics" not in snapshot_data:
                    snapshot_data["metrics"] = snapshot_metrics

                snapshot_payload: Dict[str, Any] = {
                    "step_number": snapshot_step,
                    "step_label": f"step_{snapshot_step:06d}",
                    "checkpoint_path": str(checkpoint_path),
                    "snapshot": snapshot_data,
                    "diff_log_file": str(diff_log_path),
                    "diff_log_exists": diff_exists,
                }
                if snapshot_metrics is not None:
                    snapshot_payload["metrics"] = snapshot_metrics
                if metadata_data:
                    snapshot_payload["metadata"] = metadata_data

                yield _format_sse_payload(_build_streaming_message_dict("snapshot", snapshot_payload))

                if diff_records:
                    diff_payload = {
                        "step_number": snapshot_step,
                        "step_label": f"step_{snapshot_step:06d}",
                        "diffs": diff_records,
                        "events": diff_records,  # 兼容旧前端字段名称
                        "log_file": str(diff_log_path),
                    }
                    yield _format_sse_payload(_build_streaming_message_dict("diff", diff_payload))
            elif events_path.exists():
                async for offset, record in _iterate_event_records(events_path):
                    step_id, node_id = _extract_step_node(record)
                    payload = {
                        "event": record,
                        "step_id": step_id,
                        "node_id": node_id,
                        "log_file": str(events_path),
                        "log_offset": offset,
                    }
                    yield _format_sse_payload(_build_streaming_message_dict("event", payload))

        if not local_socket_available:
            async for message in _yield_keepalive("socket_unavailable"):
                yield message

            if terminal_mode:
                while True:
                    try:
                        await asyncio.sleep(10.0)
                        yield ": keep-alive\n\n"
                    except asyncio.CancelledError:
                        return

        while True:
            try:
                if local_socket_path is None:
                    raise FileNotFoundError("事件流 socket 尚未就绪")
                _refresh_socket_proxy()
                if connectable_socket_path is None:
                    raise FileNotFoundError("事件流 socket 尚未就绪")
                reader, writer = await asyncio.open_unix_connection(str(connectable_socket_path))
                break
            except FileNotFoundError as exc:
                async for message in _yield_keepalive(f"socket_missing: {exc}"):
                    yield message
                if terminal_mode:
                    while True:
                        try:
                            await asyncio.sleep(10.0)
                            yield ": keep-alive\n\n"
                        except asyncio.CancelledError:
                            return
                if not local_socket_available:
                    continue
                continue
            except OSError as exc:  # pragma: no cover - 系统级错误
                if exc.errno in {errno.ENOENT, errno.ENAMETOOLONG, errno.ENOTDIR}:
                    async for message in _yield_keepalive(f"socket_missing: {exc}"):
                        yield message
                    if terminal_mode:
                        while True:
                            try:
                                await asyncio.sleep(10.0)
                                yield ": keep-alive\n\n"
                            except asyncio.CancelledError:
                                return
                    if not local_socket_available:
                        continue
                    continue
                raise HTTPException(status_code=500, detail=f"事件流连接失败：{exc}") from exc

        try:
            while True:
                if local_status is None:
                    local_status = {"status": "running"}

                if local_status.get("connection_state") != "live" or not local_status.get("socket_available"):
                    ready_status = dict(local_status)
                    ready_status.setdefault("status", "running")
                    ready_status["socket_available"] = True
                    ready_status["connection_state"] = "live"
                    ready_status.pop("connection_message", None)
                    local_status = ready_status
                    yield _format_sse_payload(_build_streaming_message_dict("status", ready_status))

                line = await reader.readline()
                if not line:
                    break
                stripped = line.decode("utf-8").strip()
                if not stripped:
                    continue
                yield f"data: {stripped}\n\n"
        except asyncio.CancelledError:  # pragma: no cover - 客户端主动断开
            pass
        finally:
            writer.close()
            try:
                await writer.wait_closed()
            except Exception:  # pragma: no cover - 清理失败可忽略
                pass
            _reset_socket_proxy()

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/experiments/{experiment_id}/events")
async def list_experiment_events(
    experiment_id: str,
    from_step: Optional[int] = Query(None, ge=0, description="起始步数（包含）"),
    to_step: Optional[int] = Query(None, ge=0, description="结束步数（包含）"),
    event_type: Optional[str] = Query(None, description="事件类型过滤"),
    offset: int = Query(0, ge=0, description="分页偏移"),
    limit: int = Query(100, ge=1, le=1000, description="每页数量"),
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    """分页查询历史事件。"""
    space = await space_manager.get_space(deps.project_id)
    results_dir = _ensure_results_dir(space, experiment_id)
    events_path = results_dir / "events.jsonl"

    if not events_path.exists():
        return {
            "total": 0,
            "offset": offset,
            "limit": limit,
            "has_more": False,
            "events": [],
        }

    matched = 0
    selected: List[Dict[str, Any]] = []

    async for log_offset, record in _iterate_event_records(events_path):
        record_event_type = record.get("event_type")
        if event_type and record_event_type != event_type:
            continue

        step_id, node_id = _extract_step_node(record)
        step_number = _parse_step_number(step_id)

        if from_step is not None and (step_number is None or step_number < from_step):
            continue
        if to_step is not None and (step_number is None or step_number > to_step):
            continue

        payload = {
            "event": record,
            "step_id": step_id,
            "node_id": node_id,
            "log_file": str(events_path),
            "log_offset": log_offset,
        }
        matched += 1

        if matched <= offset:
            continue
        if len(selected) >= limit:
            continue
        selected.append(_build_streaming_message_dict("event", payload))

    has_more = matched > offset + len(selected)

    return {
        "total": matched,
        "offset": offset,
        "limit": limit,
        "has_more": has_more,
        "events": selected,
    }


def _validate_identifier(name: str, *, label: str) -> str:
    if "/" in name or "\\" in name or ".." in name:
        raise HTTPException(status_code=400, detail=f"非法的 {label} 标识符")
    return name


def _resolve_log_file(logs_dir: Path, log_type: str, agent_id: Optional[str]) -> Path:
    if log_type == "runtime":
        return logs_dir / "runtime.jsonl"
    if log_type == "schedule":
        return logs_dir / "schedule.jsonl"
    if log_type == "env":
        return logs_dir / "env.jsonl"
    if log_type == "system":
        return logs_dir / "system.jsonl"
    if log_type == "llm":
        return logs_dir / "resources" / "llm.jsonl"
    if log_type == "embedding":
        return logs_dir / "resources" / "embedding.jsonl"
    if log_type == "agent":
        if not agent_id:
            raise HTTPException(status_code=400, detail="agent 日志必须提供 agent_id")
        safe_agent_id = _validate_identifier(agent_id, label="agent_id")
        return logs_dir / "agents" / f"{safe_agent_id}.jsonl"
    raise HTTPException(status_code=400, detail=f"未知的日志类型: {log_type}")


def _load_log_records(
    file_path: Path,
    *,
    level: Optional[str],
    event: Optional[str],
    offset: int,
    limit: int,
) -> Dict[str, Any]:
    if not file_path.exists():
        return {
            "total": 0,
            "offset": offset,
            "limit": limit,
            "logs": [],
        }

    resolved_level = level.upper() if level else None
    matched = 0
    records: List[Dict[str, Any]] = []

    with file_path.open("r", encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            try:
                record = json.loads(line)
            except json.JSONDecodeError:
                continue

            if resolved_level and record.get("level") != resolved_level:
                continue
            if event and record.get("event") != event:
                continue

            if matched >= offset and len(records) < limit:
                records.append(record)
            matched += 1

    return {
        "total": matched,
        "offset": offset,
        "limit": limit,
        "logs": records,
    }


@router.get("/experiments/{experiment_id}/logs/{log_type}")
async def get_experiment_logs(
    experiment_id: str = PathParam(..., description="实验 ID"),
    log_type: str = PathParam(..., description="日志类型"),
    level: Optional[str] = Query(None, description="日志级别过滤（INFO/DEBUG/WARNING/ERROR）"),
    event: Optional[str] = Query(None, description="事件类型过滤"),
    agent_id: Optional[str] = Query(None, description="Agent 日志时的 agent_id"),
    offset: int = Query(0, ge=0, description="分页偏移"),
    limit: int = Query(100, ge=1, le=1000, description="分页大小"),
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    """读取实验结构化日志。"""
    space = await space_manager.get_space(deps.project_id)
    logs_dir = _ensure_logs_dir(space, experiment_id)
    log_file = _resolve_log_file(logs_dir, log_type, agent_id)

    payload = await asyncio.to_thread(
        _load_log_records,
        log_file,
        level=level,
        event=event,
        offset=offset,
        limit=limit,
    )
    payload["log_type"] = log_type
    payload["log_file"] = str(log_file)
    if agent_id:
        payload["agent_id"] = agent_id
    return payload


@router.get("/experiments/{experiment_id}/logs/agents")
async def list_agent_log_files(
    experiment_id: str,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    """列出实验中可用的 Agent 日志文件。"""
    space = await space_manager.get_space(deps.project_id)
    logs_dir = _ensure_logs_dir(space, experiment_id)
    agents_dir = logs_dir / "agents"
    if not agents_dir.exists():
        return {"agents": []}
    agent_files = [
        file_path.stem for file_path in agents_dir.glob("*.jsonl") if file_path.is_file()
    ]
    agent_files.sort()
    return {"agents": agent_files}


@router.post("/experiments/{experiment_id}/control")
async def control_experiment(
    experiment_id: str,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    """实验控制端点占位符。"""
    await space_manager.get_space(deps.project_id)  # 保持依赖路径一致
    raise HTTPException(status_code=501, detail="实验控制命令尚未实现")


@router.delete("/experiments/{experiment_id}")
async def delete_experiment(
    experiment_id: str,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    """删除实验及其所有数据。"""
    space = await space_manager.get_space(deps.project_id)

    experiment_path = space.workspace_root / "experiments" / experiment_id

    if not experiment_path.exists():
        raise HTTPException(status_code=404, detail=f"实验 {experiment_id} 不存在")

    try:
        # 在线程中执行删除操作，避免阻塞
        def _delete():
            import shutil
            shutil.rmtree(experiment_path)

        await asyncio.to_thread(_delete)

        return {
            "success": True,
            "experiment_id": experiment_id,
            "message": f"实验 {experiment_id} 已成功删除"
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"删除实验失败: {str(e)}")


@router.get("/experiments/{experiment_id}/download/project")
async def download_project_data(
    experiment_id: str,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    """下载项目数据（压缩后），仅包含当前实验的数据。"""
    space = await space_manager.get_space(deps.project_id)

    # 项目数据路径：workspace_root 的父目录（即 data/projects/{project_id}）
    project_path = space.workspace_root.parent

    if not project_path.exists():
        raise HTTPException(status_code=404, detail=f"项目 {deps.project_id} 数据不存在")

    # experiments 目录路径
    experiments_dir = space.workspace_root / "experiments"

    # 创建临时 zip 文件
    temp_dir = Path(tempfile.gettempdir())
    zip_filename = f"project_{deps.project_id}_exp_{experiment_id}.zip"
    zip_path = temp_dir / zip_filename

    try:
        # 在线程中执行压缩操作
        def _create_zip():
            with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zipf:
                for file_path in project_path.rglob('*'):
                    if not file_path.is_file():
                        continue

                    # 检查是否在 experiments 目录下
                    try:
                        rel_path = file_path.relative_to(experiments_dir)
                        # 如果在 experiments 目录下，检查是否属于当前实验
                        path_parts = rel_path.parts
                        if len(path_parts) > 0:
                            exp_folder = path_parts[0]
                            # 只包含当前实验的文件
                            if exp_folder != experiment_id:
                                continue
                    except ValueError:
                        # 不在 experiments 目录下，正常包含
                        pass

                    # 计算相对路径以保持目录结构
                    arcname = file_path.relative_to(project_path)
                    zipf.write(file_path, arcname)

        await asyncio.to_thread(_create_zip)

        # 返回文件响应，自动删除临时文件
        return FileResponse(
            path=str(zip_path),
            filename=zip_filename,
            media_type='application/zip',
            background=None  # 文件将在下载后保留，由系统清理
        )
    except Exception as e:
        # 清理临时文件
        if zip_path.exists():
            zip_path.unlink()
        raise HTTPException(status_code=500, detail=f"压缩项目数据失败: {str(e)}")


@router.get("/experiments/{experiment_id}/checkpoints/{step_number}")
async def get_checkpoint(
    experiment_id: str,
    step_number: str,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    """获取指定步骤的 checkpoint 数据。"""
    space = await space_manager.get_space(deps.project_id)
    results_dir = _ensure_results_dir(space, experiment_id)

    # 构建 checkpoint 文件路径，优先匹配 6 位补零格式
    checkpoints_dir = results_dir / "checkpoints"
    padded_step = step_number.zfill(6)
    candidate_paths = [
        checkpoints_dir / f"checkpoint_{padded_step}.json",
        checkpoints_dir / f"checkpoint_{step_number}.json",
    ]
    if step_number.isdigit():
        candidate_paths.append(checkpoints_dir / f"checkpoint_{int(step_number)}.json")

    checkpoint_path = None
    for candidate in candidate_paths:
        if candidate.exists():
            checkpoint_path = candidate
            break

    if checkpoint_path is None:
        raise HTTPException(
            status_code=404,
            detail=f"步骤 {step_number} 的 checkpoint 文件不存在"
        )

    # 读取并返回 JSON 数据
    checkpoint_stat = checkpoint_path.stat()
    checkpoint_data = await _read_json_file(checkpoint_path)

    if checkpoint_data is None:
        raise HTTPException(
            status_code=500,
            detail=f"无法读取 checkpoint 文件"
        )

    converted_checkpoint = _get_converted_checkpoint(
        checkpoint_path,
        checkpoint_stat.st_mtime,
        checkpoint_data,
    )

    return converted_checkpoint


@router.get("/experiments/{experiment_id}/download/checkpoints")
async def download_checkpoints(
    experiment_id: str,
    deps: CommonDependencies = Depends(),
    space_manager: SpaceManager = Depends(get_space_manager),
):
    """下载实验的 checkpoints 数据（压缩后）。"""
    space = await space_manager.get_space(deps.project_id)

    # Checkpoints 路径：workspace_root/experiments/{experiment_id}/results/checkpoints
    checkpoints_path = (
        space.workspace_root / "experiments" / experiment_id / "results" / "checkpoints"
    )

    if not checkpoints_path.exists():
        raise HTTPException(
            status_code=404,
            detail=f"实验 {experiment_id} 的 checkpoints 不存在"
        )

    # 检查目录是否为空
    if not any(checkpoints_path.iterdir()):
        raise HTTPException(
            status_code=404,
            detail=f"实验 {experiment_id} 的 checkpoints 目录为空"
        )

    # 创建临时 zip 文件
    temp_dir = Path(tempfile.gettempdir())
    zip_filename = f"checkpoints_{experiment_id}.zip"
    zip_path = temp_dir / zip_filename

    try:
        # 在线程中执行压缩操作
        def _create_zip():
            with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zipf:
                for file_path in checkpoints_path.rglob('*'):
                    if file_path.is_file():
                        # 计算相对路径以保持目录结构
                        arcname = file_path.relative_to(checkpoints_path)
                        zipf.write(file_path, arcname)

        await asyncio.to_thread(_create_zip)

        # 返回文件响应
        return FileResponse(
            path=str(zip_path),
            filename=zip_filename,
            media_type='application/zip',
            background=None  # 文件将在下载后保留，由系统清理
        )
    except Exception as e:
        # 清理临时文件
        if zip_path.exists():
            zip_path.unlink()
        raise HTTPException(status_code=500, detail=f"压缩 checkpoints 失败: {str(e)}")
