"""
FastAPI Basic版本应用程序
实现社会仿真平台的基础版API后端服务
"""

from pathlib import Path
import sys
import os

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))
SIMENGINE_SRC = PROJECT_ROOT / "libs" / "simengine" / "src"
if SIMENGINE_SRC.exists() and str(SIMENGINE_SRC) not in sys.path:
    # 将 simengine 包加入路径，便于发现环境类型
    sys.path.insert(0, str(SIMENGINE_SRC))

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException

from api.core.health import router as health_router
from api.routers.projects import router as projects_router
from api.routers.conversations import router as conversations_router
from api.routers.chat import router as chat_router
from api.routers.sandbox import router as sandbox_router
from api.routers.space import router as space_router
from api.routers.agents import router as agents_router
from api.routers.logics import router as logics_router
from api.routers.interactive import router as interactive_router
from api.routers.environments import router as environments_router
from api.routers.environment_assets import router as environment_assets_router
from api.routers.data_assets import router as data_assets_router
from api.routers.schedules import router as schedules_router
from api.routers.experiments import router as experiments_router
from api.routers.workflows import router as workflows_router
from api.routers.model_configs import router as model_configs_router
from api.routers.containers import router as containers_router

from api.core.exceptions import APIException, SpaceError
from api.core.exception_handlers import (
    api_exception_handler,
    http_exception_handler,
    starlette_http_exception_handler,
    validation_exception_handler,
    general_exception_handler,
    space_error_handler,
)
from api.core.middleware import RequestLoggingMiddleware
from core.execution_service import ExecutionService
from core.experiments import ExperimentCoordinator
from core.space_manager import SpaceManager
from core.services.environments_service import (
    EnvironmentsService,
    build_env_registry_safe,
)
from core.services.model_configuration_service import ModelConfigurationService
from core.services.secrets_service import SecretsService

# 针对 litellm 仍使用旧版 Pydantic Config 的情况，转换为 ConfigDict 以消除弃用警告
from pydantic import ConfigDict
from pydantic._internal import _config as _pydantic_config

# Basic版本不需要认证中间件
# from api.components.auth_middleware import AuthMiddleware

_original_prepare_config = _pydantic_config.prepare_config
logger = logging.getLogger(__name__)


def _prepare_config_without_deprecation(config):
    if config is not None and not isinstance(config, dict):
        module_name = getattr(config, "__module__", "")
        if module_name.startswith("litellm"):
            config_dict = ConfigDict(
                **{k: getattr(config, k) for k in dir(config) if not k.startswith("__")}
            )
            _pydantic_config.check_deprecated(config_dict)
            return config_dict
    return _original_prepare_config(config)


def _parse_memory_env(name: str) -> int | None:
    """解析内存容量环境变量，支持纯字节或带单位的写法（如 8G、1024M）。"""
    raw = os.getenv(name)
    if raw is None:
        return None

    text = raw.strip().lower()
    if not text:
        return None

    multipliers = {
        "k": 1024,
        "m": 1024 ** 2,
        "g": 1024 ** 3,
        "t": 1024 ** 4,
    }
    try:
        if text[-1] in multipliers and len(text) > 1:
            value = float(text[:-1])
            return int(value * multipliers[text[-1]])
        return int(float(text))
    except ValueError:
        logger.warning("环境变量 %s=%s 无法解析为内存大小，已忽略", name, raw)
        return None


_pydantic_config.prepare_config = _prepare_config_without_deprecation

from core.agent_manager import AgentManager
from api.services.experiment_dependencies import AgentManagerExperimentResolver


logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    print("[Bootstrap - Basic] 开始初始化核心服务", flush=True)

    # 1. 创建 SecretsService 实例
    secrets_service = SecretsService()
    print("[Bootstrap - Basic] SecretsService 实例化完成", flush=True)

    # 2. 创建 ModelConfigurationService（聚合默认与用户模型配置）
    model_config_service = ModelConfigurationService(
        project_root=PROJECT_ROOT,
        secrets_service=secrets_service,
    )
    print("[Bootstrap - Basic] ModelConfigurationService 实例化完成", flush=True)

    memory_limit = _parse_memory_env("SANDBOX_MEMORY_LIMIT_BYTES")
    if memory_limit is None:
        memory_limit = _parse_memory_env("SANDBOX_MEMORY_LIMIT")

    memory_swap = _parse_memory_env("SANDBOX_MEMORY_SWAP_BYTES")
    if memory_swap is None:
        memory_swap = _parse_memory_env("SANDBOX_MEMORY_SWAP")
    if memory_swap is None and memory_limit is not None:
        memory_swap = memory_limit

    # 3. 创建 ExecutionService 并注入 SecretsService
    execution_service = ExecutionService(
        host_base_path=PROJECT_ROOT / "data" / "projects",
        secrets_service=secrets_service,
        sandbox_memory_limit_bytes=memory_limit,
        sandbox_memory_swap_bytes=memory_swap,
    )
    print("[Bootstrap - Basic] ExecutionService 实例化完成", flush=True)

    space_manager = SpaceManager(
        execution_service=execution_service,
        base_dir=PROJECT_ROOT / "data" / "projects",
        project_root_path=PROJECT_ROOT,
    )
    print("[Bootstrap - Basic] SpaceManager 实例化完成", flush=True)
    # 发现环境类型并注入只读服务（失败时保持空注册表，不影响其他功能）
    try:
        env_registry = build_env_registry_safe()
        environments_service = EnvironmentsService(env_registry)
        print(
            "[Bootstrap - Basic] EnvironmentsService 已就绪，"
            f"可用环境数量: {len(getattr(env_registry, 'items', {}))}",
            flush=True,
        )
    except Exception:
        env_registry = None
        environments_service = None
        print("[Bootstrap - Basic] 构建 EnvironmentsService 失败，已降级为空", flush=True)

    agent_manager = AgentManager(
        space_manager=space_manager,
        env_registry=env_registry,
        model_config_service=model_config_service,
    )
    experiment_resolver = AgentManagerExperimentResolver(agent_manager)
    space_manager.set_experiment_coordinator(
        ExperimentCoordinator(
            dependency_resolver=experiment_resolver,
            model_config_service=model_config_service,
        )
    )

    app.state.execution_service = execution_service
    app.state.space_manager = space_manager
    app.state.agent_manager = agent_manager
    app.state.environments_service = environments_service
    app.state.model_config_service = model_config_service
    print("[Bootstrap - Basic] 核心服务已挂载到 FastAPI 应用状态", flush=True)

    try:
        yield
    finally:
        print("[Bootstrap - Basic] 正在关闭应用，开始清理资源", flush=True)
        try:
            await agent_manager.shutdown()
            print("[Bootstrap - Basic] AgentManager 已关闭", flush=True)
        except Exception:  # pragma: no cover - 防御
            logger.exception("关闭 AgentManager 时出错")

        try:
            await space_manager.shutdown()
            print("[Bootstrap - Basic] SpaceManager 已关闭", flush=True)
        except Exception:  # pragma: no cover - 防御
            logger.exception("关闭 SpaceManager 时出错")

        try:
            await execution_service.shutdown()
            print("[Bootstrap - Basic] ExecutionService 已关闭", flush=True)
        except Exception:  # pragma: no cover - 防御
            logger.exception("关闭 ExecutionService 时出错")


app = FastAPI(
    title="Society0 Basic API",
    lifespan=lifespan,
    description="社会仿真平台基础版API服务",
)

# 注册异常处理器
app.add_exception_handler(SpaceError, space_error_handler)
app.add_exception_handler(APIException, api_exception_handler)
app.add_exception_handler(HTTPException, http_exception_handler)
app.add_exception_handler(StarletteHTTPException, starlette_http_exception_handler)
app.add_exception_handler(RequestValidationError, validation_exception_handler)
app.add_exception_handler(Exception, general_exception_handler)

# 添加中间件
app.add_middleware(RequestLoggingMiddleware)

# 配置CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://172.31.198.110:3000",
        "http://172.31.198.66:3000",
        "http://172.31.226.176:3000",
        "http://172.31.226.56:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3000",
        "http://172.31.198.123:3000",

    ],  # 允许所有来源，更灵活地支持各种开发环境
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Basic版本不添加认证中间件
# app.add_middleware(AuthMiddleware)

# 注册路由 - 使用 /api/basic 前缀
app.include_router(health_router, prefix="/api/basic")
app.include_router(projects_router, prefix="/api/basic")
app.include_router(
    conversations_router, prefix="/api/basic/projects/{project_id}/conversations"
)
app.include_router(chat_router, prefix="/api/basic/projects/{project_id}/chat")
app.include_router(sandbox_router, prefix="/api/basic/projects/{project_id}/sandbox")
app.include_router(space_router, prefix="/api/basic/projects/{project_id}/space")
app.include_router(agents_router, prefix="/api/basic/projects/{project_id}/agents")
app.include_router(logics_router, prefix="/api/basic/projects/{project_id}/logics")
app.include_router(
    interactive_router, prefix="/api/basic/projects/{project_id}/interactive"
)
app.include_router(environments_router, prefix="/api/basic")
app.include_router(environment_assets_router, prefix="/api/basic/projects/{project_id}")
app.include_router(data_assets_router, prefix="/api/basic/projects/{project_id}")
app.include_router(schedules_router, prefix="/api/basic/projects/{project_id}")
app.include_router(experiments_router, prefix="/api/basic/projects/{project_id}")
app.include_router(workflows_router, prefix="/api/basic")
app.include_router(model_configs_router, prefix="/api/basic")
app.include_router(containers_router, prefix="/api/basic/containers")

if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "api.main_basic:app",
        host="0.0.0.0",
        port=8001,  # 使用不同的端口
        reload=True,
        reload_dirs=["api", "core", "libs"],
    )