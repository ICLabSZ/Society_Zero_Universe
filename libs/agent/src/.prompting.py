"""
结构化系统提示词构建器

这个模块提供了 PromptBuilder 类，支持将字典格式的提示词结构转换为格式化的字符串，
并支持多个 Feature 提示词的合并逻辑。
"""

from typing import Dict, List, Any, Optional, TYPE_CHECKING
import textwrap


class PromptBuilder:
    """结构化系统提示词构建器

    支持将字典格式的系统提示词转换为 YAML/TOML 风格的格式化字符串，
    并提供多个 Feature 提示词的合并功能。
    """

    def __init__(self, role: Optional[str] = None):
        """初始化 PromptBuilder

        Args:
            role: 自定义角色描述，如果为 None 则使用默认角色
        """
        self._sections: Dict[str, str] = {}  # 保留以支持现有测试
        self._role = (
            role
            or "You are a helpful ai agent that answers questions by thinking and using tools."
        )

    def add_section(self, key: str, value: str) -> None:
        """添加一个提示词段落

        Args:
            key: 段落标识符
            value: 段落内容
        """
        self._sections[key] = value

    def build_from_dict(self, prompt_dict: Dict[str, str]) -> str:
        """从字典构建结构化提示词

        将字典格式的提示词转换为 YAML/TOML 风格的格式化字符串。

        Args:
            prompt_dict: 包含提示词各部分的字典

        Returns:
            格式化后的提示词字符串

        Example:
            >>> builder = PromptBuilder()
            >>> prompt_dict = {
            ...     "ROLE": "You are a helpful assistant",
            ...     "TOOLS": "Available tools: calculator, search",
            ...     "RULES": "Always think before acting"
            ... }
            >>> result = builder.build_from_dict(prompt_dict)
            >>> print(result)
            ## ROLE
            You are a helpful assistant

            ## TOOLS
            Available tools: calculator, search

            ## RULES
            Always think before acting
        """
        if not prompt_dict:
            return ""

        lines = []
        for key, value in prompt_dict.items():
            if not value or not value.strip():
                continue

            # 添加段落标题
            lines.append(f"## {key.upper()}")

            # 添加段落内容，确保正确的缩进和格式
            content = str(value).strip()
            lines.append(content)

            # 添加空行分隔
            lines.append("")

        # 移除最后的空行并返回
        result = "\n".join(lines).rstrip()
        return result

    def build_yaml_style(self, prompt_dict: Dict[str, Any]) -> str:
        """构建 YAML 风格的提示词

        Args:
            prompt_dict: 包含提示词各部分的字典，支持嵌套结构

        Returns:
            YAML 风格格式化的提示词字符串

        Example:
            >>> builder = PromptBuilder()
            >>> prompt_dict = {
            ...     "role": "assistant",
            ...     "capabilities": {
            ...         "tools": ["calculator", "search"],
            ...         "memory": True
            ...     },
            ...     "rules": ["Think first", "Be helpful"]
            ... }
            >>> result = builder.build_yaml_style(prompt_dict)
        """
        return self._format_yaml_recursive(prompt_dict, 0)

    def build_toml_style(self, prompt_dict: Dict[str, Any]) -> str:
        """构建 TOML 风格的提示词

        Args:
            prompt_dict: 包含提示词各部分的字典

        Returns:
            TOML 风格格式化的提示词字符串
        """
        lines = []

        for key, value in prompt_dict.items():
            if isinstance(value, dict):
                lines.append(f"[{key}]")
                for sub_key, sub_value in value.items():
                    lines.append(f"{sub_key} = {self._format_toml_value(sub_value)}")
                lines.append("")
            else:
                lines.append(f"{key} = {self._format_toml_value(value)}")

        return "\n".join(lines).strip()

    def merge_features(self, features: List[Any]) -> str:
        """合并多个 Feature 的提示词

        将多个 Feature 的 instruction 和 runtime_context 合并为统一的系统提示词。

        Args:
            features: Feature 列表

        Returns:
            合并后的系统提示词字符串
        """
        if not features:
            return self._get_default_prompt()

        merged_dict = {}

        # 基础角色定义
        merged_dict["ROLE"] = self._role

        # 合并 Feature 内容
        self._merge_feature_content(features, merged_dict)

        # 响应格式
        merged_dict["RESPONSE_FORMAT"] = self._get_response_format()

        return self.build_from_dict(merged_dict)

    def _merge_feature_content(
        self, features: List[Any], merged_dict: Dict[str, Any]
    ) -> None:
        """合并 Feature 的 instruction 和 runtime_context 到字典中

        Args:
            features: Feature 列表
            merged_dict: 要合并到的字典
        """
        # 合并所有 Feature 的 instruction
        instructions = []
        for feature in features:
            instruction = feature.get_instruction()
            if instruction and instruction.strip():
                instructions.append(
                    f"### {feature.name.upper()}\n{instruction.strip()}"
                )

        if instructions:
            merged_dict["FEATURES"] = "\n\n".join(instructions)

        # 合并所有 Feature 的 runtime context
        contexts = []
        for feature in features:
            context = feature.get_runtime_context()
            if context:
                context_lines = []
                for key, value in context.items():
                    if value is not None:
                        context_lines.append(f"- {key}: {value}")

                if context_lines:
                    contexts.append(
                        f"### {feature.name.upper()}\n" + "\n".join(context_lines)
                    )

        if contexts:
            merged_dict["RUNTIME_CONTEXT"] = "\n\n".join(contexts)

    def _format_tools_section(self, tool_descriptions: str) -> str:
        """格式化工具描述部分

        Args:
            tool_descriptions: 工具描述字符串

        Returns:
            格式化后的工具部分
        """
        return f"You have access to the following tools. You must use them with the correct parameters.\n{tool_descriptions.strip()}"

    def merge_with_tools(
        self, features: List[Any], tool_descriptions: str, mcp_manager=None
    ) -> str:
        """合并 Feature 提示词和工具描述

        Args:
            features: Feature 列表
            tool_descriptions: 工具描述字符串
            mcp_manager: MCP管理器实例，用于获取工具状态

        Returns:
            包含工具信息的完整系统提示词
        """
        merged_dict = {}

        # 基础角色定义
        merged_dict["ROLE"] = self._role

        # 工具描述（包含MCP工具状态）
        if tool_descriptions and tool_descriptions.strip():
            formatted_tools = self._format_tools_section(tool_descriptions)

            # 添加MCP工具状态信息
            if mcp_manager:
                mcp_status = self._format_mcp_status(mcp_manager)
                if mcp_status:
                    formatted_tools += f"\n\n{mcp_status}"

            merged_dict["TOOLS"] = formatted_tools

        # 合并 Feature 内容
        if features:
            self._merge_feature_content(features, merged_dict)

        # 响应格式
        merged_dict["RESPONSE_FORMAT"] = self._get_response_format()

        return self.build_from_dict(merged_dict)

    def _format_mcp_status(self, mcp_manager) -> str:
        """格式化MCP工具状态信息

        Args:
            mcp_manager: MCP管理器实例

        Returns:
            格式化的MCP状态字符串
        """
        try:
            tools_status = mcp_manager.get_mcp_tools_status()
            if not tools_status:
                return ""

            status_lines = ["## MCP Tools Status"]

            for server_name, status in tools_status.items():
                if status["connected"]:
                    status_lines.append(
                        f"- **{server_name}**: ✅ Available ({status['tool_count']} tools)"
                    )
                else:
                    error_info = (
                        f" - {status['last_error']}" if status["last_error"] else ""
                    )
                    status_lines.append(
                        f"- **{server_name}**: ❌ Unavailable{error_info}"
                    )
                    if status["tools"]:
                        status_lines.append(
                            f"  - Tools temporarily unavailable: {', '.join(status['tools'])}"
                        )

            return "\n".join(status_lines)

        except Exception as e:
            # 如果获取状态失败，不影响整体提示词生成
            return f"## MCP Tools Status\n- Status check failed: {e}"

    def _format_yaml_recursive(self, data: Any, indent_level: int) -> str:
        """递归格式化 YAML 结构"""
        indent = "  " * indent_level
        lines = []

        if isinstance(data, dict):
            for key, value in data.items():
                if isinstance(value, (dict, list)):
                    lines.append(f"{indent}{key}:")
                    lines.append(self._format_yaml_recursive(value, indent_level + 1))
                else:
                    lines.append(f"{indent}{key}: {self._format_yaml_value(value)}")
        elif isinstance(data, list):
            for item in data:
                if isinstance(item, (dict, list)):
                    lines.append(f"{indent}-")
                    lines.append(self._format_yaml_recursive(item, indent_level + 1))
                else:
                    lines.append(f"{indent}- {self._format_yaml_value(item)}")
        else:
            return f"{indent}{self._format_yaml_value(data)}"

        return "\n".join(lines)

    def _format_yaml_value(self, value: Any) -> str:
        """格式化 YAML 值"""
        if isinstance(value, str):
            # 如果包含换行符或特殊字符，使用引号
            if "\n" in value or ":" in value or value.startswith(("- ", "* ")):
                return f'"{value}"'
            return value
        elif isinstance(value, bool):
            return str(value).lower()
        elif value is None:
            return "null"
        else:
            return str(value)

    def _format_toml_value(self, value: Any) -> str:
        """格式化 TOML 值"""
        if isinstance(value, str):
            return f'"{value}"'
        elif isinstance(value, bool):
            return str(value).lower()
        elif isinstance(value, list):
            formatted_items = [self._format_toml_value(item) for item in value]
            return f"[{', '.join(formatted_items)}]"
        elif value is None:
            return '""'
        else:
            return str(value)

    def _get_default_prompt(self) -> str:
        """获取默认的系统提示词"""
        default_dict = {
            "ROLE": self._role,
            "RESPONSE_FORMAT": self._get_response_format(),
        }
        return self.build_from_dict(default_dict)

    def _get_response_format(self) -> str:
        """获取响应格式说明 - 支持新的混合格式"""
        return """You must follow the ReAct workflow. Strictly use the following XML tags and formats.

## Workflow: <begin> -> (Thought -> Action -> Observation)loop -> Final Answer -> <end>
1.  **Thought**: Reason about your plan inside `<thought>...</thought>` tags.
2.  **Action (Optional)**: If you need to use a tool, use the `<action ...>...</action>` tag. After the action, you will get an `<observation>...</observation>` tag.
3.  **Final Answer**: When the task is complete, provide the final answer inside `<final_answer>...</final_answer>` tags.



### Action Format - IMPORTANT GUIDELINES
#### Pattern 1: JSON Body Mode (Default Pattern)
All parameters, regardless of whether they are simple or complex, must be encapsulated within a single JSON object inside the action tags.

**Example**
<action tool="tool_name">
{
  "string_param": "value",
  "number_param": 123,
  "complex_param": {
    "key": ["item1", "item2"]
  }
}
</action>
#### Pattern 2: Streaming Content Mode (For Long Text Only)
Use this pattern ONLY when you need to pass large blocks of file content, code, or long articles.

In this mode, general parameters (like `path`, `id`, etc.) should be provided as attributes on the tag, and the `@` symbol is used to specify the parameter name that will receive the streaming content.

**Example**
<action tool="create_file" path="/home/user/scripts/hello.py" overwrite="true" @content>
# This is the file content.
...
</action>

## Core Rules
- **You MUST ONLY use the tools listed in the `## TOOLS` section. Do NOT invent or assume any other tool exists.**
- **Always** start with a `<thought>` unless you can answer instantly with absolute certainty, for example simple greeting or "who are you?".
- **Always** start a new cycle with `<thought>` after `<observation>`.
- **CRITICAL**: When tool parameters contain arrays, objects, or nested data structures, ALWAYS use JSON Body format to avoid XML parsing issues.
- Sometimes the `<observation>` does not meet your expectations, you should inform the user, and should not repeatedly try excessively.
"""





