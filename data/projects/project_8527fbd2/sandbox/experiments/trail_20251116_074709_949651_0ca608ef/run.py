#!/usr/bin/env python3
"""自动生成的实验运行脚本（冻结版本）。"""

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
CONFIG_PATH = EXPERIMENT_ROOT / "config.yaml"
SCHEDULE_PATH = EXPERIMENT_ROOT / "schedule.yaml"
AGENT_SET_PATH = EXPERIMENT_ROOT / "agent_set.json"
ENVIRONMENT_PATH = EXPERIMENT_ROOT / "environment.yaml"
LOGIC_MODULES = ["logics/news_reaction_logic.py"]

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
        return yaml.safe_load(fh) or {}


def _ensure_results_dir():
    RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    status_path = RESULTS_DIR / "status.json"
    if not status_path.exists():
        status_path.write_text(
            json.dumps({"status": "pending"}, indent=2),
            encoding="utf-8",
        )


def _load_runtime_models():
    runtime_path = EXPERIMENT_ROOT / "runtime_models.json"
    if not runtime_path.exists():
        return {}
    try:
        with runtime_path.open("r", encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict):
            return data
    except Exception as exc:
        print("[WARNING] Failed to load runtime_models.json: {}".format(exc), flush=True)
    return {}


def _build_model_provider(runtime_models):
    if not runtime_models:
        return None, None

    models_section = runtime_models.get("models")
    if not isinstance(models_section, dict) or not models_section:
        return None, None

    default_model_id = runtime_models.get("default_model_id")
    provider_models = {}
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
            metadata=info.get("metadata") or {},
            # Azure特定字段
            provider_type=info.get("provider_type"),
            api_version=info.get("api_version"),
            deployment_name=info.get("deployment_name"),
        )

        endpoint_config = {
            "id": model_id,
            "api_key": api_key or "",
            "base_url": base_url,
            "model": model_name,
            "concurrency": concurrency_val,
            "timeout": timeout_val,
            "provider_type": info.get("provider_type") or "openai",
            "api_version": info.get("api_version"),
            "deployment_name": info.get("deployment_name"),
        }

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
    """从环境变量读取配置并构建 LLMManager。"""
    base_url = os.getenv("LLM_BASE_URL")
    model = os.getenv("LLM_MODEL")
    if not base_url or not model:
        print("[WARNING] LLM 配置不完整，跳过 LLMManager 初始化", flush=True)
        return None

    endpoint_config = {
        "id": "primary_llm",
        "api_key": os.getenv("LLM_API_KEY", ""),
        "base_url": base_url,
        "model": model,
        "concurrency": int(os.getenv("LLM_CONCURRENCY", "5")),
        "timeout": float(os.getenv("LLM_TIMEOUT", "60.0")),
    }
    print(f"[INFO] LLMManager 初始化: model={endpoint_config['model']}, "
          f"base_url={endpoint_config['base_url']}", flush=True)
    return LLMManager([endpoint_config])


def _build_embedding_manager() -> Optional[EmbeddingManager]:
    """从环境变量读取配置并构建 EmbeddingManager。"""
    base_url = os.getenv("EMBEDDING_BASE_URL")
    model = os.getenv("EMBEDDING_MODEL")
    if not base_url or not model:
        print("[WARNING] Embedding 配置不完整，跳过 EmbeddingManager 初始化", flush=True)
        return None

    endpoint_config = {
        "id": "primary_embedding",
        "api_key": os.getenv("EMBEDDING_API_KEY", "ollama"),
        "base_url": base_url,
        "model": model,
        "concurrency": int(os.getenv("EMBEDDING_CONCURRENCY", "10")),
    }
    print(f"[INFO] EmbeddingManager 初始化: model={endpoint_config['model']}, "
          f"base_url={endpoint_config['base_url']}", flush=True)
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
        print(f"  {key} = {value}", flush=True)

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