from contextlib import asynccontextmanager
from copy import deepcopy
import json
import asyncio
from typing import Any, Optional, Tuple, List, Dict

from fastmcp import FastMCP
from fastmcp.client import Client
from fastmcp.client.transports import NpxStdioTransport, UvxStdioTransport
from src.basic.utils.llms import LLMClient
from src.basic.utils.json_utils import save_json_load2
from src.basic.prompts.mcp_prompts import MCP_ACTION_PROMPT_TEMPLATE
from src.basic.utils.async_property import async_cached_property
from basic_core.society_mcp import all_tools


class MCPManager():

    def __init__(self, mcps_config: Dict[str, Dict[str, str]], llm_client: LLMClient):
        """
        初始化MCPManager

        参数:
            mcps_config: MCP配置字典
                示例:
                {
                    "product_api": {"url": "http://host1/mcp", "prefix": "prod", "desc": "产品API工具"},
                    "user_utils": {"url": "http://host2/mcp", "prefix": "user", "desc": "用户工具"},
                    "generic_tools": {"url": "http://host3/mcp", "prefix": "", "desc": "通用工具（无前缀）"}
                }
            llm_client: LLMClient实例，用于MCP的推理
        """
        if not mcps_config:
            raise ValueError("mcps_config不能为空")

        print("创建 mcp_manager, config:", mcps_config)

        self.mcps_config = mcps_config
        self.llm_client = llm_client
        self.mcp_details_map: Dict[str, Dict[str, str]] = {} # 存储MCP名称 -> {prefix, url, desc}
        self.defined_prefixes: set[str] = set() # 存储配置中所有非空前缀
        self.mcp_client: Optional[Client] = None
        self.simulator_mcp: FastMCP = None
        # 添加一个锁来保护mcp_client并发访问
        self.client_lock = asyncio.Lock()

    @asynccontextmanager
    async def mcp_context(self):
        """
        异步上下文管理器，用于管理 MCP 客户端的生命周期
        使用示例:
        async with mcp_manager.mcp_context():
            # 在这里使用 mcp_client
            result = await mcp_manager.reasoning(...)
        """
        try:
            if not self.mcp_client:
                print("----- mcp 先初始化 -----")
                await self.initialize()
            # if not self.mcp_client:
            #     raise RuntimeError("MCP client initialization failed")

            async with self.mcp_client:
                        # 清理一下
                print("----- mcp_context 开始(manager id:", id(self), ") -----")
                # self.reset_tools_cache()
                # tools = await self.all_tools
                # print("初始化完成，可用的tools:", tools)
                yield self
                print("----- mcp_context 结束(manager id:", id(self), ") -----")
        except Exception as e:
            print(f"MCP context 发生错误: {e}, Manager id:", id(self))

            raise e
        finally:
            print("----- mcp_context 结束 -----")
            # await self.close_client()

    @property
    def available_mcps(self) -> List[str]:
        """
        返回所有配置的MCP名称
        """
        return [f"{name}: {info['desc']}" for name, info in self.mcps_config.items()]

    def _build_transport(self, config_val):
        if "url" in config_val:
            return config_val["url"]
        if "script" in config_val:
            return config_val['script']
        elif "npx" in config_val:
            return NpxStdioTransport(package=config_val["npx"], env_vars=config_val.get("env"))
        elif "uvx" in config_val:
            return UvxStdioTransport(config_val["uvx"], env_vars=config_val.get("env"))
        elif "command" in config_val:
            # 兼容 fastmcp config dict
            return config_val
        elif "fastmcp" in config_val:
            return config_val["fastmcp"]        # 直接包含一个fastmcp实例
        else:
            raise ValueError("MCP配置必须包含url、npx、uv、command或fastmcp字段")

    # def inject_simulator(self, world, data_collector):
    #     # 这个函数用于将society模拟器的一些重要功能，注入到mcp的客户端中
    #     # 这个函数需要由模拟器来调用，将world和data_collector作为参数传入
    #     # 然后，会创建一个fastmcp，是一个server。这个server应该被当前manager直接连接进行管理
    #     # 这个函数应该在initialize函数之前被调用。这样会使得manager的工具列表中，增加一些额外的工具

    #     @asynccontextmanager
    #     async def fastmcp_session():
    #         # fastmcp = FastMCP(lifespan="session")
    #         yield {"world": world, "data_collector": data_collector}
    #         # await fastmcp.close()

    #     fastmcp = FastMCP(lifespan=fastmcp_session)
    #     fastmcp.add_tool(update_actor_attrs)
    #     fastmcp.add_tool(update_actor_params)
    #     self.society_mcps = fastmcp

    @classmethod
    async def create_for_simulator(cls, simulator, data_collector, config, llm):

        # 先为这个simulator写一个fastmcp
        @asynccontextmanager
        async def fastmcp_session(mcp):
            # fastmcp = FastMCP(lifespan="session")
            yield {"simulator": simulator, "data_collector": data_collector}
            # await fastmcp.close()

        fastmcp = FastMCP(lifespan=fastmcp_session)

        for tool_func in all_tools:
            # 使用装饰器将函数注册为工具
            fastmcp.tool()(tool_func)

        print("simulator_mcp的工具:", await fastmcp.get_tools())

        config = deepcopy(config)
        config['simulator'] = {
            "desc": "模拟器",
            "fastmcp": fastmcp,
        }

        instance = cls(config, llm)
        instance.simulator_mcp = fastmcp

        return instance



    async def initialize(self):
        """
        初始化并启动MCP客户端
        此方法应在创建MCPManager实例后、调用reasoning方法前调用
        """

        print(f"正在初始化MCP客户端，配置: {[f'{k}' for k, v in self.mcps_config.items()]}")


        self.mcp_details_map = {}
        self.defined_prefixes = set()
        transports = {}

        # print(f"开始处理MCP配置: {self.mcps_config}")

        for mcp_name, config_val in self.mcps_config.items():
            prefix = config_val.get("prefix", "").strip()
            # print(f"处理MCP {mcp_name}, 前缀: {prefix}")

            self.mcp_details_map[mcp_name] = {
                "prefix": prefix,
                "desc": config_val.get("desc", f"{mcp_name}的工具")
            }
            if prefix:
                self.defined_prefixes.add(prefix)
                # print(f"添加前缀 {prefix} 到defined_prefixes")

            transport = self._build_transport(config_val)
            transports[mcp_name] = transport
            # print(f"为 {mcp_name} 创建transport: {transport}")

        if not transports:
            # print("mcps_config中没有有效的MCP配置")
            self.mcp_client = None
            return

        # print(f"检测到 {len(transports)} 个MCP配置")

        if len(transports) > 1:
            # print("使用多MCP配置模式")
            # 多MCP，统一用标准config格式
            main_mcp_server = FastMCP()
            for mcp_name, transport in transports.items():
                # print(f"导入MCP服务器 {mcp_name}")

                if isinstance(transport, FastMCP):
                    # 如果transport本身就是一个FastMCP实例，直接挂载
                    main_mcp_server.mount(mcp_name, transport)
                else:
                    # 否则，假设它是一个transport配置，创建client再包装成server
                    submcp = FastMCP.from_client(Client(transport))
                    main_mcp_server.mount(mcp_name, submcp)

            print("main_mcp_server的挂载:", main_mcp_server._mounted_servers)
            self.mcp_client = Client(main_mcp_server)
            # print("创建多MCP客户端完成")
        else:
            # 单MCP
            only_name = list(transports.keys())[0]
            transport = transports[only_name]
            # print(f"使用单MCP模式，MCP名称: {only_name}")
            self.mcp_client = Client(transport)
            # print("创建单MCP客户端完成")



    @async_cached_property
    async def all_tools(self):
        """缓存并返回所有工具列表"""
        # print("被调用...", self.mcp_client)
        if not self.mcp_client:
            return []
        try:
            # 使用锁保护list_tools调用
            async with self.client_lock:
                result = await self.mcp_client.list_tools()
            return result
        except Exception as e:
            print(f"❌ Failed to list tools: {e}")
            return []

    def reset_tools_cache(self):
        """重置工具列表缓存，强制下次访问 all_tools 时重新获取工具列表"""
        self.__class__.all_tools.reset_cache(self)
        # print("工具列表缓存已重置")

    async def _build_dynamic_tools_prompt(self, allowed_mcp_names: List[str]) -> str:
        """
        从MCP客户端动态获取工具列表，按allowed_mcp_names过滤，并生成LLM友好的描述字符串
        """
        if not self.mcp_client:
            print("MCP客户端不可用或未初始化", id(self), "给定的allowed_mcp_names:", allowed_mcp_names)
            return "MCP客户端不可用或未初始化"

        if not allowed_mcp_names:
            return "未指定允许用于此推理步骤的MCP"

        # 获取所有工具
        all_tools = await self.all_tools

        # 构建允许的前缀列表
        allowed_prefixes = set()

        # 检查是否允许simulator
        if "simulator" in allowed_mcp_names:
            allowed_prefixes.add("simulator_")

        # 添加其他MCP的前缀
        for mcp_name in allowed_mcp_names:
            if mcp_name in self.mcp_details_map:
                prefix = self.mcp_details_map[mcp_name]["prefix"]
                if prefix:  # 只添加非空前缀
                    allowed_prefixes.add(prefix)

        # print("正在构建工具描述 for mcps:", allowed_mcp_names)
        # print("允许的工具前缀:", allowed_prefixes)

        # 筛选工具
        tool_descs = []
        for tool in all_tools:
            # 检查工具是否以允许的前缀开头
            is_allowed = any(tool.name.startswith(prefix) for prefix in allowed_prefixes)

            # print(f"工具: {tool.name}, 允许: {is_allowed}")

            if is_allowed:
                # 构建参数描述
                params = tool.inputSchema.get("properties", {})
                param_str = ", ".join(
                    [f"{k}({v.get('title', k)})" for k, v in params.items()]
                )
                # 添加到描述列表
                tool_descs.append(f"{tool.name}: {tool.description} - 参数: {param_str}")

        if not tool_descs:
            return "指定的允许MCP没有可用工具，或MCP客户端未就绪"

        return "\n".join(tool_descs)


    async def _build_action_prompt(self, context: Dict, last_tool_result: Optional[Any], allowed_mcps: List[str], system: Optional[str] = None, as_json: bool = False) -> str:
        """构建用于决策下一步操作的提示"""
        tools_prompt = await self._build_dynamic_tools_prompt(allowed_mcps)

        last_tool_result_section = (
            f"\n上一工具调用结果: {json.dumps(last_tool_result, ensure_ascii=False, indent=2)}\n"
            if last_tool_result is not None
            else ""
        )
        scratchpad_section = (
            f"\nScratchpad (Previous steps in this reasoning process):\n{json.dumps(context.get('history', []), ensure_ascii=False, indent=2)}\n"
            if context.get("history")
            else ""
        )
        system_section = f"\n系统提示: {system}\n" if system else ""

        final_output_guidance = "dict" if as_json else "str"

        return MCP_ACTION_PROMPT_TEMPLATE.format(
            tools_prompt=tools_prompt,
            query=context["prompt"],
            params="{}",  # 简化为空对象
            last_tool_result_section=last_tool_result_section,
            scratchpad_section=scratchpad_section,
            instruction_section=system_section,
            final_output_guidance=final_output_guidance
        )

    async def reasoning(
        self,
        prompt: str,
        allowed_mcps: Optional[list[str]] = None, # 允许使用的MCP名称列表（来自mcps_config的键）
        system: Optional[str] = None, # LLM的整体系统消息
        history: Optional[list[dict]] = None, # 外部对话历史 (OpenAI messages format)
        llm_client: Optional[LLMClient] = None,
        other_mcp_client: Optional[Client] = None,
        as_json: bool = False,
        max_loops: int = 5,
        verbose: bool = False,
    ) -> Tuple[str | dict, list[dict]]:
        """
        执行多步推理和工具调用

        参数:
            prompt: 用户的输入提示 (初始查询)
            allowed_mcps: 允许用于此推理任务的MCP名称列表（来自mcps_config的键）
                          如果为None或空，则不显式允许任何MCP工具
            system: 可选的系统提示，用于指导LLM (作为 "system" role message)
            history: 可选的外部历史记录 (OpenAI messages format)，附加到推理链
            max_loops: 最大推理循环次数

        返回:
            包含最终答案(str | dict)和内部推理轨迹(scratchpad)的元组
        """
        if not llm_client and not self.llm_client:
            # This specific print might be better as a raised exception or logged via a logging framework
            if verbose:
                print("❌ CRITICAL: MCPManager not provided with LLMClient.")
            return "MCPManager未提供LLMClient", []
        if not self.mcp_client:
            if verbose:
                print("❌ CRITICAL: MCP client not initialized. Please call 'initialize' first. Manager id:", id(self))
            return "MCP客户端未初始化，请先调用'initialize'", []

        effective_llm_client = llm_client or self.llm_client
        if not effective_llm_client: # Should be caught by the first check, but for safety
            if verbose:
                print("❌ CRITICAL: LLMClient could not be effectively determined.")
            return "LLMClient未能正确初始化", []

        if not allowed_mcps:
            if verbose:
                print("⚠️  Warning: 'allowed_mcps' not specified. No tools will be available unless intended.")
            effective_allowed_mcps = []
        else:
            effective_allowed_mcps = allowed_mcps

        context: Dict[str, Any] = {
            "prompt": prompt,
            "history": [], # This is the scratchpad
        }

        loop_count = 0
        last_tool_result: Optional[Any] = None

        while loop_count < max_loops:
            loop_count += 1
            if verbose:
                print(f"🔄 Reasoning Loop {loop_count}/{max_loops} 🔄")
                print("--------------------------------------")

            action_prompt_content = await self._build_action_prompt(
                context, last_tool_result, effective_allowed_mcps, system,
                as_json=as_json
            )

            messages_for_llm: list[dict] = []
            if system:
                messages_for_llm.append({"role": "system", "content": system})
            if history:
                messages_for_llm.extend(history)
            messages_for_llm.append({"role": "user", "content": action_prompt_content})

            try:
                llm_response_str = await effective_llm_client.ask_messages(messages_for_llm)
            except Exception as e:
                if verbose:
                    print(f"❌ ERROR: Failed to call LLM (ask_messages): {e}")
                error_message = f"LLM API调用失败: {e}"
                context["history"].append({
                    "loop": loop_count,
                    "thought": "系统错误 - LLM API 调用失败",
                    "action": "error_calling_llm",
                    "action_input": {"error_message": str(e)},
                    "tool_result": {"error": error_message },
                })
                # Consider if as_json affects this error return
                if as_json:
                    return {"error": error_message, "reason": "LLM API call failed"}, context["history"]
                return error_message, context["history"]

            # For verbose debugging, you might uncomment this section:
            # print("🧠 LLM Response (Raw):")
            # try:
            #     parsed_llm_response = json.loads(llm_response_str)
            #     print(json.dumps(parsed_llm_response, indent=2, ensure_ascii=False))
            # except json.JSONDecodeError:
            #     print(llm_response_str)
            # print("-----------------------------")

            try:
                action_data = save_json_load2(llm_response_str)
            except ValueError as e:
                if verbose:
                    print(f"❌ ERROR: Failed to parse LLM action JSON: {e}")
                    print(f"   Raw LLM Response was: {llm_response_str}")
                last_tool_result = {"error": "LLM返回的JSON格式不正确", "raw_response": llm_response_str}
                context["history"].append({
                    "loop": loop_count,
                    "thought": "系统错误 - LLM JSON 解析失败",
                    "action": "error_parsing_llm_response",
                    "action_input": {"error_message": str(e), "raw_response": llm_response_str},
                    "tool_result": last_tool_result,
                })
                if loop_count < max_loops:
                    continue
                else:
                    final_error_msg = "多次尝试后未能获取有效的LLM动作"
                    if as_json:
                         return {"error": final_error_msg, "reason": "Invalid LLM JSON response after multiple retries"}, context["history"]
                    return final_error_msg, context["history"]

            if verbose:
                print("🧠 LLM Action (Parsed):")
                print(json.dumps(action_data, indent=2, ensure_ascii=False))

            thought = action_data.get("thought", "未提供思考过程")
            action_name = action_data.get("action")

            current_step_scratchpad_entry = {
                "loop": loop_count,
                "thought": thought,
                "action": action_name,
            }

            if action_name == "finish":
                final_answer = action_data.get("final_answer")
                if not final_answer:
                    final_answer = {"final_answer": "Not Provided"} if as_json else "Not Provided"

                current_step_scratchpad_entry["action_input"] = action_data.get("action_input", {}) # Per prompt, action_input should be omitted for finish
                current_step_scratchpad_entry["final_answer"] = final_answer
                context["history"].append(current_step_scratchpad_entry)

                if verbose:
                    print("🏁 Action: finish")
                    print("✨ LLM Provided Final Answer:")
                if isinstance(final_answer, str):
                    try:
                        parsed_json_answer = json.loads(final_answer)
                        if verbose:
                            print(json.dumps(parsed_json_answer, indent=2, ensure_ascii=False))
                    except json.JSONDecodeError:
                        if verbose:
                            print(final_answer)
                elif isinstance(final_answer, (dict, list)):
                    if verbose:
                        print(json.dumps(final_answer, indent=2, ensure_ascii=False))
                else:
                    if verbose:
                        print(final_answer)

                if as_json and isinstance(final_answer, str):
                    try:
                        parsed_final_answer = save_json_load2(final_answer)
                        return parsed_final_answer, context["history"]
                    except ValueError:
                        if verbose:
                            print(f"⚠️  WARNING: as_json=True but final_answer was not a valid JSON string.")
                            print(f"   Raw final_answer: {final_answer}")
                        return {"final_answer": final_answer}, context["history"]
                else:
                    return final_answer, context["history"]

            action_input = action_data.get("action_input", {})
            current_step_scratchpad_entry["action_input"] = action_input

            if not action_name:
                if verbose:
                    print("⚠️  WARNING: LLM did not specify an action. This will be treated as an error for this loop.")
                last_tool_result = {"error": "LLM未指定动作"}
                current_step_scratchpad_entry["tool_result"] = last_tool_result
                context["history"].append(current_step_scratchpad_entry)
                continue

            if verbose:
                print(f"🛠️  Executing Tool: {action_name}")
                print(f"   Tool Input:")
                print(json.dumps(action_input, indent=2, ensure_ascii=False))

            tool_result_data: Any = None
            try:
                tool_call_input = action_input if isinstance(action_input, dict) else {}
                # 使用锁保护call_tool调用
                async with self.client_lock:
                    raw_tool_results = await self.mcp_client.call_tool(
                        action_name, tool_call_input
                    )
                if isinstance(raw_tool_results, list):
                    processed_results = []
                    for r_item in raw_tool_results:
                        if hasattr(r_item, 'text') and isinstance(r_item.text, str):
                            processed_results.append(r_item.text)
                        else:
                            processed_results.append(str(r_item))
                    tool_result_data = processed_results if processed_results else "工具执行成功但未返回可处理内容"
                    if len(tool_result_data) == 1:
                        tool_result_data = tool_result_data[0]
                elif hasattr(raw_tool_results, 'text') and isinstance(raw_tool_results.text, str):
                    tool_result_data = raw_tool_results.text
                else:
                    tool_result_data = str(raw_tool_results)

                if verbose:
                    print(f"✅ Tool '{action_name}' executed successfully.")
                    print(f"   Tool Result (first 500 chars):")
                    print(tool_result_data)

                tool_result_str_representation = ""
                if isinstance(tool_result_data, str):
                    try:
                        parsed_json_result = json.loads(tool_result_data)
                        tool_result_str_representation = json.dumps(parsed_json_result, indent=2, ensure_ascii=False)
                    except json.JSONDecodeError:
                        tool_result_str_representation = tool_result_data
                elif isinstance(tool_result_data, (dict, list)):
                    tool_result_str_representation = json.dumps(tool_result_data, indent=2, ensure_ascii=False)
                else:
                    tool_result_str_representation = str(tool_result_data)

                    if verbose:
                        print(f"{tool_result_str_representation[:500]}{'...' if len(tool_result_str_representation) > 500 else ''}")

            except Exception as e:
                error_detail = f"调用工具 '{action_name}' 时出现错误: {str(e)}"
                if verbose:
                    print(f"❌ ERROR: {error_detail}")
                tool_result_data = {"error": error_detail, "tool_name": action_name, "tool_input": action_input}

            last_tool_result = tool_result_data
            current_step_scratchpad_entry["tool_result"] = last_tool_result
            context["history"].append(current_step_scratchpad_entry)

        final_message = "由于达到最大循环次数而未得到'finish'动作，推理循环结束"
        if verbose:
            print(f"🛑 Max loops reached. {final_message}")

        if as_json:
            return {"final_answer": final_message, "reason": "Max loops reached"}, context["history"]
        else:
            return final_message, context["history"]

    async def close_client(self):
        """
        关闭MCP客户端（如果已初始化并进入）
        """
        if self.mcp_client and hasattr(self.mcp_client, '__aexit__'):
            print("正在关闭MCP客户端上下文...")
            try:
                # 使用锁保护__aexit__调用
                async with self.client_lock:
                    await self.mcp_client.__aexit__(None, None, None)
                print("MCP客户端上下文已关闭")
            except Exception as e:
                print(f"关闭MCP客户端上下文时出错: {e}")
        self.mcp_client = None

    async def cleanup(self):
        """清理资源"""
        if self.mcp_client:
            try:
                # 使用锁保护__aexit__调用
                async with self.client_lock:
                    await self.mcp_client.__aexit__(None, None, None)
            except Exception as e:
                print(f"❌ Error closing MCP client: {e}")

        self.mcp_client = None
        self.llm_client = None

# 下面的示例代码在实际使用时可以删除


