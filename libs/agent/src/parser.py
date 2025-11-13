import json
import re
from enum import Enum
from typing import Any, AsyncGenerator, Dict, Optional

import json_repair

from .tools import ToolRegistry
from .types import (
    StructuredThoughtChunk as ThoughtChunk,
    StructuredActionChunk as ActionChunk,
    StructuredObservationChunk as ObservationChunk,
    StructuredFinalAnswerChunk as FinalAnswerChunk,
    StructuredErrorChunk as ErrorChunk,
    StructuredChunk as BaseChunk,
    ChunkType,
)


class ParserState(Enum):
    NORMAL, IN_THOUGHT, IN_ACTION, BUFFERING, STREAMING_PARAMETER = range(5)


class ParserException(Exception):
    pass


class StreamingParser:
    def __init__(self, tool_registry: ToolRegistry):
        self._tool_registry = tool_registry
        self.state = ParserState.NORMAL
        self.buffer = ""
        self.tag_buffer = ""
        self.current_tag = None
        self.has_action = False
        self.current_action_attrs: Dict[str, str] = {}

        # 新增：流式参数支持
        self.current_action_id: Optional[str] = None
        self.streaming_param_name: Optional[str] = None
        self.current_params: Dict[str, Any] = {}
        self.action_counter = 0
        self.tag_configs = {
            "thought": {
                "start_tag": "<thought>",
                "end_tag": "</thought>",
                "state": ParserState.IN_THOUGHT,
            },
            "action": {
                "start_tag": "<action",
                "end_tag": "</action>",
                "state": ParserState.IN_ACTION,
            },
            "final_answer": {
                "start_tag": "<final_answer>",
                "end_tag": "</final_answer>",
                "state": ParserState.IN_THOUGHT,
            },
        }

    def _detect_format_errors(self, buffer: str, state: ParserState) -> Optional[str]:
        """检测格式错误，返回错误信息或None"""
        import re

        # 检测1: action标签缺少tool属性
        if buffer.startswith("<action") and buffer.endswith(">"):
            if not re.search(r'tool\s*=\s*["\'][^"\']+["\']', buffer):
                return 'Action标签缺少tool属性。正确格式: <action tool="工具名">参数</action>'

        # 检测2: 流式参数格式错误
        if "@" in buffer and state == ParserState.IN_ACTION:
            # 检查是否有正确的流式参数格式
            if not re.search(r"@\w+>", buffer):
                return "流式参数格式错误。正确格式: @参数名>内容"

        # 检测3: 流式参数状态下的错误
        if state == ParserState.STREAMING_PARAMETER:
            # 检查是否有不完整的流式参数
            if "@" in buffer and not re.search(r"@\w+>", buffer):
                return "流式参数格式不完整。正确格式: @参数名>内容"

        # 检测4: 嵌套标签错误
        if buffer.count("<action") > 1:
            return "检测到嵌套的action标签，这是不允许的"

        # 检测5: 不完整的标签 - 对流式参数使用更大的限制
        if state == ParserState.STREAMING_PARAMETER and len(buffer) > 10000:
            return "流式参数内容过长，可能缺少</action>结束标签"
        elif state != ParserState.NORMAL and len(buffer) > 1000:  # 防止无限累积
            return "标签内容过长，可能存在未闭合的标签"

        return None

    def _parse_attribute_value(self, value: str) -> Any:
        """解析属性值，支持字符串、数字、布尔值"""
        # 布尔值
        if value.lower() in ("true", "false"):
            return value.lower() == "true"

        # 数字 (整数)
        if value.isdigit() or (value.startswith("-") and value[1:].isdigit()):
            return int(value)

        # 数字 (浮点数)
        try:
            if "." in value:
                return float(value)
        except ValueError:
            pass

        # 默认作为字符串
        return value

    def _reset_parser_state(self):
        """重置解析器状态，用于错误恢复"""
        self.state = ParserState.NORMAL
        self.buffer = ""
        self.tag_buffer = ""
        self.current_tag = None
        self.has_action = False
        self.current_action_attrs = {}
        self.current_action_id: Optional[str] = None
        self.streaming_param_name: Optional[str] = None
        self.current_params = {}

    def supports_new_types(self) -> bool:
        """检查解析器是否支持新的类型系统"""
        return True

    def get_supported_chunk_types(self) -> list:
        """获取支持的 Chunk 类型列表"""
        return [
            ChunkType.THOUGHT,
            ChunkType.ACTION,
            ChunkType.OBSERVATION,
            ChunkType.FINAL_ANSWER,
            ChunkType.ERROR,
        ]

    async def process_chunk(self, chunk: str) -> AsyncGenerator[BaseChunk, None]:
        for char in chunk:
            async for item in self._process_char(char):
                yield item

    async def _process_char(self, char: str) -> AsyncGenerator[BaseChunk, None]:
        if self.state == ParserState.NORMAL:
            if char == "<":
                self.state = ParserState.BUFFERING
                self.tag_buffer = char
            else:
                yield FinalAnswerChunk(text=char)

        elif self.state == ParserState.BUFFERING:
            self.tag_buffer += char
            if char == ">":
                # 检查是否是自闭合标签
                if self.tag_buffer.endswith("/>"):
                    # 处理自闭合标签
                    async for chunk in self._handle_self_closing_tag(self.tag_buffer):
                        yield chunk
                    self._reset_parser_state()
                    return

                # 错误检测: 在处理标签之前检测格式错误
                if error_msg := self._detect_format_errors(self.tag_buffer, self.state):
                    # 先输出原始文本，再输出错误
                    yield FinalAnswerChunk(text=self.tag_buffer)
                    yield ErrorChunk(content=error_msg, error_type="format_error")
                    self._reset_parser_state()
                    return

                matched_tag = self._check_start_tag(self.tag_buffer)
                if matched_tag:
                    self._enter_tag_state(matched_tag, self.tag_buffer)

                    # 如果是流式action，立即生成流式开始chunk
                    if (
                        matched_tag == "action"
                        and self.state == ParserState.STREAMING_PARAMETER
                    ):
                        tool_name = self.current_action_attrs.get("tool")
                        if tool_name:
                            yield ActionChunk(
                                tool_name=tool_name,
                                params=self.current_params,
                                raw_content=self.tag_buffer,
                                id=self.current_action_id,
                                stream_param=self.streaming_param_name,
                            )
                        else:
                            # 先输出原始文本，再输出错误
                            yield FinalAnswerChunk(text=self.tag_buffer)
                            print("Missing 'tool' attribute in action tag")
                            yield ErrorChunk(
                                content="Missing 'tool' attribute in action tag"
                            )
                            # 没有tool属性，生成纠偏信号

                            # yield Exception("Missing 'tool' attribute in action tag")

                            # yield CorrectionSignal(
                            #     detected_pattern="<action>",
                            #     correction_prefix='<action tool="',
                            #     original_content=self.tag_buffer,
                            # )
                else:
                    # 不是有效标签，作为普通文本输出（保留完整内容）
                    yield FinalAnswerChunk(text=self.tag_buffer)
                    self.state = ParserState.NORMAL
                self.tag_buffer = ""

        elif self.state in [ParserState.IN_THOUGHT, ParserState.IN_ACTION]:
            self.buffer += char
            if self.current_tag is None:
                # 状态不一致，重置
                self._reset_parser_state()
                return
            end_tag = self.tag_configs[self.current_tag]["end_tag"]

            if self.buffer.endswith(end_tag):
                # We found the end tag. Process the content inside.
                async for item in self._exit_tag_state():
                    yield item
            else:
                # If not an end tag, and we are in a thought, stream the char
                # But we must ensure the char is not part of the end_tag itself
                is_approaching_end = False
                for i in range(len(end_tag), 0, -1):
                    if self.buffer.endswith(end_tag[:i]):
                        is_approaching_end = True
                        break

                if not is_approaching_end and self.state == ParserState.IN_THOUGHT:
                    if self.current_tag == "thought":
                        yield ThoughtChunk(text=char)
                    elif self.current_tag == "final_answer":
                        yield FinalAnswerChunk(text=char)

        elif self.state == ParserState.STREAMING_PARAMETER:
            # 流式参数模式：检测结束标签
            self.buffer += char

            # 错误检测: 定期检测流式参数格式
            if len(self.buffer) % 100 == 0:  # 每100个字符检测一次
                if error_msg := self._detect_format_errors(self.buffer, self.state):
                    # 保留已生成的流式内容并自动补上结束标签
                    async for chunk in self._handle_streaming_error_with_recovery(
                        error_msg
                    ):
                        yield chunk
                    return

            if self.buffer.endswith("</action>"):
                # 错误检测: 检查流式内容是否完整
                if error_msg := self._detect_format_errors(self.buffer, self.state):
                    # 保留已生成的流式内容并自动补上结束标签
                    async for chunk in self._handle_streaming_error_with_recovery(
                        error_msg
                    ):
                        yield chunk
                    return

                # 流式结束 - 不需要发送最后的内容chunk，因为内容已经通过逐字符发送了
                # 直接发送流式结束chunk
                yield ActionChunk(
                    tool_name="",
                    params={},
                    raw_content="</action>",
                    id=self.current_action_id,
                    end=True,
                )

                # 重置状态
                self.state = ParserState.NORMAL
                self.buffer = ""
                self.current_action_id = None
                self.streaming_param_name = None
                self.current_params = {}
            else:
                # 检测是否接近结束标签
                is_approaching_end = False
                end_tag = "</action>"
                for i in range(len(end_tag), 0, -1):
                    if self.buffer.endswith(end_tag[:i]):
                        is_approaching_end = True
                        break

                if not is_approaching_end:
                    # 发送流式内容chunk
                    yield ActionChunk(
                        tool_name="",
                        params={},
                        raw_content=char,
                        id=self.current_action_id,
                        content=char,
                    )

    def _check_start_tag(self, buffer: str) -> str | None:
        # 检查action标签（带属性或不带属性）
        if buffer.startswith("<action") and buffer.endswith(">"):
            return "action"

        # 检查其他标签
        for tag_name, config in self.tag_configs.items():
            if buffer == config["start_tag"]:
                return tag_name
        return None

    def _enter_tag_state(self, tag_name: str, tag_content: str):
        self.current_tag = tag_name
        self.state = self.tag_configs[tag_name]["state"]
        self.buffer = ""
        if tag_name == "action":
            # 解析属性：支持有值的属性和无值的@属性
            self.current_action_attrs = {}

            # 匹配有值的属性: key="value", key='value' 和 key=value (无引号)
            # 1. 匹配带双引号的字符串: key="value"
            quoted_attrs = re.findall(r'([@\w]+)="([^"]*)"', tag_content)
            for key, value in quoted_attrs:
                self.current_action_attrs[key] = value

            # 2. 匹配带单引号的字符串: key='value'
            single_quoted_attrs = re.findall(r"([@\w]+)='([^']*)'", tag_content)
            for key, value in single_quoted_attrs:
                # 跳过已经处理过的带双引号属性
                if key not in self.current_action_attrs:
                    self.current_action_attrs[key] = value

            # 3. 匹配无引号的数值/布尔值: key=123.4 或 key=true
            # 注意：需要排除单引号，避免与单引号属性冲突
            unquoted_attrs = re.findall(r"([@\w]+)=([^\s\"'>]+)(?=\s|>)", tag_content)
            for key, value in unquoted_attrs:
                # 跳过已经处理过的带引号属性
                if key not in self.current_action_attrs:
                    self.current_action_attrs[key] = self._parse_attribute_value(value)

            # 匹配无值的@属性: @key
            attrs_without_values = re.findall(r"(@\w+)(?=\s|>)", tag_content)
            for key in attrs_without_values:
                self.current_action_attrs[key] = ""  # 无值属性设为空字符串

            # 检查是否有流式参数，如果有，立即切换到流式模式
            streaming_param = self._detect_streaming_param(self.current_action_attrs)
            if streaming_param:
                self.state = ParserState.STREAMING_PARAMETER
                # 设置流式状态变量
                self.current_action_id = self._generate_action_id()
                self.streaming_param_name = streaming_param
                # 提取非流式参数
                self.current_params = {
                    k: v
                    for k, v in self.current_action_attrs.items()
                    if not k.startswith("@") and k != "tool"
                }

    def _check_end_tag(self) -> bool:
        if not self.current_tag:
            return False
        return self.buffer.endswith(self.tag_configs[self.current_tag]["end_tag"])

    async def _exit_tag_state(self) -> AsyncGenerator[BaseChunk, None]:
        if self.current_tag is None:
            # 状态不一致，重置
            self._reset_parser_state()
            return
        config = self.tag_configs[self.current_tag]
        content_plus_tag = self.buffer
        content = content_plus_tag[: -len(config["end_tag"])].strip()

        if self.current_tag == "thought":
            # In the new logic, thought text is streamed char by char.
            # When we exit, we yield a close chunk to signal the end.
            yield ThoughtChunk(text="", is_close=True)
        elif self.current_tag == "final_answer":
            # Similar to thought, yield a close chunk for final_answer
            yield FinalAnswerChunk(text="", is_close=True)
        elif self.current_tag == "action":
            self.has_action = True

            # 检查是否有流式参数
            streaming_param = self._detect_streaming_param(self.current_action_attrs)

            async for item in self._parse_action(content, self.current_action_attrs):
                yield item

                # 如果是流式开始chunk，切换到流式模式
                if (
                    isinstance(item, ActionChunk)
                    and streaming_param
                    and item.is_streaming_start()
                ):
                    self.state = ParserState.STREAMING_PARAMETER
                    self.buffer = ""  # 清空buffer，准备接收流式内容
                    return  # 不重置状态，保持流式模式

        # 只有在非流式模式下才重置状态
        if self.state != ParserState.STREAMING_PARAMETER:
            self.state = ParserState.NORMAL
            self.current_tag = None
            self.buffer = ""
            self.current_action_attrs = {}

    def _detect_streaming_param(self, attrs: Dict[str, str]) -> Optional[str]:
        """检测流式参数名称（以@开头的属性）"""
        for key in attrs.keys():
            if key.startswith("@"):
                return key[1:]  # 去掉@前缀
        return None

    def _generate_action_id(self) -> str:
        """生成唯一的action ID"""
        self.action_counter += 1
        return f"action_{self.action_counter:03d}"

    async def _parse_action(
        self, json_content: str, attrs: Dict[str, str]
    ) -> AsyncGenerator[BaseChunk, None]:
        tool_name = attrs.get("tool")
        if not tool_name:
            # 检测纠偏需求
            print("Missing 'tool' attribute in action tag")
            yield ErrorChunk(content="Missing 'tool' attribute in action tag")
            # yield CorrectionSignal(
            #     detected_pattern="<action>",
            #     correction_prefix='<action tool="',
            #     original_content="<action>",
            # )
            return

        # 检测是否有流式参数
        streaming_param = self._detect_streaming_param(attrs)

        if streaming_param:
            # 流式模式：生成流式开始chunk
            action_id = self._generate_action_id()

            # 提取非流式参数（不包括@开头的）
            regular_params = {
                k: v for k, v in attrs.items() if not k.startswith("@") and k != "tool"
            }

            # 处理JSON内容作为额外参数
            if json_content.strip():
                try:
                    json_params = json_repair.loads(json_content.strip())
                    if isinstance(json_params, dict):
                        regular_params.update(json_params)
                except Exception:
                    # JSON解析失败，忽略
                    pass

            # 生成流式开始chunk
            yield ActionChunk(
                tool_name=tool_name,
                params=regular_params,
                raw_content=f"<action {' '.join([f'{k}=\"{v}\"' for k, v in attrs.items()])}>",
                id=action_id,
                stream_param=streaming_param,
            )

            # 设置流式状态
            self.current_action_id = action_id
            self.streaming_param_name = streaming_param
            self.current_params = regular_params

        else:
            # 传统模式：完整的action chunk
            # 处理空内容的情况 - 工具不需要参数
            json_content = json_content.strip()
            if not json_content:
                params = {}
            else:
                try:
                    params = json_repair.loads(json_content)
                    if not isinstance(params, dict):
                        raise json.JSONDecodeError(
                            "JSON content did not decode to a dictionary.",
                            json_content,
                            0,
                        )
                except Exception as e:
                    # 如果json解析失败，则可能是：
                    # 1. 大模型输出的json结构无法解析
                    # 2. 大模型在这里没有输出json，而是其他内容（可能漏掉了@content）

                    # 新增：尝试参数恢复机制
                    if json_content.strip():  # 内容不为空，可能是漏掉@content的情况
                        import logging

                        logger = logging.getLogger(__name__)
                        logger.info(
                            f"Parser: JSON parsing failed for tool '{tool_name}', attempting parameter recovery"
                        )
                        logger.info(
                            f"Parser: Failed JSON content: '{json_content[:100]}...'"
                        )
                        logger.info(f"Parser: Action attributes: {attrs}")

                        # 将无法解析的内容保存为特殊参数，供后续恢复使用
                        params = {k: v for k, v in attrs.items() if k != "tool"}
                        params["_missing_streamable_param"] = json_content.strip()

                        logger.info(f"Parser: Created params for recovery: {params}")

                        yield ActionChunk(
                            tool_name=tool_name,
                            params=params,
                            raw_content=f"<action {' '.join([f'{k}=\"{v}\"' for k, v in attrs.items()])}>{json_content}</action>",
                            # 添加特殊标记表示这是一个参数恢复候选
                            parse_error=None,  # 不设置parse_error，让工具执行阶段尝试恢复
                        )
                        logger.info(
                            f"Parser: Created ActionChunk with _missing_streamable_param for potential recovery"
                        )
                    else:
                        # 内容为空，保持原有错误处理
                        yield ActionChunk(
                            tool_name=tool_name,
                            params={k: v for k, v in attrs.items() if k != "tool"},
                            raw_content=f"<action {' '.join([f'{k}=\"{v}\"' for k, v in attrs.items()])}>{json_content}</action>",
                            parse_error=f"Invalid JSON in action value. You should check if the action is correctly formatted: An @param or a valid json string needed. Error: {e}",
                        )
                    return

            # 合并属性参数（除了tool）
            regular_attrs = {k: v for k, v in attrs.items() if k != "tool"}
            params.update(regular_attrs)

            attr_string = " ".join([f'{k}="{v}"' for k, v in attrs.items()])
            raw_content = f"<action {attr_string}>{json_content}</action>"
            yield ActionChunk(
                tool_name=tool_name, params=params, raw_content=raw_content
            )

    async def _handle_streaming_error_with_recovery(self, error_msg: str):
        """处理流式参数错误，保留已生成内容并自动补上结束标签"""
        # 如果是流式参数状态且有内容，先输出已累积的内容
        if self.state == ParserState.STREAMING_PARAMETER and self.buffer:
            # 移除可能的部分结束标签
            content = self.buffer
            if content.endswith("</action>"):
                content = content[:-9]
            elif content.endswith("</actio"):
                content = content[:-7]
            elif content.endswith("</acti"):
                content = content[:-6]
            elif content.endswith("</act"):
                content = content[:-5]
            elif content.endswith("</ac"):
                content = content[:-4]
            elif content.endswith("</a"):
                content = content[:-3]
            elif content.endswith("</"):
                content = content[:-2]
            elif content.endswith("<"):
                content = content[:-1]

            # 输出已累积的流式内容
            if content:
                yield ActionChunk(
                    tool_name="",
                    params={},
                    raw_content=content,
                    id=self.current_action_id,
                    content=content,
                )

            # 自动补上结束标签
            yield ActionChunk(
                tool_name="",
                params={},
                raw_content="</action>",
                id=self.current_action_id,
                end=True,
            )

        # 输出错误信息
        yield ErrorChunk(content=error_msg, error_type="streaming_error_recovered")

        # 重置状态
        self._reset_parser_state()

    async def _handle_self_closing_tag(
        self, tag_buffer: str
    ) -> AsyncGenerator[BaseChunk, None]:
        """处理自闭合标签，如 <action tool="create_file" content="test" />"""
        # 验证是否是 action 自闭合标签
        if not (tag_buffer.startswith("<action") and tag_buffer.endswith("/>")):
            # 不是 action 自闭合标签，作为普通文本输出
            yield FinalAnswerChunk(text=tag_buffer)
            return

        try:
            # 提取属性部分：移除 "<action" 和 "/>"
            attr_content = tag_buffer[7:-2].strip()  # 7 = len("<action"), 2 = len("/>")

            # 解析属性
            attributes = self._parse_self_closing_attributes(attr_content)

            # 验证必需的 tool 属性
            if "tool" not in attributes:
                yield FinalAnswerChunk(text=tag_buffer)
                yield ErrorChunk(
                    content="Missing 'tool' attribute in self-closing action tag"
                )
                return

            tool_name = attributes.pop("tool")
            params = attributes  # 剩余的属性作为参数

            # 创建 ActionChunk
            action_chunk = ActionChunk(
                tool_name=tool_name,
                params=params,
                raw_content=tag_buffer,
                id=f"action_{self.action_counter}",
            )

            self.action_counter += 1
            yield action_chunk

        except Exception as e:
            # 解析错误，输出原始内容和错误信息
            yield FinalAnswerChunk(text=tag_buffer)
            yield ErrorChunk(content=f"Error parsing self-closing action tag: {str(e)}")

    def _parse_self_closing_attributes(self, attr_string: str) -> Dict[str, Any]:
        """解析自闭合标签的属性"""
        attributes = {}

        # 使用正则表达式解析属性
        # 支持: attr="value", attr='value', attr=value, attr=123, attr=true

        # 1. 匹配带双引号的属性: key="value"
        quoted_attrs = re.findall(r'(\w+)="([^"]*)"', attr_string)
        for key, value in quoted_attrs:
            attributes[key] = value

        # 2. 匹配带单引号的属性: key='value'
        single_quoted_attrs = re.findall(r"(\w+)='([^']*)'", attr_string)
        for key, value in single_quoted_attrs:
            if key not in attributes:  # 避免重复
                attributes[key] = value

        # 3. 匹配无引号的属性: key=value (数值、布尔值等)
        unquoted_attrs = re.findall(r'(\w+)=([^\s"/>]+)(?=\s|/>|$)', attr_string)
        for key, value in unquoted_attrs:
            if key not in attributes:  # 避免重复
                attributes[key] = self._parse_attribute_value(value)

        return attributes
