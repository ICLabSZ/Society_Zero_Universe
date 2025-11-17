"""
ScheduleContextService：提供 Schedule 构建所需的只读上下文。

职责：
- 聚合内置 selectors/operators/converters 的固定参数 Schema；
- 动态收集 Logics 中的 rules/behaviors 的参数 Schema；
- 可选包含 actions/fovs 列表（当前无全局注册来源，返回空列表占位）。

约束：不使用 $defs/$ref/oneOf 等高级 JSON Schema 特性，只生成基本对象 schema。
"""
from __future__ import annotations

import asyncio
from typing import Any, Awaitable, Callable, Dict, List, Optional, TypeVar

from core.services.logics_service import LogicsService
from core.services.environments_service import EnvironmentsService


T = TypeVar("T")


class ScheduleContextService:
    """聚合调度上下文（只读）。"""

    def __init__(self, logics_service: LogicsService, environments_service: EnvironmentsService) -> None:
        self._logics = logics_service
        self._environments = environments_service

    def _run_sync(self, coro_factory: Callable[[], Awaitable[T]]) -> T:
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return asyncio.run(coro_factory())
        raise RuntimeError("ScheduleContextService 同步方法不允许在事件循环内调用，请使用 async 版本。")

    # ------------------------------ Public API ------------------------------
    def get_schedule_context(self) -> Dict[str, Any]:
        """返回构建 Schedule 所需的完整上下文（同步包装）。"""
        return self._run_sync(self.get_schedule_context_async)

    async def get_schedule_context_async(self) -> Dict[str, Any]:
        """返回构建 Schedule 所需的完整上下文。"""
        selectors = self._build_builtin_selectors()
        operators_builtins = self._build_builtin_operators()
        converters = self._build_builtin_converters()

        rules, behaviors = await self._collect_rules_and_behaviors_async()
        environment_capabilities = self._collect_environment_capabilities()
        environments = self._collect_environment_metadata()

        # 将环境能力合并到统一的 rules/behaviors 列表中，方便前端/Agent 一次性消费
        rules.extend(environment_capabilities["rules"])
        behaviors.extend(environment_capabilities["behaviors"])
        guidelines = {
             "schedule_creation_guide": """
基于对 Schedule 机制的深度分析，这里提供完整的创建指导。

【全局数据访问机制详解】
Schedule 提供强大的全局数据访问能力，无需复杂的数据流管理。所有操作符都可以访问任意前置数据。

**核心字段**：
step.number: int                                    // 当前步骤数
world.agents_data.length                          // 系统agents总数

**选择器信息**：
nodes.{node_id}.selector.match_count                // 选中agents数量
nodes.{node_id}.selector.matched_ids               // 选中的agents ID列表

**状态访问**：
world.environment.state                         // 环境状态
world.agents.{agent_id}.state                   // 特定agent状态

**主要运行数据**：
"operators": {
  "<operator_id>": {
    "type": str,         // instruct/interview/rule/behavior
    "inputs": {...},        // 操作符输入参数
    "output": any,        // 操作符的主要输出结果 ⭐ 统一访问方式

    // agents 选择器模式下的额外字段
    "by_index": [...],    // 按执行顺序的记录数组
    "by_agent": {        // 按agent_id索引的结果字典
      "<agent_id>": {
        "output": any,
        "structured_output": dict, // 符合 output_schema 的结构（如有定义）
      }
    }
  }
}

**可用上下文路径**：
- step_context.*：步骤级别累积的数据
- operators.<operator_id>.output：任意操作符的输出结果
- nodes.<node_id>.output：任意节点的输出结果
- world.agents_data：所有智能体的当前状态
- world.environment_data：环境的当前状态
- step.number：当前 step 数量/序号

**JMESPath 表达式规则**：
- 必须以 j: 前缀声明："j:step_context.previous_step.output"
- 支持复杂查询："j:operators.survey.output[?satisfaction>5]"
- 键无需双引号，字符串常量使用单引号："j:agents[?status=='active']"
- 重要：所有操作符输出统一使用 output 字段（不是 outputs）

【参数映射和动态配置】
对于自定义参数，有两种配置方式：
1. 直接写入 operator 顶层参数字段
2. 使用 input_mapping 进行动态配置

支持 JMESPath 表达式从全局上下文中动态获取参数，以 j: 开头。

【问卷调查使用指南】
使用 interview + output_schema 对 agent 进行结构化问卷调查：
- 将问卷问题写入 question 字段
- output_schema 定义答案的 JSON Schema 结构
- 适合收集结构化数据和统计分析

【执行模式详解】
**Agent 选择器（并行执行）**：
- 每个选中的智能体独立执行操作符
- 产生按 agent_id 组织的输出结果
- 适合个性化操作和数据收集

**Environment 选择器（单链路执行）**：
- 全局执行一次操作符
- 产生单一的输出结果
- 适合环境状态更新和全局计算

【常见错误预防】
结构性错误：
- selector 必须是嵌套对象，不能是字符串
- operators 必须是数组，不能是对象
- 确保所有必需字段都已填写

数据访问错误：
- JMESPath 缺少 j: 前缀
- 访问不存在的上下文路径
- 忽略全局数据访问能力，过度设计数据流

逻辑性错误：
- dependencies 指向后续节点而非前置节点
- 选择器与操作符类型不匹配
- agent 类型与操作符能力不匹配

【质量检查清单】
□ 所有节点都有唯一的 id
□ dependencies 指向前置节点（非后续节点）
□ operator.id 在整个 Schedule 中唯一
□ instruct/interview 只用于 LLM archetype 的智能体选择器
□ rule 只用于 environment 选择器
□ agent 类型与操作符匹配正确（rule based agents 只能用 behavior，llm based agents 可用 instruct/interview/behavior）
□ 规则/行为使用 <logic_module>.<func_name> 或 env.<func_name> 格式
□ JMESPath 表达式以 j: 开头且语法正确，使用 output 而不是 outputs
□ 优先使用全局数据访问（step_context, operators）
□ 在最后一个节点配置转换器输出数值指标
□ running_steps 详细描述了每个阶段的核心逻辑
□ 确保没有循环依赖
□ 检查所有引用的 logic 模块和环境方法确实存在

【最佳实践建议】
1. 节点设计：从简单到复杂，逐步构建数据流
2. 数据访问：充分利用全局数据访问能力，避免复杂的数据传递链
3. 转换器使用：仅在需要输出指标的最后节点使用
4. 命名规范：使用描述性的蛇形命名法，便于理解和维护
5. 测试验证：创建后通过质量检查清单验证完整性
            """,
            "logic_naming": {
                "format": "<logic_module>.<func_name>",
                "example_behavior": "观点传播机制.post_opinion_content",
                "example_rule": "观点传播机制.monitor_polarization",
                "naming_convention": "建议使用蛇形命名法：collect_survey, analyze_results",
            },
            "environment_naming": {
                "format": "env.<function_name>",
                "notes": "环境能力以函数名为唯一 ID。例如 `SocialNetworkEnv` 中的 @rule `update_trending_topics` 在 Schedule 中应写作 `env.update_trending_topics`。",
            },
            "selector_operator_rules": {
                "notes": [
                    "instruct/interview：仅适用于 LLM archetype 的智能体选择器",
                    "behavior：适用于所有 archetype 的智能体选择器和环境选择器",
                    "rule：仅适用于环境选择器（单链路执行）",
                    "agent 类型约束：rule based agents 只能执行 behavior 操作符，llm based agents 可以执行 behavior/instruct/interview 操作符",
                    "禁止混用：environment 选择器不能使用 instruct/interview"
                ]
            },
            "jmespath": {
                "prefix": "j:",
                "rules": [
                    "所有 JMESPath 表达式必须以 'j:' 开头；非 'j:' 字符串一律作为字面量处理（不再支持隐式简写解析）",
                    "JMESPath 根上下文统一，适用于 input_mapping 与任意 params 嵌套字段"
                ],
                "root_context_keys": [
                    "operators：按 operator_id 聚合的快照（见 operators_namespace）",
                    "step_context：各节点 converter 输出",
                    "world：{ step, agents_data, environment_data, agents }",
                    "nodes：节点级快照（含 selector/operators/converter 摘要）",
                    "inputs：当前节点输入",
                    "agent：{ id }（存在 agent 时）",
                    "node_context：{ node_id, step_number, step_context }",
                    "world_step、world_agents_count",
                    "local：当前 Agent 执行流本地上下文（并行 Agent 模式有效）",
                    "local_context：旧名（向后兼容）"
                ],
                "operators_namespace": {
                    "global": [
                        "operators.<op_id>.name / type / inputs / output / raw_output / status",
                        "说明：rule/environment 模式为单执行；inputs 顶层直接可用"
                    ],
                    "parallel": [
                        "operators.<op_id>.by_index：按执行顺序的完整记录数组（每项含 agent_id/status/inputs/output/...）",
                        "operators.<op_id>.by_agent：按 agent_id 索引的记录字典",
                        "operators.<op_id>.outputs：仅输出值的数组（等价 by_index[*].output）",
                        "operators.<op_id>.inputs_by_index / inputs_by_agent：输入聚合"
                    ],
                    "local": [
                        "j:local.<op_id>.output：当前 Agent 本地执行结果",
                        "j:local.<op_id>.inputs：当前 Agent 本地执行时的入参"
                    ]
                },
                "access_examples": [
                    "Rule：j:operators.my_rule.output.score",
                    "当前 Agent 的 behavior 输出：j:local.my_behavior.output.value",
                    "指定 Agent 的结果：j:operators.my_behavior.by_agent.agent_2.output.value",
                    "按索引访问：j:operators.my_behavior.outputs[0]",
                    "Converter 表达式：j:[?status=='success'].value.score"
                ]
            },
            "input_mapping": {
                "notes": [
                    "仅支持以 'j:' 开头的 JMESPath 表达式；非 'j:' 字符串视为字面量",
                    "并行 Agent 模式：使用 'j:local.<op_id>.*' 访问当前 Agent 的执行上下文；聚合访问请使用 operators.<op_id>.by_index/by_agent/outputs",
                    "rule/instruct/interview/behavior 均遵循相同的序列化结构（name/type/inputs/output/raw_output 同层级）"
                ]
            },
            "experiment_flow": {
                "notes": [
                    "Schedule 按 DAG 顺序驱动仿真；针对 Agent 的节点会对命中的每个 Agent 并行执行 operator，而 Environment 选择器的节点则以单链路运行。",
                    "LLM Agent 的主要行为来自 instruct/interview operator：它们会结合 persona、state 与 FoV 数据调用大模型；自定义 behavior/rule 仅用于补充自动化步骤（如汇总问卷、执行清算）。",
                    "Agent Action 能力只在 instruct/interview 中通过 action_tags（或缺省开放全部）暴露给大模型，不再作为独立 operator 出现在 Schedule 中。",
                    "Step 最后一个节点的 converter 输出会累计成每一步的指标，请在 converter 中组织好结构化字段以便绘图或统计。"
                ]
            }
        }

        return {
            "selectors": selectors,
            "operators": {
                "builtins": operators_builtins,
                "rules": rules,
                "behaviors": behaviors,
            },
            "converters": converters,
            # actions / fovs 均来自环境能力聚合
            "actions": environment_capabilities["actions"],
            "fovs": environment_capabilities["fovs"],
            "environments": environments,
            "common": {
                "operator_common": {
                    "id": {"type": "string", "description": "操作符标识符（用于数据流引用）"},
                    "input_mapping": {
                        "type": "object",
                        "description": "参数映射：仅支持以 'j:' 开头的 JMESPath 表达式，例如 { param: 'j:operators.prev_op.output' }；非 'j:' 值视为字面量。并行 Agent 模式下，可用 'local.<op_id>' 引用当前 Agent 的结果，或使用 operators.<op_id>.by_agent/by_index/outputs 进行聚合访问。",
                        "additionalProperties": {"type": "string"},
                    },
                }
            },
            "guidelines": guidelines,
        }

    # ------------------------------ Builtins ------------------------------
    def _build_builtin_selectors(self) -> Dict[str, Any]:
        # 基于 libs/simengine/src/simengine/schedule.py 的实现梳理
        return {
            "all_agents": {
                "display_name": "All Agents",
                "description": "选择所有智能体",
                "schema": {"type": "object", "properties": {}, "additionalProperties": False},
            },
            "by_type": {
                "display_name": "By Social Type",
                "description": "按社会类型选择智能体",
                "schema": {
                    "type": "object",
                    "properties": {
                        "agent_type": {"type": "string"},
                    },
                    "required": ["agent_type"],
                    "additionalProperties": False,
                },
            },
            "by_archetype": {
                "display_name": "By Archetype",
                "description": "按执行原型选择智能体（如 llm/rule）",
                "schema": {
                    "type": "object",
                    "properties": {"archetype": {"type": "string"}},
                    "required": ["archetype"],
                    "additionalProperties": False,
                },
            },
            "by_id": {
                "display_name": "By ID",
                "description": "按 ID 精确选择智能体",
                "schema": {
                    "type": "object",
                    "properties": {
                        "agent_ids": {"type": "array", "items": {"type": "string"}},
                    },
                    "required": ["agent_ids"],
                    "additionalProperties": False,
                },
            },
            "environment": {
                "display_name": "Environment",
                "description": "选择环境作为操作对象（全局模式）",
                "schema": {"type": "object", "properties": {}, "additionalProperties": False},
            },
        }

    def _build_builtin_operators(self) -> Dict[str, Any]:
        # 定义可复用的 reasoning_stages schema
        reasoning_stages_schema = {
            "type": "array",
            "description": "推理阶段配置，定义Agent的认知流程",
            "items": {
                "type": "object",
                "properties": {
                    "name": {
                        "type": "string",
                        "description": "阶段名称（如 Observation, Reflection, Planning, Actions）"
                    },
                    "desc": {
                        "type": "string",
                        "description": "阶段描述，用于引导LLM理解该阶段的任务"
                    },
                },
                "required": ["name"],
                "additionalProperties": True
            }
        }

        return {
            "instruct": {
                "display_name": "Instruct",
                "description": "向 LLM 智能体下达指令（由 World.instruct_agent 执行，可通过 action_tags 控制可用动作能力）",
                "schema": {
                    "type": "object",
                    "properties": {
                        "instruction": {"type": "string"},
                        "fovs": {"type": "array", "items": {"type": "string"}},
                        "action_tags": {"type": "array", "items": {"type": "string"}},
                        "output_schema": {"type": "object", "description": "当提供时，LLM 输出将按此结构解析并暴露到 operators.<op_id>.output；原始模型输出保存在 operators.<op_id>.raw_output（以及 value）"},
                        "is_memory": {"type": "boolean"},
                        "reasoning_stages": reasoning_stages_schema,
                    },
                    "required": ["instruction"],
                    "additionalProperties": True,
                },
            },
            "interview": {
                "display_name": "Interview",
                "description": "访谈模式（由 World.interview_agent 执行）",
                "schema": {
                    "type": "object",
                    "properties": {
                        "question": {"type": "string", "description": "访谈问题文本"},
                        "fovs": {"type": "array", "items": {"type": "string"}},
                        "output_schema": {"type": "object", "description": "当提供时，访谈输出将按此结构解析并暴露到 operators.<op_id>.output；原始模型输出保存在 operators.<op_id>.raw_output（以及 value）"},
                        "reasoning_stages": reasoning_stages_schema,
                    },
                    "required": ["question"],
                    "additionalProperties": True,
                },
            },
        }

    def _build_builtin_converters(self) -> Dict[str, Any]:
        return {
            "jmespath": {
                "display_name": "JMESPath",
                "description": "使用 JMESPath 表达式从结果/世界状态聚合输出。表达式必须以 'j:' 开头；根上下文包含 operators/step_context/world/nodes/inputs/local/agent 等命名空间。并行 Agent 模式下，使用 operators.<op_id>.by_index/by_agent/outputs 或 local.<op_id> 访问。推荐用于在最后一个节点输出关键数值指标。",
                "schema": {
                    "type": "object",
                    "properties": {
                        "expression": {
                            "type": "string",
                            "description": "JMESPath 表达式（必须以 'j:' 开头）。例如：j:operators.my_rule.output.score"
                        }
                    },
                    "required": ["expression"],
                    "additionalProperties": False,
                },
            },
        }

    # ------------------------------ Dynamics ------------------------------
    async def _collect_rules_and_behaviors_async(self) -> tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        """从 Logics 模块收集 rules/behaviors 的参数 schema。"""
        rule_entries: List[Dict[str, Any]] = []
        behavior_entries: List[Dict[str, Any]] = []

        functions_meta = await self._logics.list_all_functions_meta_async()
        for fn in functions_meta:
            if not isinstance(fn, dict):
                continue
            kind = fn.get("logic_kind")
            if kind not in {"rule", "behavior"}:
                continue
            module_name = fn.get("module_name") or ""
            func_name = fn.get("func_name") or ""
            logic_id = self._build_logic_canonical_id(module_name, kind, func_name)
            entry = {
                "id": logic_id,
                "canonical_id": logic_id,
                "module": module_name,
                "func_name": func_name,
                "name": fn.get("name") or fn.get("func_name") or "",
                "description": fn.get("description") or "",
                "schema": self._parameters_to_schema(fn.get("parameters") or []),
                "logic_kind": kind,
                "display_name": fn.get("name") or fn.get("func_name") or "",
                "tags": fn.get("tags") or [],
            }
            if kind == "rule":
                rule_entries.append(entry)
            else:
                behavior_entries.append(entry)
        return rule_entries, behavior_entries

    def _collect_environment_capabilities(self) -> Dict[str, List[Dict[str, Any]]]:
        """收集环境能力（规则 / 行为 / 动作 / FoV），并转换为统一结构。"""

        aggregated: Dict[str, List[Dict[str, Any]]] = {
            "rules": [],
            "behaviors": [],
            "actions": [],
            "fovs": [],
        }

        for info in self._environments.list_types().values():
            env_type = info.type
            capabilities = info.capabilities
            description = info.description

            # 提取环境描述中的使用模式信息
            usage_patterns = self._extract_usage_patterns(description)

            for action in capabilities.get("actions", []):
                canonical_id = f"env.{action['func_name']}"
                aggregated["actions"].append(
                    {
                        "canonical_id": canonical_id,
                        "name": action["name"],
                        "display_name": action["name"],
                        "description": action.get("description") or "",
                        "environment_type": env_type,
                        "usage_patterns": usage_patterns,
                        "usage_notes": self._extract_usage_notes(action.get("description", "")),
                        "schema": action.get("parameters_schema") or {
                            "type": "object",
                            "properties": {},
                            "additionalProperties": True,
                        },
                        "tags": action.get("tags", []),
                        "source": "environment",
                        "kind": "action",
                    }
                )

            for rule in capabilities.get("rules", []):
                canonical_id = f"env.{rule['func_name']}"
                aggregated["rules"].append(
                    {
                        "id": canonical_id,
                        "canonical_id": canonical_id,
                        "module": None,
                        "func_name": rule["func_name"],
                        "name": rule["name"],
                        "display_name": rule["name"],
                        "description": rule.get("description") or "",
                        "schema": rule.get("parameters_schema") or {
                            "type": "object",
                            "properties": {},
                            "additionalProperties": True,
                        },
                        "tags": rule.get("tags", []),
                        "logic_kind": "rule",
                        "environment_type": env_type,
                        "usage_patterns": usage_patterns,
                        "usage_notes": self._extract_usage_notes(rule.get("description", "")),
                        "source": "environment",
                    }
                )

            for behavior in capabilities.get("behaviors", []):
                canonical_id = f"env.{behavior['func_name']}"
                aggregated["behaviors"].append(
                    {
                        "id": canonical_id,
                        "canonical_id": canonical_id,
                        "module": None,
                        "func_name": behavior["func_name"],
                        "name": behavior["name"],
                        "display_name": behavior["name"],
                        "description": behavior.get("description") or "",
                        "schema": behavior.get("parameters_schema") or {
                            "type": "object",
                            "properties": {},
                            "additionalProperties": True,
                        },
                        "tags": behavior.get("tags", []),
                        "logic_kind": "behavior",
                        "environment_type": env_type,
                        "usage_patterns": usage_patterns,
                        "usage_notes": self._extract_usage_notes(behavior.get("description", "")),
                        "source": "environment",
                    }
                )

            for fov in capabilities.get("fovs", []):
                canonical_id = f"env.{fov['func_name']}"
                aggregated["fovs"].append(
                    {
                        "canonical_id": canonical_id,
                        "name": fov["name"],
                        "display_name": fov["name"],
                        "description": fov.get("description") or "",
                        "environment_type": env_type,
                        "usage_patterns": usage_patterns,
                        "usage_notes": self._extract_usage_notes(fov.get("description", "")),
                        "source": "environment",
                    }
                )

        return aggregated

    def _collect_environment_metadata(self) -> Dict[str, Any]:
        """聚合环境类型及 FoV 元数据。"""

        types: List[Dict[str, Any]] = []
        for info in self._environments.list_types().values():
            types.append(
                {
                    "type": info.type,
                    "display_name": info.display_name,
                    "description": info.description,
                    "fovs": info.fovs,
                    "capabilities": info.capabilities,
                    "agent_managed_fields_schema": info.agent_managed_fields_schema,
                    "builtin_state_fields": info.builtin_state_fields,
                }
            )

        return {"types": types}

    def _build_logic_canonical_id(self, module: str, kind: str, func_name: str) -> str:
        """生成统一的逻辑函数 canonical id。"""

        if not module or not func_name:
            return ""
        return f"{module}.{func_name}"

    # ------------------------------ Environment Usage Helpers ------------------------------
    def _extract_usage_patterns(self, description: str) -> List[str]:
        """从环境描述中提取使用模式信息"""
        patterns = []
        if "使用模式" in description:
            # 提取使用模式段落
            usage_start = description.find("使用模式")
            if usage_start != -1:
                usage_section = description[usage_start:]
                # 简单的文本分割逻辑
                lines = usage_section.split('\n')
                for line in lines:
                    line = line.strip()
                    if line and line[0].isdigit():
                        patterns.append(line)
        return patterns

    def _extract_usage_notes(self, capability_desc: str) -> List[str]:
        """从能力描述中提取使用说明"""
        notes = []
        if "使用说明" in capability_desc:
            notes_start = capability_desc.find("使用说明")
            if notes_start != -1:
                notes_section = capability_desc[notes_start:]
                lines = notes_section.split('\n')
                for line in lines:
                    line = line.strip()
                    if line.startswith('-'):
                        notes.append(line[1:].strip())
        return notes

    # ------------------------------ Helpers ------------------------------
    def _parameters_to_schema(self, params: List[Dict[str, Any]]) -> Dict[str, Any]:
        """将 LogicsService 的参数元数据转为简化 JSON Schema。排除注入参数。"""
        properties: Dict[str, Any] = {}
        required: List[str] = []
        for p in params:
            if p.get("is_injected"):
                continue
            name = p.get("name")
            if not name or not isinstance(name, str):
                continue
            json_type = self._map_annotation_to_json_type(p.get("type"))
            prop_schema: Dict[str, Any] = {"type": json_type}
            if "default" in p:
                prop_schema["default"] = p["default"]
            properties[name] = prop_schema
            if not p.get("optional"):
                required.append(name)

        schema: Dict[str, Any] = {"type": "object", "properties": properties, "additionalProperties": True}
        if required:
            schema["required"] = required
        return schema

    def _map_annotation_to_json_type(self, annotation: Optional[str]) -> str:
        if not annotation:
            return "string"
        lowered = str(annotation).lower()
        # 常见 Python 注解到 JSON Schema 的粗略映射
        if any(k in lowered for k in ["int", "integer"]):
            return "integer"
        if any(k in lowered for k in ["float", "number", "decimal"]):
            return "number"
        if "bool" in lowered:
            return "boolean"
        if any(k in lowered for k in ["list", "tuple", "sequence", "typing.list", "typing.tuple", "list["]):
            return "array"
        if any(k in lowered for k in ["dict", "mapping", "mapping[", "dict["]):
            return "object"
        if "any" in lowered:
            return "object"
        if "str" in lowered or "text" in lowered:
            return "string"
        return "string"
