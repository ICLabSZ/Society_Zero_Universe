import asyncio
import json
import logging
from typing import List, Dict, Any, Callable, Optional, Set
from .types import Tool

# 可选的 fastmcp 导入
try:
    from fastmcp import Client
except ImportError:
    Client = None


class ToolRegistry:
    """增强的工具注册表，支持本地工具和 MCP 工具的统一管理

    主要功能：
    - 本地工具注册和管理
    - MCP 工具的动态加载（通过 MCP Feature）
    - 工具的统一执行接口
    - 工具状态监控和错误处理
    """

    def __init__(self, local_tools: List[Tool] = None, mcp_config_path: str = None):
        """初始化工具注册表

        Args:
            local_tools: 本地工具列表
            mcp_config_path: MCP 配置文件路径（已弃用，建议使用 MCP Feature）
        """
        self._tools: Dict[str, Tool] = (
            {tool.name: tool for tool in local_tools} if local_tools else {}
        )
        self.mcp_config_path = mcp_config_path
        self.mcp_client: Optional[Any] = None  # 保持向后兼容
        self._logger = logging.getLogger(__name__)

        # 工具分组管理
        self._tool_groups: Dict[str, Set[str]] = {"local": set(self._tools.keys())}

        # 禁用的工具
        self._disabled_tools: Set[str] = set()

    async def __aenter__(self):
        """异步上下文管理器入口"""
        # 保持向后兼容的 MCP 客户端初始化
        if self.mcp_config_path and Client is not None:
            try:
                with open(self.mcp_config_path, "r") as f:
                    config = json.load(f)
                self.mcp_client = Client(config)
                await self.mcp_client.__aenter__()
                await self._load_mcp_tools()
            except Exception as e:
                self._logger.warning(f"Failed to initialize legacy MCP client: {e}")
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        """异步上下文管理器出口"""
        if self.mcp_client:
            try:
                await self.mcp_client.__aexit__(exc_type, exc_val, exc_tb)
            except Exception as e:
                self._logger.error(f"Error closing MCP client: {e}")

    def register_tool(self, tool: Tool, group: str = "local") -> bool:
        """注册工具到指定分组

        Args:
            tool: 要注册的工具
            group: 工具分组名称

        Returns:
            bool: 注册是否成功
        """
        if tool.name in self._tools:
            self._logger.warning(
                f"Tool '{tool.name}' already exists, skipping registration"
            )
            return False

        self._tools[tool.name] = tool

        if group not in self._tool_groups:
            self._tool_groups[group] = set()
        self._tool_groups[group].add(tool.name)

        self._logger.debug(f"Registered tool '{tool.name}' in group '{group}'")
        return True

    def register_tools(
        self, tools: List[Tool], group: str = "local"
    ) -> Dict[str, bool]:
        """批量注册工具

        Args:
            tools: 工具列表
            group: 工具分组名称

        Returns:
            Dict[str, bool]: 每个工具的注册结果
        """
        results = {}
        for tool in tools:
            results[tool.name] = self.register_tool(tool, group)
        return results

    def unregister_tool(self, name: str) -> bool:
        """注销工具

        Args:
            name: 工具名称

        Returns:
            bool: 注销是否成功
        """
        if name not in self._tools:
            return False

        # 从工具字典中移除
        del self._tools[name]

        # 从所有分组中移除
        for group_tools in self._tool_groups.values():
            group_tools.discard(name)

        # 从禁用列表中移除
        self._disabled_tools.discard(name)

        self._logger.debug(f"Unregistered tool '{name}'")
        return True

    def get_all_tools(self) -> List[Tool]:
        """获取所有工具列表"""
        return [
            tool
            for tool in self._tools.values()
            if tool.name not in self._disabled_tools
        ]

    def get_tools_by_group(self, group: str) -> List[Tool]:
        """根据分组获取工具列表

        Args:
            group: 分组名称

        Returns:
            List[Tool]: 工具列表
        """
        if group not in self._tool_groups:
            return []

        return [
            self._tools[name]
            for name in self._tool_groups[group]
            if name in self._tools and name not in self._disabled_tools
        ]

    def get_tool(self, name: str) -> Optional[Tool]:
        """根据名称获取工具

        Args:
            name: 工具名称

        Returns:
            Optional[Tool]: 工具实例，如果不存在或被禁用则返回 None
        """
        if name in self._disabled_tools:
            return None
        return self._tools.get(name)

    def has_tool(self, name: str) -> bool:
        """检查是否存在指定工具

        Args:
            name: 工具名称

        Returns:
            bool: 工具是否存在且未被禁用
        """
        return name in self._tools and name not in self._disabled_tools

    def enable_tool(self, name: str) -> bool:
        """启用工具

        Args:
            name: 工具名称

        Returns:
            bool: 操作是否成功
        """
        if name not in self._tools:
            return False

        self._disabled_tools.discard(name)
        self._logger.info(f"Enabled tool '{name}'")
        return True

    def disable_tool(self, name: str) -> bool:
        """禁用工具

        Args:
            name: 工具名称

        Returns:
            bool: 操作是否成功
        """
        if name not in self._tools:
            return False

        self._disabled_tools.add(name)
        self._logger.info(f"Disabled tool '{name}'")
        return True

    def get_disabled_tools(self) -> List[str]:
        """获取被禁用的工具列表

        Returns:
            List[str]: 被禁用的工具名称列表
        """
        return list(self._disabled_tools)

    def get_tool_groups(self) -> Dict[str, int]:
        """获取工具分组信息

        Returns:
            Dict[str, int]: 分组名称到工具数量的映射
        """
        return {
            group: len([name for name in tools if name not in self._disabled_tools])
            for group, tools in self._tool_groups.items()
        }

    async def execute_tool(self, name: str, params: Dict[str, Any]) -> Any:
        """执行工具

        Args:
            name: 工具名称
            params: 工具参数

        Returns:
            Any: 工具执行结果
        """
        # 添加详细的调试日志
        self._logger.info(f"Tools: Executing tool '{name}' with params: {params}")

        tool = self.get_tool(name)
        if not tool:
            if name in self._disabled_tools:
                return f"Error: Tool '{name}' is disabled."
            return f"Error: Tool '{name}' not found."

        # 调试工具定义
        self._logger.info(
            f"Tools: Tool '{name}' definition - required_params: {tool.required_params}"
        )
        self._logger.info(f"Tools: Tool '{name}' params schema: {tool.params}")

        try:
            # 跟踪参数恢复状态
            param_recovered = False
            recovered_param_name = None

            # 验证参数
            if hasattr(tool, "validate_params") and not tool.validate_params(params):
                missing_params = [p for p in tool.required_params if p not in params]
                self._logger.info(
                    f"Tools: Missing parameters for tool '{name}': {missing_params}"
                )

                # 新增：尝试参数恢复机制
                if (
                    len(missing_params) == 1
                    and "_missing_streamable_param" in params
                    and self._is_string_param(tool, missing_params[0])
                ):
                    missing_param = missing_params[0]
                    recovered_content = params.pop("_missing_streamable_param")
                    params[missing_param] = recovered_content

                    self._logger.info(
                        f"Tools: Successfully recovered parameter '{missing_param}' for tool '{name}' with content: '{recovered_content[:50]}...'"
                    )

                    # 重新验证参数
                    if not tool.validate_params(params):
                        self._logger.warning(
                            f"Tools: Parameter recovery failed validation for tool '{name}'"
                        )
                        return f"Error: Parameter recovery failed for tool '{name}'"
                    else:
                        self._logger.info(
                            f"Tools: Parameter recovery successful for tool '{name}', parameter '{missing_param}'"
                        )
                        # 标记参数恢复成功
                        param_recovered = True
                        recovered_param_name = missing_param

                else:
                    # 新增：检查是否是流式参数声明缺失的情况
                    if "_missing_streamable_param" in params:
                        removed_content = params.pop("_missing_streamable_param")

                        # 这是一个特殊情况：有内容但无法恢复参数
                        # 很可能是大模型忘记使用 @ 声明流式参数
                        self._logger.info(
                            f"Tools: Detected potential missing @ declaration for tool '{name}'"
                        )
                        self._logger.info(
                            f"Tools: Content that couldn't be recovered: '{removed_content[:100]}...'"
                        )

                        # 构造有用的错误信息，帮助大模型自动纠正
                        if len(missing_params) == 1:
                            missing_param = missing_params[0]
                            return (
                                f"Error: Tool '{name}' is missing required parameter '{missing_param}'. "
                                f"You provided content '{removed_content[:50]}...' but it couldn't be parsed as JSON. "
                                f"If this content should be the value for '{missing_param}', "
                                f'please use streaming parameter syntax: <action tool="{name}" @{missing_param}>{removed_content}</action>'
                            )
                        else:
                            return (
                                f"Error: Tool '{name}' is missing required parameters: {missing_params}. "
                                f"You provided content '{removed_content[:50]}...' but it couldn't be parsed as JSON. "
                                f"If this content should be a parameter value, "
                                f'please use streaming parameter syntax: <action tool="{name}" @param_name>{removed_content}</action>'
                            )

                    # 调试为什么恢复条件不满足（仅在没有 _missing_streamable_param 时）
                    self._logger.info(
                        f"Tools: Parameter recovery conditions check for tool '{name}':"
                    )
                    self._logger.info(
                        f"  - Missing params count: {len(missing_params)} (need: 1)"
                    )
                    self._logger.info(
                        f"  - Has _missing_streamable_param: {'_missing_streamable_param' in params}"
                    )
                    if len(missing_params) == 1:
                        is_string = self._is_string_param(tool, missing_params[0])
                        self._logger.info(
                            f"  - Is string param '{missing_params[0]}': {is_string}"
                        )

                    if missing_params:

                        return f"Error: Missing required parameters for tool '{name}': {missing_params}. You may use: <action tool=\"{name}\">{{'param1': value, 'param2': value, ...}}</action>"

            # 执行工具前，过滤掉所有特殊参数（以 _ 开头的参数）
            clean_params = {k: v for k, v in params.items() if not k.startswith("_")}

            # 记录被过滤的特殊参数
            filtered_params = {k: v for k, v in params.items() if k.startswith("_")}
            if filtered_params:
                self._logger.info(
                    f"Tools: Filtered special parameters for tool '{name}': {list(filtered_params.keys())}"
                )

            # 新增：根据工具参数类型进行智能类型转换
            # print(
            #     f"🔧 [TOOLS_DEBUG] Before type conversion for tool '{name}': {clean_params}"
            # )
            # print(f"🔧 [TOOLS_DEBUG] Tool params schema: {tool.params}")
            clean_params = self._convert_param_types(tool, clean_params)
            # print(
            #     f"🔧 [TOOLS_DEBUG] After type conversion for tool '{name}': {clean_params}"
            # )

            self._logger.info(
                f"Tools: Executing tool '{name}' with clean params: {clean_params}"
            )
            if asyncio.iscoroutinefunction(tool.func):
                result = await tool.func(**clean_params)
            else:
                result = tool.func(**clean_params)

            # 添加参数恢复成功的标记到结果中
            if param_recovered:
                recovery_note = f"\n[Parameter Recovery] Successfully recovered missing parameter '{recovered_param_name}' from malformed action content."
                if isinstance(result, str):
                    result = result + recovery_note
                else:
                    result = str(result) + recovery_note
                self._logger.info(
                    f"Tools: Added recovery note to result for tool '{name}'"
                )

            self._logger.debug(f"Successfully executed tool '{name}'")
            return result

        except Exception as e:
            error_msg = f"Error executing tool '{name}': {e}"
            self._logger.error(error_msg, exc_info=True)
            return error_msg

    def format_tools_for_prompt(self) -> str:
        """格式化工具信息用于系统提示词"""
        available_tools = self.get_all_tools()
        if not available_tools:
            return "No tools available."

        formatted_strings = []

        # 按分组组织工具
        for group_name, tool_names in self._tool_groups.items():
            group_tools = [
                self._tools[name]
                for name in tool_names
                if name in self._tools and name not in self._disabled_tools
            ]

            if not group_tools:
                continue

            if len(self._tool_groups) > 1:
                formatted_strings.append(f"\n## {group_name.upper()} TOOLS")

            for tool in group_tools:
                # 构建参数列表
                params_list = []
                if isinstance(tool.params, dict):
                    if "properties" in tool.params:
                        # JSON Schema 格式
                        properties = tool.params["properties"]
                        for param_name, param_info in properties.items():
                            param_type = param_info.get("type", "any")
                            params_list.append(f"{param_name}: {param_type}")
                    else:
                        # 简单格式
                        for param_name, param_info in tool.params.items():
                            if isinstance(param_info, dict):
                                param_type = param_info.get("type", "any")
                            else:
                                param_type = str(param_info)
                            params_list.append(f"{param_name}: {param_type}")

                params_str = ", ".join(params_list)
                tool_str = f"- `{tool.name}({params_str})`: {tool.description}"

                # 添加参数描述
                if isinstance(tool.params, dict):
                    if "properties" in tool.params:
                        properties = tool.params["properties"]
                        for param_name, param_info in properties.items():
                            param_desc = param_info.get("description", "")
                            if param_desc:
                                tool_str += f"\n  - `{param_name}`: {param_desc}"
                    else:
                        for param_name, param_info in tool.params.items():
                            if isinstance(param_info, dict):
                                param_desc = param_info.get("description", "")
                                if param_desc:
                                    tool_str += f"\n  - `{param_name}`: {param_desc}"

                formatted_strings.append(tool_str)

        return "\n".join(formatted_strings)

    async def _load_mcp_tools(self):
        """加载 MCP 工具（向后兼容方法）

        注意：此方法已弃用，建议使用 MCP Feature 进行 MCP 集成
        """
        if not self.mcp_client:
            return

        try:
            available_tools = await self.mcp_client.list_tools()
            for mcp_tool in available_tools:
                tool_name = mcp_tool.name
                tool_func_wrapper = self._create_mcp_tool_func(tool_name)

                # 解析参数 schema
                params = {}
                if hasattr(mcp_tool, "inputSchema") and mcp_tool.inputSchema:
                    properties = mcp_tool.inputSchema.get("properties", {})
                    for prop, schema in properties.items():
                        params[prop] = {
                            "type": schema.get("type", "any"),
                            "description": schema.get("description", ""),
                        }

                tool = Tool(
                    name=tool_name,
                    description=mcp_tool.description,
                    params=params,
                    func=tool_func_wrapper,
                    required_params=(
                        mcp_tool.inputSchema.get("required", [])
                        if hasattr(mcp_tool, "inputSchema")
                        else []
                    ),
                )

                # 注册到 legacy_mcp 分组
                self.register_tool(tool, group="legacy_mcp")

            self._logger.info(
                f"Loaded {len(available_tools)} tools from legacy MCP client"
            )

        except Exception as e:
            self._logger.error(f"Failed to load MCP tools: {e}")

    def _create_mcp_tool_func(self, tool_name: str) -> Callable[..., Any]:
        """创建 MCP 工具包装函数（向后兼容方法）"""

        async def tool_func(**kwargs):
            if not self.mcp_client:
                raise ConnectionError("MCP client is not connected.")
            try:
                result = await self.mcp_client.call_tool(tool_name, kwargs)
                return result.data if hasattr(result, "data") else result
            except Exception as e:
                self._logger.error(f"Error calling MCP tool {tool_name}: {e}")
                raise e

        return tool_func

    def _convert_param_types(
        self, tool: Tool, params: Dict[str, Any]
    ) -> Dict[str, Any]:
        """根据工具参数类型进行智能类型转换

        Args:
            tool: 工具对象
            params: 原始参数字典

        Returns:
            转换后的参数字典
        """
        if not hasattr(tool, "params") or not tool.params:
            return params

        converted_params = {}

        for param_name, param_value in params.items():
            # 获取参数类型信息
            param_type = None
            if isinstance(tool.params, dict):
                if param_name in tool.params:
                    param_info = tool.params[param_name]
                    if isinstance(param_info, dict):
                        param_type = param_info.get("type")
                    else:
                        param_type = str(param_info)

            # 尝试类型转换
            converted_value = self._convert_single_param(
                param_name, param_value, param_type
            )
            converted_params[param_name] = converted_value

            # 记录转换日志
            if converted_value != param_value:
                self._logger.info(
                    f"Tools: Converted parameter '{param_name}' from {type(param_value).__name__} '{param_value}' to {type(converted_value).__name__} '{converted_value}'"
                )

        return converted_params

    def _convert_single_param(
        self, param_name: str, value: Any, param_type: Optional[str]
    ) -> Any:
        """转换单个参数的类型

        Args:
            param_name: 参数名称
            value: 原始值
            param_type: 目标类型

        Returns:
            转换后的值
        """
        if param_type is None or not isinstance(value, str):
            return value

        try:
            if param_type in ["number", "integer", "int"]:
                # 尝试转换为整数
                if "." in value:
                    return float(value)
                else:
                    return int(value)
            elif param_type in ["float", "double"]:
                # 转换为浮点数
                return float(value)
            elif param_type == "boolean":
                # 转换为布尔值
                if value.lower() in ["true", "1", "yes", "on"]:
                    return True
                elif value.lower() in ["false", "0", "no", "off"]:
                    return False
                else:
                    return value  # 无法转换，保持原值
            elif param_type == "any":
                # 对于 'any' 类型，进行智能类型推断
                # 这通常发生在 FastMCP Union[int, float] 类型被解析为 'any' 时
                converted_value = self._smart_type_inference(value)
                print(
                    f"🔧 [TOOLS_DEBUG] Smart type inference for '{param_name}': '{value}' -> {converted_value} ({type(converted_value).__name__})"
                )
                return converted_value
            else:
                # 其他类型保持原值
                return value
        except (ValueError, TypeError) as e:
            # 转换失败，记录日志并保持原值
            self._logger.debug(
                f"Tools: Failed to convert parameter '{param_name}' from '{value}' to type '{param_type}': {e}"
            )
            return value

    def _smart_type_inference(self, value: str) -> Any:
        """对字符串值进行智能类型推断

        这个方法尝试将字符串转换为最合适的数据类型，
        主要用于处理 FastMCP Union[int, float] 类型被解析为 'any' 的情况。

        Args:
            value: 字符串值

        Returns:
            推断后的值（可能是 int, float 或保持 str）
        """
        if not isinstance(value, str):
            return value

        # 尝试转换为整数
        try:
            if "." not in value and "e" not in value.lower():
                return int(value)
        except ValueError:
            pass

        # 尝试转换为浮点数
        try:
            return float(value)
        except ValueError:
            pass

        # 尝试转换为布尔值
        if value.lower() in ["true", "false"]:
            return value.lower() == "true"

        # 无法转换，保持字符串
        return value

    def get_tool_count(self) -> int:
        """获取工具总数（不包括被禁用的工具）

        Returns:
            int: 工具总数
        """
        return len(self.get_all_tools())

    def _is_string_param(self, tool: Tool, param_name: str) -> bool:
        """检查参数是否为string类型

        Args:
            tool: 工具实例
            param_name: 参数名称

        Returns:
            bool: 参数是否为string类型
        """
        if not isinstance(tool.params, dict):
            return False

        # JSON Schema格式检查
        if "properties" in tool.params:
            properties = tool.params["properties"]
            if param_name in properties:
                param_info = properties[param_name]
                return param_info.get("type") == "string"

        # 简单格式检查
        param_info = tool.params.get(param_name)
        if isinstance(param_info, str):
            return param_info == "string"
        elif isinstance(param_info, dict):
            return param_info.get("type") == "string"

        return False

    def get_status_report(self) -> Dict[str, Any]:
        """获取工具注册表状态报告

        Returns:
            Dict[str, Any]: 状态报告
        """
        return {
            "total_tools": len(self._tools),
            "enabled_tools": len(self.get_all_tools()),
            "disabled_tools": len(self._disabled_tools),
            "tool_groups": self.get_tool_groups(),
            "has_mcp_client": self.mcp_client is not None,
            "disabled_tool_list": list(self._disabled_tools),
        }
