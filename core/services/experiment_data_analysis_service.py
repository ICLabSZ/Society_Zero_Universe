"""实验数据分析服务，实现 observation 数据的加载、查询与分页。"""

from __future__ import annotations

import asyncio
import json
import logging
import time
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any, Dict, Iterable, List, Mapping, Optional, Sequence, Tuple

import aiofiles
import jmespath

if TYPE_CHECKING:  # pragma: no cover
    from core.space_manager import Space

logger = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
# 自定义异常
# ---------------------------------------------------------------------------


class ExperimentDataAnalysisError(RuntimeError):
    """实验数据分析通用异常。"""


class ExperimentNotFoundError(ExperimentDataAnalysisError):
    """未找到实验目录。"""


class ObservationNotFoundError(ExperimentDataAnalysisError):
    """指定步数的 observation 数据缺失。"""


class InvalidStepSelectionError(ExperimentDataAnalysisError):
    """step 选择参数无效。"""


class InvalidTargetExpressionError(ExperimentDataAnalysisError):
    """JMESPath 表达式解析失败。"""

    def __init__(self, expression: str, message: str) -> None:
        super().__init__(message)
        self.expression = expression


# ---------------------------------------------------------------------------
# 观测数据加载器
# ---------------------------------------------------------------------------


class ObservationDataLoader:
    """负责从 Space 中加载 observation 数据。"""

    def __init__(self, space: Space) -> None:
        self._space = space

    def _resolve_experiment_root(self, experiment_id: str) -> Path:
        root = self._space.workspace_root / "experiments" / experiment_id
        if not root.exists():
            raise ExperimentNotFoundError(f"实验 {experiment_id} 不存在")
        return root

    def _resolve_checkpoints_dir(self, experiment_id: str) -> Path:
        experiment_root = self._resolve_experiment_root(experiment_id)
        checkpoints_dir = experiment_root / "results" / "checkpoints"
        if not checkpoints_dir.exists():
            raise ExperimentNotFoundError(f"实验 {experiment_id} 缺少 checkpoints 目录")
        return checkpoints_dir

    async def list_available_steps(self, experiment_id: str) -> List[int]:
        """列出实验可用的 checkpoint 步数。"""

        checkpoints_dir = self._resolve_checkpoints_dir(experiment_id)

        def _collect_steps() -> List[int]:
            steps: List[int] = []
            for checkpoint_path in checkpoints_dir.glob("checkpoint_*.json"):
                stem = checkpoint_path.stem
                parts = stem.split("_")
                if len(parts) != 2:
                    continue
                try:
                    steps.append(int(parts[1]))
                except ValueError:
                    logger.debug("忽略非法 checkpoint 文件: %s", checkpoint_path)
            steps.sort()
            return steps

        return await asyncio.to_thread(_collect_steps)

    async def load_observation(self, experiment_id: str, step: int) -> Dict[str, Any]:
        """加载指定步数的 observation 数据。"""

        checkpoints_dir = self._resolve_checkpoints_dir(experiment_id)
        checkpoint_path = checkpoints_dir / f"checkpoint_{step:06d}.json"
        if not checkpoint_path.exists():
            raise ObservationNotFoundError(f"未找到实验 {experiment_id} 第 {step} 步的 observation 数据")

        async with aiofiles.open(checkpoint_path, "r", encoding="utf-8") as fp:
            content = await fp.read()

        try:
            payload = json.loads(content)
        except json.JSONDecodeError as exc:  # pragma: no cover - 防御
            raise ObservationNotFoundError(f"无法解析 checkpoint 文件: {checkpoint_path}") from exc

        observation = payload.get("observation_data")
        if not isinstance(observation, dict):
            raise ObservationNotFoundError(
                f"实验 {experiment_id} 第 {step} 步缺少 observation_data 字段"
            )

        return observation


# ---------------------------------------------------------------------------
# 分析结果缓存
# ---------------------------------------------------------------------------


@dataclass
class _CachedAnalysis:
    pages: List[str]
    metadata: Dict[str, Any]
    created_at: float


