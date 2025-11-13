"""面向前端的 Chunk 协议定义。"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any, Dict, Optional, ClassVar


@dataclass(slots=True, kw_only=True)
class BaseChunk:
    """所有 Chunk 的公共基类。"""

    finish: bool = False
    timestamp: float = field(default_factory=time.time)
    chunk_type: ClassVar[str] = "base"

    def to_dict(self) -> Dict[str, Any]:
        """序列化为前端可消费的字典。"""

        return {
            "type": self.chunk_type,
            "finish": self.finish,
            "timestamp": self.timestamp,
        }


@dataclass(slots=True, kw_only=True)
class TextChunk(BaseChunk):
    """代表一段文本输出。"""

    content: str = ""
    chunk_type: ClassVar[str] = "text"

    def to_dict(self) -> Dict[str, Any]:
        payload = BaseChunk.to_dict(self)
        payload["content"] = self.content
        return payload


@dataclass(slots=True, kw_only=True)
class ToolChunk(BaseChunk):
    """工具调用生命周期内的各个阶段（request/stream/result/error）。"""

    tool: str
    stage: str
    chunk_type: ClassVar[str] = "tool"
    arguments: Dict[str, Any] = field(default_factory=dict)
    stream_key: Optional[str] = None
    stream_delta: Optional[str] = None
    content: Optional[str] = None
    result: Any = None
    error: Optional[str] = None
    request_id: Optional[str] = None
    is_stream_argument: bool = False
    hint: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        payload = BaseChunk.to_dict(self)
        payload.update(
            {
                "tool": self.tool,
                "stage": self.stage,
                "arguments": self.arguments,
                "stream_key": self.stream_key,
                "stream_delta": self.stream_delta,
                "content": self.content,
                "result": self.result,
                "error": self.error,
                "request_id": self.request_id,
                "is_stream_argument": self.is_stream_argument,
                "hint": self.hint,
            }
        )
        return payload


@dataclass(slots=True, kw_only=True)
class ErrorChunk(BaseChunk):
    """错误信息块。"""

    message: str
    error_type: str = "general"
    chunk_type: ClassVar[str] = "error"

    def to_dict(self) -> Dict[str, Any]:
        payload = BaseChunk.to_dict(self)
        payload.update({"message": self.message, "error_type": self.error_type})
        return payload


@dataclass(slots=True, kw_only=True)
class PayloadChunk(BaseChunk):
    """传递非渲染数据的块。"""

    name: str
    payload: Dict[str, Any] = field(default_factory=dict)
    chunk_type: ClassVar[str] = "payload"

    def to_dict(self) -> Dict[str, Any]:
        data = BaseChunk.to_dict(self)
        data.update({"name": self.name, "payload": self.payload})
        return data


@dataclass(slots=True, kw_only=True)
class PluginChunk(BaseChunk):
    """插件通知块。"""

    channel: str
    content: Any
    metadata: Dict[str, Any] = field(default_factory=dict)
    chunk_type: ClassVar[str] = "plugin"

    def to_dict(self) -> Dict[str, Any]:
        data = BaseChunk.to_dict(self)
        data.update(
            {
                "channel": self.channel,
                "content": self.content,
                "metadata": self.metadata,
            }
        )
        return data


@dataclass(slots=True, kw_only=True)
class SystemChunk(BaseChunk):
    """系统提示块。"""

    content: str
    metadata: Dict[str, Any] = field(default_factory=dict)
    chunk_type: ClassVar[str] = "system"

    def to_dict(self) -> Dict[str, Any]:
        data = BaseChunk.to_dict(self)
        data.update({"content": self.content, "metadata": self.metadata})
        return data


__all__ = [
    "BaseChunk",
    "TextChunk",
    "ToolChunk",
    "ErrorChunk",
    "PayloadChunk",
    "PluginChunk",
    "SystemChunk",
]
