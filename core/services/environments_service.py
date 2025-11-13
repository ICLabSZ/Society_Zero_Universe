"""
EnvironmentsService - 环境类型发现与查询的只读服务。

设计要点：
- 组合根注入：服务依赖只读注册表 `EnvRegistry`，不主动扫描文件系统。
- DI 友好：上层仅通过本服务消费环境元数据，避免访问全局变量。
- 仅提供查询能力（只读 API 使用）。
"""
from __future__ import annotations

import importlib
import logging
from dataclasses import dataclass
from typing import Any, Dict, List, Optional
import sys
from pathlib import Path

# --- 路径自愈逻辑 ---
# 无论此服务在何处被导入，都确保 simengine 的路径是正确的。
# 这解决了因 uvicorn 子进程等复杂启动场景导致的 sys.path 问题。
try:
    # 假设此文件在 .../core/services/ 目录下
    PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
    SIMENGINE_PATH = PROJECT_ROOT / "libs" / "simengine" / "src"
    if SIMENGINE_PATH.exists() and str(SIMENGINE_PATH) not in sys.path:
        sys.path.insert(0, str(SIMENGINE_PATH))
        print(
            f"[EnvironmentsService] 已注入 simengine 路径: {SIMENGINE_PATH}",
            flush=True,
        )
except Exception:
    # 在无法确定路径的极端情况下，静默失败，依赖后续的 ImportError 捕获。
    pass
# --- 路径自愈逻辑结束 ---

try:
    # 运行期可能不存在可导入的 simengine，故延迟依赖，构建时再注入。
    from simengine.env_discovery import EnvRegistry, discover_builtins
    from simengine.decorators import EnvironmentMeta
except Exception:  # pragma: no cover - 在构建注册表前允许失败
    EnvRegistry = None  # type: ignore
    EnvironmentMeta = None  # type: ignore
    discover_builtins = None  # type: ignore

logger = logging.getLogger(__name__)

@dataclass(frozen=True)
class PublicEnvInfo:
    type: str
    display_name: str
    description: str
    config_schema: Dict[str, Any]
    state_schema: Dict[str, Any]
    fovs: List[Dict[str, Any]]
    capabilities: Dict[str, List[Dict[str, Any]]]
    agent_managed_fields_schema: Dict[str, Any]
    builtin_state_fields: List[Dict[str, Any]]


