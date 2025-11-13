"""ResourcePlugin：集中提供资源类工具（Agent Sets + 通用资产）。"""

from __future__ import annotations

import asyncio
import inspect
import json
import logging
from functools import partial
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Annotated, Tuple, Set

from libs.agent.src.plugins import (
    BasePlugin,
    PluginHookContext,
    PluginLifecycleContext,
    PluginToolCallContext,
    plugin_tool,
)

from core.plugins.asset_listing_renderer import (
    AssetItemView,
    AssetPaginationView,
    AssetSectionView,
    AssetsMarkdownRenderer,
)
from core.services.agent_sets_service import (
    DEFAULT_AGENTS_PAGE_SIZE,
    DEFAULT_LIST_PAGE_SIZE,
    DEFAULT_TYPES_PAGE_SIZE,
    AgentSetsService,
)
from core.services.logics_service import LogicsService
from core.services.environments_service import EnvironmentsService
from core.services.environment_assets_service import EnvironmentAssetsService
from core.services.schedules_service import SchedulesService
from core.services.schedule_context_service import ScheduleContextService
from core.services.model_configuration_service import ModelConfigurationService
from core.space_manager import SpaceManager, SpaceManagerError
from core.experiments import ExperimentSpecification
import jsonpatch
from jsonpointer import JsonPointer

logger = logging.getLogger(__name__)

SUPPORTED_GENERIC_EXTENSIONS = (".json", ".yaml", ".yml", ".txt", ".md")

ASSET_SECTION_TITLES = {
    "agent_sets": "智能体集合 (Agent Sets)",
    "logics": "逻辑模块 (Logics)",
    "environments": "环境 (Environments)",
    "schedules": "调度程序 (Schedules)",
}


# 更严格的 Schedule JSON Schema（不使用 $ref/oneOf 等高级特性）
_SELECTOR_TYPES = [
    "all_agents",
    "by_type",
    "by_archetype",
    "by_id",
    "environment",
    "custom",
]

_OPERATOR_TYPES = [
    "instruct",
    "interview",
    "rule",
    "behavior",
]

_CONVERTER_TYPES = [
    "jmespath",
    "summary",
    "passthrough",
]

RunningStepsSchema: Dict[str, Any] = {
    "type": "array",
    "description": "按执行顺序排列的自然语言步骤列表，简洁概述每个运行阶段的核心逻辑。",
    "items": {
        "type": "string",
        "minLength": 1,
        "description": "描述单个运行步骤的自然语言句子或短语，突出主干逻辑。",
    },
    "minItems": 1,
}

ScheduleDataSchema: Dict[str, Any] = {
    "type": "object",
    "properties": {
        # 顶层元信息
        "name": {"type": "string", "minLength": 1},
        "desc": {"type": "string"},
        "version": {"type": "string"},
        "tags": {"type": "array", "items": {"type": "string"}},

        # 节点定义
        "nodes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string", "minLength": 1},
                    "desc": {"type": "string"},
                    # 依赖：用于定义执行顺序与可视化连线
                    # 说明：列表元素为该节点的前置节点 id；当所有节点（或全部非首节点）未提供依赖时，
                    # 系统会按节点书写顺序自动补全线性依赖（第 i 个依赖第 i-1 个）。
                    "dependencies": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": (
                            "定义该节点的前置节点 ID 列表，用于可视化连线与执行顺序；"
                            "当所有节点（或全部非首节点）缺省 dependencies 时，系统将按书写顺序自动补全线性依赖。"
                        ),
                    },
                    # 选择器
                    "selector": {
                        "type": "object",
                        "properties": {
                            "type": {"type": "string", "enum": _SELECTOR_TYPES},
                            "desc": {"type": "string"},
                            "agent_ids": {"type": "array", "items": {"type": "string"}},
                            "function": {
                                "type": "string",
                                "description": (
                                    "当 type='custom' 时必填，指向逻辑模块中通过 @logic.selector 声明的函数，"
                                    "使用 `<module_name>.<func_name>` 形式。"
                                ),
                            },
                            "input_mapping": {
                                "type": "object",
                                "description": (
                                    "可选：自定义 selector 的参数映射配置，键为 selector 参数名，"
                                    "值可直接给定常量，也可以以 'j:' 前缀声明 JMESPath 表达式。"
                                ),
                                "additionalProperties": True,
                            },
                        },
                        "required": ["type"],
                        "additionalProperties": True,
                    },
                    # 操作符列表
                    "operators": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "id": {
                                    "type": "string",
                                    "minLength": 1,
                                    "pattern": "^[a-zA-Z_][a-zA-Z0-9_]*$",
                                    "description": "operator 的唯一标识符，必须在整个 Schedule 内唯一，推荐使用驼峰或下划线风格的变量名（例如 collectSurvey / collect_survey）。",
                                },
                                "type": {"type": "string", "enum": _OPERATOR_TYPES},
                                "desc": {"type": "string"},
                                # instruct
                                "instruction": {"type": "string"},
                                "fovs": {"type": "array", "items": {"type": "string"}},
                                "action_tags": {
                                    "type": "array",
                                    "items": {"type": "string"},
                                    "description": "限制本次 Instruct/Interview 可用的动作能力（缺省则开放该 Agent 的全部动作）",
                                },
                                # interview
                                "question": {"type": "string"},
                                "output_schema": {"type": "object"},
                                # reasoning_stages (用于 instruct 和 interview)
                                "reasoning_stages": {
                                    "type": "array",
                                    "description": "推理阶段配置，用于临时覆盖 Agent 的默认认知流程",
                                    "items": {
                                        "type": "object",
                                        "properties": {
                                            "name": {"type": "string", "description": "阶段名称"},
                                            "desc": {"type": "string", "description": "阶段描述"}
                                        },
                                        "required": ["name"],
                                        "additionalProperties": True
                                    }
                                },
                                # behavior / rule
                                "name": {
                                    "type": "string",
                                    "description": "引用逻辑函数或环境能力的短 ID：Logic 使用 <logic_module>.<func_name>，环境能力使用 env.<func_name>",
                                },
                                "input_mapping": {
                                    "type": "object",
                                    "additionalProperties": {"type": "string"},
                                    "description": "当值以 'j:' 开头时视为 JMESPath 表达式，否则按字面量传递",
                                },
                                "model": {
                                    "type": "string",
                                    "description": "可选：覆盖本次 Operator 使用的模型 ID",
                                },
                                # rule（示例可选字段）
                                "hashtag": {"type": "string"},
                                "intervention_rate": {"type": "number"},
                                "tag_to_apply": {"type": "string"},
                            },
                            "required": ["type"],
                            "additionalProperties": True,
                        },
                    },
                    # 转换器（可选）
                    "converter": {
                        "type": "object",
                        "properties": {
                            "type": {"type": "string", "enum": _CONVERTER_TYPES},
                            "desc": {"type": "string"},
                            "expression": {
                                "type": "string",
                                "description": "JMESPath 表达式（需以 'j:' 前缀声明），默认 'j:@'",
                            },
                            "output_fields": {
                                "type": "array",
                                "items": {
                                    "type": "object",
                                    "properties": {
                                        "name": {"type": "string"},
                                        "desc": {"type": "string"},
                                        "type": {"type": "string"},
                                    },
                                    "required": ["name", "desc"],
                                    "additionalProperties": False,
                                },
                            },
                        },
                        "required": ["type"],
                        "additionalProperties": True,
                    },
                    # 扩展字段：inputs/concurrency 等（可选）
                    "inputs": {"type": "object"},
                    "concurrency_limit": {"type": "integer"},
                },
                "required": ["id", "selector", "operators"],
                "additionalProperties": True,
            },
        },
    },
    "required": ["name", "nodes"],
}