# ## Examples
# User: Create a replay with multiple steps
# You: <thought>I need to create a replay with complex step definitions. Since steps is an array of objects, I should use JSON Body format.</thought><action tool="create_replay">
# {
#     "name": "example_replay",
#     "description": "Example automation task",
#     "steps": [
#         {
#             "id": "step1",
#             "tool_name": "browser_navigate",
#             "params": {"url": "https://example.com"},
#             "description": "Navigate to website"
#         }
#     ],
#     "input_schema": {"search_term": "string"}
# }
# </action><observation>Replay created successfully!</observation>


    #        return """You must strictly follow this cycle:
    # 1. **Thought**: Reason about the user's request and your plan. Use `<thought>...</thought>` tags.
    # 2. **Action (Optional)**: You have access to tools and must use them in the following format.

    # **1. Basic Action (JSON Body for complex params):**
    # <action tool="tool_name">
    # {
    #     "param_name": "complex value (e.g., a JSON object or list)"
    # }
    # </action>

    # **2. Action with Simple Parameters (Attributes):**
    # For simple string or number parameters, you can use attributes.
    # <action tool="tool_name" param1="value1" param2="123"></action>

    # **3. Action with Streaming Parameter:**
    # To stream a long text value (like code or a file), use a special attribute starting with '@' to name the streaming parameter. The text content inside the tag will be streamed to that parameter.
    # <action tool="create_file" path="/path/to/file.txt" @content>
    # This is the long content of the file...
    # </action>

    # 3. After an action, you will receive an `<observation>`. You can then start a new cycle of thought and action.
    # 4. **Final Response**: Always wrap your final response in `<final_answer>...</final_answer>` tags. Never respond directly without tags.

    # **RULES:**
    # - You can combine attributes and a JSON body. If a parameter exists in both, the JSON body's value will be used.
    # - You can only use ONE streaming parameter (e.g., @content) per action.
    # - Always think in <thought> tags before acting.
    # - Always use proper formatting: start with <thought> for reasoning, use <action> for tools, and end with <final_answer> for responses.
    # - If you need to use a tool, you MUST use a `<thought>` tag first, followed by an `<action>` tag with the correct parameters.
    # - Once an observation gives you the answer, STOP using tools and provide the final response."""

    def clear_sections(self) -> None:
        """清空所有段落"""
        self._sections.clear()

    def get_sections(self) -> Dict[str, str]:
        """获取当前所有段落"""
        return self._sections.copy()

    def remove_section(self, key: str) -> bool:
        """移除指定段落

        Args:
            key: 要移除的段落标识符

        Returns:
            是否成功移除
        """
        if key in self._sections:
            del self._sections[key]
            return True
        return False


# 向后兼容函数
def get_system_prompt(tool_registry, role: Optional[str] = None) -> str:
    """获取系统提示词（向后兼容函数）

    Args:
        tool_registry: 工具注册表实例
        role: 可选的自定义角色描述

    Returns:
        格式化的系统提示词字符串
    """
    builder = PromptBuilder(role=role)

    # 构建基本的系统提示词
    prompt_dict = {
        "ROLE": builder._role,
        "RESPONSE_FORMAT": builder._get_response_format(),
    }

    # 如果有工具注册表，添加工具描述
    if tool_registry and hasattr(tool_registry, "format_tools_for_prompt"):
        tool_descriptions = tool_registry.format_tools_for_prompt()
        if tool_descriptions and tool_descriptions.strip():
            prompt_dict["TOOLS"] = builder._format_tools_section(tool_descriptions)

    return builder.build_from_dict(prompt_dict)