class EnvironmentsService:
    """环境类型信息查询服务（只读）。"""

    def __init__(self, registry: 'EnvRegistry') -> None:
        self._registry = registry

    def list_types(self) -> Dict[str, PublicEnvInfo]:
        out: Dict[str, PublicEnvInfo] = {}
        for k, meta in self._registry.items.items():  # type: ignore[attr-defined]
            out[k] = PublicEnvInfo(
                type=meta.type_name,
                display_name=meta.display_name,
                description=meta.description,
                config_schema=meta.config_schema,
                state_schema=meta.state_schema,
                fovs=self._extract_fovs(meta),
                capabilities=self._extract_capabilities(meta),
                agent_managed_fields_schema=getattr(meta, "agent_managed_fields_schema", {}),
                builtin_state_fields=getattr(meta, "builtin_state_fields", []),
            )
        return out

    def get_schema(self, type_name: str) -> Optional[Dict[str, Any]]:
        meta = self._registry.items.get(type_name)  # type: ignore[attr-defined]
        if not meta:
            return None
        return {
            "type": meta.type_name,
            "display_name": meta.display_name,
            "description": meta.description,
            "config_schema": meta.config_schema,
            "state_schema": meta.state_schema,
            "agent_managed_fields_schema": getattr(meta, "agent_managed_fields_schema", {}),
            "builtin_state_fields": getattr(meta, "builtin_state_fields", []),
            "fovs": self._extract_fovs(meta),
        }

    def list_all_schemas(self) -> Dict[str, Dict[str, Any]]:
        """返回所有环境类型的完整 schema 信息（聚合）。"""
        result: Dict[str, Dict[str, Any]] = {}
        for k in list(self._registry.items.keys()):  # type: ignore[attr-defined]
            schema = self.get_schema(k)
            if schema:
                result[k] = schema
        return result

    def _extract_fovs(self, meta: Any) -> List[Dict[str, Any]]:
        """从 EnvironmentMeta 中提取 FoV 列表，转为基础字典。"""

        fov_entries: List[Dict[str, Any]] = []

        # v2 兼容：部分环境在 meta.fovs 中保留旧结构
        legacy_fovs = getattr(meta, "fovs", {})
        if isinstance(legacy_fovs, dict):
            for canonical_id, fov_meta in legacy_fovs.items():
                fov_entries.append(
                    {
                        "canonical_id": canonical_id,
                        "name": getattr(fov_meta, "name", canonical_id),
                        "display_name": getattr(fov_meta, "display_name", canonical_id),
                        "description": getattr(fov_meta, "description", ""),
                    }
                )

        # v3 能力模型：FoV 以 capability 形式声明
        for cap in getattr(meta, "capabilities", []):
            if getattr(cap, "kind", None) != "fov":
                continue
            func_name = getattr(cap, "func_name", "")
            if not func_name:
                continue
            canonical_id = f"env.{func_name}"
            fov_entries.append(
                {
                    "canonical_id": canonical_id,
                    "name": getattr(cap, "name", func_name),
                    "display_name": getattr(cap, "name", func_name),
                    "description": getattr(cap, "description", ""),
                }
            )

        return fov_entries

    def _extract_capabilities(self, meta: Any) -> Dict[str, List[Dict[str, Any]]]:
        """提取环境能力（action / rule / fov）元数据。"""

        buckets: Dict[str, List[Dict[str, Any]]] = {
            "actions": [],
            "rules": [],
            "behaviors": [],
            "fovs": [],
        }
        kind_mapping = {
            "action": "actions",
            "rule": "rules",
            "behavior": "behaviors",
            "fov": "fovs",
        }

        for cap in getattr(meta, "capabilities", []):
            func_name = cap.func_name
            canonical_id = f"env.{func_name}" if func_name else None
            entry = {
                "canonical_id": canonical_id,
                "name": cap.name,
                "kind": cap.kind,
                "description": cap.description,
                "func_name": cap.func_name,
                "parameters_schema": cap.parameters_schema,
                "tags": cap.tags,
            }
            bucket_key = kind_mapping.get(cap.kind, "actions")
            target = buckets.get(bucket_key)
            if target is None:
                target = buckets["actions"]
            target.append(entry)
        return buckets

    def get_capabilities(self, type_name: str) -> Dict[str, List[Dict[str, Any]]]:
        """按环境类型返回能力清单。"""
        meta = self._registry.items.get(type_name)  # type: ignore[attr-defined]
        if not meta:
            return {"actions": [], "rules": [], "behaviors": [], "fovs": []}
        return self._extract_capabilities(meta)

    def get_class(self, type_name: str):
        """按类型名返回环境类（仅在需要实例化时使用）。"""
        meta = self._registry.items.get(type_name)  # type: ignore[attr-defined]
        if not meta:
            return None
        module_name, _, class_name = meta.class_path.rpartition(".")
        if not module_name:
            return None
        module = importlib.import_module(module_name)
        return getattr(module, class_name, None)


def build_env_registry_safe() -> 'EnvRegistry':
    """构建只读注册表（安全失败，返回空注册表）。"""
    if discover_builtins is None:
        logger.warning(
            "simengine 环境发现不可用，返回空注册表。请检查 simengine 是否已正确安装。"
        )
        print(
            "[EnvironmentsService] discover_builtins 不可用，构建空环境注册表",
            flush=True,
        )
        # 构建最小的空注册表
        class _EmptyRegistry:
            items: Dict[str, Any] = {}

        return _EmptyRegistry()  # type: ignore[return-value]

    try:
        items = discover_builtins()
        print(
            f"[EnvironmentsService] 成功发现 {len(items)} 个内置环境类型",
            flush=True,
        )
    except Exception as exc:
        logger.exception("发现内置环境类型失败，将返回空注册表。")
        items = {}
        print(
            f"[EnvironmentsService] 发现环境失败，原因: {exc}, 将返回空注册表",
            flush=True,
        )

    if EnvRegistry is None:
        class _EmptyRegistry:
            items: Dict[str, Any] = items

        return _EmptyRegistry()  # type: ignore[return-value]

    return EnvRegistry(items=items)  # type: ignore[call-arg]