class ResourcePlugin(BasePlugin):
    """提供资源管理工具，并统一发出 resource_process_status。"""

    _PROCESS_TOOLS = {
        "create_agent_set",
        "patch_asset",
        "diff_asset",
        "update_asset",
        "delete_asset",
        "create_logic_module",
        "create_environment",
        "create_schedule",
    }

    def __init__(
        self,
        project_id: str,
        space,
        space_manager: SpaceManager,
        service: AgentSetsService,
        logics_service: LogicsService,
        environments_service: EnvironmentsService,
        environment_assets_service: EnvironmentAssetsService,
        schedules_service: SchedulesService,
        schedule_context_service: ScheduleContextService,
        model_config_service: ModelConfigurationService,
        assets_renderer: AssetsMarkdownRenderer,
    ) -> None:
        super().__init__("resource")
        self._project_id = project_id
        self._space = space
        self._space_manager = space_manager
        self._service = service
        self._logics_service = logics_service
        self._environments_service = environments_service
        self._environment_assets_service = environment_assets_service
        self._schedules_service = schedules_service
        self._schedule_context_service = schedule_context_service
        self._model_config_service = model_config_service
        self._assets_renderer = assets_renderer
        self._lock = asyncio.Lock()
        self._runtime_snapshot: Dict[str, Any] = self._build_snapshot([], [], [], [])
        self._pending_ui_events: Dict[Tuple[str, int], Dict[str, Any]] = {}
        self._last_tool_payloads: Dict[str, Dict[str, Any]] = {}

    # ------------------------------
    # Prompt 配置
    # ------------------------------
    @property
    def instruction(self) -> str:
        return (
            "【核心工作原则：优先更新，避免冗余】\n"
            "- 在执行任何创建资产（Agent Set、Environment、Logic、Schedule 等）的请求前，必须先调用 list_assets 检查是否存在功能相近或可复用的资产。\n"
            "- 若已存在相似资产，应优先使用 `patch_asset` / `diff_asset` 在原有资产基础上迭代，而不是另起一个全新的资产。\n"
            "- 只有当用户明确要求创建全新资产，或现有资产与需求完全无关时，才使用 create_... 系列工具。\n"
            "- 在你的思考或计划中，用自然语言说明你查阅过哪些现有资产以及最终选择的依据，让用户理解你的判断过程。\n"
            "\n"
            "你负责维护项目资源（Agent Sets、Environment、Logic、Schedule 模块）。\n"
            "\n"
            "【数据驱动资产速记】\n"
            "- `read_file_content(path, max_lines, chunk_offset, sample_mode)` 获取数据样本，直接复用返回的 /workspace 路径。\n"
            "- 使用 `write_script` 编写转换脚本，随后以 `run_script` 执行（stdout/stderr 已自动中部截断）。\n"
            "- 通过 `list_assets`、`get_asset_detail` 校验生成结果，避免重复创建。\n"
            "\n"
            "【Logic 模块编写】\n"
            "- **核心规则**: 所有函数都必须从 `simengine.decorators` 导入 `logic` 对象，并使用其方法（如 `@logic.behavior`）进行装饰。\n"
            "- **代码结构示例**: \n"
            "  ```python\n"
            "  from simengine.decorators import logic\n"
            "\n"
            "  @logic.behavior(name=\"Update Trust\", description=\"更新智能体的信任度\")\n"
            "  async def update_trust(agent, env, trust_delta: float = 0.1, source: str = \"unknown\"):\n"
            "      \"\"\"注意：必须显式声明所有参数，包括类型注解和默认值\"\"\"\n"
            "      agent.state['trust_level'] = agent.state.get('trust_level', 0.5) + trust_delta\n"
            "      return {\"updated_trust\": agent.state['trust_level'], \"source\": source}\n"
            "\n"
            "  @logic.rule(name=\"Apply Intervention\", description=\"对帖子应用干预标签\")\n"
            "  async def apply_intervention(env, hashtag: str, intervention_rate: float = 0.5):\n"
            "      \"\"\"注意：必须显式声明所有参数，包括类型注解和默认值\"\"\"\n"
            "      posts = [p for p in env.state['posts'].values() if hashtag in p.get('content', '')]\n"
            "      return {\"total_posts\": len(posts), \"intervention_rate\": intervention_rate}\n"
            "  ```\n"
            "- **签名约定**: \n"
            "  - `behavior`, `action`, `fov` 使用 `(agent, env, [context,] param1, param2, ...)`\n"
            "  - `rule` 使用 `(env, [context,] param1, param2, ...)`\n"
            "  - 可选参数 `context: ExecutionContext` 可插入任意位置（推荐放在固定参数后）\n"
            "- **参数声明要求**（重要）: \n"
            "  - ❌ **严禁使用 `**kwargs`**: 所有从 Schedule 传入的参数必须在函数签名中显式声明（参数名、类型注解、默认值）\n"
            "  - ✅ **正确示例**: `async def my_rule(env, hashtag: str, rate: float = 0.5)`\n"
            "  - ❌ **错误示例**: `async def my_rule(env, **kwargs)` 然后用 `kwargs.get('hashtag')` - 这会导致参数无法传递\n"
            "  - 原因：装饰器需要通过 `inspect.signature()` 解析参数结构生成 Schema，`**kwargs` 会被跳过\n"
            "- **状态访问声明**: 使用 `state_access={\"reads\": [...], \"writes\": [...]}` 明确函数会读写的字段，调度器会依据该声明执行状态同步校验。\n"
            "\n"
            "【对象速查】\n"
            "  agent.id / agent.type / agent.archetype 为只读元信息；agent.state 是受控字典，支持 `agent.state['field']` 与 `agent.state.field` 两种访问方式，仅可读取/修改 Agent Set schema 中声明的字段；`agent.properties` 已停用，禁止引用。\n"
            "  env.state 同样提供字典与属性式访问，仅可操作环境 schema 中声明的字段；仅调用环境类公开的 `get_*`/`set_*`/`update_*` 方法（如 `get_all_agents`、`get_agents_by_type`），禁止臆造额外属性。\n"
            "  ✅ SocialNetwork 环境提示：`env.state['posts']` 为环境维护的字典 (`{post_id: {...}}`)，请优先调用 `env.publish_post(...)`、`env.like_post(...)` 等内置 action 与之交互，禁止在 Logic 中把它当成列表或自行改造底层结构。\n"
            "\n"
            "【详细文档】\n"
            "  如需详细的 Logics 编写指南（包含完整示例、API 参考、最佳实践），请使用 `get_asset_detail` 工具读取：\n"
            "  `get_asset_detail(kind='docs', name='logics_script_guide')`\n"
            "  该文档包含 10 个章节，涵盖从基础到高级的所有内容。\n"
            "\n"
            "【环境能力使用原则】\n"
            "- 仔细阅读环境描述中的使用模式和工作流程\n"
            "- 注意每个能力（action/rule/fov）的使用说明和约束条件\n"
            "- 遵循环境描述中建议的执行顺序和调用时机\n"
            "- 优先使用环境提供的规则（env.rule）来管理状态转换\n"
            "- 对于RoundRobin环境：务必遵循'重置→配对→对话→重复配对→推进轮次'的流程\n"
            "\n"
            "【资源管理】\n"
            "- 读取/创建/更新：list_assets(kind='logics') 列表，get_asset_detail(kind='logics', name=...) 读取源码；\n"
            "  create_logic_module 创建新模块；diff_asset(module_name=..., diff='...') 更新。\n"
            "- 生成 diff 时，目标文件名必须是 {module_name}.py；推荐包含 ---/+++ 头，但也接受纯 hunks。\n"
        )

    @property
    def runtime_context(self) -> Dict[str, Any]:
        snapshot = self._runtime_snapshot
        agent_sets = snapshot.get("agent_sets", {})
        logics = snapshot.get("logics", {})
        environments = snapshot.get("environments", {})
        schedules = snapshot.get("schedules", {})
        context: Dict[str, Any] = {"agent_sets": dict(agent_sets)}
        if logics:
            context["logics"] = dict(logics)
        if environments:
            context["environments"] = dict(environments)
        if schedules:
            context["schedules"] = dict(schedules)
        return context

    # ------------------------------
    # 生命周期钩子
    # ------------------------------
    async def on_user_turn_begin(self, context: PluginHookContext):
        await self._refresh_snapshot()
        self._publish_runtime_context(context)
        if False:  # pragma: no cover
            yield

    async def on_tool_stream_start(self, context: PluginHookContext):
        """在 LLM 刚“宣布”将要调用某个工具时，立刻发送 started。

        为什么用 on_tool_stream_start（而不是 on_before_tool）：
        - 大多数耗时发生在 LLM 生成工具参数过程中；
        - 本钩子在拿到 tool name 的瞬间触发（参数仍在流式生成），
          可以尽早让前端展示“处理中”覆盖，避免用户误以为无响应；
        - on_before_tool 仅在工具请求已构建完成后才触发，
          距离执行完成的间隔很短，提示意义不足。
        """
        tool_name = context.tool.name
        if tool_name in self._PROCESS_TOOLS:
            target = self._resolve_target(tool_name, context.tool_arguments)
            if target:
                chunk = self._build_process_chunk(
                    context,
                    target=target,
                    operation=tool_name,
                    status="started",
                    resource_id=self._resolve_resource_id(tool_name, context.tool_arguments),
                )
                if chunk is not None:
                    yield chunk
        if False:  # pragma: no cover
            yield

    async def on_before_tool(self, context: PluginHookContext):
        """保留空实现：不在此处发送 started。

        说明：on_before_tool 触发时，LLM 已生成完整工具请求，和执行完成的间隔很短；
        我们已在 on_tool_stream_start 发送 started，以覆盖 LLM 生成参数期间的等待时间。
        """
        if False:  # pragma: no cover
            yield

    async def on_tool_result(self, context: PluginHookContext):
        tool_name = context.tool.name
        if tool_name == "create_and_run_experiment":
            event_key = (context.session_id, context.turn)
            payload = self._pending_ui_events.pop(event_key, None)
            if payload:
                yield context.stream(payload, channel="ui_event", is_stream=False)

        if tool_name not in self._PROCESS_TOOLS:
            if False:  # pragma: no cover
                yield
            return
        target = self._resolve_target(tool_name, context.tool_arguments)
        if not target:
            if False:  # pragma: no cover
                yield
            return

        override_payload = self._last_tool_payloads.pop(tool_name, None)
        result = context.tool_result
        if isinstance(override_payload, dict) and "result" in override_payload:
            result = override_payload["result"]
        success = result is not None and context.error is None
        # 根据不同工具补充 finished 细节（例如高亮变更点）
        details: Optional[Dict[str, Any]] = None
        if success:
            if isinstance(override_payload, dict) and isinstance(override_payload.get("details"), dict):
                details = override_payload["details"]
            if target == "logics" and details is None:
                try:
                    args = context.tool_arguments or {}
                    module_name: Optional[str] = None
                    diff_text: Optional[str] = None
                    if tool_name == "diff_asset":
                        module_name = args.get("module_name")
                        diff_text = args.get("diff")
                    elif tool_name == "update_asset" and (args.get("kind") == "logics"):
                        module_name = args.get("asset_id") or args.get("name")
                        patches = args.get("patches") or []
                        if isinstance(patches, list):
                            for p in patches:
                                if isinstance(p, dict) and p.get("op") in {"unified_diff", "patch"}:
                                    diff_text = p.get("diff") or p.get("value")
                                    break
                    if module_name and isinstance(diff_text, str):
                        details = self._build_logic_highlight_details(module_name, diff_text)
                except Exception:
                    # 高亮信息非关键路径，解析失败时静默忽略
                    details = None
            elif target == "schedules" and isinstance(result, dict) and details is None:
                highlight_payload = result.get("highlight")
                if isinstance(highlight_payload, dict):
                    details = highlight_payload

        chunk = self._build_process_chunk(
            context,
            target=target,
            operation=tool_name,
            status="finished" if success else "failed",
            resource_id=self._resolve_resource_id(tool_name, context.tool_arguments, result),
            error=None if success else self._resolve_tool_error(context),
            details=details,
        )
        if chunk is not None:
            yield chunk

        if False:  # pragma: no cover
            yield

    async def on_after_tool(self, context: PluginHookContext):
        tool_name = context.tool.name
        args = context.tool_arguments or {}
        if tool_name == "create_agent_set" or (
            tool_name in {"patch_asset", "update_asset", "delete_asset"}
            and args.get("kind") == "agent_sets"
        ):
            await self._refresh_snapshot()
            self._publish_runtime_context(context)
            if False:  # pragma: no cover
                yield
            return
        if tool_name in {"create_logic_module", "diff_asset"} or (
            tool_name == "update_asset" and args.get("kind") == "logics"
        ):
            await self._refresh_snapshot()
            self._publish_runtime_context(context)
        if tool_name == "create_environment" or (
            tool_name in {"patch_asset", "update_asset", "delete_asset"} and args.get("kind") == "environments"
        ):
            await self._refresh_snapshot()
            self._publish_runtime_context(context)
        if tool_name == "create_schedule" or (
            tool_name == "patch_asset" and args.get("kind") == "schedules"
        ):
            await self._refresh_snapshot()
            self._publish_runtime_context(context)
        if False:  # pragma: no cover
            yield

    # ------------------------------
    # 插件工具：Agent Set 创建
    # ------------------------------
    @plugin_tool(
        description="创建新的 Agent Set。",
        tags=("agents", "assets"),
        strict=True,
        hint="正在创建智能体组..."
    )
    async def create_agent_set(
        self,
        name: str,
        types: Annotated[
            List[Dict[str, Any]],
            {
                "type": "array",
                "minItems": 1,
                "description": (
                    "类型定义列表：每项必须包含 id、name、archetype、persona、state_schema。"
                    "persona 用于描述该类型长久不变的背景设定（性格、身份、角色定位等），应以自然语言撰写。"
                    "state_schema 必须是一个完整的 JSON Schema 对象，仅描述会在仿真过程中被系统逻辑读写的内在状态；"
                    "实验中需客观测量或评估的自变量/因变量不应直接写入 state，因为 LLM 行为可能会修改这些值，请改用访谈/问卷（interview）或 converter 做数据采集。"
                    "若该类型需要绑定特定模型，请在最外层使用可选字段 `model` 指定模型 ID，可通过 `get_available_models` 工具查询可用模型。"
                ),
                "items": {
                    "type": "object",
                    "properties": {
                        "id": {"type": "string", "description": "类型唯一标识（必填）"},
                        "name": {"type": "string", "description": "类型名称（必填）"},
                        "archetype": {
                            "type": "string",
                            "enum": ["llm", "rule"],
                            "description": "类型原型（基于llm的agent 或 基于纯函数规则的agent）",
                        },
                        "persona": {
                            "type": "string",
                            "description": "类型角色设定（llm agent 必填），用于记录长期稳定的背景/画像信息，不承载实验需测量的变量。",
                        },
                        "state_schema": {
                            "type": "object",
                            "description": (
                                "该类型的状态结构，需为 JSON Schema 对象；"
                                "例如 {\"type\":\"object\", \"properties\":{\"location\":{\"type\":\"string\"}}}"
                            ),
                            "properties": {
                                "type": {"type": "string", "enum": ["object"]},
                                "properties": {"type": "object"},
                                "required": {"type": "array", "items": {"type": "string"}},
                            },
                            "required": ["type", "properties"],
                        },
                        "model": {
                            "type": "string",
                            "description": (
                                "可选：绑定该类型默认使用的模型 ID。"
                                "请先调用 `get_available_models` 工具确认合法的模型标识，避免误将模型信息写入 state_schema。"
                            ),
                        },
                        "reasoning_stages": {
                            "type": "array",
                            "description": "可选的推理阶段配置，定义该类型 Agent 的默认认知流程",
                            "items": {
                                "type": "object",
                                "properties": {
                                    "name": {"type": "string", "description": "阶段名称（必填）"},
                                    "desc": {"type": "string", "description": "阶段描述"}
                                },
                                "required": ["name"],
                                "additionalProperties": True
                            }
                        },
                    },
                    "required": [
                        "id",
                        "name",
                        "archetype",
                        "persona",
                    ],
                },
            },
        ],
        agents: Annotated[
            Optional[List[Dict[str, Any]]],
            {
                "type": "array",
                "minItems": 1,
                "description": (
                    "【重要】智能体实例蓝图列表，这是一个与 `types` 同级的顶层参数，请勿将其嵌套进 `types`。"
                    "`type` 字段的值必须严格等于在此次调用中，`types` 数组内定义的某个元素的 `id` 值，严禁引用未在当前 `types` 列表中定义的 ID。"
                    "id 可选（不提供则由系统生成）；可为智能体设置个性化的 persona；可选设置 state 以覆盖 type 上的默认值。"
                    "若需要在实验过程中追踪问卷/访谈结果，请在 Schedule 中通过 interview/instruct 采集，不要在此直接写入客观测量指标。"
                    "如需为单个智能体指定自定义模型，请使用可选字段 `model` 并填写合法的模型 ID（可通过 `get_available_models` 查询）。"
                ),
                "items": {
                    "type": "object",
                    "properties": {
                        "id": {
                            "type": "string",
                            "description": "可选实例 ID（如果不提供，系统会生成）",
                        },
                        "type": {
                            "type": "string",
                            "description": "引用的类型 id（必*是 `types` 列表中某一个元素的 `id` 字段的值），不要引用未在当前set中 `types` 中定义的类型。",
                        },
                        "persona": {"type": "string", "description": "为智能体设定"},
                        "state": {
                            "type": "object",
                            "description": "可选状态对象，需符合对应类型的 state_schema",
                        },
                        "model": {
                            "type": "string",
                            "description": (
                                "可选：为该实例绑定专属模型 ID，优先级高于类型级 `model` 与系统默认值。"
                            ),
                        },
                    },
                    "required": ["type"],
                },
            },
        ] = None,
        description: str = "",
        tags: Optional[Iterable[str]] = None,
        if_exists: str = "error",
        upsert_by: str = "name",
        set_id: Optional[str] = None,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Any:
        summary = await self._service.create_set_with_components_async(
            name=name,
            description=description,
            tags=list(tags or []),
            types=types,
            agents=list(agents or []),
            set_id=set_id,
            if_exists=if_exists,
            upsert_by=upsert_by,
        )
        payload = {
            "kind": "agent_sets",
            "summary": summary,
        }
        self._last_tool_payloads["create_agent_set"] = {"result": payload}
        set_name = summary.get("name") or name
        set_identifier = summary.get("id") or set_id or "(未知ID)"
        renamed_from = summary.get("renamed_from")
        rename_hint = (
            f"（原始请求名称 '{renamed_from}' 已被占用，系统自动使用新名称 '{set_name}'）"
            if renamed_from and renamed_from != set_name
            else ""
        )
        if renamed_from:
            payload["summary"]["renamed_from"] = renamed_from
        return (
            f"Agent Set '{set_name}' 创建成功（ID：{set_identifier}）。"
            f"{rename_hint}"
            "接下来可为该集合规划 Logic 或 Schedule。"
        )

    # ------------------------------
    # 插件工具：模型配置查询
    # ------------------------------
    @plugin_tool(
        description="获取当前可用的模型配置列表（系统默认 + 用户自定义），用于在 Agent Set 或 Schedule 中引用。",
        tags=("models", "configuration", "assets"),
        strict=True,
        hint="正在获取可用模型列表..."
    )
    async def get_available_models(
        self,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Dict[str, Any]:
        models_payload: List[Dict[str, Any]] = []
        all_models = self._model_config_service.get_available_models()
        for model_id in sorted(all_models.keys()):
            config = self._model_config_service.resolve_model_config(model_id)
            if config is None:
                continue
            models_payload.append(
                {
                    "model_id": config.model_id,
                    "name": config.name,
                    "type": config.model_type,
                    "model": config.model,
                    "base_url": config.base_url,
                    "concurrency": config.concurrency,
                    "timeout": config.timeout,
                    "metadata": dict(config.metadata),
                    "provider_type": config.provider_type,
                    "api_version": config.api_version,
                    "deployment_name": config.deployment_name,
                    "has_api_key": bool(config.api_key),
                }
            )
        default_model_id = self._model_config_service.get_default_model_id()
        payload = {
            "kind": "models",
            "models": models_payload,
            "total": len(models_payload),
            "default_model_id": default_model_id,
        }
        self._last_tool_payloads["get_available_models"] = {"result": payload}
        return payload

    # ------------------------------
    # 插件工具：Logic 模块管理（保留创建，列表/读取通过 assets 通用工具）
    # ------------------------------
    @plugin_tool(
        description=(
            "创建新的 Logic 模块。在编写 `code` 参数前，强烈建议你先使用 `get_asset_detail(kind='docs', name='logics_script_guide')` 工具阅读 `assets/data/` 下的编写指南。"
            "核心要点：必须从 `simengine.decorators` 导入 `logic` 对象，并使用 `@logic.behavior` 等装饰器。"
            "代码中仅允许访问 agent 的 `id`/`type`/`archetype` 以及其 `state` 中根据 Agent Set schema 声明的字段（可通过 `agent.state['field']` 或 `agent.state.field` 读写）；"
            "环境侧仅允许访问 `env.state` 中声明的字段及环境类公开的 `get_*`/`set_*`/`update_*` 方法。"
            "`agent.properties` 与未声明的临时属性已被禁用，请勿引用。"
            "请先确认 Environment 已提供哪些 action/fov/rule，再决定是否需要额外的 behavior/rule：behavior 应围绕 Agent 内部流程（如整理测量结果、执行财务结算），rule 则用于环境层面的强制约束或批量处理。"
            "不要在 Logic 中重复实现环境原生能力（例如 SocialNetwork 已提供发帖/点赞 action），而应通过这些能力组合出新的流程。"
            "请牢记 Instruct/Interview operator 才是 LLM Agent 的主轴，Logic 主要承担补充性自动化，需明确写入/读取的状态字段。"
        ),
        tags=("logics", "assets"),
        strict=True,
        hint="正在创建Logic模块：{module_name}..."
    )
    async def create_logic_module(
        self,
        module_name: str,
        code: str,
        dependencies: Annotated[
            Dict[str, Any],
            {
                "type": "object",
                "properties": {
                    "agent_set": {
                        "type": "string",
                        "description": "Logic 模块依赖的 Agent Set 名称或 ID。",
                    },
                    "environment": {
                        "type": "string",
                        "description": "Logic 模块依赖的 Environment 名称或 ID。",
                    },
                },
                "required": ["agent_set", "environment"],
                "additionalProperties": False,
            },
        ],
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Any:
        try:
            normalized_dependencies = await self._normalize_logic_dependencies(dependencies or {})
        except (FileNotFoundError, ValueError) as exc:
            return {
                "kind": "logics",
                "error": "DependencyError",
                "message": str(exc),
            }
        try:
            module = await self._logics_service.create_module_async(
                module_name,
                code,
                dependencies=normalized_dependencies,
            )
            module_view = dict(module)
            module_view["dependencies"] = normalized_dependencies
            payload = {
                "kind": "logics",
                "module": module_view,
            }
            self._last_tool_payloads["create_logic_module"] = {"result": payload}
            agent_set_name = normalized_dependencies["agent_set"]["name"]
            environment_name = normalized_dependencies["environment"]["name"]
            renamed_from = module.get("renamed_from")
            rename_hint = (
                f"（原始请求名称 '{renamed_from}' 已被占用，模块已命名为 '{module_view.get('module_name', module_name)}'）"
                if renamed_from and renamed_from != module_view.get("module_name")
                else ""
            )
            if renamed_from:
                payload["module"]["renamed_from"] = renamed_from
            return (
                f"Logic 模块 '{module_view.get('module_name', module_name)}' 创建成功。"
                f"{rename_hint}"
                f"已绑定 Agent Set：{agent_set_name}，Environment：{environment_name}。"
                "可以继续在 Schedule 中引用此模块。"
            )
        except FileExistsError:
            return {
                "kind": "logics",
                "error": "ModuleExists",
                "message": f"Logic module '{module_name}' 已存在，换一个名称试试。",
            }
        except ValueError as exc:
            return {
                "kind": "logics",
                "error": "InvalidModule",
                "message": str(exc),
            }
        except Exception as exc:  # pragma: no cover
            return {
                "kind": "logics",
                "error": "UnknownError",
                "message": f"创建 Logic 模块失败：{exc}",
            }

    # 逻辑模块的“更新”改为复用 diff_asset(module_name=..., diff=...)

    # ------------------------------
    # 插件工具：通用资产操作
    # ------------------------------
    @plugin_tool(
        description="列出指定 kind 的资产摘要，支持分页。",
        tags=("assets",),
        hint="正在获取{kind}资产列表..."
    )
    async def list_assets(
        self,
        kind: Optional[str] = None,
        page: int = 0,
        page_size: int = DEFAULT_LIST_PAGE_SIZE,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> str:
        normalized_kind = (kind or "").strip()
        if normalized_kind:
            section = await self._collect_section_for_kind(
                normalized_kind,
                page=page,
                page_size=page_size,
            )
            return self._assets_renderer.render_sections(
                [section],
                include_overview_heading=False,
            )

        sections = await self._collect_all_asset_sections(
            agent_set_page_size=max(page_size, 1),
        )
        return self._assets_renderer.render_sections(
            sections,
            include_overview_heading=True,
        )

    async def _collect_section_for_kind(
        self,
        kind: str,
        *,
        page: int,
        page_size: int,
    ) -> AssetSectionView:
        normalized = kind.strip().lower()
        builders = {
            "agent_sets": lambda: self._build_agent_sets_section(
                fetch_all=False,
                page=page,
                page_size=page_size,
            ),
            "logics": self._build_logics_section,
            "environments": self._build_environments_section,
            "schedules": self._build_schedules_section,
        }
        builder = builders.get(normalized)
        if builder is None:
            return await self._build_generic_section(
                normalized or kind,
                page=page,
                page_size=page_size,
            )
        try:
            result = builder()
            return await result if inspect.isawaitable(result) else result
        except Exception as exc:  # pragma: no cover - 防御性异常转换
            return self._build_error_section(normalized or kind, exc)

    async def _collect_all_asset_sections(
        self,
        *,
        agent_set_page_size: int,
    ) -> List[AssetSectionView]:
        collectors = [
            ("agent_sets", self._build_agent_sets_section(fetch_all=True, page=0, page_size=agent_set_page_size)),
            ("logics", self._build_logics_section()),
            ("environments", self._build_environments_section()),
            ("schedules", self._build_schedules_section()),
        ]
        coroutines = [coro for _, coro in collectors]
        results = await asyncio.gather(*coroutines, return_exceptions=True)
        sections: List[AssetSectionView] = []
        for (kind_key, _), result in zip(collectors, results):
            if isinstance(result, Exception):
                sections.append(self._build_error_section(kind_key, result))
            else:
                sections.append(result)
        return sections

    async def _build_agent_sets_section(
        self,
        *,
        fetch_all: bool,
        page: int,
        page_size: int,
    ) -> AssetSectionView:
        safe_page_size = max(page_size, 1)
        if fetch_all:
            summaries, total = await self._collect_all_agent_sets(chunk_size=safe_page_size)
            pagination: Optional[AssetPaginationView] = None
        else:
            summaries, total = await self._service.list_set_summaries_async(
                page=page,
                page_size=safe_page_size,
            )
            pagination = AssetPaginationView(
                page=page,
                page_size=safe_page_size,
                total=total,
                has_more=(page + 1) * safe_page_size < total,
            )
        items = tuple(self._map_agent_set_summary(summary) for summary in summaries)
        return AssetSectionView(
            kind="agent_sets",
            title=self._section_title("agent_sets"),
            items=items,
            pagination=pagination,
        )

    async def _collect_all_agent_sets(
        self,
        *,
        chunk_size: int,
    ) -> Tuple[List[Dict[str, Any]], int]:
        safe_chunk = max(chunk_size, 1)
        page_index = 0
        collected: List[Dict[str, Any]] = []
        total = 0
        while True:
            summaries, total = await self._service.list_set_summaries_async(
                page=page_index,
                page_size=safe_chunk,
            )
            collected.extend(summaries)
            if safe_chunk <= 0 or (page_index + 1) * safe_chunk >= total:
                break
            page_index += 1
        return collected, total

    async def _build_logics_section(self) -> AssetSectionView:
        modules = await self._logics_service.list_modules_async()
        items = tuple(self._map_logic_summary(module) for module in modules)
        return AssetSectionView(
            kind="logics",
            title=self._section_title("logics"),
            items=items,
        )

    async def _build_environments_section(self) -> AssetSectionView:
        items = await self._environment_assets_service.list_envs_async()
        mapped = tuple(self._map_environment_summary(item) for item in items)
        return AssetSectionView(
            kind="environments",
            title=self._section_title("environments"),
            items=mapped,
        )

    async def _build_schedules_section(self) -> AssetSectionView:
        items = await self._schedules_service.list_async()
        mapped = tuple(self._map_schedule_summary(item) for item in items)
        return AssetSectionView(
            kind="schedules",
            title=self._section_title("schedules"),
            items=mapped,
        )

    async def _build_generic_section(
        self,
        kind: str,
        *,
        page: int,
        page_size: int,
    ) -> AssetSectionView:
        safe_page_size = max(page_size, 1)
        payload = await asyncio.to_thread(
            self._list_generic_assets,
            kind,
            page,
            safe_page_size,
        )
        items_payload = payload.get("items", []) if isinstance(payload, dict) else []
        page_index_raw = payload.get("page", page) if isinstance(payload, dict) else page
        total_value = payload.get("total") if isinstance(payload, dict) else None
        has_more_value = payload.get("has_more") if isinstance(payload, dict) else None

        try:
            page_value = int(page_index_raw)
        except (TypeError, ValueError):
            page_value = page

        items = tuple(
            self._map_generic_summary(item)
            for item in items_payload
            if isinstance(item, dict)
        )
        pagination = AssetPaginationView(
            page=page_value,
            page_size=safe_page_size,
            total=total_value if isinstance(total_value, int) else None,
            has_more=bool(has_more_value) if has_more_value is not None else None,
        )
        return AssetSectionView(
            kind=kind,
            title=self._section_title(kind),
            items=items,
            pagination=pagination,
        )

    def _map_agent_set_summary(self, summary: Dict[str, Any]) -> AssetItemView:
        extra: Dict[str, str] = {}
        num_types = summary.get("num_types")
        if isinstance(num_types, int):
            extra["类型数"] = str(num_types)
        num_agents = summary.get("num_agents")
        if isinstance(num_agents, int):
            extra["智能体数"] = str(num_agents)
        tags = summary.get("tags")
        if isinstance(tags, list) and tags:
            extra["标签"] = ", ".join(str(tag) for tag in tags if tag)
        return AssetItemView(
            name=self._normalize_text(summary.get("name")) or "",
            identifier=self._normalize_text(summary.get("id")) or self._normalize_text(summary.get("name")) or "",
            description=self._normalize_text(summary.get("description")),
            updated_at=self._normalize_text(summary.get("updated_at")),
            extra=extra,
        )

    def _map_logic_summary(self, module: Dict[str, Any]) -> AssetItemView:
        extra: Dict[str, str] = {}
        functions_count = module.get("functions_count")
        if isinstance(functions_count, int):
            extra["函数数量"] = str(functions_count)
        logic_kinds = module.get("logic_kinds")
        if isinstance(logic_kinds, list) and logic_kinds:
            extra["包含类型"] = "、".join(sorted(str(kind) for kind in logic_kinds if kind))
        has_divergence = module.get("has_divergence")
        if isinstance(has_divergence, bool) and has_divergence:
            extra["状态"] = "存在未提交的源码改动"
        return AssetItemView(
            name=self._normalize_text(module.get("display_name")) or self._normalize_text(module.get("module_name")) or "",
            identifier=self._normalize_text(module.get("module_name")) or "",
            description=self._normalize_text(module.get("description")),
            updated_at=self._normalize_text(module.get("updated_at")),
            extra=extra,
        )

    def _map_environment_summary(self, summary: Dict[str, Any]) -> AssetItemView:
        extra: Dict[str, str] = {}
        env_type = self._normalize_text(summary.get("type"))
        if env_type:
            extra["类型"] = env_type
        version = self._normalize_text(summary.get("version"))
        if version:
            extra["版本"] = version
        author = self._normalize_text(summary.get("author"))
        if author:
            extra["作者"] = author
        tags = summary.get("tags")
        if isinstance(tags, list) and tags:
            extra["标签"] = ", ".join(str(tag) for tag in tags if tag)
        return AssetItemView(
            name=self._normalize_text(summary.get("name")) or "",
            identifier=self._normalize_text(summary.get("id")) or self._normalize_text(summary.get("name")) or "",
            description=self._normalize_text(summary.get("description")),
            updated_at=self._normalize_text(summary.get("updated_at")),
            extra=extra,
        )

    def _map_schedule_summary(self, summary: Dict[str, Any]) -> AssetItemView:
        extra: Dict[str, str] = {}
        path = self._normalize_text(summary.get("path"))
        if path:
            extra["文件路径"] = path
        return AssetItemView(
            name=self._normalize_text(summary.get("name")) or "",
            identifier=self._normalize_text(summary.get("id")) or self._normalize_text(summary.get("name")) or "",
            description=None,
            updated_at=self._normalize_text(summary.get("updated_at")),
            extra=extra,
        )

    def _map_generic_summary(self, summary: Dict[str, Any]) -> AssetItemView:
        extra: Dict[str, str] = {}
        path = self._normalize_text(summary.get("path"))
        if path:
            extra["文件路径"] = path
        return AssetItemView(
            name=self._normalize_text(summary.get("name")) or "",
            identifier=self._normalize_text(summary.get("id")) or self._normalize_text(summary.get("name")) or "",
            description=None,
            updated_at=None,
            extra=extra,
        )

    def _build_error_section(self, kind: str, exc: BaseException) -> AssetSectionView:
        message = self._normalize_text(str(exc)) or exc.__class__.__name__
        return AssetSectionView(
            kind=kind,
            title=self._section_title(kind),
            items=tuple(),
            error=message,
        )

    def _section_title(self, kind: str) -> str:
        normalized = kind.strip()
        if not normalized:
            return "资产"
        return ASSET_SECTION_TITLES.get(normalized, f"其他资产 ({normalized})")

    @staticmethod
    def _normalize_text(value: Any) -> Optional[str]:
        if value is None:
            return None
        text = str(value).strip()
        return text or None

    @plugin_tool(
        description="读取资产详情。这是执行任何 `patch_asset` / `diff_asset` 操作之前必须调用的前置工具，用于获取要修改资产的最新内容和结构。支持分页。",
        tags=("assets",),
        hint="正在读取{kind}资产详情..."
    )
    async def get_asset_detail(
        self,
        kind: str,
        asset_id: Optional[str] = None,
        name: Optional[str] = None,
        types_page: int = 0,
        types_page_size: int = DEFAULT_TYPES_PAGE_SIZE,
        agents_page: int = 0,
        agents_page_size: int = DEFAULT_AGENTS_PAGE_SIZE,
        page: int = 0,
        page_size: int = 200,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Dict[str, Any]:
        if kind == "agent_sets":
            set_id, _ = await self._resolve_asset_reference(
                "agent_sets", asset_id=asset_id, name=name
            )
            detail = await self._service.get_set_detail_async(
                set_id=set_id,
                types_page=types_page,
                types_page_size=types_page_size,
                agents_page=agents_page,
                agents_page_size=agents_page_size,
            )
            return {
                "kind": kind,
                "detail": {
                    "type": "structured",
                    "data": detail,
                },
            }
        if kind == "logics":
            try:
                module_name, _ = await self._resolve_asset_reference(
                    "logics", asset_id=asset_id, name=name
                )
            except (FileNotFoundError, ValueError):
                return {
                    "kind": kind,
                    "error": "MissingModuleName",
                    "message": "必须提供 module_name（asset_id 或 name）。",
                }
            try:
                module = await self._logics_service.get_module_async(module_name)
                return {
                    "kind": kind,
                    "detail": {
                        "type": "structured",
                        "data": module,
                    },
                }
            except FileNotFoundError:
                return {
                    "kind": kind,
                    "error": "ModuleNotFound",
                    "message": f"Logic module '{module_name}' 不存在。",
                }

        if kind == "environments":
            try:
                env_id, env_name = await self._resolve_asset_reference(
                    "environments", asset_id=asset_id, name=name
                )
            except (FileNotFoundError, ValueError):
                return {
                    "kind": kind,
                    "error": "MissingName",
                    "message": "必须提供环境名称（asset_id 或 name）。",
                }
            try:
                env = await self._environment_assets_service.get_env_async(env_name)
                return {
                    "kind": kind,
                    "detail": {
                        "type": "structured",
                        "data": env,
                    },
                }
            except FileNotFoundError:
                return {
                    "kind": kind,
                    "error": "EnvNotFound",
                    "message": f"Environment '{env_name}' 不存在。",
                }

        if kind == "schedules":
            schedule_name = name or asset_id
            if not schedule_name:
                return {
                    "kind": kind,
                    "error": "MissingName",
                    "message": "必须提供调度名称（asset_id 或 name）。",
                }
            try:
                schedule = await self._schedules_service.get_async(schedule_name)
                return {
                    "kind": kind,
                    "detail": {
                        "type": "structured",
                        "data": schedule,
                    },
                }
            except FileNotFoundError:
                return {
                    "kind": kind,
                    "error": "ScheduleNotFound",
                    "message": f"Schedule '{schedule_name}' 不存在。",
                }

        response = await asyncio.to_thread(
            self._read_generic_asset,
            kind,
            asset_id,
            name,
            page,
            page_size,
        )
        return {
            "kind": kind,
                "detail": response,
        }

    @plugin_tool(
        description=(
            "以 JSON Patch 更新资产。支持 agent_sets、environments、schedules 以及其它结构化资产。"
            "调用前请务必使用 `get_asset_detail` 获取当前内容，并据此构造 RFC6902 Patch 列表。"
        ),
        tags=("assets",),
        strict=True,
        hint="正在更新{kind}资产..."
    )
    async def patch_asset(
        self,
        kind: str,
        asset_id: Optional[str] = None,
        patches: List[Dict[str, Any]] = [],
        *,
        name: Optional[str] = None,
        return_detail: bool = False,
        types_page: int = 0,
        types_page_size: int = DEFAULT_TYPES_PAGE_SIZE,
        agents_page: int = 0,
        agents_page_size: int = DEFAULT_AGENTS_PAGE_SIZE,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Any:
        if kind == "logics":
            return {"kind": kind, "error": "InvalidTool", "message": "Logic 模块请使用 diff_asset 工具更新。"}
        if kind == "environments":
            env_name = name or asset_id
            if not env_name:
                return {"kind": kind, "error": "MissingName", "message": "必须提供环境名称（asset_id 或 name）。"}
            return await self._patch_environment_asset(env_name, patches or [])
        if kind == "schedules":
            schedule_name = name or asset_id
            if not schedule_name:
                return {"kind": kind, "error": "MissingName", "message": "必须提供调度名称（asset_id 或 name）。"}
            return await self._patch_schedule_asset(schedule_name, patches or [])
        if kind == "agent_sets":
            return await self._patch_agent_set(
                asset_id,
                name,
                patches or [],
                return_detail=return_detail,
                types_page=types_page,
                types_page_size=types_page_size,
                agents_page=agents_page,
                agents_page_size=agents_page_size,
            )
        return {"kind": kind, "status": "not_implemented", "message": "当前仅支持 agent_sets、environments、schedules 的补丁更新。"}

    @plugin_tool(
        description="通过 unified diff 更新 Logic 模块源码。调用前请先获取模块最新代码并生成标准 diff。",
        tags=("assets", "logics"),
        strict=True,
        hint="正在更新Logic模块：{module_name}..."
    )
    async def diff_asset(
        self,
        module_name: str,
        diff: str,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Any:
        normalized_name = (module_name or "").strip()
        if not normalized_name:
            return {"kind": "logics", "error": "MissingModuleName", "message": "必须提供 module_name。"}
        if not isinstance(diff, str) or not diff.strip():
            return {"kind": "logics", "error": "InvalidDiff", "message": "未提供有效的 unified diff。"}
        return await self._apply_logic_diff(normalized_name, diff)

    @plugin_tool(
        description="【兼容入口】更新资产。推荐使用 `patch_asset`（结构化资产）或 `diff_asset`（Logic 模块）。",
        tags=("assets",),
        hint="正在更新{kind}资产..."
    )
    async def update_asset(
        self,
        kind: str,
        asset_id: Optional[str] = None,
        patches: List[Dict[str, Any]] = [],
        *,
        name: Optional[str] = None,
        return_detail: bool = False,
        types_page: int = 0,
        types_page_size: int = DEFAULT_TYPES_PAGE_SIZE,
        agents_page: int = 0,
        agents_page_size: int = DEFAULT_AGENTS_PAGE_SIZE,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Any:
        if kind == "logics":
            module_name = asset_id or name
            if not module_name:
                return {"kind": kind, "error": "MissingModuleName", "message": "必须提供 module_name（asset_id 或 name）。"}
            diff_text: Optional[str] = None
            for patch in patches or []:
                if isinstance(patch, dict) and patch.get("op") in {"unified_diff", "patch"}:
                    diff_text = patch.get("diff") or patch.get("value")
                    break
            if not isinstance(diff_text, str) or not diff_text.strip():
                return {"kind": kind, "error": "MissingPatch", "message": "必须提供包含 unified diff 的补丁。"}
            outcome = await self._apply_logic_diff(module_name.strip(), diff_text)
            if isinstance(outcome, str) and "diff_asset" in self._last_tool_payloads:
                self._last_tool_payloads["update_asset"] = self._last_tool_payloads["diff_asset"]
            return outcome

        if kind == "environments":
            env_name = name or asset_id
            if not env_name:
                return {"kind": kind, "error": "MissingName", "message": "必须提供环境名称（asset_id 或 name）。"}
            outcome = await self._patch_environment_asset(env_name, patches or [])
            if isinstance(outcome, str) and "patch_asset" in self._last_tool_payloads:
                self._last_tool_payloads["update_asset"] = self._last_tool_payloads["patch_asset"]
            return outcome

        if kind == "schedules":
            schedule_name = name or asset_id
            if not schedule_name:
                return {"kind": kind, "error": "MissingName", "message": "必须提供调度名称（asset_id 或 name）。"}
            outcome = await self._patch_schedule_asset(schedule_name, patches or [])
            if isinstance(outcome, str) and "patch_asset" in self._last_tool_payloads:
                self._last_tool_payloads["update_asset"] = self._last_tool_payloads["patch_asset"]
            return outcome

        if kind != "agent_sets":
            return {"kind": kind, "status": "not_implemented", "message": "当前仅支持 agent_sets、logics、environments、schedules 的更新。"}

        outcome = await self._patch_agent_set(
            asset_id,
            name,
            patches or [],
            return_detail=return_detail,
            types_page=types_page,
            types_page_size=types_page_size,
            agents_page=agents_page,
            agents_page_size=agents_page_size,
        )
        if isinstance(outcome, str) and "patch_asset" in self._last_tool_payloads:
            self._last_tool_payloads["update_asset"] = self._last_tool_payloads["patch_asset"]
        return outcome

    @plugin_tool(
        description="删除资产（支持 agent_sets 及通用文件）。",
        tags=("assets",),
        hint="正在删除{kind}资产..."
    )
    async def delete_asset(
        self,
        kind: str,
        asset_id: Optional[str] = None,
        name: Optional[str] = None,
        *,
        module_name: Optional[str] = None,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Any:
        if kind == "agent_sets":
            set_id, set_name = await self._resolve_asset_reference(
                "agent_sets", asset_id=asset_id, name=name
            )
            warnings = await self._collect_reverse_dependency_warnings(
                kind="agent_sets", asset_id=set_id, name=set_name
            )
            await self._service.delete_set_async(set_id)
            await self._refresh_snapshot()
            payload = {
                "kind": kind,
                "deleted": True,
                "set_id": set_id,
                "warnings": warnings,
            }
            self._last_tool_payloads["delete_asset"] = {"result": payload}
            display_name = set_name or set_id
            warning_part = (
                f"注意：仍有 {len(warnings)} 个资产引用此资源：{'; '.join(warnings)}。"
                if warnings
                else ""
            )
            suffix = "。" if not warnings else "。"
            return f"Agent Set '{display_name}' 已删除{suffix}{warning_part}"

        # 兼容别名：对于 logics，允许通过 module_name 指定名称
        if kind == "logics":
            identifier = asset_id or name or module_name
            if not identifier:
                return {"kind": kind, "error": "MissingModuleName", "message": "必须提供 module_name（asset_id 或 name）。"}
            logic_id, logic_name = await self._resolve_asset_reference(
                "logics", asset_id=identifier, name=identifier
            )
            warnings = await self._collect_reverse_dependency_warnings(
                kind="logics", asset_id=logic_id, name=logic_name
            )
            await self._logics_service.delete_module_async(logic_id)
            await self._refresh_snapshot()
            payload = {
                "kind": kind,
                "deleted": True,
                "module_name": logic_id,
                "warnings": warnings,
            }
            self._last_tool_payloads["delete_asset"] = {"result": payload}
            warning_part = (
                f"注意：仍有 {len(warnings)} 个 Schedule 引用了该 Logic：{'; '.join(warnings)}。"
                if warnings
                else ""
            )
            return f"Logic 模块 '{logic_name or logic_id}' 已删除。{warning_part}" if warning_part else f"Logic 模块 '{logic_name or logic_id}' 已删除。"

        if kind == "environments":
            identifier = asset_id or name
            if not identifier:
                return {"kind": kind, "error": "MissingName", "message": "必须提供环境名称（asset_id 或 name）。"}
            try:
                env_id, env_name = await self._resolve_asset_reference(
                    "environments", asset_id=identifier, name=identifier
                )
            except (FileNotFoundError, ValueError):
                return {"kind": kind, "error": "EnvNotFound", "message": f"Environment '{identifier}' 不存在。"}

            warnings = await self._collect_reverse_dependency_warnings(
                kind="environments", asset_id=env_id, name=env_name
            )

            try:
                await self._environment_assets_service.delete_env_async(env_id)
            except FileNotFoundError:
                return {"kind": kind, "error": "EnvNotFound", "message": f"Environment '{identifier}' 不存在。"}

            await self._refresh_snapshot()
            payload = {
                "kind": kind,
                "deleted": True,
                "name": env_name,
                "id": env_id,
                "warnings": warnings,
            }
            self._last_tool_payloads["delete_asset"] = {"result": payload}
            warning_part = (
                f"注意：仍有 {len(warnings)} 个资产引用此环境：{'; '.join(warnings)}。"
                if warnings
                else ""
            )
            base_message = f"Environment '{env_name}' 已删除。"
            return base_message + (warning_part if warning_part else "")

        alias_name = name or module_name or asset_id
        display_name = alias_name or "未命名"
        await asyncio.to_thread(self._delete_generic_asset, kind, asset_id, alias_name)
        payload = {"kind": kind, "deleted": True, "name": display_name}
        self._last_tool_payloads["delete_asset"] = {"result": payload}
        return f"{kind} 资产 '{display_name}' 已删除。"

    # ------------------------------
    # 插件工具：实验准备
    # ------------------------------
    @plugin_tool(
        description=(
            "根据指定的 schedule 及步数准备实验包，并触发速览确认界面。"
            "Schedule 的 dependencies 将决定使用的 Agent Set 与 Environment。"
            "注意：该工具不会自动运行实验，用户需在前端确认后手动启动。"
        ),
        tags=("experiments",),
        strict=True,
        hint="正在准备实验：{experiment_name}..."
    )
    async def create_and_run_experiment(
        self,
        experiment_name: str,
        schedule_name: str,
        steps: Annotated[
            int,
            {
                "type": "integer",
                "minimum": 1,
                "description": "要运行的仿真步数（至少为 1）。",
            },
        ],
        ctx: Optional[PluginToolCallContext] = None,
    ) -> str:
        if ctx is None:
            raise RuntimeError("create_and_run_experiment 需要上下文参数 ctx。")

        schedule_data = await self._schedules_service.get_async(schedule_name)
        dependencies = schedule_data.get("dependencies") or {}
        agent_set_name = str(dependencies.get("agent_set") or "").strip()
        environment_name = str(dependencies.get("environment") or "").strip()
        if not agent_set_name or not environment_name:
            raise ValueError("Schedule 缺少 dependencies.agent_set 或 dependencies.environment，无法创建实验。")

        specification = ExperimentSpecification(
            experiment_name=experiment_name,
            schedule_name=schedule_name,
            steps=steps,
        )

        try:
            result = await self._space_manager.prepare_experiment(
                self._project_id,
                specification=specification,
            )
        except FileNotFoundError as exc:
            raise SpaceManagerError(str(exc)) from exc

        payload = {
            "type": "ui_event",
            "name": "show_experiment_confirmation",
            "payload": {
                "projectId": self._project_id,
                "experimentId": result.experiment_id,
                "experimentName": result.experiment_name,
                "rootPath": result.root_path,
                "steps": result.steps or steps,
                "fileManifest": result.file_manifest,
                "scheduleName": schedule_name,
                "agentSetName": agent_set_name,
                "environmentName": environment_name,
            },
        }
        self._pending_ui_events[(ctx.session_id, ctx.turn)] = payload

        return (
            "好的，我已经为您准备好了实验的最终配置，请在弹出的确认页面中检查并点击“运行”。"
        )

    # ------------------------------
    # 辅助：统一化 diff，补全/改写文件头
    # ------------------------------
    def _normalize_unified_diff(self, module_name: str, diff_text: str) -> str:
        file_name = f"{module_name}.py"
        text = (diff_text or "").rstrip("\n")
        if not text:
            return text
        lines = text.splitlines()
        has_old = any(line.startswith("--- ") for line in lines)
        has_new = any(line.startswith("+++ ") for line in lines)
        if not (has_old and has_new):
            return f"--- {file_name}\n+++ {file_name}\n{text}\n"
        out: list[str] = []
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

    def _extract_jmes_expression(self, value: str) -> Optional[str]:
        """从字符串中提取 JMESPath 表达式，要求前缀为 j:。"""
        if not isinstance(value, str):
            return None

        import re

        # Use DOTALL flag to allow . to match newlines, supporting multi-line expressions
        match = re.match(r"^[jJ]\s*:\s*(.+)$", value, re.DOTALL)
        if not match:
            return None

        expression = match.group(1).strip()
        return expression or None

    def _collect_jmespath_issues(self, payload: Any) -> List[Dict[str, str]]:
        """遍历 payload，收集所有 JMESPath 表达式的语法问题。"""
        import jmespath

        issues: List[Dict[str, str]] = []

        def _escape_token(token: str) -> str:
            return token.replace("~", "~0").replace("/", "~1")

        def _next_pointer(current: str, token: str) -> str:
            escaped = _escape_token(token)
            return f"{current}/{escaped}" if current else f"/{escaped}"

        def _walk(value: Any, pointer: str) -> None:
            if isinstance(value, dict):
                for key, nested in value.items():
                    _walk(nested, _next_pointer(pointer, str(key)))
            elif isinstance(value, list):
                for index, item in enumerate(value):
                    _walk(item, _next_pointer(pointer, str(index)))
            elif isinstance(value, str) and value.strip().startswith(("j:", "J:")):
                expression = self._extract_jmes_expression(value)
                location = pointer or "/"
                if not expression:
                    issues.append(
                        {
                            "path": location,
                            "expression": "",
                            "message": "JMESPath 表达式缺少内容",
                        }
                    )
                    return
                try:
                    jmespath.compile(expression)
                except Exception as exc:
                    issues.append(
                        {
                            "path": location,
                            "expression": expression,
                            "message": str(exc),
                        }
                    )

        _walk(payload, "")
        return issues

    @plugin_tool(
        description=(
            "创建新的 Environment 资产。在调用此工具前，你**必须**首先调用 `get_available_env_schemas()` 工具，以获取目标 `type` 所需的 `config` 对象的精确结构（`config_schema`）。然后，根据该 schema 构建你的 `config` 参数。"
            "；state_schema 可选，缺省时系统会自动补全为空对象，并且仅允许常规字段（禁止 $defs/$ref/oneOf 等）。"
        ),
        tags=("assets", "environments"),
        strict=True,
        hint="正在创建环境：{name}..."
    )
    async def create_environment(
        self,
        name: str,
        type: str,
        config: Dict[str, Any],
        state_schema: Optional[Dict[str, Any]] = None,
        description: str = "",
        author: str = "",
        version: str = "1.0",
        tags: Optional[Iterable[str]] = None,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Any:
        try:
            final_state_schema = (
                state_schema
                if state_schema is not None
                else {"type": "object", "properties": {}}
            )
            summary = await self._environment_assets_service.create_env_async(
                {
                    "name": name,
                    "type": type,
                    "config": config,
                    "state_schema": final_state_schema,
                    "description": description,
                    "author": author,
                    "version": version,
                    "tags": list(tags or []),
                },
            )
            payload = {"kind": "environments", "summary": summary}
            self._last_tool_payloads["create_environment"] = {"result": payload}
            env_name = summary.get("name", name)
            env_id = summary.get("id") or f"env_{self._slugify(name)}"
            renamed_from = summary.get("renamed_from")
            rename_hint = (
                f"（原始请求名称 '{renamed_from}' 已被占用，系统自动使用新名称 '{env_name}'）"
                if renamed_from and renamed_from != env_name
                else ""
            )
            if renamed_from:
                payload["summary"]["renamed_from"] = renamed_from
            return (
                f"Environment '{env_name}' 创建成功（ID：{env_id}）。"
                f"{rename_hint}"
                "可以继续为相关 Logic/Schedule 指定该环境。"
            )
        except ValueError as exc:
            # 检查是否是“未知的环境类型”错误
            if "未知的环境类型" in str(exc):
                try:
                    # 动态获取可用的环境类型
                    schemas = await asyncio.to_thread(self._environments_service.list_all_schemas)
                    available_types = list(schemas.keys())
                    # 构建更友好的错误信息
                    error_message = (
                        f"{str(exc)}。请从以下可用类型中选择：{', '.join(available_types)}。"
                        "建议你先使用 `get_available_env_schemas()` 工具来获取每种类型的详细配置。"
                    )
                    return {"kind": "environments", "error": "ValidationError", "message": error_message}
                except Exception:  # pragma: no cover
                    # 如果获取 schema 失败，则返回原始错误
                    return {"kind": "environments", "error": "ValidationError", "message": str(exc)}
            return {"kind": "environments", "error": "ValidationError", "message": str(exc)}
        except Exception as exc:  # pragma: no cover
            return {"kind": "environments", "error": "UnknownError", "message": f"创建 Environment 失败：{exc}"}

    @plugin_tool(
        description=(
            "获取全部可用环境类型及其 Schema（只读）。返回一个字典：type -> {display_name, description, config_schema, state_schema}。"
        ),
        tags=("environments", "schemas"),
        strict=True,
        hint="正在获取环境类型Schema..."
    )
    async def get_available_env_schemas(self) -> Dict[str, Any]:
        try:
            data = await asyncio.to_thread(self._environments_service.list_all_schemas)
            return {"kinds": "environments", "schemas": data}
        except Exception as exc:  # pragma: no cover
            return {"error": "UnknownError", "message": f"获取环境类型失败：{exc}"}

    @plugin_tool(
        description=(
            "（第一步，必读）获取构建或修改 Schedule 需要的全部组件目录。必须在生成任何 schedule_data 前调用，"
            "以了解可用的 selectors（含内置与 @logic.selector 定义的自定义选择器）、operators、converters 以及环境能力清单。行为/规则的 `id` 将以 `<logic_module>.<func_name>` 或 `env.<func_name>` 形式返回，"
            "同时指明 JMESPath 的可用上下文与 `j:` 前缀使用规则。"
        ),
        tags=("schedules", "schemas"),
        strict=True,
        hint="正在获取调度上下文..."
    )
    async def get_schedule_context(self) -> Dict[str, Any]:
        try:
            context = await self._schedule_context_service.get_schedule_context_async()
            return {"kind": "schedules", "context": context}
        except Exception as exc:  # pragma: no cover
            return {
                "kind": "schedules",
                "error": "UnknownError",
                "message": f"获取 Schedule 上下文失败：{exc}",
            }

    @plugin_tool(
        description="""创建新的 Schedule 资产。在创建前，请先使用 `list_assets(kind='schedules')` 检查是否存在可以更新的既有 Schedule。创建时，必须先调用 get_schedule_context 获取最新目录后再构造 schedule_data。schedule_data 顶层需声明 dependencies.agent_set / dependencies.environment，并在 dependencies.logics 中列出所有使用到的 Logic 模块；规则/行为的 name 字段必须使用 `<logic_module>.<func_name>` 或 `env.<func_name>` 短名，禁止继续使用冗长的 canonical 路径。所有需要执行 JMESPath 的字段必须显式以 `j:` 前缀声明，并使用原生 JMESPath 语法（键无需双引号，字符串常量使用单引号）；统一使用新的上下文路径访问数据：例如 `operators.collectSurvey.output`（或 `.result`）获取任意节点算子的结构化输出，`nodes.trustCheck.selector.match_count` / `nodes.trustCheck.selector.matched_ids` 检查 selector 命中情况，`nodes.someNode.inputs`、`step_context` 与 `world.*` 可读取跨节点依赖。仅当确需访问原始顺序数组时再使用 `results[i]`，系统会拒绝越界索引。每个 operator 的 `id` 必须在整个 Schedule 内唯一，并采用变量风格命名（如 collectSurvey、aggregate_trust）；重复 ID 会触发校验错误。"
"若 selector.type='custom'，必须提供 `function` 指向某个 @logic.selector 函数，"
"额外参数可直接与 selector 同级声明（例如 `threshold: 0.7`），也可以放入 `input_mapping` 使用 JMESPath 从上游节点动态取值。"
"请注意：动作能力仅通过 instruct/interview operator 的 action_tags 暴露给 LLM，Schedule 中不再存在独立的 action operator。"
"在设计节点时，请先梳理实验顺序与数据流：针对一组 Agent 的节点会为每个 Agent 并行执行同一 operator；针对 Environment 的节点则以单链路执行。请通过 converter 将最后一个节点的输出组织成实验指标（如曲线/表格所需字段）。"
"另请确保按照执行顺序正确填写各节点的 dependencies（前置节点 ID 列表）；若所有节点（或全部非首节点）缺省 dependencies，系统将按节点书写顺序自动补全线性依赖。"
"running_steps 参数必须提供一个按执行顺序排列的自然语言步骤列表，用于帮助人类理解该 Schedule 的关键阶段。"
"【重要规则】operator 的选择必须与 selector 匹配：`instruct` / `interview` 仅适用于输出智能体集合的 selector（all_agents/by_type/by_id/by_archetype/custom），且目标 agent 的 archetype 必须是 `llm`；当 selector 为 `environment` 时只能使用 rule/behavior 类型的 operator，禁止混用 `instruct` 或 `interview`。""",
        tags=("assets", "schedules"),
        strict=True,
        hint="正在创建调度程序：{name}..."
    )
    async def create_schedule(
        self,
        name: str,
        schedule_data: Annotated[Dict[str, Any], ScheduleDataSchema],
        running_steps: Annotated[List[str], RunningStepsSchema],
        dependencies: Annotated[
            Dict[str, Any],
            {
                "type": "object",
                "properties": {
                    "agent_set": {
                        "type": "string",
                        "description": "Schedule 直接依赖的 Agent Set 名称或 ID。",
                    },
                    "environment": {
                        "type": "string",
                        "description": "Schedule 直接依赖的 Environment 名称或 ID。",
                    },
                    "logics": {
                        "type": "array",
                        "items": {"type": "string"},
                        "description": "Schedule 使用到的 Logic 模块列表（名称或 ID）。",
                    },
                },
                "required": ["agent_set", "environment"],
                "additionalProperties": False,
            },
        ],
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Dict[str, Any]:
        # 1. 对运行步骤与依赖进行标准化与校验
        if not isinstance(running_steps, list) or not running_steps:
            return {
                "kind": "schedules",
                "error": "ValidationError",
                "message": "running_steps 必须是包含自然语言步骤描述的非空列表。",
            }
        normalized_steps: List[str] = []
        for index, step in enumerate(running_steps):
            if not isinstance(step, str):
                return {
                    "kind": "schedules",
                    "error": "ValidationError",
                    "message": f"running_steps[{index}] 必须是字符串。",
                }
            cleaned = step.strip()
            if not cleaned:
                return {
                    "kind": "schedules",
                    "error": "ValidationError",
                    "message": f"running_steps[{index}] 不能为空或仅包含空白字符。",
                }
            normalized_steps.append(cleaned)

        try:
            dep_bundle = await self._prepare_schedule_dependencies(dependencies or {})
        except (FileNotFoundError, ValueError) as exc:
            return {
                "kind": "schedules",
                "error": "DependencyError",
                "message": str(exc),
            }

        # 2. 组装最终的 payload
        schedule_payload = dict(schedule_data)
        # 强制使用外部 name 作为唯一真实来源
        schedule_payload["name"] = name
        # 将解析后的依赖注入到 payload 中
        schedule_payload["dependencies"] = dep_bundle["persisted"]
        schedule_payload["running_steps"] = normalized_steps

        # 校验 operator id 唯一性
        seen_operator_ids: Set[str] = set()
        duplicate_operator_ids: Set[str] = set()
        for node_cfg in schedule_payload.get("nodes", []):
            operators_cfg = node_cfg.get("operators") or []
            for operator_cfg in operators_cfg:
                op_id = operator_cfg.get("id")
                if not op_id:
                    continue
                if op_id in seen_operator_ids:
                    duplicate_operator_ids.add(op_id)
                else:
                    seen_operator_ids.add(op_id)

        if duplicate_operator_ids:
            dup_list = ", ".join(sorted(duplicate_operator_ids))
            return {
                "kind": "schedules",
                "error": "ValidationError",
                "message": f"operator.id 必须全局唯一，检测到重复值：{dup_list}",
            }

        jmespath_issues = self._collect_jmespath_issues(schedule_payload)
        if jmespath_issues:
            logger.warning(
                "Schedule '%s' 创建时检测到 %d 个 JMESPath 语法错误: %s",
                name,
                len(jmespath_issues),
                jmespath_issues,
            )

        try:
            # 3. 使用组装好的 payload 调用底层服务
            summary = await self._schedules_service.create_async(name, schedule_payload)
        except FileExistsError:
            return {"kind": "schedules", "error": "ScheduleExists", "message": f"Schedule '{name}' 已存在。"}
        except ValueError as exc:
            return {"kind": "schedules", "error": "ValidationError", "message": str(exc)}
        except Exception as exc:  # pragma: no cover
            return {"kind": "schedules", "error": "UnknownError", "message": f"创建 Schedule 失败：{exc}"}

        await self._refresh_snapshot()

        stored = await self._schedules_service.get_async(summary["name"])
        schedule_view = dict(stored)
        schedule_view["resolved_dependencies"] = dep_bundle["resolved"]

        highlight = self._build_schedule_highlight_details(
            previous={},
            current=stored,
            changed_paths=["/"],
        )
        payload = {
            "kind": "schedules",
            "name": summary["name"],
            "summary": summary,
            "schedule": schedule_view,
            "highlight": highlight,
        }
        self._last_tool_payloads["create_schedule"] = {"result": payload}
        resolved = dep_bundle["resolved"]
        logic_count = len(resolved.get("logics") or [])
        agent_set_name = resolved["agent_set"]["name"]
        environment_name = resolved["environment"]["name"]
        schedule_name = summary["name"]
        renamed_from = summary.get("renamed_from")
        rename_hint = (
            f"（原始请求名称 '{renamed_from}' 已被占用，系统自动使用新名称 '{schedule_name}'）"
            if renamed_from and renamed_from != schedule_name
            else ""
        )
        if renamed_from:
            payload["summary"]["renamed_from"] = renamed_from
        message = (
            f"Schedule '{schedule_name}' 创建成功。"
            f"{rename_hint}"
            f"已绑定 Agent Set：{agent_set_name}，Environment：{environment_name}，"
            f"引用 Logic 数量：{logic_count}。"
        )
        if jmespath_issues:
            formatted = "\n".join(
                f"- {issue['path']}: {issue['message']}（表达式：{issue['expression']}）"
                for issue in jmespath_issues
            )
            message += (
                "\n⚠️ JMESPath 校验提醒：Schedule 已创建，但需修复以下语法问题：\n"
                f"{formatted}"
            )
        return message

    # ------------------------------
    # 内部工具方法
    # ------------------------------
    async def _refresh_snapshot(self) -> None:
        page = 0
        summaries: List[Dict[str, Any]] = []
        total = 0
        while True:
            batch, total = await self._service.list_set_summaries_async(
                page=page,
                page_size=DEFAULT_LIST_PAGE_SIZE,
            )
            summaries.extend(batch)
            page += 1
            if (page * DEFAULT_LIST_PAGE_SIZE) >= total:
                break

        logic_modules = await self._logics_service.list_modules_async()
        environments = await self._environment_assets_service.list_envs_async()
        schedules = await self._schedules_service.list_async()

        snapshot = self._build_snapshot(summaries, logic_modules, environments, schedules)
        async with self._lock:
            self._runtime_snapshot = snapshot

    def _publish_runtime_context(self, context: PluginHookContext) -> None:
        runtime = self.runtime_context
        context.runtime.update("agent_sets", runtime.get("agent_sets", {}))
        if "logics" in runtime:
            context.runtime.update("logics", runtime["logics"])
        if "environments" in runtime:
            context.runtime.update("environments", runtime["environments"])
        if "schedules" in runtime:
            context.runtime.update("schedules", runtime["schedules"])

    def _build_process_chunk(
        self,
        context: PluginHookContext,
        *,
        target: str,
        operation: str,
        status: str,
        resource_id: Optional[str] = None,
        error: Optional[str] = None,
        details: Optional[Dict[str, Any]] = None,
    ):
        payload = {
            "kind": "resource_process_status",
            "target": target,
            "operation": operation,
            "status": status,
            "turn": context.turn,
        }
        if resource_id:
            payload["resource_id"] = resource_id
        if error:
            payload["error"] = error
        if details:
            payload["details"] = details
        return context.stream(payload, channel="resource", is_stream=False)

    def _build_logic_highlight_details(self, module_name: str, diff_text: str) -> Dict[str, Any]:
        """从 unified diff 中提取用于前端高亮的精简信息。

        返回结构（与 use-chat 通用消费兼容）：
        {
            "changed_paths": ["lines:L10-20", ...],
            "highlight": {
                "module_name": "mod",
                "file": "mod.py",
                "ranges": [{"start":10, "end":20}],
                "symbols": ["foo", "bar"]
            }
        }
        """
        normalized = self._normalize_unified_diff(module_name, diff_text or "")
        lines = normalized.splitlines()
        ranges: List[Dict[str, int]] = []
        changed_paths: List[str] = []
        symbols: List[str] = []

        import re  # 局部导入，避免顶层污染
        hunk_re = re.compile(r"^@@ -(?P<o1>\d+)(?:,(?P<o2>\d+))? \+(?P<n1>\d+)(?:,(?P<n2>\d+))? @@")

        for line in lines:
            if line.startswith("@@ "):
                m = hunk_re.match(line)
                if not m:
                    continue
                n1 = int(m.group("n1"))
                n2 = m.group("n2")
                length = int(n2) if n2 is not None else 1
                start = n1
                end = max(n1 + length - 1, n1)
                ranges.append({"start": start, "end": end})
                changed_paths.append(f"lines:L{start}-{end}")
            elif line.startswith("+") and not line.startswith("+++"):
                # 简单解析新增函数名：支持 "def name(" 与 "async def name("
                body = line[1:].lstrip()
                name: Optional[str] = None
                if body.startswith("async def "):
                    name = body[len("async def ") :].split("(", 1)[0].strip()
                elif body.startswith("def "):
                    name = body[len("def ") :].split("(", 1)[0].strip()
                if name and re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", name):
                    if name not in symbols:
                        symbols.append(name)

        details: Dict[str, Any] = {
            "changed_paths": changed_paths,
            "highlight": {
                "module_name": module_name,
                "file": f"{module_name}.py",
                "ranges": ranges,
            },
        }
        if symbols:
            details["highlight"]["symbols"] = symbols
        return details

    def _collect_patch_paths(self, patches: List[Dict[str, Any]]) -> List[str]:
        paths: set[str] = set()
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

    def _build_schedule_highlight_details(
        self,
        *,
        previous: Dict[str, Any],
        current: Dict[str, Any],
        changed_paths: Iterable[str],
        renamed_from: Optional[str] = None,
    ) -> Dict[str, Any]:
        before_nodes = self._index_schedule_nodes(previous)
        after_nodes = self._index_schedule_nodes(current)

        before_ids = {node_id for node_id in before_nodes.values() if node_id}
        after_ids = {node_id for node_id in after_nodes.values() if node_id}

        impacted: set[str] = set()
        for pointer in changed_paths:
            idx = self._pointer_to_node_index(pointer)
            if idx is None:
                continue
            if idx in before_nodes and before_nodes[idx]:
                impacted.add(before_nodes[idx])
            if idx in after_nodes and after_nodes[idx]:
                impacted.add(after_nodes[idx])

        added = after_ids - before_ids
        removed = before_ids - after_ids
        impacted.update(added)
        impacted.update(removed)

        details: Dict[str, Any] = {
            "changed_paths": [path for path in sorted({p for p in changed_paths if p})],
            "highlight": {
                "schedule_name": current.get("name") or previous.get("name") or "",
            },
        }

        if impacted:
            details["highlight"]["impacted_node_ids"] = sorted(impacted)
        if added:
            details["highlight"]["added_node_ids"] = sorted(added)
        if removed:
            details["highlight"]["removed_node_ids"] = sorted(removed)
        if renamed_from and renamed_from != details["highlight"].get("schedule_name"):
            details["highlight"]["renamed_from"] = renamed_from

        return details

    async def _apply_logic_diff(self, module_name: str, diff_text: str) -> Any:
        try:
            normalized = self._normalize_unified_diff(module_name, diff_text)
            module = await self._logics_service.update_module_async(
                module_name,
                normalized,
            )
            payload = {"kind": "logics", "module": module}
            self._last_tool_payloads["diff_asset"] = {"result": payload}
            module_label = module.get("module_name") or module_name
            return f"Logic 模块 '{module_label}' 已更新。"
        except FileNotFoundError:
            return {"kind": "logics", "error": "ModuleNotFound", "message": f"Logic module '{module_name}' 不存在。"}
        except ValueError as exc:
            return {"kind": "logics", "error": "InvalidDiff", "message": str(exc)}
        except Exception as exc:  # pragma: no cover
            return {"kind": "logics", "error": "UnknownError", "message": f"更新 Logic 模块失败：{exc}"}

    async def _patch_environment_asset(self, env_name: str, patches: List[Dict[str, Any]]) -> Any:
        try:
            current = await self._environment_assets_service.get_env_async(env_name)
        except FileNotFoundError:
            return {"kind": "environments", "error": "EnvNotFound", "message": f"Environment '{env_name}' 不存在。"}

        try:
            patch = jsonpatch.JsonPatch(patches or [])
            updated = patch.apply(current, in_place=False)
        except Exception as exc:
            return {"kind": "environments", "error": "InvalidPatch", "message": f"JSON Patch 应用失败：{exc}"}

        try:
            payload = await self._environment_assets_service.update_env_async(env_name, updated)
            result = {"updated": True, "env": payload}
        except ValueError as exc:
            return {"kind": "environments", "error": "ValidationError", "message": str(exc)}
        except Exception as exc:  # pragma: no cover
            return {"kind": "environments", "error": "UnknownError", "message": f"更新 Environment 失败：{exc}"}

        changed_paths = [op.get("path") for op in patches if isinstance(op, dict) and op.get("path")]
        payload = {"kind": "environments", "name": env_name, "result": result}
        if changed_paths:
            payload["changed_paths"] = changed_paths
        self._last_tool_payloads["patch_asset"] = {"result": payload}
        changed_desc = "，修改字段：" + ", ".join(changed_paths) if changed_paths else ""
        return f"Environment '{env_name}' 已更新{changed_desc}。"

    async def _patch_schedule_asset(
        self,
        schedule_name: str,
        patches: List[Dict[str, Any]],
    ) -> Any:
        try:
            current = await self._schedules_service.get_async(schedule_name)
        except FileNotFoundError:
            return {"kind": "schedules", "error": "ScheduleNotFound", "message": f"Schedule '{schedule_name}' 不存在。"}

        try:
            patch = jsonpatch.JsonPatch(patches or [])
        except Exception as exc:
            return {"kind": "schedules", "error": "InvalidPatch", "message": f"无法解析 JSON Patch：{exc}"}

        try:
            updated = patch.apply(current, in_place=False)
        except Exception as exc:
            return {"kind": "schedules", "error": "InvalidPatch", "message": f"JSON Patch 应用失败：{exc}"}

        if not isinstance(updated, dict):
            return {"kind": "schedules", "error": "InvalidPayload", "message": "Schedule 更新结果必须是对象。"}

        resolved_dependencies_bundle: Optional[Dict[str, Any]] = None
        if isinstance(updated.get("dependencies"), dict):
            try:
                dep_bundle = await self._prepare_schedule_dependencies(updated["dependencies"])
            except (FileNotFoundError, ValueError) as exc:
                return {"kind": "schedules", "error": "DependencyError", "message": str(exc)}
            updated["dependencies"] = dep_bundle["persisted"]
            resolved_dependencies_bundle = dep_bundle["resolved"]

        try:
            update_result = await self._schedules_service.update_async(schedule_name, updated)
        except FileExistsError as exc:
            return {"kind": "schedules", "error": "ScheduleExists", "message": str(exc)}
        except ValueError as exc:
            return {"kind": "schedules", "error": "ValidationError", "message": str(exc)}
        except FileNotFoundError as exc:
            return {"kind": "schedules", "error": "ScheduleNotFound", "message": str(exc)}
        except Exception as exc:  # pragma: no cover
            return {"kind": "schedules", "error": "UnknownError", "message": f"更新 Schedule 失败：{exc}"}

        await self._refresh_snapshot()

        changed_paths = self._collect_patch_paths(patches or [])
        schedule_payload = update_result.get("schedule", updated)
        if resolved_dependencies_bundle is None:
            try:
                dep_bundle = await self._prepare_schedule_dependencies(schedule_payload.get("dependencies", {}))
                resolved_dependencies_bundle = dep_bundle["resolved"]
            except Exception:
                resolved_dependencies_bundle = None
        schedule_view = dict(schedule_payload)
        if resolved_dependencies_bundle is not None:
            schedule_view["resolved_dependencies"] = resolved_dependencies_bundle

        highlight = self._build_schedule_highlight_details(
            previous=current,
            current=schedule_payload,
            changed_paths=changed_paths,
            renamed_from=schedule_name if update_result.get("name") and update_result.get("name") != schedule_name else None,
        )

        resolved_info = resolved_dependencies_bundle or {}
        agent_set_name = (resolved_info.get("agent_set") or {}).get("name", "未知 Agent Set")
        environment_name = (resolved_info.get("environment") or {}).get("name", "未知 Environment")
        logic_refs = resolved_info.get("logics") or []
        logic_desc = f"，引用 Logic 数量：{len(logic_refs)}" if logic_refs else ""
        changed_desc = f"，修改路径：{', '.join(changed_paths)}" if changed_paths else ""
        new_name = update_result.get("name", schedule_name)
        rename_hint = (f"（名称已从 '{schedule_name}' 更新为 '{new_name}'）" if new_name != schedule_name else "")
        message = (
            f"Schedule '{new_name}' 已更新{rename_hint}。"
            f"绑定 Agent Set：{agent_set_name}，Environment：{environment_name}{logic_desc}{changed_desc}。"
        )

        payload = {
            "kind": "schedules",
            "name": new_name,
            "summary": {
                key: value
                for key, value in update_result.items()
                if key in {"name", "id", "updated_at", "path"}
            },
            "schedule": schedule_view,
            "changed_paths": changed_paths,
            "renamed_from": schedule_name if new_name != schedule_name else None,
            "highlight": highlight,
            "message": message,
        }
        self._last_tool_payloads["patch_asset"] = {"result": payload}
        return payload

    async def _patch_agent_set(
        self,
        asset_id: Optional[str],
        name: Optional[str],
        patches: List[Dict[str, Any]],
        *,
        return_detail: bool,
        types_page: int,
        types_page_size: int,
        agents_page: int,
        agents_page_size: int,
    ) -> Any:
        set_id, _ = await self._resolve_asset_reference(
            "agent_sets", asset_id=asset_id, name=name
        )
        result = await self._service.apply_patches_async(
            set_id,
            patches,
            return_detail=return_detail,
            types_page=types_page,
            types_page_size=types_page_size,
            agents_page=agents_page,
            agents_page_size=agents_page_size,
        )
        changed_paths = [op.get("path") for op in patches if isinstance(op, dict) and op.get("path")]
        payload = {"kind": "agent_sets", "set_id": set_id, "result": result}
        if changed_paths:
            payload["changed_paths"] = changed_paths
        self._last_tool_payloads["patch_asset"] = {"result": payload}
        changed_desc = f"，修改路径：{', '.join(changed_paths)}" if changed_paths else ""
        return f"Agent Set '{set_id}' 已更新{changed_desc}。"

    def _index_schedule_nodes(self, schedule: Dict[str, Any]) -> Dict[int, str]:
        nodes = schedule.get("nodes") if isinstance(schedule, dict) else None
        if not isinstance(nodes, list):
            return {}
        mapping: Dict[int, str] = {}
        for idx, node in enumerate(nodes):
            if not isinstance(node, dict):
                continue
            node_id = node.get("id")
            if isinstance(node_id, str) and node_id.strip():
                mapping[idx] = node_id.strip()
        return mapping

    def _pointer_to_node_index(self, pointer: str) -> Optional[int]:
        if not pointer:
            return None
        try:
            parts = JsonPointer(pointer).parts
        except Exception:
            return None
        if not parts or parts[0] != "nodes" or len(parts) < 2:
            return None
        index_token = parts[1]
        if index_token == "-":
            return None
        try:
            return int(index_token)
        except ValueError:
            return None

    def _resolve_target(self, tool_name: str, arguments: Optional[Dict[str, Any]]) -> Optional[str]:
        if tool_name == "create_agent_set":
            return "agent_sets"
        if tool_name in {"patch_asset", "update_asset", "delete_asset"}:
            kind = (arguments or {}).get("kind")
            if kind == "agent_sets":
                return "agent_sets"
            if kind == "logics":
                return "logics"
            if kind == "environments":
                return "environments"
            if kind == "schedules":
                return "schedules"
        if tool_name in {"create_logic_module", "diff_asset"}:
            return "logics"
        if tool_name in {"create_environment"}:
            return "environments"
        if tool_name in {"create_schedule"}:
            return "schedules"
        return None

    def _resolve_resource_id(
        self,
        tool_name: str,
        arguments: Optional[Dict[str, Any]] = None,
        result: Optional[Dict[str, Any]] = None,
    ) -> Optional[str]:
        args = arguments or {}
        if tool_name == "create_agent_set":
            summary = (result or {}).get("summary") if isinstance(result, dict) else None
            if isinstance(summary, dict):
                value = summary.get("id")
                if isinstance(value, str):
                    return value
            return None
        if tool_name in {"patch_asset", "update_asset"}:
            if args.get("kind") == "agent_sets":
                return args.get("asset_id") or args.get("name") or ((result or {}).get("set_id") if isinstance(result, dict) else None)
            if args.get("kind") == "logics":
                return args.get("asset_id") or args.get("name")
            if args.get("kind") == "environments":
                return args.get("asset_id") or args.get("name")
            if args.get("kind") == "schedules":
                if isinstance(result, dict):
                    summary = result.get("summary")
                    if isinstance(summary, dict) and summary.get("name"):
                        return summary.get("name")
                    if result.get("name"):
                        return result.get("name")
                return args.get("asset_id") or args.get("name")
        if tool_name == "diff_asset":
            module_name = args.get("module_name")
            if isinstance(module_name, str) and module_name:
                return module_name
            if isinstance(result, dict):
                module = result.get("module")
                if isinstance(module, dict):
                    value = module.get("module_name")
                    if isinstance(value, str) and value:
                        return value
        if tool_name == "delete_asset":
            if args.get("kind") == "agent_sets":
                return args.get("asset_id") or args.get("name")
            if args.get("kind") == "logics":
                return args.get("asset_id") or args.get("name") or args.get("module_name")
            if args.get("kind") == "environments":
                return args.get("asset_id") or args.get("name")
            if args.get("kind") == "schedules":
                if isinstance(result, dict):
                    summary = result.get("summary")
                    if isinstance(summary, dict) and summary.get("name"):
                        return summary.get("name")
                    if result.get("name"):
                        return result.get("name")
                return args.get("asset_id") or args.get("name")
        if tool_name in {"create_logic_module"}:
            if args.get("module_name"):
                return args.get("module_name")
            if isinstance(result, dict):
                module = result.get("module")
                if isinstance(module, dict):
                    value = module.get("module_name")
                    if isinstance(value, str):
                        return value
        if tool_name in {"create_environment"}:
            if args.get("name"):
                return args.get("name")
        if tool_name in {"create_schedule"}:
            if args.get("name"):
                return args.get("name")
            if isinstance(result, dict):
                summary = result.get("summary")
                if isinstance(summary, dict) and summary.get("name"):
                    return summary.get("name")
        return None

    @staticmethod
    def _resolve_tool_error(context: PluginHookContext) -> str:
        metadata_error = context.metadata.get("tool_error") or context.metadata.get("error")
        if isinstance(metadata_error, str) and metadata_error:
            return metadata_error
        return "unknown_error"

    def _build_snapshot(
        self,
        agent_set_summaries: List[Dict[str, Any]],
        logic_modules: List[Dict[str, Any]],
        environments: List[Dict[str, Any]],
        schedules: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        def _resolve_updated_at(payload: Dict[str, Any]) -> str:
            value = payload.get("updated_at")
            if isinstance(value, str) and value:
                return value
            version = payload.get("version")
            if isinstance(version, dict):
                version_value = version.get("updated_at")
                if isinstance(version_value, str) and version_value:
                    return version_value
            return ""

        sorted_agent_sets = sorted(agent_set_summaries, key=_resolve_updated_at, reverse=True)
        agent_set_count = len(agent_set_summaries)
        if agent_set_count == 0:
            agent_sets = {
                "count": 0,
                "summary": "当前项目下没有任何 Agent Set。你可以询问用户是否需要创建。",
            }
        else:
            entries = [
                {
                    "id": item.get("id", ""),
                    "name": item.get("name", ""),
                    "description": item.get("description", ""),
                    "num_types": item.get("num_types", 0),
                    "num_agents": item.get("num_agents", 0),
                    "updated_at": _resolve_updated_at(item),
                }
                for item in sorted_agent_sets
            ]
            agent_sets = {
                "count": agent_set_count,
                "summary": f"当前项目下有 {agent_set_count} 个 Agent Set（已按最新更新时间排序）。",
                "sets": entries,
            }

        sorted_logics = sorted(logic_modules, key=_resolve_updated_at, reverse=True)
        logic_count = len(sorted_logics)
        if logic_count == 0:
            logics = {
                "count": 0,
                "summary": "当前项目下尚未创建 Logic 模块。",
            }
        else:
            entries = [
                {
                    "module_name": item.get("module_name", ""),
                    "display_name": item.get("display_name", ""),
                    "description": item.get("description", ""),
                    "logic_kinds": item.get("logic_kinds", []),
                    "has_divergence": bool(item.get("has_divergence")),
                    "updated_at": _resolve_updated_at(item),
                }
                for item in sorted_logics
            ]
            logics = {
                "count": logic_count,
                "summary": f"当前项目下有 {logic_count} 个 Logic 模块（已按最新更新时间排序）。",
                "modules": entries,
            }
        sorted_envs = sorted(environments, key=_resolve_updated_at, reverse=True)
        env_count = len(sorted_envs)
        if env_count == 0:
            envs = {
                "count": 0,
                "summary": "当前项目下没有任何 Environment。",
            }
        else:
            entries = [
                {
                    "name": item.get("name", ""),
                    "type": item.get("type", ""),
                    "version": item.get("version", ""),
                    "updated_at": _resolve_updated_at(item),
                }
                for item in sorted_envs
            ]
            envs = {
                "count": env_count,
                "summary": f"当前项目下有 {env_count} 个 Environment（已按最新更新时间排序）。",
                "items": entries,
            }
        sorted_scheds = sorted(schedules, key=_resolve_updated_at, reverse=True)
        sched_count = len(sorted_scheds)
        if sched_count == 0:
            scheds = {
                "count": 0,
                "summary": "当前项目下没有任何 Schedule。",
            }
        else:
            entries = [
                {
                    "name": item.get("name", ""),
                    "id": item.get("id", ""),
                    "updated_at": _resolve_updated_at(item),
                }
                for item in sorted_scheds
            ]
            scheds = {
                "count": sched_count,
                "summary": f"当前项目下有 {sched_count} 个 Schedule（已按最新更新时间排序）。",
                "items": entries,
            }
        return {"agent_sets": agent_sets, "logics": logics, "environments": envs, "schedules": scheds}

    async def _normalize_logic_dependencies(self, raw: Dict[str, Any]) -> Dict[str, Any]:
        if not isinstance(raw, dict):
            raise ValueError("dependencies 必须是对象")

        agent_set_value = raw.get("agent_set")
        environment_value = raw.get("environment")
        if not isinstance(agent_set_value, str) or not agent_set_value.strip():
            raise ValueError("dependencies.agent_set 必须是非空字符串")
        if not isinstance(environment_value, str) or not environment_value.strip():
            raise ValueError("dependencies.environment 必须是非空字符串")

        agent_set_id, agent_set_name = await self._resolve_asset_reference(
            "agent_sets",
            asset_id=agent_set_value.strip(),
            name=agent_set_value.strip(),
        )
        environment_id, environment_name = await self._resolve_asset_reference(
            "environments",
            asset_id=environment_value.strip(),
            name=environment_value.strip(),
        )

        return {
            "agent_set": {"id": agent_set_id, "name": agent_set_name},
            "environment": {"id": environment_id, "name": environment_name},
        }

    async def _prepare_schedule_dependencies(self, raw: Dict[str, Any]) -> Dict[str, Any]:
        if not isinstance(raw, dict):
            raise ValueError("schedule.dependencies 必须是对象")

        agent_set_val = raw.get("agent_set")
        environment_val = raw.get("environment")
        if not isinstance(agent_set_val, str) or not agent_set_val.strip():
            raise ValueError("schedule.dependencies.agent_set 必须是非空字符串")
        if not isinstance(environment_val, str) or not environment_val.strip():
            raise ValueError("schedule.dependencies.environment 必须是非空字符串")

        agent_set_id, agent_set_name = await self._resolve_asset_reference(
            "agent_sets",
            asset_id=agent_set_val.strip(),
            name=agent_set_val.strip(),
        )
        environment_id, environment_name = await self._resolve_asset_reference(
            "environments",
            asset_id=environment_val.strip(),
            name=environment_val.strip(),
        )

        logics_raw = raw.get("logics") or []
        if logics_raw is None:
            logics_raw = []
        if not isinstance(logics_raw, list):
            raise ValueError("schedule.dependencies.logics 必须为字符串列表")

        resolved_logics: List[Dict[str, str]] = []
        seen_logic_ids: set[str] = set()

        aggregated_agent_set_ids: set[str] = {agent_set_id}
        aggregated_environment_ids: set[str] = {environment_id}

        for index, item in enumerate(logics_raw):
            if not isinstance(item, str) or not item.strip():
                raise ValueError(f"schedule.dependencies.logics[{index}] 必须是非空字符串")
            identifier = item.strip()
            logic_id, logic_name = await self._resolve_asset_reference(
                "logics",
                asset_id=identifier,
                name=identifier,
            )
            if logic_id in seen_logic_ids:
                continue
            seen_logic_ids.add(logic_id)

            logic_detail = await self._logics_service.get_module_async(logic_id)
            logic_dependencies = logic_detail.get("dependencies") or {}
            logic_agent = await self._extract_dependency_identity("agent_sets", logic_dependencies.get("agent_set"))
            logic_env = await self._extract_dependency_identity("environments", logic_dependencies.get("environment"))
            if logic_agent is None or logic_env is None:
                raise ValueError(f"Logic 模块 '{logic_id}' 未声明完整依赖，无法用于 Schedule。")

            aggregated_agent_set_ids.add(logic_agent["id"])
            aggregated_environment_ids.add(logic_env["id"])

            resolved_logics.append(
                {
                    "id": logic_id,
                    "name": logic_name,
                    "agent_set": logic_agent,
                    "environment": logic_env,
                }
            )

        if len(aggregated_agent_set_ids) > 1:
            raise ValueError("Schedule 声明的 Agent Set 与所引用 Logic 的依赖不一致，请统一后再试。")
        if len(aggregated_environment_ids) > 1:
            raise ValueError("Schedule 声明的 Environment 与所引用 Logic 的依赖不一致，请统一后再试。")

        persisted: Dict[str, Any] = {
            "agent_set": agent_set_name,
            "environment": environment_name,
        }
        if resolved_logics:
            persisted["logics"] = [entry["id"] for entry in resolved_logics]

        resolved = {
            "agent_set": {"id": agent_set_id, "name": agent_set_name},
            "environment": {"id": environment_id, "name": environment_name},
            "logics": [
                {
                    "id": entry["id"],
                    "name": entry["name"],
                    "agent_set": entry["agent_set"],
                    "environment": entry["environment"],
                }
                for entry in resolved_logics
            ],
        }

        return {"persisted": persisted, "resolved": resolved}

    async def _extract_dependency_identity(self, kind: str, value: Any) -> Optional[Dict[str, str]]:
        if value is None:
            return None
        if isinstance(value, dict):
            raw_id = value.get("id") or value.get("name")
            raw_name = value.get("name") or value.get("id")
            if raw_id:
                identifier = str(raw_id).strip()
                resolved_id, resolved_name = await self._resolve_asset_reference(
                    kind,
                    asset_id=identifier,
                    name=identifier,
                )
                return {"id": resolved_id, "name": resolved_name}
            if raw_name:
                identifier = str(raw_name).strip()
                resolved_id, resolved_name = await self._resolve_asset_reference(
                    kind,
                    asset_id=identifier,
                    name=identifier,
                )
                return {"id": resolved_id, "name": resolved_name}
            return None
        if isinstance(value, str):
            identifier = value.strip()
            if not identifier:
                return None
            resolved_id, resolved_name = await self._resolve_asset_reference(
                kind,
                asset_id=identifier,
                name=identifier,
            )
            return {"id": resolved_id, "name": resolved_name}
        return None

    async def _resolve_asset_reference(
        self,
        kind: str,
        *,
        asset_id: Optional[str] = None,
        name: Optional[str] = None,
    ) -> Tuple[str, str]:
        if kind == "agent_sets":
            return await self._resolve_agent_set_reference(asset_id, name)
        if kind == "logics":
            return await self._resolve_logic_module_reference(asset_id, name)
        if kind == "environments":
            return await self._resolve_environment_reference(asset_id, name)
        if kind == "schedules":
            return await self._resolve_schedule_reference(asset_id, name)
        raise ValueError(f"不支持的资产类型: {kind}")

    async def _resolve_agent_set_reference(
        self,
        asset_id: Optional[str],
        name: Optional[str],
    ) -> Tuple[str, str]:
        candidate_id = (asset_id or "").strip()
        if candidate_id:
            try:
                detail = await self._service.get_set_detail_async(candidate_id)
                version_info = detail.get("version") or {}
                display_name = str(version_info.get("name") or candidate_id)
                return candidate_id, display_name
            except FileNotFoundError:
                # fallback to name lookup when id 未命中
                candidate_id = ""

        target_name = (name or "").strip()
        if not target_name:
            raise ValueError("必须提供 asset_id 或 name")

        set_id = await self._find_agent_set_id_by_name_async(target_name)
        detail = await self._service.get_set_detail_async(
            set_id,
            types_page=0,
            types_page_size=DEFAULT_TYPES_PAGE_SIZE,
            agents_page=0,
            agents_page_size=DEFAULT_AGENTS_PAGE_SIZE,
        )
        version_info = detail.get("version") or {}
        display_name = str(version_info.get("name") or target_name)
        return set_id, display_name

    async def _resolve_logic_module_reference(
        self,
        asset_id: Optional[str],
        name: Optional[str],
    ) -> Tuple[str, str]:
        identifier = (asset_id or name or "").strip()
        if not identifier:
            raise ValueError("必须提供 asset_id 或 name")

        modules = await self._logics_service.list_modules_async()
        for entry in modules:
            module_name = entry.get("module_name")
            if isinstance(module_name, str) and module_name == identifier:
                display_name = entry.get("display_name") or module_name
                return module_name, str(display_name)

        for entry in modules:
            display_name = entry.get("display_name")
            module_name = entry.get("module_name")
            if (
                isinstance(display_name, str)
                and display_name.strip()
                and display_name.strip() == identifier
                and isinstance(module_name, str)
            ):
                return module_name, str(display_name)

        try:
            module = await self._logics_service.get_module_async(identifier)
        except FileNotFoundError as exc:
            raise FileNotFoundError(f"未找到 Logic 模块 '{identifier}'") from exc

        metadata = module.get("metadata") or {}
        display_name = metadata.get("display_name") or identifier
        resolved_name = module.get("module_name") or identifier
        return str(resolved_name), str(display_name)

    async def _resolve_environment_reference(
        self,
        asset_id: Optional[str],
        name: Optional[str],
    ) -> Tuple[str, str]:
        if self._environment_assets_service is None:
            raise ValueError("EnvironmentAssetsService 未初始化，无法解析环境资产。")

        identifier = (asset_id or name or "").strip()
        if not identifier:
            raise ValueError("必须提供 asset_id 或 name")

        summaries = await self._environment_assets_service.list_envs_async()
        for entry in summaries:
            env_id = str(entry.get("id") or "")
            env_name = str(entry.get("name") or "")
            if identifier == env_id or identifier == env_name:
                resolved_id = env_id or env_name
                resolved_name = env_name or env_id
                return resolved_id, resolved_name

        try:
            payload = await self._environment_assets_service.get_env_async(identifier)
            env_id = str(payload.get("id") or identifier)
            env_name = str(payload.get("name") or identifier)
            return env_id, env_name
        except FileNotFoundError:
            # asset_id 可能是 id，需要遍历 summaries 二次确认
            if asset_id and asset_id != name:
                for entry in summaries:
                    candidate_name = entry.get("name")
                    if not isinstance(candidate_name, str):
                        continue
                    try:
                        payload = await self._environment_assets_service.get_env_async(candidate_name)
                    except FileNotFoundError:
                        continue
                    env_id = str(payload.get("id") or "")
                    if env_id and env_id == identifier:
                        env_name = str(payload.get("name") or candidate_name)
                        return env_id, env_name
            raise FileNotFoundError(f"未找到 Environment 资产 '{identifier}'")

    async def _resolve_schedule_reference(
        self,
        asset_id: Optional[str],
        name: Optional[str],
    ) -> Tuple[str, str]:
        identifier = (asset_id or name or "").strip()
        if not identifier:
            raise ValueError("必须提供 asset_id 或 name")

        schedules = await self._schedules_service.list_async()
        for entry in schedules:
            schedule_id = str(entry.get("id") or "")
            schedule_name = str(entry.get("name") or "")
            if identifier == schedule_id or identifier == schedule_name:
                resolved_id = schedule_id or schedule_name
                resolved_name = schedule_name or schedule_id
                return resolved_id, resolved_name

        try:
            payload = await self._schedules_service.get_async(identifier)
        except FileNotFoundError as exc:
            raise FileNotFoundError(f"未找到 Schedule '{identifier}'") from exc

        schedule_name = str(payload.get("name") or identifier)
        schedule_id = f"schedule_{self._slugify(schedule_name)}"
        return schedule_id, schedule_name

    async def _find_agent_set_id_by_name_async(self, name: str) -> str:
        page = 0
        page_size = DEFAULT_LIST_PAGE_SIZE
        while True:
            summaries, total = await self._service.list_set_summaries_async(page=page, page_size=page_size)
            for item in summaries:
                if item.get("name") == name:
                    value = item.get("id")
                    if isinstance(value, str) and value:
                        return value
            if (page + 1) * page_size >= total:
                break
            page += 1
        raise FileNotFoundError(f"未找到名称为 '{name}' 的 Agent Set")

    async def _collect_reverse_dependency_warnings(
        self,
        *,
        kind: str,
        asset_id: str,
        name: str,
    ) -> List[str]:
        warnings: List[str] = []
        if kind == "agent_sets":
            warnings.extend(await self._collect_logic_dependency_warnings("agent_set", asset_id, name))
            warnings.extend(await self._collect_schedule_dependency_warnings("agent_set", asset_id, name))
        elif kind == "environments":
            warnings.extend(await self._collect_logic_dependency_warnings("environment", asset_id, name))
            warnings.extend(await self._collect_schedule_dependency_warnings("environment", asset_id, name))
        elif kind == "logics":
            warnings.extend(await self._collect_schedule_dependency_warnings("logics", asset_id, name))
        return warnings

    async def _collect_logic_dependency_warnings(
        self,
        field: str,
        asset_id: str,
        name: str,
    ) -> List[str]:
        modules = await self._logics_service.list_modules_async()
        warnings: List[str] = []
        for entry in modules:
            deps = entry.get("dependencies") or {}
            value = deps.get(field)
            if self._dependency_matches(value, asset_id=asset_id, name=name):
                display = entry.get("display_name") or entry.get("module_name") or "未知 Logic"
                warnings.append(f"Logic 模块 '{display}'")
        return warnings

    async def _collect_schedule_dependency_warnings(
        self,
        field: str,
        asset_id: str,
        name: str,
    ) -> List[str]:
        items = await self._schedules_service.list_async()
        warnings: List[str] = []
        for entry in items:
            schedule_name = str(entry.get("name") or entry.get("id") or "").strip()
            if not schedule_name:
                continue
            try:
                schedule = await self._schedules_service.get_async(schedule_name)
            except FileNotFoundError:
                continue
            deps = schedule.get("dependencies") or {}
            if field == "logics":
                logic_refs = deps.get("logics") or []
                if not isinstance(logic_refs, list):
                    continue
                for ref in logic_refs:
                    if self._dependency_matches(ref, asset_id=asset_id, name=name):
                        warnings.append(f"Schedule '{schedule_name}'")
                        break
                continue
            if self._dependency_matches(deps.get(field), asset_id=asset_id, name=name):
                warnings.append(f"Schedule '{schedule_name}'")
        return warnings

    def _dependency_matches(self, value: Any, *, asset_id: str, name: str) -> bool:
        candidates = {
            (asset_id or "").strip(),
            (name or "").strip(),
        }
        candidates = {c for c in candidates if c}
        if not candidates:
            return False
        if isinstance(value, dict):
            possible = {
                str(value.get("id") or "").strip(),
                str(value.get("name") or "").strip(),
            }
            return any(v and v in candidates for v in possible)
        if isinstance(value, str):
            candidate = value.strip()
            return bool(candidate) and candidate in candidates
        return False

    @staticmethod
    def _slugify(value: str) -> str:
        raw = (value or "").strip()
        if not raw:
            return "item"
        out: List[str] = []
        for ch in raw:
            if ch.isascii() and (ch.isalnum() or ch in "-_."):
                out.append(ch)
            else:
                out.append("_")
        candidate = "".join(out).strip("_")
        return candidate or "item"

    # ---------- 通用资产工具 ----------
    def _list_generic_assets(self, kind: str, page: int, page_size: int) -> Dict[str, Any]:
        directory = self._generic_asset_dir(kind)
        entries = sorted([p for p in directory.glob("*") if p.is_file()])
        total = len(entries)
        start = max(page, 0) * max(page_size, 1)
        end = start + page_size
        slice_entries = entries[start:end]
        items = [
            {
                "id": entry.stem,
                "name": entry.stem,
                "path": self._workspace_path_for(entry),
            }
            for entry in slice_entries
        ]
        return {
            "kind": kind,
            "page": page,
            "page_size": page_size,
            "total": total,
            "has_more": (page + 1) * page_size < total,
            "items": items,
        }

    def _read_generic_asset(
        self,
        kind: str,
        asset_id: Optional[str],
        name: Optional[str],
        page: int,
        page_size: int,
    ) -> Dict[str, Any]:
        path = self._resolve_generic_asset_path(kind, asset_id, name)
        if not path.exists():
            raise FileNotFoundError(f"未找到 {kind} 资产 {asset_id or name}")
        text = path.read_text(encoding="utf-8")
        lines = text.splitlines()
        total_lines = len(lines)
        start = max(page, 0) * max(page_size, 1)
        end = start + page_size
        slice_lines = lines[start:end]
        return {
            "type": "text",
            "path": self._workspace_path_for(path),
            "page": page,
            "page_size": page_size,
            "total_lines": total_lines,
            "has_more": end < total_lines,
            "lines": slice_lines,
        }

    def _delete_generic_asset(self, kind: str, asset_id: Optional[str], name: Optional[str]) -> None:
        path = self._resolve_generic_asset_path(kind, asset_id, name)
        if path.exists():
            path.unlink()

    def _generic_asset_dir(self, kind: str) -> Path:
        directory = self._space.workspace_root / "assets" / kind
        directory.mkdir(parents=True, exist_ok=True)
        return directory

    def _resolve_generic_asset_path(
        self,
        kind: str,
        asset_id: Optional[str],
        name: Optional[str],
    ) -> Path:
        directory = self._generic_asset_dir(kind)
        if asset_id:
            candidates = self._candidate_files(directory, asset_id)
            for candidate in candidates:
                if candidate.exists():
                    return candidate
        if name:
            candidates = self._candidate_files(directory, name)
            for candidate in candidates:
                if candidate.exists():
                    return candidate
        raise FileNotFoundError(f"未找到 {kind} 资产 {asset_id or name}")

    def _candidate_files(self, directory: Path, slug: str) -> List[Path]:
        base = slug.strip()
        if not base:
            return []
        files = [directory / base]
        if not any(base.endswith(ext) for ext in SUPPORTED_GENERIC_EXTENSIONS):
            for ext in SUPPORTED_GENERIC_EXTENSIONS:
                files.append(directory / f"{base}{ext}")
        return files

    def _workspace_path_for(self, path: Path) -> str:
        try:
            relative = path.relative_to(self._space.workspace_root)
            return f"/workspace/{relative.as_posix()}" if relative.parts else "/workspace"
        except ValueError:
            return str(path)
