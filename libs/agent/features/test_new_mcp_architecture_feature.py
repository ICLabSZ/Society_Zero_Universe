"""
测试新 MCP 架构的 Feature

这个 Feature 专门用于测试重构后的 MCP 架构，验证：
1. Feature 级别的 MCP 配置声明
2. MCPController 的函数注入机制
3. 作用域限制的安全性
4. 运行时控制功能
"""

import logging
from typing import Dict, Any, List
from my_act.base_feature import BaseFeature
from my_act.types import Tool


class TestNewMCPArchitectureFeature(BaseFeature):
    """测试新 MCP 架构的 Feature"""

    def __init__(self):
        super().__init__("test_new_mcp_architecture")
        self.description = "测试新 MCP 架构的功能和安全性"
        self._logger = logging.getLogger(__name__)

        # 测试状态跟踪
        self.test_results = {}
        self.mcp_operations_log = []

    async def _setup(self):
        """初始化 Feature"""
        self._logger.info("🔧 TestNewMCPArchitectureFeature 初始化中...")
        # 基础初始化，MCP 相关的初始化会在 on_mcp_ready 中进行

    def get_mcp_config(self) -> Dict[str, Any]:
        """声明这个 Feature 需要的 MCP 服务配置"""
        return {
            "math-service": {
                "transport": "stdio",
                "enabled": True,
                "command": "/Users/marvin/.miniforge3/envs/general/bin/python",
                "args": ["libs/AgentBubu/math_server.py"],
                "cwd": ".",
                "env": {"PYTHONPATH": ".:libs/AgentBubu"},
            }
        }

    def get_tools(self) -> List[Tool]:
        """返回这个 Feature 提供的工具"""
        return [
            Tool(
                name="test_mcp_architecture",
                description="测试新 MCP 架构的各种功能",
                params={
                    "test_type": {
                        "type": "string",
                        "description": "测试类型：basic_control, scope_test, status_check, tool_management",
                        "enum": [
                            "basic_control",
                            "scope_test",
                            "status_check",
                            "tool_management",
                        ],
                    }
                },
                func=self.test_mcp_architecture,
                required_params=["test_type"],
            ),
            Tool(
                name="demonstrate_mcp_control",
                description="演示 MCP 控制功能",
                params={
                    "action": {
                        "type": "string",
                        "description": "控制动作：disable_tool, enable_tool, disable_server, enable_server, get_status",
                        "enum": [
                            "disable_tool",
                            "enable_tool",
                            "disable_server",
                            "enable_server",
                            "get_status",
                        ],
                    },
                    "server_name": {
                        "type": "string",
                        "description": "MCP 服务器名称",
                        "default": "math-service",
                    },
                    "tool_name": {"type": "string", "description": "工具名称（可选）"},
                },
                func=self.demonstrate_mcp_control,
                required_params=["action"],
            ),
            Tool(
                name="test_math_calculation",
                description="测试数学计算 MCP 工具",
                params={
                    "operation": {
                        "type": "string",
                        "description": "数学操作：add, multiply, factorial, sqrt",
                        "enum": ["add", "multiply", "factorial", "sqrt"],
                    },
                    "a": {"type": "number", "description": "第一个数字"},
                    "b": {"type": "number", "description": "第二个数字（可选）"},
                    "n": {"type": "integer", "description": "整数（用于阶乘）"},
                },
                func=self.test_math_calculation,
                required_params=["operation"],
            ),
        ]

    async def test_mcp_architecture(self, test_type: str) -> str:
        """测试 MCP 架构的各种功能"""
        self._logger.info(f"🧪 开始测试 MCP 架构：{test_type}")

        if not hasattr(self, "mcp_server") or self.mcp_server is None:
            return "❌ MCP 控制器未注入，新架构可能未正确初始化"

        try:
            if test_type == "basic_control":
                return await self._test_basic_control()
            elif test_type == "scope_test":
                return await self._test_scope_limitation()
            elif test_type == "status_check":
                return await self._test_status_check()
            elif test_type == "tool_management":
                return await self._test_tool_management()
            else:
                return f"❌ 未知的测试类型：{test_type}"

        except Exception as e:
            error_msg = f"❌ 测试失败：{e}"
            self._logger.error(error_msg, exc_info=True)
            return error_msg

    async def _test_basic_control(self) -> str:
        """测试基础控制功能"""
        results = []

        # 测试获取状态
        status = self.mcp_server.get_status()
        results.append(f"✅ 状态查询成功：{len(status)} 个服务器")

        # 测试列出服务器
        servers = self.mcp_server.list_servers()
        results.append(f"✅ 服务器列表：{servers}")

        # 测试列出工具
        if servers:
            tools = self.mcp_server.list_tools(servers[0])
            results.append(f"✅ 工具列表：{tools}")

        return "\n".join(results)

    async def _test_scope_limitation(self) -> str:
        """测试作用域限制"""
        results = []

        # 测试只能访问自己的服务器
        servers = self.mcp_server.list_servers()
        results.append(f"✅ 可访问的服务器：{servers}")

        # 验证 feature_name 正确设置
        if hasattr(self.mcp_server, "feature_name"):
            results.append(f"✅ Feature 名称：{self.mcp_server.feature_name}")

        return "\n".join(results)

    async def _test_status_check(self) -> str:
        """测试状态检查功能"""
        results = []

        # 获取详细状态
        status = self.mcp_server.get_status()
        results.append(f"✅ 详细状态：{status}")

        # 检查连接状态
        servers = self.mcp_server.list_servers()
        for server in servers:
            conn_status = self.mcp_server.get_connection_status(server)
            results.append(f"✅ {server} 连接状态：{conn_status}")

        return "\n".join(results)

    async def _test_tool_management(self) -> str:
        """测试工具管理功能"""
        results = []

        # 测试禁用和启用工具
        servers = self.mcp_server.list_servers()
        if servers:
            server = servers[0]
            tools = self.mcp_server.list_tools(server)

            if tools:
                tool = tools[0]

                # 禁用工具
                disable_result = self.mcp_server.disable(server, tool)
                results.append(f"✅ 禁用工具 {tool}：{disable_result}")

                # 检查状态
                enabled = self.mcp_server.is_enabled(server, tool)
                results.append(f"✅ 工具状态检查：{enabled}")

                # 重新启用工具
                enable_result = self.mcp_server.enable(server, tool)
                results.append(f"✅ 启用工具 {tool}：{enable_result}")

        return "\n".join(results)

    async def demonstrate_mcp_control(
        self, action: str, server_name: str = "math-service", tool_name: str = None
    ) -> str:
        """演示 MCP 控制功能"""
        if not hasattr(self, "mcp_server") or self.mcp_server is None:
            return "❌ MCP 控制器未注入"

        try:
            if action == "disable_tool" and tool_name:
                result = self.mcp_server.disable(server_name, tool_name)
                self.mcp_operations_log.append(
                    f"禁用工具 {server_name}.{tool_name}: {result}"
                )
                return f"✅ 禁用工具 {server_name}.{tool_name}: {result}"

            elif action == "enable_tool" and tool_name:
                result = self.mcp_server.enable(server_name, tool_name)
                self.mcp_operations_log.append(
                    f"启用工具 {server_name}.{tool_name}: {result}"
                )
                return f"✅ 启用工具 {server_name}.{tool_name}: {result}"

            elif action == "disable_server":
                result = self.mcp_server.disable(server_name)
                self.mcp_operations_log.append(f"禁用服务器 {server_name}: {result}")
                return f"✅ 禁用服务器 {server_name}: {result}"

            elif action == "enable_server":
                result = self.mcp_server.enable(server_name)
                self.mcp_operations_log.append(f"启用服务器 {server_name}: {result}")
                return f"✅ 启用服务器 {server_name}: {result}"

            elif action == "get_status":
                status = self.mcp_server.get_status(server_name)
                return f"✅ 服务器 {server_name} 状态：{status}"

            else:
                return f"❌ 无效的动作：{action}"

        except Exception as e:
            error_msg = f"❌ 控制操作失败：{e}"
            self._logger.error(error_msg, exc_info=True)
            return error_msg

    async def test_math_calculation(
        self, operation: str, a: float = None, b: float = None, n: int = None
    ) -> str:
        """测试数学计算功能"""
        # 这个方法将通过 Agent 的工具注册表调用实际的 MCP 数学工具
        # 这里我们返回一个指示，让 Agent 知道应该调用哪个 MCP 工具

        if operation == "add" and a is not None and b is not None:
            return f"请调用 math-service 的 add 工具计算 {a} + {b}"
        elif operation == "multiply" and a is not None and b is not None:
            return f"请调用 math-service 的 multiply 工具计算 {a} × {b}"
        elif operation == "factorial" and n is not None:
            return f"请调用 math-service 的 factorial 工具计算 {n}!"
        elif operation == "sqrt" and a is not None:
            return f"请调用 math-service 的 sqrt 工具计算 √{a}"
        else:
            return f"❌ 参数不足或无效的操作：{operation}"

    async def on_mcp_ready(self):
        """当 MCP 服务准备就绪时调用"""
        self._logger.info("🎉 TestNewMCPArchitectureFeature MCP 服务已准备就绪")

        if hasattr(self, "mcp_server") and self.mcp_server:
            # 记录可用的服务器和工具
            servers = self.mcp_server.list_servers()
            self._logger.info(f"📋 可用的 MCP 服务器：{servers}")

            for server in servers:
                tools = self.mcp_server.list_tools(server)
                self._logger.info(f"🔧 {server} 的工具：{tools}")

    async def cleanup(self):
        """清理资源"""
        self._logger.info("🧹 TestNewMCPArchitectureFeature 清理完成")
        if self.mcp_operations_log:
            self._logger.info(f"📝 MCP 操作日志：{self.mcp_operations_log}")
