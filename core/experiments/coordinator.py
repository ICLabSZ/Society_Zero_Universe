"""
ExperimentCoordinator：负责将资产静态化为可运行的实验包。
"""

from __future__ import annotations

import asyncio
import json
import textwrap
from dataclasses import dataclass
from datetime import datetime, timezone
import uuid
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Set, Tuple

import yaml

from .interfaces import ExperimentDependencyResolver
from .models import (
    ExperimentPackageSummary,
    ExperimentPreparationResult,
    ExperimentSpecification,
    FrozenLogicModule,
)
from core.services.model_configuration_service import ModelConfigurationService, ModelConfig


def _utc_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _slugify(value: str, default: str = "experiment") -> str:
    raw = (value or "").strip()
    if not raw:
        return default
    allowed = set("-_.")
    normalized: List[str] = []
    for char in raw:
        if char.isascii() and (char.isalnum() or char in allowed):
            normalized.append(char)
        else:
            normalized.append("_")
    candidate = "".join(normalized).strip("_")
    return candidate or default


@dataclass(slots=True)
class ExperimentCoordinator:
    """协调 Space 与各类资产服务，生成实验静态包。"""

    dependency_resolver: ExperimentDependencyResolver
    model_config_service: ModelConfigurationService

    async def prepare_experiment(
        self,
        *,
        project_id: str,
        workspace_root: Path,
        specification: ExperimentSpecification,
        user_id: str,
    ) -> ExperimentPreparationResult:
        """
        静态化实验资产并生成实验目录。
        """

        dependencies = await self.dependency_resolver.resolve(project_id)

        schedule_data = await asyncio.to_thread(
            dependencies.schedules_service.get, specification.schedule_name
        )
        schedule_dependencies = schedule_data.get("dependencies") or {}
        agent_set_reference = self._ensure_dependency_value(schedule_dependencies, "agent_set")
        environment_reference = self._ensure_dependency_value(schedule_dependencies, "environment")

        agent_set_id, agent_set_name = await dependencies.agent_sets_service.resolve_set_identity_async(
            agent_set_reference
        )
        agent_set_data = await asyncio.to_thread(
            self._load_agent_set_payload,
            dependencies.agent_sets_service,
            agent_set_id,
        )
        environment_id, environment_name = await dependencies.environment_assets_service.resolve_env_identity_async(
            environment_reference
        )
        environment_data = await dependencies.environment_assets_service.load_env_payload_async(environment_id)

        logic_modules = await self._resolve_logic_modules(
            schedule_data=schedule_data,
            logics_service=dependencies.logics_service,
        )

        # Trial Run: 若启用试运行，则先缩减 agents
        reduction_meta: Optional[Dict[str, Any]] = None
        if specification.is_trail_run:
            reduced, reduction_meta = self._reduce_agents_for_trail(
                agent_set_data=agent_set_data,
                schedule_data=schedule_data,
                trail_config=specification.trail_config or {},
            )
            agent_set_data = reduced

        package, env_overrides = await asyncio.to_thread(
            self._materialize_package,
            workspace_root,
            specification,
            schedule_data,
            agent_set_data,
            environment_data,
            logic_modules,
            agent_set_name=agent_set_name,
            environment_name=environment_name,
            reduction_meta=reduction_meta,
            user_id=user_id,
        )

        def _workspace_path(path_like: Path | str) -> str:
            target = Path(path_like)
            try:
                relative = target.resolve().relative_to(workspace_root.resolve())
                return f"/workspace/{relative.as_posix()}"
            except ValueError:
                return str(target)

        manifest = [
            {"label": "schedule", "path": _workspace_path(package.schedule_path)},
            {"label": "config", "path": _workspace_path(package.config_path)},
            {"label": "environment", "path": _workspace_path(package.environment_path)},
            {"label": "agent_set", "path": _workspace_path(package.agent_set_path)},
        ]
        for module in package.logic_modules:
            manifest.append(
                {
                    "label": f"logic:{module.module_name}",
                    "path": _workspace_path(Path(package.root_path) / module.relative_path),
                }
            )
        runtime_models_path = Path(package.root_path) / "runtime_models.json"
        manifest.append(
            {"label": "runtime_models", "path": _workspace_path(runtime_models_path)}
        )
        if package.metadata_path:
            manifest.append(
                {"label": "metadata", "path": _workspace_path(package.metadata_path)}
            )

        return ExperimentPreparationResult(
            experiment_id=package.experiment_id,
            experiment_name=package.experiment_name,
            file_manifest=manifest,
            root_path=_workspace_path(package.root_path),
            steps=specification.steps,
            env_overrides=env_overrides,
        )

    @staticmethod
    def _ensure_dependency_value(dependencies: Dict[str, Any], key: str) -> str:
        value = dependencies.get(key)
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f"Schedule 缺少依赖项: {key}")
        return value.strip()

    async def _resolve_logic_modules(
        self,
        *,
        schedule_data: Dict[str, Any],
        logics_service,
    ) -> Dict[str, Dict[str, Any]]:
        """根据 schedule 推导需要冻结的 Logic 模块。"""

        dependencies = schedule_data.get("dependencies", {}) or {}
        declared_modules = {
            module.strip()
            for module in (dependencies.get("logics") or [])
            if isinstance(module, str) and module.strip()
        }

        def _extract_logic_module(identifier: Any) -> Optional[str]:
            if not isinstance(identifier, str):
                return None
            normalized = identifier.strip()
            if not normalized:
                return None
            if not normalized.startswith("logics."):
                return None
            segments = normalized.split(".")
            # 预期格式：logics.<module>.(rules|behaviors).<func>
            if len(segments) < 4:
                return None
            module_name, category = segments[1], segments[2]
            if not module_name or category not in {"rules", "behaviors"}:
                return None
            return module_name

        referenced_modules: Set[str] = set()
        for node in schedule_data.get("nodes", []) or []:
            operators = node.get("operators") or []
            if not isinstance(operators, Iterable):
                continue
            for operator in operators:
                if not isinstance(operator, dict):
                    continue
                module_name = _extract_logic_module(operator.get("name"))
                if module_name:
                    referenced_modules.add(module_name)

        target_modules = declared_modules | referenced_modules
        resolved: Dict[str, Dict[str, Any]] = {}
        for module_name in sorted(target_modules):
            payload = await logics_service.get_module_async(module_name)
            resolved[module_name] = payload
        return resolved

    def _materialize_package(
        self,
        workspace_root: Path,
        specification: ExperimentSpecification,
        schedule_data: Dict[str, Any],
        agent_set_data: Dict[str, Any],
        environment_data: Dict[str, Any],
        logic_modules: Dict[str, Dict[str, Any]],
        *,
        agent_set_name: str,
        environment_name: str,
        reduction_meta: Optional[Dict[str, Any]] = None,
        user_id: str,
    ) -> Tuple[ExperimentPackageSummary, Dict[str, str]]:
        """写入实验目录及所有静态化文件，并构建运行时模型配置。"""

        experiment_id = self._build_experiment_id(
            specification.experiment_name, is_trail_run=specification.is_trail_run
        )
        experiment_root = workspace_root / "experiments" / experiment_id
        experiment_root.mkdir(parents=True, exist_ok=True)
        (experiment_root / "results").mkdir(parents=True, exist_ok=True)
        logic_dir = experiment_root / "logics"
        logic_dir.mkdir(parents=True, exist_ok=True)

        schedule_path = experiment_root / "schedule.yaml"
        with schedule_path.open("w", encoding="utf-8") as fh:
            yaml.safe_dump(schedule_data, fh, allow_unicode=True, sort_keys=False)

        agent_set_path = experiment_root / "agent_set.json"
        with agent_set_path.open("w", encoding="utf-8") as fh:
            json.dump(agent_set_data, fh, ensure_ascii=False, indent=2)

        environment_path = experiment_root / "environment.yaml"
        with environment_path.open("w", encoding="utf-8") as fh:
            yaml.safe_dump(environment_data, fh, allow_unicode=True, sort_keys=False)

        config_payload = self._build_config_payload(agent_set_data, environment_data)
        config_path = experiment_root / "config.yaml"
        with config_path.open("w", encoding="utf-8") as fh:
            yaml.safe_dump(config_payload, fh, allow_unicode=True, sort_keys=False)

        logic_records: List[FrozenLogicModule] = []
        for module_name, payload in logic_modules.items():
            code = payload.get("code") or ""
            target_path = logic_dir / f"{module_name}.py"
            target_path.write_text(code, encoding="utf-8")
            logic_records.append(
                FrozenLogicModule(
                    module_name=module_name,
                    relative_path=str(target_path.relative_to(experiment_root)),
                )
            )

        metadata_path = experiment_root / "metadata.json"
        metadata: Dict[str, Any] = {
            "experiment_id": experiment_id,
            "experiment_name": specification.experiment_name,
            "schedule_name": specification.schedule_name,
            "agent_set_name": agent_set_name,
            "environment_name": environment_name,
            "steps": specification.steps,
            "created_at": _utc_iso(),
        }
        if specification.is_trail_run:
            metadata["is_trail_run"] = True
            norm_cfg = dict(specification.trail_config or {})
            norm_cfg.setdefault("seed", 42)
            metadata["trail_config"] = norm_cfg
            if reduction_meta:
                metadata["trail_reduction"] = reduction_meta
        metadata_path.write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8")

        results_meta_dir = experiment_root / "results" / "metadata"
        results_meta_dir.mkdir(parents=True, exist_ok=True)
        results_meta_path = results_meta_dir / "metadata.json"
        if specification.is_trail_run:
            engine_defaults = {
                "created_at": datetime.now(timezone.utc).timestamp(),
                "experiment_name": specification.experiment_name or experiment_id,
                "total_steps": 0,
                "last_checkpoint_step": -1,
                "architecture_version": "unified_state_v2",
            }
            trial_marker = {
                "is_trail_run": True,
                "trail_config": metadata.get("trail_config", {}),
                "trail_marker_version": "v1",
                "initialized_at": _utc_iso(),
            }
            results_metadata: Dict[str, Any] = {**engine_defaults, **trial_marker}
            results_meta_path.write_text(
                json.dumps(results_metadata, ensure_ascii=False, indent=2), encoding="utf-8"
            )

        runtime_config, env_overrides = self._generate_runtime_model_assets(
            schedule_data=schedule_data,
            agent_set_data=agent_set_data,
            user_id=user_id,
        )
        runtime_path = experiment_root / "runtime_models.json"
        runtime_path.write_text(json.dumps(runtime_config, ensure_ascii=False, indent=2), encoding="utf-8")

        run_script_path = experiment_root / "run.py"
        run_script = self._render_run_script(
            config_path=config_path.name,
            schedule_path=schedule_path.name,
            logic_modules=[record.relative_path for record in logic_records],
            agent_set_path=agent_set_path.name,
            environment_path=environment_path.name,
        )
        run_script_path.write_text(run_script, encoding="utf-8")

        summary = ExperimentPackageSummary(
            experiment_id=experiment_id,
            experiment_name=specification.experiment_name,
            root_path=str(experiment_root),
            schedule_path=str(schedule_path),
            config_path=str(config_path),
            environment_path=str(environment_path),
            agent_set_path=str(agent_set_path),
            logic_modules=logic_records,
            metadata_path=str(metadata_path),
        )
        return summary, env_overrides

    def _build_experiment_id(self, experiment_name: str, *, is_trail_run: bool = False) -> str:
        timestamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S_%f")
        # 避免实验名称直接出现在目录名中，同时保持唯一性
        suffix = uuid.uuid4().hex[:8]
        prefix = "trail_" if is_trail_run else "exp_"
        return f"{prefix}{timestamp}_{suffix}"

    def _build_config_payload(
        self,
        agent_set_data: Dict[str, Any],
        environment_data: Dict[str, Any],
    ) -> Dict[str, Any]:
        """根据资产内容生成 run.py 所需的 config 字段。"""

        agents = agent_set_data.get("agents") or []
        types = agent_set_data.get("types") or []

        env_type = environment_data.get("type")
        env_config = environment_data.get("config") or {}
        env_state = environment_data.get("state_schema") or {}

        return {
            "agents": agents,
            "agent_types": types,
            "environment": {
                "type": env_type,
                "config": env_config,
                "state_schema": env_state,
            },
        }

    def _generate_runtime_model_assets(
        self,
        *,
        schedule_data: Dict[str, Any],
        agent_set_data: Dict[str, Any],
        user_id: str,
    ) -> Tuple[Dict[str, Any], Dict[str, str]]:
        """生成运行时模型配置文件内容与环境变量映射。"""

        model_ids = self._collect_model_ids(schedule_data, agent_set_data)
        default_model_id = self.model_config_service.get_default_model_id()
        if default_model_id:
            model_ids.add(default_model_id)

        runtime_config: Dict[str, Any] = {
            "default_model_id": default_model_id,
            "models": {},
        }
        env_overrides: Dict[str, str] = {}

        if not model_ids:
            return runtime_config, env_overrides

        if runtime_config["default_model_id"] is None:
            runtime_config["default_model_id"] = next(iter(model_ids))

        for model_id in sorted(model_ids):
            config = self.model_config_service.resolve_model_config(model_id, user_id=user_id)
            if config is None:
                raise ValueError(f"未找到模型配置: {model_id}")

            api_key_env = None
            if config.api_key:
                api_key_env = self._resolve_api_key_env_name(model_id)
                env_overrides[api_key_env] = config.api_key

            runtime_config["models"][model_id] = self._serialize_model_config(config, api_key_env)

            if model_id == runtime_config["default_model_id"]:
                legacy_env = self._build_legacy_env(config)
                env_overrides.update(legacy_env)

        return runtime_config, env_overrides

    def _collect_model_ids(
        self,
        schedule_data: Dict[str, Any],
        agent_set_data: Dict[str, Any],
    ) -> Set[str]:
        model_ids: Set[str] = set()

        for agent_type in agent_set_data.get("types", []) or []:
            if not isinstance(agent_type, dict):
                continue
            model_id = agent_type.get("model")
            if isinstance(model_id, str) and model_id.strip():
                model_ids.add(model_id.strip())

        for agent in agent_set_data.get("agents", []) or []:
            if not isinstance(agent, dict):
                continue
            model_id = agent.get("model")
            if isinstance(model_id, str) and model_id.strip():
                model_ids.add(model_id.strip())

        for node in schedule_data.get("nodes", []) or []:
            if not isinstance(node, dict):
                continue
            operators = node.get("operators") or []
            if not isinstance(operators, Iterable):
                continue
            for operator in operators:
                if not isinstance(operator, dict):
                    continue
                model_id = operator.get("model")
                if isinstance(model_id, str) and model_id.strip():
                    model_ids.add(model_id.strip())

        return model_ids

    @staticmethod
    def _resolve_api_key_env_name(model_id: str) -> str:
        if model_id == "system_llm":
            return "LLM_API_KEY"
        safe_id = "".join(ch if ch.isalnum() else "_" for ch in model_id.upper())
        return f"MODEL_API_KEY_{safe_id}"

    @staticmethod
    def _serialize_model_config(config: ModelConfig, api_key_env: Optional[str]) -> Dict[str, Any]:
        payload: Dict[str, Any] = {
            "name": config.name,
            "type": config.model_type,
            "model": config.model,
            "base_url": config.base_url,
            "concurrency": config.concurrency,
            "timeout": config.timeout,
            "metadata": dict(config.metadata),
        }

        # 添加Azure特定字段到payload顶层
        if config.provider_type:
            payload["provider_type"] = config.provider_type
        if config.api_version:
            payload["api_version"] = config.api_version
        if config.deployment_name:
            payload["deployment_name"] = config.deployment_name

        if api_key_env:
            payload["api_key_env"] = api_key_env
        return payload

    @staticmethod
    def _build_legacy_env(config: ModelConfig) -> Dict[str, str]:
        envs: Dict[str, str] = {
            "LLM_BASE_URL": config.base_url,
            "LLM_MODEL": config.model,
        }
        if config.concurrency is not None:
            envs["LLM_CONCURRENCY"] = str(config.concurrency)
        if config.timeout is not None:
            envs["LLM_TIMEOUT"] = str(config.timeout)
        if config.api_key:
            envs["LLM_API_KEY"] = config.api_key
        return envs

    def _render_run_script(
        self,
        *,
        config_path: str,
        schedule_path: str,
        logic_modules: Iterable[str],
        agent_set_path: str,
        environment_path: str,
    ) -> str:
        """渲染用于运行实验的 Python 脚本。"""

        modules_literal = ", ".join([f'"{module}"' for module in logic_modules])
        template = textwrap.dedent(
            """
            #!/usr/bin/env python3
            \"\"\"自动生成的实验运行脚本（冻结版本）。\"\"\"

            import asyncio
            import importlib.util
            import json
            import os
            import sys
            from pathlib import Path
            from typing import Any, Dict, Optional

            import yaml

            WORKSPACE_ROOT = Path("/workspace")
            EXPERIMENT_ROOT = Path(__file__).resolve().parent
            RESULTS_DIR = EXPERIMENT_ROOT / "results"
            CONFIG_PATH = EXPERIMENT_ROOT / "{config_path}"
            SCHEDULE_PATH = EXPERIMENT_ROOT / "{schedule_path}"
            AGENT_SET_PATH = EXPERIMENT_ROOT / "{agent_set_path}"
            ENVIRONMENT_PATH = EXPERIMENT_ROOT / "{environment_path}"
            LOGIC_MODULES = [{modules}]

            if str(WORKSPACE_ROOT) not in sys.path:
                sys.path.insert(0, str(WORKSPACE_ROOT))
            simengine_src = WORKSPACE_ROOT / "libs" / "simengine" / "src"
            if simengine_src.exists():
                sys.path.insert(0, str(simengine_src))

            from simengine import SimEngine
            from simengine.function_registry import register_logic_module
            from simengine.llm_model_types import ModelConfig, ModelProvider, ModelRuntime
            from simengine.resource_managers import LLMManager, EmbeddingManager


            def _load_yaml(path: Path):
                with path.open("r", encoding="utf-8") as fh:
                    return yaml.safe_load(fh) or {{}}


            def _ensure_results_dir():
                RESULTS_DIR.mkdir(parents=True, exist_ok=True)
                status_path = RESULTS_DIR / "status.json"
                if not status_path.exists():
                    status_path.write_text(
                        json.dumps({{"status": "pending"}}, indent=2),
                        encoding="utf-8",
                    )


            def _load_runtime_models():
                runtime_path = EXPERIMENT_ROOT / "runtime_models.json"
                if not runtime_path.exists():
                    return {{}}
                try:
                    with runtime_path.open("r", encoding="utf-8") as fh:
                        data = json.load(fh)
                    if isinstance(data, dict):
                        return data
                except Exception as exc:
                    print("[WARNING] Failed to load runtime_models.json: {{}}".format(exc), flush=True)
                return {{}}


            def _build_model_provider(runtime_models):
                if not runtime_models:
                    return None, None

                models_section = runtime_models.get("models")
                if not isinstance(models_section, dict) or not models_section:
                    return None, None

                default_model_id = runtime_models.get("default_model_id")
                provider_models = {{}}
                primary_manager = None
                first_manager = None

                for model_id, info in models_section.items():
                    if not isinstance(info, dict):
                        continue

                    base_url = info.get("base_url")
                    model_name = info.get("model")
                    if not base_url or not model_name:
                        continue

                    api_key_env = info.get("api_key_env")
                    api_key = os.getenv(api_key_env) if isinstance(api_key_env, str) and api_key_env else None

                    concurrency = info.get("concurrency")
                    try:
                        concurrency_val = int(concurrency) if concurrency is not None else 5
                    except (TypeError, ValueError):
                        concurrency_val = 5
                    concurrency_val = max(concurrency_val, 1)

                    timeout = info.get("timeout")
                    try:
                        timeout_val = float(timeout) if timeout is not None else 60.0
                    except (TypeError, ValueError):
                        timeout_val = 60.0
                    timeout_val = max(timeout_val, 1.0)

                    config = ModelConfig(
                        model_id=model_id,
                        name=info.get("name") or model_id,
                        model_type=info.get("type") or "llm",
                        base_url=base_url,
                        model=model_name,
                        api_key=api_key,
                        concurrency=concurrency_val,
                        timeout=timeout_val,
                        metadata=info.get("metadata") or {{}},
                        # Azure特定字段
                        provider_type=info.get("provider_type"),
                        api_version=info.get("api_version"),
                        deployment_name=info.get("deployment_name"),
                    )

                    endpoint_config = {{
                        "id": model_id,
                        "api_key": api_key or "",
                        "base_url": base_url,
                        "model": model_name,
                        "concurrency": concurrency_val,
                        "timeout": timeout_val,
                        "provider_type": info.get("provider_type") or "openai",
                        "api_version": info.get("api_version"),
                        "deployment_name": info.get("deployment_name"),
                    }}

                    manager = LLMManager([endpoint_config])
                    provider_models[model_id] = ModelRuntime(config=config, llm_call=manager.request)

                    if first_manager is None:
                        first_manager = manager
                    if default_model_id == model_id:
                        primary_manager = manager

                if not provider_models:
                    return None, None

                if not default_model_id or default_model_id not in provider_models:
                    default_model_id = next(iter(provider_models))

                provider = ModelProvider(models=provider_models, default_model_id=default_model_id)
                if primary_manager is None:
                    primary_manager = first_manager

                return provider, primary_manager


            def _build_llm_manager() -> Optional[LLMManager]:
                \"\"\"从环境变量读取配置并构建 LLMManager。\"\"\"
                base_url = os.getenv("LLM_BASE_URL")
                model = os.getenv("LLM_MODEL")
                if not base_url or not model:
                    print("[WARNING] LLM 配置不完整，跳过 LLMManager 初始化", flush=True)
                    return None

                endpoint_config = {{
                    "id": "primary_llm",
                    "api_key": os.getenv("LLM_API_KEY", ""),
                    "base_url": base_url,
                    "model": model,
                    "concurrency": int(os.getenv("LLM_CONCURRENCY", "5")),
                    "timeout": float(os.getenv("LLM_TIMEOUT", "60.0")),
                }}
                print(f"[INFO] LLMManager 初始化: model={{endpoint_config['model']}}, "
                      f"base_url={{endpoint_config['base_url']}}", flush=True)
                return LLMManager([endpoint_config])


            def _build_embedding_manager() -> Optional[EmbeddingManager]:
                \"\"\"从环境变量读取配置并构建 EmbeddingManager。\"\"\"
                base_url = os.getenv("EMBEDDING_BASE_URL")
                model = os.getenv("EMBEDDING_MODEL")
                if not base_url or not model:
                    print("[WARNING] Embedding 配置不完整，跳过 EmbeddingManager 初始化", flush=True)
                    return None

                endpoint_config = {{
                    "id": "primary_embedding",
                    "api_key": os.getenv("EMBEDDING_API_KEY", "ollama"),
                    "base_url": base_url,
                    "model": model,
                    "concurrency": int(os.getenv("EMBEDDING_CONCURRENCY", "10")),
                }}
                print(f"[INFO] EmbeddingManager 初始化: model={{endpoint_config['model']}}, "
                      f"base_url={{endpoint_config['base_url']}}", flush=True)
                return EmbeddingManager([endpoint_config])


            def _materialize_registry(engine: SimEngine):
                for relative in LOGIC_MODULES:
                    module_path = EXPERIMENT_ROOT / relative
                    if not module_path.exists():
                        continue
                    spec = importlib.util.spec_from_file_location(module_path.stem, module_path)
                    if spec is None or spec.loader is None:
                        continue
                    module = importlib.util.module_from_spec(spec)
                    module_name = spec.name
                    previous = sys.modules.get(module_name)
                    sys.modules[module_name] = module
                    try:
                        spec.loader.exec_module(module)  # type: ignore[union-attr]
                        register = getattr(module, "register", None)
                        if callable(register):
                            register(engine)
                        else:
                            register_logic_module(engine.register, module)
                    finally:
                        if previous is None:
                            sys.modules.pop(module_name, None)
                        else:
                            sys.modules[module_name] = previous


            async def _run(steps: int):
                _ensure_results_dir()

                # 调试：打印环境变量（帮助验证注入是否成功）
                print("[DEBUG] 环境变量检查:", flush=True)
                for key in ["LLM_BASE_URL", "LLM_MODEL", "EMBEDDING_BASE_URL", "EMBEDDING_MODEL"]:
                    value = os.getenv(key, "未设置")
                    print(f"  {{key}} = {{value}}", flush=True)

                config_data = _load_yaml(CONFIG_PATH)
                schedule_data = _load_yaml(SCHEDULE_PATH)
                agent_set_path = AGENT_SET_PATH if AGENT_SET_PATH.exists() else None
                environment_path = ENVIRONMENT_PATH if ENVIRONMENT_PATH.exists() else None

                engine = SimEngine(
                    save_dir=str(RESULTS_DIR),
                    base_config=config_data,
                    schedule=schedule_data,
                    experiment_root=str(EXPERIMENT_ROOT),
                    schedule_path=str(SCHEDULE_PATH),
                    agent_set_path=str(agent_set_path) if agent_set_path else None,
                    environment_path=str(environment_path) if environment_path else None,
                )

                runtime_models = _load_runtime_models()
                model_provider, primary_llm_manager = _build_model_provider(runtime_models)

                # 创建并注入 Resource Managers
                llm_manager = primary_llm_manager or _build_llm_manager()
                embedding_manager = _build_embedding_manager()
                engine.set_resource_managers(llm_manager=llm_manager, embedding_manager=embedding_manager)

                if model_provider:
                    engine.set_model_provider(model_provider)

                _materialize_registry(engine)
                await engine.run(steps)


            def main(steps: int):
                asyncio.run(_run(steps))


            if __name__ == "__main__":
                import argparse

                parser = argparse.ArgumentParser()
                parser.add_argument("--steps", type=int, default=10)
                args = parser.parse_args()
                main(args.steps)
            """
        ).strip("\n")
        return template.format(
            config_path=config_path,
            schedule_path=schedule_path,
            agent_set_path=agent_set_path,
            environment_path=environment_path,
            modules=modules_literal,
        )

    def _load_agent_set_payload(self, service, set_id: str) -> Dict[str, Any]:
        """直接读取 Agent Set 文件内容。"""

        path = service.sets_dir / f"{set_id}.json"
        if not path.exists():
            raise FileNotFoundError(f"Agent Set 文件不存在: {set_id}")
        with path.open("r", encoding="utf-8") as handle:
            return json.load(handle)

    # ----------------------------------------------------------------------------
    # Trial Run 缩减算法（强制保留 + 多样性补充 + by_archetype 约束）
    # ----------------------------------------------------------------------------
    def _reduce_agents_for_trail(
        self,
        *,
        agent_set_data: Dict[str, Any],
        schedule_data: Dict[str, Any],
        trail_config: Dict[str, Any],
    ) -> Tuple[Dict[str, Any], Dict[str, Any]]:
        """根据 schedule 的显式引用与类型/原型约束，缩减 Agent 列表。

        返回 (新的 agent_set_data, reduction_meta)
        """
        max_agents = int(trail_config.get("max_agents", 3) or 3)
        min_per_type = int(trail_config.get("min_agents_per_type", 1) or 1)
        seed = trail_config.get("seed")
        try:
            seed = int(seed) if seed is not None else 42
        except Exception:
            seed = 42

        import random

        rng = random.Random(seed)

        all_agents: List[Dict[str, Any]] = list(agent_set_data.get("agents") or [])
        all_types: List[Dict[str, Any]] = list(agent_set_data.get("types") or [])
        original_count = len(all_agents)

        # 建立索引
        agent_by_id: Dict[str, Dict[str, Any]] = {}
        for a in all_agents:
            aid = a.get("id")
            if isinstance(aid, str) and aid.strip():
                agent_by_id[aid.strip()] = a

        type_by_id: Dict[str, Dict[str, Any]] = {}
        type_archetype: Dict[str, str] = {}
        for t in all_types:
            tid = t.get("id")
            if isinstance(tid, str) and tid.strip():
                canonical = tid.strip()
                type_by_id[canonical] = t
                arch = t.get("archetype")
                if isinstance(arch, str) and arch.strip():
                    type_archetype[canonical] = arch.strip().lower()

        # 解析 schedule 引用
        required_ids: Set[str] = set()
        required_types: Set[str] = set()
        required_archetypes: Set[str] = set()
        for node in (schedule_data.get("nodes") or []):
            if not isinstance(node, dict):
                continue
            selector = node.get("selector") or {}
            if not isinstance(selector, dict):
                continue
            stype = selector.get("type")
            if not isinstance(stype, str):
                continue
            stype = stype.strip()
            if stype == "by_id":
                ids = selector.get("agent_ids")
                if isinstance(ids, list):
                    for raw in ids:
                        if isinstance(raw, str) and raw.strip():
                            required_ids.add(raw.strip())
            elif stype == "by_type":
                tname = selector.get("agent_type")
                if isinstance(tname, str) and tname.strip():
                    required_types.add(tname.strip())
            elif stype == "by_archetype":
                arch = selector.get("archetype")
                if isinstance(arch, str) and arch.strip():
                    required_archetypes.add(arch.strip().lower())

        # 第一阶段：强制保留 by_id 引用
        retained: List[Dict[str, Any]] = []
        missing_ids: List[str] = []
        taken_ids: Set[str] = set()
        for aid in required_ids:
            agent = agent_by_id.get(aid)
            if agent is not None:
                retained.append(agent)
                taken_ids.add(aid)
            else:
                missing_ids.append(aid)

        # 剩余候选
        remaining: List[Dict[str, Any]] = [a for a in all_agents if a.get("id") not in taken_ids]

        # 第二阶段：每个 required_type 至少 min_per_type 个
        def _pick_from_candidates(cands: List[Dict[str, Any]], k: int) -> List[Dict[str, Any]]:
            if len(cands) <= k:
                return list(cands)
            # 稳定可复现：先排序后用 RNG 选择
            ordered = sorted(cands, key=lambda x: str(x.get("id") or ""))
            return rng.sample(ordered, k)

        def _type_of(agent: Dict[str, Any]) -> Optional[str]:
            t = agent.get("type")
            return str(t).strip() if isinstance(t, str) and t.strip() else None

        def _arch_of_type(tid: str) -> Optional[str]:
            return type_archetype.get(tid)

        taken_more_ids: Set[str] = set()
        for tname in required_types:
            cands = [a for a in remaining if _type_of(a) == tname]
            picks = _pick_from_candidates(cands, max(1, min_per_type))
            for a in picks:
                retained.append(a)
                aid = a.get("id")
                if isinstance(aid, str):
                    taken_more_ids.add(aid)
        if taken_more_ids:
            remaining = [a for a in remaining if a.get("id") not in taken_more_ids]

        # 第三阶段：每个 required_archetype 至少 1 个
        taken_arch_ids: Set[str] = set()
        if required_archetypes:
            for arch in required_archetypes:
                cands = [
                    a for a in remaining
                    if _arch_of_type(_type_of(a) or "") == arch
                ]
                if cands:
                    pick = _pick_from_candidates(cands, 1)[0]
                    retained.append(pick)
                    aid = pick.get("id")
                    if isinstance(aid, str):
                        taken_arch_ids.add(aid)
            if taken_arch_ids:
                remaining = [a for a in remaining if a.get("id") not in taken_arch_ids]

        # 是否已超上限（by_id/type/archetype 可能导致超限）
        exceed_limit = len(retained) > max_agents

        # 多样性补充：循环按类型分发，直到达到 max_agents
        if not exceed_limit and len(retained) < max_agents and remaining:
            needed = max_agents - len(retained)
            # 构建类型分桶与比例
            type_counts: Dict[str, int] = {}
            for a in all_agents:
                t = _type_of(a)
                if not t:
                    continue
                type_counts[t] = type_counts.get(t, 0) + 1

            buckets: Dict[str, List[Dict[str, Any]]] = {}
            for a in remaining:
                t = _type_of(a)
                if not t:
                    continue
                buckets.setdefault(t, []).append(a)
            # 为可复现，桶内排序
            for t in list(buckets.keys()):
                buckets[t] = sorted(buckets[t], key=lambda x: str(x.get("id") or ""))

            # 按原始比例排序类型，从大到小轮询取样
            ordered_types = sorted(
                buckets.keys(), key=lambda t: type_counts.get(t, 0), reverse=True
            )
            idx = 0
            while needed > 0 and ordered_types:
                t = ordered_types[idx % len(ordered_types)]
                pool = buckets.get(t) or []
                if pool:
                    pick_index = rng.randrange(0, len(pool))
                    pick = pool.pop(pick_index)
                    retained.append(pick)
                    needed -= 1
                else:
                    # 若某类型用尽，从轮询集合移除
                    ordered_types = [x for x in ordered_types if (buckets.get(x) or [])]
                    if not ordered_types:
                        break
                idx += 1

            # 若仍有缺口，直接按剩余顺序追加
            if needed > 0:
                ordered_remaining = sorted(remaining, key=lambda x: str(x.get("id") or ""))
                for a in ordered_remaining:
                    if a in retained:
                        continue
                    retained.append(a)
                    needed -= 1
                    if needed <= 0:
                        break

        # 最终裁剪或保留超限（不移除 by_id 保留）
        final_agents = list(retained)
        if len(final_agents) > max_agents and not required_ids:
            final_agents = final_agents[:max_agents]

        reduction_meta: Dict[str, Any] = {
            "original_agent_count": original_count,
            "reduced_agent_count": len(final_agents),
            "required_agent_ids": sorted(list(required_ids)),
            "required_agent_types": sorted(list(required_types)),
            "required_archetypes": sorted(list(required_archetypes)),
            "exceed_limit": len(retained) > max_agents,
            "strategy": "balanced_v1",
            "seed": seed,
            "missing_agent_ids": missing_ids,
        }

        # 返回新 agent_set_data（不改动 types），并附 trail_run_metadata
        new_set = dict(agent_set_data)
        new_set["agents"] = final_agents
        new_set["trail_run_metadata"] = reduction_meta
        return new_set, reduction_meta


__all__ = ["ExperimentCoordinator"]