class _AnalysisCache:
    """简单的 LRU 缓存，用于复用分析结果。"""

    def __init__(self, max_size: int = 16, ttl_seconds: int = 1800) -> None:
        self._max_size = max_size
        self._ttl_seconds = ttl_seconds
        self._entries: Dict[str, _CachedAnalysis] = {}
        self._order: List[str] = []

    def get(self, key: str) -> Optional[_CachedAnalysis]:
        entry = self._entries.get(key)
        if entry is None:
            return None
        if time.time() - entry.created_at > self._ttl_seconds:
            self.remove(key)
            return None
        # 触发 LRU
        self._order = [k for k in self._order if k != key]
        self._order.append(key)
        return entry

    def set(self, key: str, value: _CachedAnalysis) -> None:
        if key in self._entries:
            self._order = [k for k in self._order if k != key]
        self._entries[key] = value
        self._order.append(key)
        if len(self._order) > self._max_size:
            oldest = self._order.pop(0)
            self._entries.pop(oldest, None)

    def remove(self, key: str) -> None:
        self._entries.pop(key, None)
        self._order = [k for k in self._order if k != key]


# ---------------------------------------------------------------------------
# 实验数据分析器
# ---------------------------------------------------------------------------


class ExperimentDataAnalyzer:
    """对实验 observation 数据执行 JMESPath 查询并生成分页结果。"""

    DEFAULT_MAX_CHARS_PER_PAGE = 8000

    def __init__(
        self,
        loader: ObservationDataLoader,
        *,
        max_cache_size: int = 16,
        cache_ttl_seconds: int = 1800,
        max_chars_per_page: int = DEFAULT_MAX_CHARS_PER_PAGE,
    ) -> None:
        self._loader = loader
        self._cache = _AnalysisCache(max_cache_size, cache_ttl_seconds)
        self._max_chars_per_page = max_chars_per_page

    async def analyze(
        self,
        experiment_id: str,
        targets: Sequence[str],
        step_selector: str,
        detail_level: str,
        *,
        page: int = 1,
    ) -> Dict[str, Any]:
        """执行分析并返回分页结果。"""

        if not targets:
            raise InvalidTargetExpressionError("", "targets 不能为空")

        available_steps = await self._loader.list_available_steps(experiment_id)
        if not available_steps:
            raise ObservationNotFoundError(f"实验 {experiment_id} 尚未生成 observation 数据")

        selected_steps = self._parse_step_selector(step_selector, available_steps)
        if not selected_steps:
            raise InvalidStepSelectionError(
                f"step='{step_selector}' 未匹配到有效的步数。可用步数: {available_steps}"
            )

        cache_key = self._build_cache_key(
            experiment_id,
            targets,
            step_selector,
            detail_level,
            selected_steps,
        )
        cached = self._cache.get(cache_key)
        if cached is not None:
            return self._build_paginated_response(
                cached.metadata,
                cached.pages,
                page,
            )

        metadata, result_payload = await self._execute_analysis(
            experiment_id,
            selected_steps,
            detail_level,
            targets,
        )

        serialized = json.dumps(result_payload, ensure_ascii=False, indent=2)
        pages = self._split_pages(serialized)
        cached_entry = _CachedAnalysis(pages=pages, metadata=metadata, created_at=time.time())
        self._cache.set(cache_key, cached_entry)

        return self._build_paginated_response(metadata, pages, page)

    def _split_pages(self, serialized: str) -> List[str]:
        if not serialized:
            return [""]
        chunk = max(self._max_chars_per_page, 1)
        return [serialized[i : i + chunk] for i in range(0, len(serialized), chunk)]

    def _build_paginated_response(
        self,
        metadata: Dict[str, Any],
        pages: Sequence[str],
        page: int,
    ) -> Dict[str, Any]:
        total_pages = max(len(pages), 1)
        page_index = min(max(page, 1), total_pages) - 1

        response: Dict[str, Any] = {
            "success": True,
            **metadata,
            "pagination": {
                "page": page_index + 1,
                "total_pages": total_pages,
                "has_more": page_index + 1 < total_pages,
                "message": (
                    f"当前第 {page_index + 1} / {total_pages} 页。"
                    "若需查看更多内容，请使用参数 page 请求下一页。"
                ),
            },
            "results_page": pages[page_index],
        }
        return response

    async def _execute_analysis(
        self,
        experiment_id: str,
        steps: Sequence[int],
        detail_level: str,
        targets: Sequence[str],
    ) -> Tuple[Dict[str, Any], Dict[str, Any]]:
        """真实执行分析并返回 (元数据, 原始结果)。"""

        if detail_level not in {"structure", "normal", "detail"}:
            raise ExperimentDataAnalysisError(f"不支持的 detail_level: {detail_level}")

        observers: List[Dict[str, Any]] = []
        if detail_level == "structure":
            sample_step = steps[0]
            observation = await self._loader.load_observation(experiment_id, sample_step)
            context = self._build_query_root(observation)
            observers.append(
                {
                    "step": sample_step,
                    "timestamp": observation.get("step", {}).get("timestamp"),
                    "context": context,
                    "observation": observation,
                }
            )
        else:
            observations = await asyncio.gather(
                *[
                    self._loader.load_observation(experiment_id, step)
                    for step in steps
                ],
                return_exceptions=True,
            )
            for step, observation in zip(steps, observations):
                if isinstance(observation, Exception):
                    raise observation
                context = self._build_query_root(observation)
                observers.append(
                    {
                        "step": step,
                        "timestamp": observation.get("step", {}).get("timestamp"),
                        "context": context,
                        "observation": observation,
                    }
                )

        results: List[Dict[str, Any]] = []
        for record in observers:
            step = record["step"]
            context = record["context"]
            observation = record["observation"]

            if detail_level == "structure":
                target_results = self._analyze_structure_targets(context, targets)
            elif detail_level == "normal":
                target_results = self._evaluate_targets(context, targets, with_preview=True)
            else:
                target_results = self._evaluate_targets(context, targets, with_preview=False)

            results.append(
                {
                    "step": step,
                    "timestamp": record["timestamp"],
                    "targets": target_results,
                    "metrics": context.get("metrics", {}),
                    "execution_summary": context.get("execution_summary", {}),
                    "detail_included": detail_level == "detail",
                }
            )

        metadata = {
            "experiment_info": {
                "experiment_id": experiment_id,
                "available_steps": observers and sorted(
                    {item["step"] for item in observers}
                )
                or [],
            },
            "query_info": {
                "targets": list(targets),
                "step_selector": steps if len(steps) <= 20 else f"{steps[0]} .. {steps[-1]}",
                "detail_level": detail_level,
            },
            "analysis_suggestions": self._build_analysis_suggestions(detail_level, len(steps)),
            "usage_tips": [
                "调整 targets 可以缩小或扩大查询范围。",
                "如需查看更多结果，可通过 page 参数翻页。",
            ],
        }

        payload = {
            "detail_level": detail_level,
            "targets": list(targets),
            "steps_analyzed": [item["step"] for item in results],
            "results": results,
        }
        return metadata, payload

    def _build_analysis_suggestions(self, detail_level: str, step_count: int) -> List[str]:
        suggestions: List[str] = []
        if detail_level == "structure":
            suggestions.append("结构信息已就绪，可选择具体 targets 进行数据分析。")
        if detail_level != "structure" and step_count > 1:
            suggestions.append("已处理多个步数，可根据需要缩小查询范围以聚焦细节。")
        suggestions.append("如需深入查看原始字段，可使用 detail 模式。")
        return suggestions

    def _build_query_root(self, observation: Mapping[str, Any]) -> Dict[str, Any]:
        """构建供 JMESPath 查询使用的根上下文。"""

        agents_map: Dict[str, Any] = {}
        agents_list: List[Dict[str, Any]] = []
        for agent_id, agent_data in (observation.get("agents_data") or {}).items():
            agent_entry = dict(agent_data)
            agent_entry.setdefault("id", agent_id)
            agents_map[agent_id] = agent_entry
            agents_list.append(agent_entry)

        step_flow = observation.get("step_flow") or {}
        nodes_raw: Iterable[Mapping[str, Any]] = step_flow.get("nodes") or []
        nodes_index: Dict[str, Any] = {}
        nodes_list: List[Dict[str, Any]] = []
        operators_index: Dict[str, Any] = {}

        for node in nodes_raw:
            node_id = str(node.get("id", ""))
            if not node_id:
                continue
            operators_raw = node.get("operators") or []
            operator_map: Dict[str, Any] = {}
            operator_list: List[Dict[str, Any]] = []
            for operator in operators_raw:
                operator_id = str(operator.get("id", ""))
                if not operator_id:
                    continue
                normalized_operator = dict(operator)
                operator_map[operator_id] = normalized_operator
                operator_list.append(normalized_operator)
                operators_index[operator_id] = normalized_operator

            normalized_node = {
                "id": node_id,
                "inputs": node.get("inputs", {}),
                "selector": node.get("selector"),
                "operators": operator_map,
                "operators_list": operator_list,
                "converter": node.get("converter"),
            }
            nodes_index[node_id] = normalized_node
            nodes_list.append(normalized_node)

        execution_summary = step_flow.get("execution_summary") or {}

        query_root = {
            "step": observation.get("step", {}),
            "metrics": observation.get("metrics") or {},
            "agents": agents_map,
            "agents_list": agents_list,
            "environment": observation.get("environment_data") or {},
            "nodes": nodes_index,
            "nodes_list": nodes_list,
            "operators": operators_index,
            "step_flow": step_flow,
            "context": observation.get("context") or {},
            "execution_summary": execution_summary,
        }
        return query_root

    def _analyze_structure_targets(
        self,
        context: Mapping[str, Any],
        targets: Sequence[str],
    ) -> Dict[str, Any]:
        """分析结构信息并返回字段描述。"""

        results: Dict[str, Any] = {}
        for expression in targets:
            try:
                value = jmespath.search(expression, context)
            except jmespath.exceptions.JMESPathError as exc:
                raise InvalidTargetExpressionError(expression, str(exc)) from exc
            results[expression] = {
                "type": self._describe_type(value),
                "sample": self._build_sample(value),
            }
        return results

    def _evaluate_targets(
        self,
        context: Mapping[str, Any],
        targets: Sequence[str],
        *,
        with_preview: bool,
    ) -> Dict[str, Any]:
        """执行查询并返回结果或摘要。"""

        results: Dict[str, Any] = {}
        for expression in targets:
            try:
                value = jmespath.search(expression, context)
            except jmespath.exceptions.JMESPathError as exc:
                raise InvalidTargetExpressionError(expression, str(exc)) from exc

            if with_preview:
                results[expression] = {
                    "type": self._describe_type(value),
                    "summary": self._summarize_value(value),
                    "sample": self._build_sample(value),
                }
            else:
                results[expression] = value
        return results

    def _describe_type(self, value: Any) -> str:
        if value is None:
            return "null"
        if isinstance(value, list):
            return f"list(len={len(value)})"
        if isinstance(value, dict):
            return f"object(keys={len(value)})"
        return type(value).__name__

    def _summarize_value(self, value: Any) -> str:
        if value is None:
            return "值为 null"
        if isinstance(value, bool):
            return f"布尔值: {value}"
        if isinstance(value, (int, float)):
            return f"数值: {value}"
        if isinstance(value, str):
            preview = value[:80]
            if len(value) > 80:
                preview += "…"
            return f"字符串(len={len(value)}): {preview}"
        if isinstance(value, list):
            return f"列表，共 {len(value)} 项"
        if isinstance(value, dict):
            sample_keys = list(value.keys())[:5]
            return f"对象，共 {len(value)} 个键，示例键: {sample_keys}"
        return f"类型 {type(value).__name__}"

    def _build_sample(self, value: Any) -> Any:
        if isinstance(value, list):
            return value[:3]
        if isinstance(value, dict):
            sample: Dict[str, Any] = {}
            for index, key in enumerate(value.keys()):
                if index >= 3:
                    break
                sample[key] = value[key]
            return sample
        return value

    def _parse_step_selector(self, selector: str, available_steps: Sequence[int]) -> List[int]:
        selector = selector.strip()
        if selector.lower() == "all":
            return list(available_steps)

        if selector.isdigit():
            step = int(selector)
            if step not in available_steps:
                raise InvalidStepSelectionError(
                    f"step='{selector}' 不在可用范围 {available_steps}"
                )
            return [step]

        if selector.startswith("[") and selector.endswith("]"):
            inner = selector[1:-1].strip()
            if "," not in inner:
                raise InvalidStepSelectionError(f"无法解析 step 范围: {selector}")
            start_str, end_str = inner.split(",", 1)
            start = int(start_str.strip())
            end_raw = end_str.strip()
            inclusive = end_raw.endswith("]")
            end_value = end_raw[:-1].strip()
            end = int(end_value) if end_value else start
            if inclusive:
                end += 1
            if start >= end:
                raise InvalidStepSelectionError(f"无效的范围: {selector}")
            selected = [step for step in available_steps if start <= step < end]
            return selected

        raise InvalidStepSelectionError(f"无法解析 step 参数: {selector}")

    def _build_cache_key(
        self,
        experiment_id: str,
        targets: Sequence[str],
        step_selector: str,
        detail_level: str,
        selected_steps: Sequence[int],
    ) -> str:
        normalized_targets = "|".join(sorted(set(targets)))
        normalized_steps = ",".join(str(step) for step in selected_steps[:20])
        if len(selected_steps) > 20:
            normalized_steps += ",..."
        return f"{experiment_id}:{normalized_targets}:{step_selector}:{detail_level}:{normalized_steps}"
