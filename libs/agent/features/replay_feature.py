"""
ReplayFeature - 任务自动化回放系统

将LLM的"探索-利用"模式转化为高效的任务自动化：
- 探索：LLM首次执行复杂任务，探索成功路径
- 利用：将成功路径固化为可复用的Replay，跳过中间推理

核心功能：
1. create_replay: 创建可复用的任务模板
2. run_replay: 执行已保存的任务模板
3. list_replays: 列出所有可用的Replay
4. get_history_as_replay_steps: 从历史记录生成Replay模板
"""

import json
import time
import asyncio
import logging
import secrets
import string
import re
import os
import yaml
from collections import deque
from typing import Dict, Any, List, Optional, AsyncGenerator, Tuple, Union
from dataclasses import dataclass, field

from my_act.base_feature import BaseFeature
from my_act.agent_components import FeatureSetupContext, FeatureStateManager
from my_act.types import Tool, StructuredThoughtChunk as ThoughtChunk
from my_act.turn_types import PayloadChunk

logger = logging.getLogger(__name__)


@dataclass
class ReplayStep:
    """Replay中的单个执行步骤"""
    id: str
    tool: str
    params: Dict[str, Any]
    type: str = "tool"  # 步骤类型: 'tool', 'condition', 'loop'
    description: str = ""
    dependencies: List[str] = field(default_factory=list)
    verify: Optional[Dict[str, Any]] = None  # 验证配置
    wait_before: float = 0.0  # 执行前等待时间（秒）
    wait_after: float = 0.1   # 执行后等待时间（秒），默认0.1秒
    timeout: Optional[float] = None  # 执行超时时间（秒）
    disabled: bool = False  # 是否禁用此步骤


@dataclass
class Replay:
    """可执行的任务模板"""
    id: str
    name: str
    description: str
    steps: List[ReplayStep]
    input_schema: Dict[str, Any] = field(default_factory=dict)
    created_at: float = field(default_factory=time.time)
    return_last_output: bool = False  # 是否在结果中包含最后一步的输出


