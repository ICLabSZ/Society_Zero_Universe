"""
类型转换适配器

提供新旧类型系统之间的转换功能，确保向后兼容性。
"""

from typing import Union, Any
from .types import (
    ThoughtChunk as LegacyThoughtChunk,
    Action as LegacyAction,
    Observation as LegacyObservation,
    FinalAnswerChunk as LegacyFinalAnswerChunk,
    ErrorMessage as LegacyErrorMessage,
)
from .types import (
    StructuredThoughtChunk as ThoughtChunk,
    StructuredActionChunk as ActionChunk,
    StructuredObservationChunk as ObservationChunk,
    StructuredFinalAnswerChunk as FinalAnswerChunk,
    StructuredErrorChunk as ErrorChunk,
    StructuredChunk as BaseChunk,
)


# 旧类型联合
LegacyChunk = Union[
    LegacyThoughtChunk,
    LegacyAction,
    LegacyObservation,
    LegacyFinalAnswerChunk,
    LegacyErrorMessage,
]


def convert_legacy_to_new(legacy_chunk: LegacyChunk) -> BaseChunk:
    """将旧的 Chunk 类型转换为新的结构化 Chunk"""
    if isinstance(legacy_chunk, LegacyThoughtChunk):
        return ThoughtChunk(text=legacy_chunk.text)
    elif isinstance(legacy_chunk, LegacyAction):
        return ActionChunk(
            tool_name=legacy_chunk.tool_name,
            params=legacy_chunk.params,
            raw_content=legacy_chunk.raw_content,
        )
    elif isinstance(legacy_chunk, LegacyObservation):
        return ObservationChunk(
            tool_name=legacy_chunk.tool_name, result=legacy_chunk.result
        )
    elif isinstance(legacy_chunk, LegacyFinalAnswerChunk):
        return FinalAnswerChunk(text=legacy_chunk.text)
    elif isinstance(legacy_chunk, LegacyErrorMessage):
        return ErrorChunk(content=legacy_chunk.content)
    else:
        # 未知类型，创建错误块
        return ErrorChunk(content=f"Unknown legacy chunk type: {type(legacy_chunk)}")


def convert_new_to_legacy(new_chunk: BaseChunk) -> LegacyChunk:
    """将新的结构化 Chunk 转换为旧的 Chunk 类型"""
    if isinstance(new_chunk, ThoughtChunk):
        return LegacyThoughtChunk(text=new_chunk.text)
    elif isinstance(new_chunk, ActionChunk):
        return LegacyAction(
            tool_name=new_chunk.tool_name,
            params=new_chunk.params,
            raw_content=new_chunk.raw_content,
        )
    elif isinstance(new_chunk, ObservationChunk):
        return LegacyObservation(tool_name=new_chunk.tool_name, result=new_chunk.result)
    elif isinstance(new_chunk, FinalAnswerChunk):
        return LegacyFinalAnswerChunk(text=new_chunk.text)
    elif isinstance(new_chunk, ErrorChunk):
        return LegacyErrorMessage(content=new_chunk.content)
    else:
        # 未知类型，创建错误消息
        return LegacyErrorMessage(content=f"Unknown new chunk type: {type(new_chunk)}")


class CompatibilityStreamingParser:
    """兼容性流式解析器包装器

    提供与旧 API 兼容的接口，同时内部使用新的类型系统。
    """

    def __init__(self, parser):
        """
        Args:
            parser: 新的 StreamingParser 实例
        """
        self._parser = parser

    async def process_chunk(self, chunk: str, output_legacy: bool = False):
        """处理文本块并返回解析结果

        Args:
            chunk: 输入的文本块
            output_legacy: 是否输出旧的类型格式

        Yields:
            BaseChunk 或 LegacyChunk，取决于 output_legacy 参数
        """
        async for new_chunk in self._parser.process_chunk(chunk):
            if output_legacy:
                yield convert_new_to_legacy(new_chunk)
            else:
                yield new_chunk
