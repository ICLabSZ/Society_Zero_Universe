"""插件工具装饰器定义。"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Awaitable, Callable, Dict, Iterable, Optional

from ..tool_service import BaseToolCallContext


ContextBuilder = Callable[[BaseToolCallContext], Awaitable[Dict[str, Any]] | Dict[str, Any]]


@dataclass(slots=True)
class PluginToolDescriptor:
    """记录插件工具的声明信息。"""

    name: Optional[str] = None
    description: Optional[str] = None
    tags: tuple[str, ...] = ()
    stream_arguments: tuple[Any, ...] = ()
    strict: Optional[bool] = None
    context_builder: Optional[ContextBuilder] = None
    hint: Optional[str] = None


def plugin_tool(
    _func: Optional[Callable[..., Any]] = None,
    *,
    name: Optional[str] = None,
    description: Optional[str] = None,
    tags: Optional[Iterable[str]] = None,
    stream_arguments: Optional[Iterable[str]] = None,
    strict: Optional[bool] = None,
    context_builder: Optional[ContextBuilder] = None,
    hint: Optional[str] = None,
):
    """声明插件工具。

    支持在类方法上使用，后续由 BasePlugin 自动完成注册。
    """

    descriptor = PluginToolDescriptor(
        name=name,
        description=description,
        tags=tuple(tags or ()),
        stream_arguments=tuple(stream_arguments or ()),
        strict=strict,
        context_builder=context_builder,
        hint=hint,
    )

    def decorator(func: Callable[..., Any]):
        setattr(func, "__plugin_tool__", descriptor)
        return func

    if _func is not None:
        return decorator(_func)
    return decorator