class ReplayFeature(BaseFeature):
    """任务自动化回放Feature"""

    def __init__(self):
        super().__init__("replay_automation")
        self._logger = logging.getLogger(__name__)
        self._external_replays: List[Replay] = []
        # 内存中的会话历史：conversation_id -> List[action_record]
        self._conv_histories: Dict[str, List[Dict[str, Any]]] = {}
        # 最近活跃的 conversation_id（用于工具侧默认选择）
        self._last_conversation_id: Optional[str] = None

    def _generate_short_id(self, length: int = 8) -> str:
        """生成短ID用于Replay标识"""
        alphabet = string.ascii_lowercase + string.digits
        return ''.join(secrets.choice(alphabet) for _ in range(length))

    def _get_index(self) -> Dict[str, Any]:
        """获取Replay索引"""
        idx = self.agent_state.load("replay.index") or {}
        idx.setdefault("id_to_name", {})
        idx.setdefault("name_to_ids", {})
        return idx

    def _save_index(self, idx: Dict[str, Any]) -> None:
        """保存Replay索引"""
        self.agent_state.save("replay.index", idx)

    def _index_add(self, replay_id: str, name: str) -> None:
        """添加Replay到索引，name重名时最新的排在前面"""
        idx = self._get_index()
        idx["id_to_name"][replay_id] = name
        ids = idx["name_to_ids"].get(name, [])
        # 最新的放前面
        ids = [replay_id] + [i for i in ids if i != replay_id]
        idx["name_to_ids"][name] = ids
        self._save_index(idx)

    def _find_replay_identifier(self, identifier: str) -> Optional[str]:
        """identifier 可以是 id 或 name。若为 name，返回最新的 id"""
        # 先当作 id 查找
        data = self.agent_state.load(f"replay.{identifier}")
        if data:
            return identifier
        # 当作 name 查找
        idx = self._get_index()
        ids = idx["name_to_ids"].get(identifier, [])
        return ids[0] if ids else None

    def _load_replay_by_identifier(self, identifier: str) -> Optional[Replay]:
        """通过id或name加载Replay，优先从外部只读源加载"""
        # 优先在外部只读replays中查找
        for replay in self._external_replays:
            if replay.id == identifier or replay.name == identifier:
                return replay

        # 然后在agent_state中查找
        rid = self._find_replay_identifier(identifier)
        if not rid:
            return None
        replay_data = self.agent_state.load(f"replay.{rid}")
        if not replay_data:
            return None

        steps = []
        for step_dict in replay_data.get("steps", []):
            # 处理向后兼容性：将 tool_name 转换为 tool
            if 'tool_name' in step_dict and 'tool' not in step_dict:
                step_dict['tool'] = step_dict.pop('tool_name')

            # 过滤掉 ReplayStep 不接受的参数
            valid_step_dict = {
                key: value for key, value in step_dict.items()
                if key in {'id', 'tool', 'params', 'type', 'description', 'dependencies', 'verify', 'wait_before', 'wait_after', 'timeout', 'disabled'}
            }
            steps.append(ReplayStep(**valid_step_dict))
        return Replay(
            id=replay_data["id"],
            name=replay_data["name"],
            description=replay_data["description"],
            steps=steps,
            input_schema=replay_data.get("input_schema", {}),
            created_at=replay_data.get("created_at", time.time()),
            return_last_output=replay_data.get("return_last_output", False),
        )

    def _save_replay(self, replay: Replay) -> None:
        """保存Replay到agent_state"""
        replay_data = {
            "id": replay.id,
            "name": replay.name,
            "description": replay.description,
            "steps": [step.__dict__ for step in replay.steps],
            "input_schema": replay.input_schema,
            "created_at": replay.created_at,
            "return_last_output": replay.return_last_output
        }
        # 保存到 agent_state，使用短ID作为键
        self.agent_state.save(f"replay.{replay.id}", replay_data)
        # 更新索引
        self._index_add(replay.id, replay.name)

    def _check_replay_availability(self, replay: Replay) -> Dict[str, Any]:
        """检查Replay的所有工具是否可用"""
        if not hasattr(self, 'tool_registry') or not self.tool_registry:
            return {"available": False, "missing_tools": ["工具注册表未初始化"]}

        all_tools = self.tool_registry.get_all_tools()
        available_tool_names = {tool.name for tool in all_tools}

        required_tools = {step.tool for step in replay.steps}
        missing_tools = required_tools - available_tool_names

        return {
            "available": len(missing_tools) == 0,
            "missing_tools": list(missing_tools)
        }

    def _get_all_replays(self) -> List[Replay]:
        """获取所有Replays (合并外部和内部)"""
        # 1. 从 agent_state 加载
        idx = self._get_index()
        replays_map = {}
        for replay_id, name in idx["id_to_name"].items():
            try:
                # 使用 _load_replay_by_identifier 来避免重复加载外部replay
                replay = self._load_replay_by_identifier(replay_id)
                if replay and not any(ext_replay.id == replay.id for ext_replay in self._external_replays):
                    replays_map[replay.id] = replay
            except Exception as e:
                self._logger.warning(f"Failed to load state replay {replay_id}: {e}")

        # 2. 添加外部 replays
        for replay in self._external_replays:
            replays_map[replay.id] = replay

        all_replays = list(replays_map.values())
        # 按创建时间倒序排列
        all_replays.sort(key=lambda r: r.created_at, reverse=True)
        return all_replays

    def _load_imported_replays(self):
        """从特定目录自动加载 Replay 文件."""
        self._logger.info("Scanning for imported replays...")
        import_dir = "replays/automa_imports"

        if not os.path.isdir(import_dir):
            self._logger.info(f"Import directory '{import_dir}' not found. Creating it.")
            os.makedirs(import_dir, exist_ok=True)
            return

        for filename in os.listdir(import_dir):
            if filename.endswith(('.json', '.yml', '.yaml')):
                file_path = os.path.join(import_dir, filename)
                try:
                    with open(file_path, 'r', encoding='utf-8') as f:
                        replay_data = yaml.safe_load(f)

                    if not isinstance(replay_data, dict) or not all(k in replay_data for k in ['name', 'description', 'steps']):
                        self._logger.warning(f"Skipping invalid replay file {filename}: missing required keys or not a dictionary.")
                        continue

                    steps = []
                    for step_dict in replay_data.get("steps", []):
                        # 处理向后兼容性：将 tool_name 转换为 tool
                        if 'tool_name' in step_dict and 'tool' not in step_dict:
                            step_dict['tool'] = step_dict.pop('tool_name')

                        # 过滤掉 ReplayStep 不接受的参数
                        valid_step_dict = {
                            key: value for key, value in step_dict.items()
                            if key in {'id', 'tool', 'params', 'type', 'description', 'dependencies', 'verify', 'wait_before', 'wait_after', 'timeout', 'disabled'}
                        }
                        steps.append(ReplayStep(**valid_step_dict))
                    replay = Replay(
                        id=replay_data.get('id', self._generate_short_id()),
                        name=replay_data['name'],
                        description=replay_data['description'],
                        steps=steps,
                        input_schema=replay_data.get("input_schema", {}),
                        created_at=replay_data.get("created_at", time.time()),
                        return_last_output=replay_data.get("return_last_output", False),
                    )

                    self._external_replays.append(replay)
                    self._logger.info(f"Successfully auto-loaded replay '{replay.name}' from {filename}")

                except Exception as e:
                    self._logger.error(f"Failed to load replay from {filename}: {e}")

    def update_tool_registry(self, new_tool_registry):
        """更新工具注册表引用 - 用于解决MCP工具延迟加载问题"""
        if new_tool_registry and hasattr(new_tool_registry, 'get_all_tools'):
            old_count = len(self.tool_registry.get_all_tools()) if self.tool_registry else 0
            self.tool_registry = new_tool_registry
            new_count = len(self.tool_registry.get_all_tools())
            # print(f"[DEBUG] ReplayFeature工具注册表已更新: {old_count} -> {new_count} 个工具")
            return True
        return False

    async def _setup(self, context: FeatureSetupContext) -> None:
        """Agent级别初始化"""
        self._logger.info("🎬 ReplayFeature初始化...")

        # 保存Agent级别组件
        self.tool_registry = context.tool_registry
        self.llm_client = context.llm_client
        self.agent_state = context.agent_state

        # 自动加载导入的 Replays
        self._load_imported_replays()

        # 工具函数定义（闭包，可以访问self）
        def create_replay(name: str, description: str, steps, input_schema = None, return_last_output = False) -> str:
            """创建新的Replay"""
            if input_schema is None:
                input_schema = {}

            # 处理return_last_output参数：可能是字符串或布尔值
            if isinstance(return_last_output, str):
                return_last_output = return_last_output.lower() in ['true', '1', 'yes']
            elif not isinstance(return_last_output, bool):
                return_last_output = bool(return_last_output)

            # 详细调试参数接收情况
            print(f"[DEBUG create_replay] Called with:")
            print(f"  name (type={type(name)}): {repr(name)}")
            print(f"  description (type={type(description)}): {repr(description)}")
            print(f"  steps (type={type(steps)}): {repr(steps)}")
            print(f"  input_schema (type={type(input_schema)}): {repr(input_schema)}")
            print(f"  return_last_output (type={type(return_last_output)}): {repr(return_last_output)}")

            # 处理steps参数：可能是字符串或列表
            if isinstance(steps, str):
                # print(f"[DEBUG] Parsing steps from JSON string")
                try:
                    import json
                    steps = json.loads(steps)
                    # print(f"[DEBUG] Successfully parsed steps: {repr(steps)}")
                except (json.JSONDecodeError, TypeError) as e:
                    # print(f"[DEBUG] JSON parsing failed: {e}")
                    return f"❌ 错误：无法解析steps JSON: {steps}"

            # 处理input_schema参数：可能是字符串或字典
            if isinstance(input_schema, str):
                # print(f"[DEBUG] Parsing input_schema from JSON string")
                try:
                    import json
                    input_schema = json.loads(input_schema)
                    # print(f"[DEBUG] Successfully parsed input_schema: {repr(input_schema)}")
                except (json.JSONDecodeError, TypeError) as e:
                    # print(f"[DEBUG] JSON parsing failed for input_schema: {e}")
                    return f"❌ 错误：无法解析input_schema JSON: {input_schema}"

            # 验证steps参数
            if not steps or not isinstance(steps, list):
                # print(f"[DEBUG create_replay] Steps validation failed: empty={not steps}, not_list={not isinstance(steps, list)}")
                return "❌ 错误：steps必须是非空列表"

            # 转换为ReplayStep对象
            replay_steps = []
            for i, step_dict in enumerate(steps):
                if not isinstance(step_dict, dict):
                    return f"❌ 错误：步骤{i}必须是字典格式"

                # 验证必需字段（id现在是可选的）
                required_fields = ['tool', 'params']
                for field in required_fields:
                    if field not in step_dict:
                        return f"❌ 错误：步骤{i}缺少必需字段'{field}'"

                # 自动生成id（如果没有提供）
                step_id = step_dict.get('id') or f"step_{i+1}"

                step = ReplayStep(
                    id=step_id,
                    tool=step_dict['tool'],
                    params=step_dict['params'],
                    description=step_dict.get('description', ''),
                    dependencies=step_dict.get('dependencies', []),
                    verify=step_dict.get('verify'),  # 新增验证配置
                    wait_before=float(step_dict.get('wait_before', 0.0)),
                    wait_after=float(step_dict.get('wait_after', 0.1)),
                    timeout=float(step_dict['timeout']) if step_dict.get('timeout') is not None else None,
                    disabled=bool(step_dict.get('disabled', False))  # 添加disabled属性支持
                )
                replay_steps.append(step)

            # 验证依赖关系
            step_ids = {step.id for step in replay_steps}
            for step in replay_steps:
                for dep in step.dependencies:
                    if dep not in step_ids:
                        return f"❌ 错误：步骤'{step.id}'依赖不存在的步骤'{dep}'"

            # 创建Replay对象（分配短ID）
            replay_id = self._generate_short_id()
            replay = Replay(
                id=replay_id,
                name=name,
                description=description,
                steps=replay_steps,
                input_schema=input_schema,
                return_last_output=return_last_output
            )

            # 保存到agent_state
            self._save_replay(replay)

            return f"✅ Replay '{name}' (ID: {replay_id}) 创建成功，包含{len(steps)}个步骤"

        async def run_replay(**kwargs) -> str:
            """执行Replay"""
            # 检查工具注册表状态
            if not hasattr(self, 'tool_registry') or not self.tool_registry:
                return "❌ 错误：工具注册表未初始化，请重新启动系统"

            # print(f"[DEBUG] run_replay: 工具注册表状态正常，共有 {len(self.tool_registry.get_all_tools())} 个工具")

            # 提取标准参数
            name = kwargs.get('name')
            params = kwargs.get('params', {})

            if not name:
                return "❌ 错误：缺少必需参数 'name'"

            # 直接使用结构化参数，不需要JSON解析
            if params is None:
                params = {}

            # Ensure params is a dict - handle case where params might be a string
            if isinstance(params, str):
                try:
                    params = json.loads(params)
                except (json.JSONDecodeError, TypeError):
                    return f"❌ 错误：无法解析params JSON: {params}"
            elif not isinstance(params, dict):
                return f"❌ 错误：params必须是字典类型，收到：{type(params)}"

            # Merge keyword arguments - 移除name和params避免冲突
            filtered_kwargs = {k: v for k, v in kwargs.items() if k not in ['name', 'params']}
            if filtered_kwargs:
                params.update(filtered_kwargs)

            # 加载Replay
            replay = self._load_replay_by_identifier(name)
            if not replay:
                return f"❌ 错误：Replay '{name}' 不存在"

            # 🔧 重要修复：使用保存的agent_context访问正确的工具注册表
            tool_registry_to_use = None
            if hasattr(self, '_agent_context') and self._agent_context and hasattr(self._agent_context, 'tool_registry') and self._agent_context.tool_registry:
                tool_registry_to_use = self._agent_context.tool_registry
                # print(f"[DEBUG] 使用agent_context的工具注册表执行Replay，包含 {len(self._agent_context.tool_registry.get_all_tools())} 个工具")
            else:
                # 回退到初始化时的工具注册表
                tool_registry_to_use = self.tool_registry
                # print(f"[DEBUG] 回退到feature初始化时的工具注册表执行Replay，包含 {len(self.tool_registry.get_all_tools())} 个工具")

            # 预执行检查：如果包含浏览器自动化相关工具且未显式包含 browser_init，则提示先初始化浏览器
            browser_tools = {
                "navigate", "click", "type", "wait", "get_content",
                "find_selector", "random_scroll", "save_content_as_markdown", "solve_captcha"
            }
            has_browser_steps = any(step.tool in browser_tools for step in replay.steps)
            has_browser_init = any(step.tool == "browser_init" for step in replay.steps)

            # 执行Replay并汇总结果
            result_summary = []
            had_errors = False

            if has_browser_steps and not has_browser_init:
                result_summary.append("⚠️ 提示：该 Replay 包含浏览器操作，但未包含 browser_init。请确保在运行之前已通过独立步骤初始化浏览器（browser_init），并在全部任务结束后再手动关闭（browser_close）。")
            last_output = None
            async for event in self._execute_replay_core(replay, params, tool_registry_to_use):
                if event["type"] == "start":
                    result_summary.append(f"开始执行Replay '{replay.name}'...")
                elif event["type"] == "step_complete":
                    result_summary.append(f"✅ 步骤 {event['step_id']} 完成")
                elif event["type"] == "error" or event["type"] == "step_error":
                    had_errors = True
                    if event["type"] == "step_error":
                        result_summary.append(f"❌ 步骤 {event.get('step_id','?')} 失败：{event['error']}")
                    else:
                        result_summary.append(f"❌ 执行中出现错误：{event['error']}")
                elif event["type"] == "complete":
                    result_summary.append(f"🎉 全部{event['total_steps']}个步骤执行完成")
                    # 如果有错误，追加错误汇总与建议
                    errors = event.get("errors") or []
                    if had_errors or errors:
                        result_summary.append("\n⚠️ 执行过程中存在失败的步骤，请检查上面的失败记录。")
                        # 提示可用的登录类 Replay（若存在）
                        try:
                            available = self._get_all_replays()
                            login_like = [r for r in available if any(k in (r.name + " " + r.description).lower() for k in ["login", "signin", "登录"])][:3]
                            if login_like:
                                names = ", ".join(r.name for r in login_like)
                                result_summary.append(f"💡 若与登录态有关，可先运行登录 Replay：{names}，再重试当前任务。")
                        except Exception:
                            pass
                    # 检查是否需要包含最后一步的输出
                    if "last_output" in event:
                        last_output = event["last_output"]

            final_result = "\n".join(result_summary)
            if last_output is not None:
                final_result += f"\n\n最后一步输出：\n{self._result_to_string(last_output)}"

            return final_result

        async def list_replays(**kwargs) -> str:
            """列出所有可用的Replays"""
            # 忽略任何传入的参数，因为此工具不需要参数
            if kwargs:
                pass
                # print(f"[DEBUG] list_replays received unexpected parameters: {kwargs}")
                # 可以选择返回警告，但为了用户体验，我们忽略并继续执行

            replays = self._get_all_replays()
            if not replays:
                return "📋 当前没有保存的Replays"

            result_lines = [f"📋 共找到 {len(replays)} 个Replays："]
            for replay in replays:
                # 移除不准确的工具可用性检查，直接显示所有 replays
                result_lines.append(f"✅ {replay.name} (ID: {replay.id}): {replay.description}")

                # 添加基本统计信息
                result_lines.extend([
                    f"   📊 步骤数: {len(replay.steps)}",
                    f"   🕒 创建时间: {time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(replay.created_at))}",
                    f"   📤 返回最后输出: {'是' if replay.return_last_output else '否'}",
                ])

            return "\n".join(result_lines)

        async def get_replay_details(name: str) -> str:
            """获取Replay的详细信息"""
            replay = self._load_replay_by_identifier(name)
            if not replay:
                return f"❌ 错误：Replay '{name}' 不存在"

            lines = [
                f"🎬 Replay: {replay.name} (ID: {replay.id})",
                f"📝 描述: {replay.description}",
                f"🕒 创建时间: {time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(replay.created_at))}",
                f"📊 步骤数: {len(replay.steps)}",
                f"📤 返回最后输出: {'是' if replay.return_last_output else '否'}",
                "\n🚫 重要原则：请勿手动逐步执行下面的步骤。优先使用 run_replay(name, params) 一次性运行。",
                "   只有在已运行 Replay 仍失败且无法完成修复时，才可按步骤逐一调试执行。",
            ]

            # Enhanced parameter information with clear examples
            if replay.input_schema and replay.input_schema.get('properties'):
                lines.append("📥 必需的输入参数:")
                properties = replay.input_schema.get('properties', {})
                required = replay.input_schema.get('required', [])

                for param_name, param_info in properties.items():
                    required_mark = "🔴 必需" if param_name in required else "🟡 可选"
                    param_type = param_info.get('type', 'any')
                    param_desc = param_info.get('description', '无描述')
                    lines.append(f"   • {param_name} ({param_type}) - {required_mark}: {param_desc}")

                # Add critical instruction for AI to ask user for parameters
                lines.append("\n🚨 重要提示:")
                lines.append("   在运行此Replay之前，除非用户已经提供或者你的记忆中有相应的参数，你必须向用户询问所有必需参数的具体值，才能使用replay来执行！")
                lines.append("   不要使用模板值如 <user_provided_username_value>，而应该询问用户提供实际的值。")

                # Add usage example
                lines.append("\n💡 运行示例:")
                example_params = {param: f"<user_provided_{param}_value>" for param in properties.keys()}
                lines.append(f"   run_replay(name='{replay.name}', params={json.dumps(example_params, ensure_ascii=False)})")

                lines.append("\n⚠️  运行指引:")
                lines.append("   1) 如果是浏览器类 Replay，请先完成 browser_init，任务全部结束后再统一 browser_close")
                lines.append("   2) 若页面需要登录，先运行登录类 Replay，再运行业务 Replay")
                lines.append("   3) 使用 run_replay 一次性执行（请勿手动逐步执行下面步骤）")
                lines.append("   4) 如果 run_replay 失败，先根据错误信息修复；仅在无法修复时，再按步骤逐一调试执行")
            else:
                lines.append("📥 输入参数: 无需参数")
                lines.append(f"\n💡 运行示例: run_replay(name='{replay.name}', params={{}})")

            lines.append("\n🔄 执行步骤（仅用于检查/调试，正常请用 run_replay）:")
            for i, step in enumerate(replay.steps, 1):
                dep_str = f" (依赖: {', '.join(step.dependencies)})" if step.dependencies else ""
                verify_str = f" [验证: {step.verify['pattern']}]" if step.verify else ""
                lines.append(f"  {i}. [{step.id}] {step.tool}{dep_str}{verify_str}")
                if step.description:
                    lines.append(f"     {step.description}")

            return "\n".join(lines)

        async def get_history_as_replay_steps(turn_count: int = 1) -> str:
            """从最近的操作历史生成Replay步骤模板"""
            # 参数类型处理：确保turn_count是整数
            if isinstance(turn_count, str):
                try:
                    turn_count = int(turn_count)
                except (ValueError, TypeError):
                    turn_count = 1

            # 从agent_state获取最近活跃会话的历史记录
            if not self._last_conversation_id:
                return "📋 当前没有会话历史记录"

            history_key = f"history.{self._last_conversation_id}"
            history_records = self.agent_state.load(history_key) or []

            if not history_records:
                return "📋 当前会话没有操作历史记录"

            # 取最近的记录，限制turn_count
            recent_records = history_records[-turn_count*3:] if turn_count > 0 else history_records[-3:]

            if not recent_records:
                return "📋 没有找到可用的历史记录"

            # 生成步骤模板
            steps = []
            for i, record in enumerate(recent_records, 1):
                step_id = f"step_{i}"
                tool_name = record.get("tool_name", "unknown_tool")
                params = record.get("params", {})
                description = record.get("description", f"执行{tool_name}工具")

                # 为参数添加模板化
                templated_params = {}
                for key, value in params.items():
                    if isinstance(value, str) and key in ["query", "search_query", "text", "content"]:
                        templated_params[key] = "{{flow_input.search_query}}"
                    else:
                        templated_params[key] = value

                step = {
                    "id": step_id,
                    "tool": tool_name,  # 使用统一的tool字段
                    "params": templated_params,
                    "description": description,
                    "dependencies": []  # 不自动添加依赖，让用户手动指定
                }
                steps.append(step)

            return f"📋 基于最近操作历史生成的步骤模板：\n{json.dumps(steps, indent=2, ensure_ascii=False)}"

        # 注册工具
        tools = [
            Tool(
                name="create_replay",
                description="""创建一个由多个工具调用步骤组成的自动化任务模板。每个步骤可以引用前面步骤的输出结果，支持参数模板化。

⚡ **步骤配置格式**:
```json
[
  {
    "id": "step_1",           // 可选，未提供时自动生成 step_1, step_2...
    "tool": "tool_name",      // 必需，要调用的工具名称
    "params": {               // 必需，工具参数
      "param1": "value1",
      "param2": "{{flow_input.user_input}}"  // 模板：引用输入参数
    },
    "description": "...",     // 可选，步骤描述
    "dependencies": [],        // 可选，依赖的前序步骤ID列表
    "verify": {               // 可选，验证配置
      "type": "regex",
      "pattern": "Error:|Failed:",
      "match_indicates": "failure"
    },
    "wait_before": 0.5,       // 可选，执行前等待时间（秒）
    "wait_after": 1.0,        // 可选，执行后等待时间（秒，默认0.1）
    "timeout": 10.0           // 可选，执行超时时间（秒）
  }
]
```

🔧 **验证配置**:
- `type`: "regex" (目前仅支持正则验证)
- `pattern`: 正则表达式模式
- `match_indicates`: "success" 或 "failure" - 匹配模式表示成功还是失败
- `flags`: ["IGNORECASE"] 等正则标志 (可选)

🔗 **参数模板语法**:
- `{{flow_input.参数名}}`: 引用Replay输入参数
- `{{step_id.output.字段名}}`: 引用前序步骤的输出结果
- `{{路径 | default:"默认值"}}`: 设置默认值

📋 **input_schema格式** (完整JSON Schema):
```json
{
  "type": "object",
  "properties": {
    "param_name": {
      "type": "string|integer|number|boolean|object|array",
      "description": "参数说明"
    }
  },
  "required": ["必需参数名"]
}
```

💡 **最佳实践**:
- 使用有意义的步骤ID便于引用
- 合理设置依赖关系避免不必要的串行执行
- 参数模板化让Replay更加通用
- 使用verify验证关键步骤的执行结果
- 设置return_last_output获取最后一步的输出

🌐 **浏览器自动化**:
- 避免使用临时ID(ref=e23)，使用稳定选择器（CSS、文本、属性、XPath等）
- 设置合理的wait_after等待页面响应
- 关键步骤设置timeout避免无限等待""",
                params={
                    "type": "object",
                    "properties": {
                        "name": {
                            "type": "string",
                            "description": "Replay的唯一名称，用于标识和调用此任务模板"
                        },
                        "description": {
                            "type": "string",
                            "description": "Replay的功能描述，说明此模板的用途和功能"
                        },
                        "steps": {
                            "type": ["array", "string"],
                            "description": """执行步骤数组，支持JSON数组或JSON字符串格式""",
                            "items": {
                                "type": "object",
                                "properties": {
                                    "id": {
                                        "type": "string",
                                        "description": "步骤的唯一标识符（可选，未提供时自动生成step_1、step_2...）"
                                    },
                                    "tool": {
                                        "type": "string",
                                        "description": "要调用的工具名称（必需）"
                                    },
                                    "params": {
                                        "type": "object",
                                        "description": "传递给工具的参数对象（必需），支持模板语法如{{flow_input.参数名}}或{{step_id.output.字段名}}",
                                        "additionalProperties": True
                                    },
                                    "description": {
                                        "type": "string",
                                        "description": "步骤的描述说明（可选）"
                                    },
                                    "dependencies": {
                                        "type": "array",
                                        "description": "依赖的前序步骤ID列表（可选），用于控制执行顺序",
                                        "items": {
                                            "type": "string"
                                        }
                                    },
                                    "verify": {
                                        "type": "object",
                                        "description": "验证配置（可选），用于验证步骤执行结果",
                                        "properties": {
                                            "type": {
                                                "type": "string",
                                                "description": "验证类型，目前支持'regex'"
                                            },
                                            "pattern": {
                                                "type": "string",
                                                "description": "正则表达式模式"
                                            },
                                            "match_indicates": {
                                                "type": "string",
                                                "description": "'success'或'failure' - 匹配模式表示成功还是失败"
                                            },
                                            "flags": {
                                                "type": "array",
                                                "description": "正则标志如['IGNORECASE']",
                                                "items": {"type": "string"}
                                            }
                                        },
                                        "additionalProperties": False
                                    },
                                    "wait_before": {
                                        "type": "number",
                                        "description": "执行前等待时间（秒）",
                                        "default": 0.0
                                    },
                                    "wait_after": {
                                        "type": "number",
                                        "description": "执行后等待时间（秒）",
                                        "default": 0.1
                                    },
                                    "timeout": {
                                        "type": "number",
                                        "description": "执行超时时间（秒）"
                                    }
                                },
                                "required": ["tool", "params"],
                                "additionalProperties": False
                            }
                        },
                        "input_schema": {
                            "type": ["object", "string"],
                            "description": """输入参数的完整JSON Schema定义（可选）
示例:
{
  "type": "object",
  "properties": {
    "search_term": {"type": "string", "description": "搜索关键词"},
    "max_results": {"type": "integer", "description": "最大结果数"}
  },
  "required": ["search_term"]
}""",
                            "additionalProperties": True
                        },
                        "return_last_output": {
                            "type": ["boolean", "string"],
                            "description": "是否在结果中包含最后一步的输出（可选，默认false）",
                            "default": False
                        }
                    },
                    "required": ["name", "description", "steps"],
                    "additionalProperties": False
                },
                func=create_replay,
                required_params=["name", "description", "steps"]
            ),
            Tool(
                name="run_replay",
                description="执行已保存的Replay任务。重要：如果Replay需要输入参数，必须先向用户询问具体值，然后在params中提供实际值（不是模板变量）。",
                params={
                    "type": "object",
                    "properties": {
                        "name": {
                            "type": "string",
                            "description": "要执行的Replay名称或ID"
                        },
                        "params": {
                            "type": "object",
                            "description": "执行参数对象。如果Replay的input_schema定义了必需参数，必须先询问用户获得实际值，然后在此对象中提供。例如：{\"username\": \"user_provided_username\", \"password\": \"user_provided_password\"}。绝不要使用模板值如{{flow_input.xxx}}。",
                            "additionalProperties": True
                        }
                    },
                    "required": ["name"],
                    "additionalProperties": True
                },
                func=run_replay,
                required_params=["name"]
            ),
            Tool(
                name="list_replays",
                description="列出所有可用的Replay任务，显示名称、描述和可用性状态。此工具不需要任何参数。",
                params={
                    "type": "object",
                    "additionalProperties": False
                },
                func=list_replays,
                required_params=[]
            ),
            Tool(
                name="get_replay_details",
                description="获取指定Replay的详细信息，包括步骤定义、必需的输入参数等。**重要：如果Replay需要输入参数，在运行前必须向用户询问所有参数的具体值！**",
                params={
                    "type": "object",
                    "properties": {
                        "name": {
                            "type": "string",
                            "description": "要查看详情的Replay名称或ID"
                        }
                    },
                    "required": ["name"]
                },
                func=get_replay_details,
                required_params=["name"]
            ),
            Tool(
                name="get_history_as_replay_steps",
                description="将最近的操作历史转换为Replay步骤格式的模板",
                params={
                    "type": "object",
                    "properties": {
                        "turn_count": {
                            "type": "integer",
                            "description": "要转换的Turn数量",
                            "default": 1
                        }
                    },
                    "required": []
                },
                func=get_history_as_replay_steps,
                required_params=[]
            )
        ]

        self.register_tools(tools, "replay")

    def _result_to_string(self, result: Any) -> str:
        """将结果转换为字符串格式"""
        if isinstance(result, str):
            return result
        elif isinstance(result, (dict, list)):
            return json.dumps(result, ensure_ascii=False, indent=2)
        else:
            return str(result)

    async def _execute_replay_core(self, replay: Replay, params: Dict[str, Any], tool_registry) -> AsyncGenerator:
        """核心Replay执行逻辑"""
        try:
            yield {"type": "start", "replay_name": replay.name, "steps_count": len(replay.steps), "params": params}

            results = {}
            errors: List[Dict[str, Any]] = []
            last_output = None

            for i, step in enumerate(replay.steps):
                if step.disabled:
                    continue

                yield {"type": "step_start", "step_id": step.id, "tool": step.tool, "description": step.description}

                # 等待前置时间
                if step.wait_before > 0:
                    await asyncio.sleep(step.wait_before)

                try:
                    # 解析参数中的模板
                    resolved_params = self._resolve_step_params(step.params, params, results)

                    # 执行工具
                    all_tools = tool_registry.get_all_tools()
                    tool = next((t for t in all_tools if t.name == step.tool), None)

                    if not tool:
                        raise Exception(f"工具 '{step.tool}' 不存在")

                    # 执行工具调用
                    if asyncio.iscoroutinefunction(tool.func):
                        # 异步函数：直接await
                        if step.timeout is not None and step.timeout > 0:
                            result = await asyncio.wait_for(tool.func(**resolved_params), timeout=step.timeout)
                        else:
                            result = await tool.func(**resolved_params)
                    else:
                        # 同步函数：使用线程池
                        if step.timeout is not None and step.timeout > 0:
                            result = await asyncio.wait_for(
                                asyncio.to_thread(tool.func, **resolved_params),
                                timeout=step.timeout
                            )
                        else:
                            result = await asyncio.to_thread(tool.func, **resolved_params)

                    results[step.id] = result
                    last_output = result

                    yield {"type": "step_complete", "step_id": step.id, "result": result}

                    # 等待后置时间
                    if step.wait_after > 0:
                        await asyncio.sleep(step.wait_after)

                except Exception as e:
                    # 记录错误，但不中断后续步骤，便于在结尾统一汇报
                    err = {"step_id": step.id, "error": str(e)}
                    errors.append(err)
                    yield {"type": "step_error", "step_id": step.id, "error": str(e)}
                    # 继续执行后续步骤

            yield {
                "type": "complete",
                "replay_name": replay.name,
                "total_steps": len([s for s in replay.steps if not s.disabled]),
                "results": results,
                "last_output": last_output if replay.return_last_output else None,
                "errors": errors
            }

        except Exception as e:
            yield {"type": "error", "error": str(e)}

    def _resolve_step_params(self, params: Dict[str, Any], flow_input: Dict[str, Any], step_results: Dict[str, Any]) -> Dict[str, Any]:
        """解析步骤参数中的模板"""
        resolved = {}

        for key, value in params.items():
            if isinstance(value, str):
                # 简单的模板替换
                resolved_value = value

                # 替换 flow_input 模板
                import re
                flow_input_matches = re.findall(r'\{\{flow_input\.(\w+)\}\}', value)
                for match in flow_input_matches:
                    if match in flow_input:
                        resolved_value = resolved_value.replace(f'{{{{flow_input.{match}}}}}', str(flow_input[match]))

                # 替换 step 结果模板
                step_matches = re.findall(r'\{\{(\w+)\.output(?:\.(\w+))?\}\}', value)
                for step_id, field in step_matches:
                    if step_id in step_results:
                        result = step_results[step_id]
                        if field and isinstance(result, dict):
                            result = result.get(field, '')
                        resolved_value = resolved_value.replace(f'{{{{{step_id}.output{"." + field if field else ""}}}}}', str(result))

                resolved[key] = resolved_value
            else:
                resolved[key] = value

        return resolved

    def get_instruction(self) -> str:
        """返回Replay系统的使用指导"""
        return """## 🎬 任务自动化系统 (Replay)

你具备强大的任务自动化能力！当你发现自己在执行重复的、多步骤的工具调用序列时，可以将其保存为"Replay"以便未来高效复用。如果你在执行一个任务的时候，可以先检查是否已经有录制好的replay，能直接调用，来节约问题解决和沟通过程。请多多注意你已有的replays，并且run replay。

### 核心概念
- **探索模式**: 首次执行复杂任务时，通过推理找到成功路径
- **利用模式**: 将成功路径保存为Replay，未来可直接执行，跳过推理步骤

### 使用时机
✅ **适合创建Replay的场景**:
- 包含3个以上工具调用的复杂任务
- 可能重复执行的流程
- 有明确输入输出的标准化任务

🚫 **不适合的场景**:
- 一次性的简单任务
- 高度依赖上下文的创意性任务

### 浏览器回放须知
- 录制的浏览器类 Replay 通常不包含浏览器初始化。请在运行此类 Replay 前先通过独立步骤完成 `browser_init`；在全部任务结束时再统一 `browser_close`。
- 若页面需要登录，优先运行相应的“登录”类 Replay，成功后再运行业务 Replay。遇到问题可用 `list_replays` / `get_replay_details` 查找可用流程，按需串联执行。

### 执行方式
- 优先使用 `run_replay(name, params)` 一次性执行整个流程；不要手动逐步调用步骤。
- 仅当 `run_replay` 失败且无法完成修复时，才按步骤逐一执行用于调试。

### Pro Tips
- 执行完复杂任务后，主动考虑是否值得保存为Replay，提示用户
"""

    def get_runtime_context(self) -> Dict[str, Any]:
        """返回运行时上下文"""
        replay_count = len(self._get_index().get("id_to_name", {}))
        return {
            "total_replays": "0, do not list replays" if replay_count ==0 else replay_count,
            "last_conversation_id": self._last_conversation_id,
        }

    async def on_query(self, agent_context) -> None:
        """在查询处理时保存agent_context引用，供工具函数使用"""
        # 🔧 重要修复：保存agent_context引用，让工具函数能访问到正确的工具注册表
        self._agent_context = agent_context

        # 记录当前对话ID
        conversation_id = agent_context.conversation_id
        if conversation_id:
            self._last_conversation_id = conversation_id

    async def on_action_finished(self, agent_context):
        """记录操作历史到agent_state（会话级别）"""
        conversation_id = agent_context.conversation_id
        if not conversation_id:
            return

        self._last_conversation_id = conversation_id

        # 获取最后一个action和observation
        current_turn = agent_context.current_turn
        if not current_turn or not hasattr(current_turn, 'assistant_answer'):
            return

        components = current_turn.assistant_answer.components
        if len(components) < 2:  # 至少需要action和observation
            return

        # 查找最近的action和observation组合
        for i in range(len(components) - 1):
            action_comp = components[i]
            obs_comp = components[i + 1]

            # 检查是否为action-observation对
            from my_act.types import ChunkType
            if (hasattr(action_comp, 'component_type') and action_comp.component_type == ChunkType.ACTION and
                hasattr(obs_comp, 'component_type') and obs_comp.component_type == ChunkType.OBSERVATION):

                tool_name = getattr(action_comp, 'tool_name', 'unknown')
                params = getattr(action_comp, 'params', {})
                result_text = str(getattr(obs_comp, 'result', ''))

                # 记录操作历史
                history_record = {
                    "tool_name": tool_name,
                    "params": params,
                    "result_summary": result_text[:100] + "..." if len(result_text) > 100 else result_text,
                    "description": f"执行{tool_name}工具",
                    "timestamp": time.time()
                }

                # 从agent_state加载现有历史
                history_key = f"history.{conversation_id}"
                history_records = self.agent_state.load(history_key) or []

                # 添加新记录，保持FIFO队列，最多20条
                history_records.append(history_record)
                if len(history_records) > 20:
                    history_records = history_records[-20:]

                # 保存回agent_state
                self.agent_state.save(history_key, history_records)

                self._logger.info(f"记录操作历史：{tool_name} -> agent_state[{history_key}]")
                
                # 🧭 浏览器初始化后的执行引导：避免被 MCP 的“下一步提示”误导
                try:
                    if tool_name == "browser_init":
                        # 提示优先使用 Replay，而不是手动逐步调用浏览器工具
                        yield ThoughtChunk(
                            text=(
                                "✅ 浏览器已初始化。若接下来要执行自动化流程，请优先使用 run_replay(name, params) 一次性运行；"
                                "不要根据工具输出的提示去手工逐步 navigate/click。"
                            )
                        )
                        # 推荐可能的登录类 Replay（最多3个）
                        available = self._get_all_replays()
                        login_like = [r for r in available if any(k in (r.name + " " + r.description).lower() for k in ["login", "signin", "登录"])][:3]
                        if login_like:
                            names = ", ".join(r.name for r in login_like)
                            yield ThoughtChunk(text=f"💡 如需登录，可先运行登录类 Replay：{names}")
                except Exception:
                    pass

                break

    async def on_turn_finished(self, agent_context):
        """Turn完成分析，建议创建Replay"""
        current_turn = agent_context.current_turn
        if not current_turn or not hasattr(current_turn, 'assistant_answer'):
            return

        # 统计工具调用数量
        tool_calls = []
        if hasattr(current_turn.assistant_answer, 'components'):
            for component in current_turn.assistant_answer.components:
                if hasattr(component, 'component_type') and 'ACTION' in str(component.component_type):
                    if hasattr(component, 'tool_name'):
                        tool_calls.append(component.tool_name)

        # 如果包含多个工具调用，提示创建Replay
        if len(tool_calls) >= 3:
            yield ThoughtChunk(
                text=f"[Replay建议] 刚才的任务包含了{len(tool_calls)}个工具调用，"
                f"考虑使用get_history_as_replay_steps获取模板，然后create_replay保存以便复用"
            )

            # 发送可视化信息
            yield PayloadChunk(
                payload_type="replay_suggestion",
                payload={
                    "tool_calls_count": len(tool_calls),
                    "tools_used": tool_calls,
                    "suggestion": "consider_creating_replay"
                }
            )

    async def run_replay_async(self, replay: Replay, params: Dict[str, Any], tool_registry=None) -> AsyncGenerator:
        """异步执行Replay，产出Chunk"""
        # 如果没有传入tool_registry，尝试使用agent_context中的
        if tool_registry is None:
            if hasattr(self, '_agent_context') and self._agent_context and hasattr(self._agent_context, 'tool_registry'):
                tool_registry = self._agent_context.tool_registry
            else:
                # 回退到Feature初始化时的工具注册表
                tool_registry = self.tool_registry

        # 预执行检查：浏览器类 Replay 通常不包含 browser_init，这里给出提醒
        browser_tools = {
            "navigate", "click", "type", "wait", "get_content",
            "find_selector", "random_scroll", "save_content_as_markdown", "solve_captcha"
        }
        has_browser_steps = any(step.tool in browser_tools for step in replay.steps)
        has_browser_init = any(step.tool == "browser_init" for step in replay.steps)

        had_errors = False
        collected_errors: List[Dict[str, Any]] = []

        if has_browser_steps and not has_browser_init:
            # 以 ThoughtChunk 的形式提醒
            yield ThoughtChunk(text=(
                "⚠️ 提示：该 Replay 包含浏览器操作，但未包含 browser_init。"
                "请在运行之前先初始化浏览器，并在任务全部结束后统一关闭（browser_close）。"
            ))

        async for event in self._execute_replay_core(replay, params, tool_registry):
            if event["type"] == "start":
                yield PayloadChunk(
                    payload_type="replay_execution_start",
                    payload={
                        "replay_name": event["replay_name"],
                        "steps_count": event["steps_count"],
                        "params": event["params"]
                    }
                )
            elif event["type"] == "step_start":
                yield ThoughtChunk(text=f"[Replay执行] 步骤 {event['step_id']}: {event.get('description', event['tool'])}")
                yield PayloadChunk(
                    payload_type="replay_step_start",
                    payload={
                        "step_id": event["step_id"],
                        "tool": event["tool"]
                    }
                )
            elif event["type"] == "step_complete":
                yield PayloadChunk(
                    payload_type="replay_step_complete",
                    payload={
                        "step_id": event["step_id"],
                        "result": event["result"]
                    }
                )
            elif event["type"] in ["error", "step_error"]:
                had_errors = True
                if event["type"] == "step_error":
                    collected_errors.append({"step_id": event.get("step_id"), "error": event.get("error")})
                else:
                    collected_errors.append({"error": event.get("error")})
                yield PayloadChunk(
                    payload_type="replay_error",
                    payload={"error": event["error"]}
                )
            elif event["type"] == "complete":
                # 若存在错误，追加总结建议（ThoughtChunk）
                if had_errors:
                    yield ThoughtChunk(text=(
                        "⚠️ 执行过程中存在失败步骤，请检查错误信息。"
                        "若与登录态有关，建议先运行登录类 Replay 后重试。"
                    ))
                    # 提示可能的登录类 Replay（最多3个）
                    try:
                        available = self._get_all_replays()
                        login_like = [r for r in available if any(k in (r.name + " " + r.description).lower() for k in ["login", "signin", "登录"])][:3]
                        if login_like:
                            names = ", ".join(r.name for r in login_like)
                            yield ThoughtChunk(text=f"💡 可尝试登录类 Replay：{names}")
                    except Exception:
                        pass
                yield PayloadChunk(
                    payload_type="replay_execution_complete",
                    payload={
                        "replay_name": event["replay_name"],
                        "total_steps": event["total_steps"],
                        "results": event["results"],
                        "errors": event.get("errors") or collected_errors
                    }
                )
