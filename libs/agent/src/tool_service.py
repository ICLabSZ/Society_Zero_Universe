"""工具服务定义。"""

from __future__ import annotations

import asyncio
import inspect
import logging
from collections.abc import Collection as CollectionABC, Iterable as IterableABC, Sequence as SequenceABC
from dataclasses import dataclass, field
from string import Formatter
from typing import (
    Any,
    Annotated,
    Awaitable,
    Callable,
    Dict,
    Iterable,
    List,
    Literal,
    Optional,
    TYPE_CHECKING,
    Tuple,
    Union,
    get_args,
    get_origin,
    get_type_hints,
)

from .events import BaseEvent, tool_result_event

from fastmcp import Client

if TYPE_CHECKING:  # pragma: no cover
    from typing import Coroutine


@dataclass(slots=True)
class BaseToolCallContext:
    """工具调用的基础上下文信息。"""

    session_id: str
    turn: int
    tool_name: str
    arguments: Dict[str, Any]
    root_service: "ToolService"
    owner_service: "ToolService"
    metadata: Dict[str, Any] = field(default_factory=dict)

    def derive(self, **metadata: Any) -> "BaseToolCallContext":
        """复制当前上下文并追加 metadata。"""

        merged = dict(self.metadata)
        merged.update(metadata)
        return BaseToolCallContext(
            session_id=self.session_id,
            turn=self.turn,
            tool_name=self.tool_name,
            arguments=dict(self.arguments),
            root_service=self.root_service,
            owner_service=self.owner_service,
            metadata=merged,
        )


ContextFactory = Callable[[BaseToolCallContext], Awaitable[BaseToolCallContext] | BaseToolCallContext]
ToolCallable = Callable[[Dict[str, Any], Optional[BaseToolCallContext]], Awaitable[Any]]


@dataclass(frozen=True)
class ToolPromptBundle:
    """同时携带对 LLM 暴露的工具 schema 与内部上下文索引。"""

    llm_tools: List[Dict[str, Any]]
    context_index: Dict[str, Dict[str, Any]]


def _stringify_hint_value(value: Any) -> str:
    if isinstance(value, (str, int, float, bool)):
        return str(value)
    if value is None:
        return "..."
    return str(value)


def _format_hint(hint_template: Optional[str], arguments: Dict[str, Any]) -> Optional[str]:
    if not hint_template:
        return None

    formatter = Formatter()
    safe_args: Dict[str, Any] = {
        key: _stringify_hint_value(val) for key, val in arguments.items()
    }
    fields = {
        field_name
        for _, field_name, _, _ in formatter.parse(hint_template)
        if field_name
    }
    missing = [name for name in fields if name not in safe_args]
    if missing:
        fallback = dict(safe_args)
        for name in missing:
            fallback[name] = "..."
        safe_args = fallback

    try:
        return hint_template.format(**safe_args)
    except (KeyError, ValueError):
        return hint_template


@dataclass(slots=True)
class Tool:
    name: str
    description: str
    parameters: Dict[str, Any]
    handler: ToolCallable
    tags: List[str] = field(default_factory=list)
    returns: Optional[Dict[str, Any]] = None
    strict: Optional[bool] = None
    stream_arguments: List[Any] = field(default_factory=list)
    context_param: Optional[str] = None
    context_type: Optional[type[BaseToolCallContext]] = None
    context_required: bool = False
    context_factory: Optional[ContextFactory] = None
    hint: Optional[str] = None


@dataclass(slots=True)
class MCPServerHandle:
    owner: str
    server: str
    key: str
    client: Client
    tools: List[str] = field(default_factory=list)
    disabled_tools: set[str] = field(default_factory=set)
    raw_config: Dict[str, Any] = field(default_factory=dict)


def _python_type_to_schema(annotation: Any) -> Dict[str, Any]:
    origin = get_origin(annotation)
    args = get_args(annotation)

    if origin is Annotated:
        args = get_args(annotation)
        if not args:
            return {"type": "string"}
        base_annotation, *metadata = args
        schema_override = next(
            (meta for meta in metadata if isinstance(meta, dict)),
            None,
        )
        base_schema = _python_type_to_schema(base_annotation)
        if schema_override:
            merged = dict(base_schema)
            merged.update(schema_override)
            if "type" not in merged and "type" in base_schema:
                merged["type"] = base_schema["type"]
            return merged
        return base_schema

    if origin is Literal:
        literal_values = list(dict.fromkeys(args))
        enum_values = [value for value in literal_values if value is not None]
        schema: Dict[str, Any] = {"enum": enum_values or literal_values}

        detected_type: Optional[str] = None
        type_mapping = {
            str: "string",
            int: "integer",
            float: "number",
            bool: "boolean",
        }
        for value in enum_values:
            value_type = type(value)
            json_type = type_mapping.get(value_type)
            if not json_type:
                detected_type = "string"
                break
            if detected_type is None:
                detected_type = json_type
            elif detected_type != json_type:
                detected_type = "string"
                break
        if detected_type:
            schema["type"] = detected_type
        else:
            schema["type"] = "string"
        if None in literal_values and detected_type != "string":
            schema["type"] = [schema["type"], "null"]
        return schema

    if origin is Union:
        non_none = [arg for arg in args if arg is not type(None)]  # noqa: E721
        if len(non_none) == 1:
            return _python_type_to_schema(non_none[0])
        return {"type": "string"}

    typ = annotation if origin is None else origin

    mapping = {
        str: "string",
        int: "integer",
        float: "number",
        bool: "boolean",
        dict: "object",
        list: "array",
    }

    if typ in mapping:
        schema: Dict[str, Any] = {"type": mapping[typ]}
        if typ is list and args:
            schema["items"] = _python_type_to_schema(args[0])
        return schema

    if origin in (list, List, tuple, Tuple) and args:
        return {"type": "array", "items": _python_type_to_schema(args[0])}

    if origin in (dict, Dict):
        return {"type": "object"}

    try:
        if origin and issubclass(origin, (IterableABC, SequenceABC, CollectionABC)) and origin is not dict:
            item_schema = _python_type_to_schema(args[0]) if args else {"type": "string"}
            return {"type": "array", "items": item_schema}
    except TypeError:
        pass

    return {"type": "string"}


def _prune_schema_for_llm(schema: Any) -> Any:
    """裁剪 JSON Schema，使其仅包含主流函数调用可接受的子集。

    - 保留键：type/properties/required/items/enum/description/default
    - 递归处理对象与数组
    - 去除 $ref/$defs/oneOf/anyOf/allOf/additionalProperties 等可能不被支持的关键字

    注意：这是为避免供应商语法报错的安全层；强约束应由后端校验与规范化承担。
    """
    allowed = {"type", "properties", "required", "items", "enum", "description", "default"}

    if isinstance(schema, dict):
        pruned: Dict[str, Any] = {}
        for key, value in schema.items():
            if key in allowed:
                if key in ("properties",):
                    if isinstance(value, dict):
                        pruned_props: Dict[str, Any] = {}
                        for pname, pschema in value.items():
                            pruned_props[pname] = _prune_schema_for_llm(pschema)
                        pruned[key] = pruned_props
                    else:
                        pruned[key] = value
                elif key in ("items",):
                    pruned[key] = _prune_schema_for_llm(value)
                else:
                    pruned[key] = value
        return pruned
    if isinstance(schema, list):
        return [_prune_schema_for_llm(item) for item in schema]
    return schema


def _resolve_context_annotation(annotation: Any) -> tuple[type[BaseToolCallContext], bool] | None:
    """解析是否为 BaseToolCallContext 子类并返回 (类型, 是否可选)。"""

    if annotation is inspect._empty:
        return None

    optional = False
    origin = get_origin(annotation)

    if origin is Union:
        args = [arg for arg in get_args(annotation) if arg is not type(None)]  # noqa: E721
        if len(args) != 1:
            return None
        annotation = args[0]
        optional = True
        origin = get_origin(annotation)

    if getattr(origin, "__qualname__", "").endswith("Annotated"):
        annotated_args = get_args(annotation)
        if annotated_args:
            inner = annotated_args[0]
            resolved = _resolve_context_annotation(inner)
            if resolved is None:
                return None
            context_type, inner_optional = resolved
            return context_type, optional or inner_optional

    try:
        if issubclass(annotation, BaseToolCallContext):
            return annotation, optional
    except TypeError:
        return None
    return None


def _normalize_stream_argument_entries(tool_name: str, entries: Iterable[Any]) -> List[Dict[str, Any]]:
    """允许 stream_arguments 以字符串或描述字典形式声明。"""

    normalized: List[Dict[str, Any]] = []
    for raw in entries or []:
        if isinstance(raw, str):
            normalized.append({"field": raw})
            continue

        if isinstance(raw, dict):
            field_name = raw.get("field") or raw.get("name")
            if isinstance(field_name, str) and field_name:
                item = dict(raw)
                item["field"] = field_name
                normalized.append(item)
            else:
                print(
                    f"[stream-args-debug] tool={tool_name} descriptor missing field: {raw!r}"
                )
            continue

        print(
            f"[stream-args-debug] tool={tool_name} unsupported stream_arguments entry: {raw!r}"
        )

    return normalized


def build_tool_from_callable(
    func: Callable[..., Awaitable[Any]],
    *,
    name: Optional[str] = None,
    description: Optional[str] = None,
    tags: Optional[Iterable[str]] = None,
    stream_arguments: Optional[Iterable[str]] = None,
    strict: Optional[bool] = None,
    context_factory: Optional[ContextFactory] = None,
    hint: Optional[str] = None,
) -> Tool:
    signature = inspect.signature(func)
    type_hints = get_type_hints(func, include_extras=True)

    properties: Dict[str, Dict[str, Any]] = {}
    required: List[str] = []

    context_param: Optional[str] = None
    context_type: Optional[type[BaseToolCallContext]] = None
    context_required = False

    for param_name, param in signature.parameters.items():
        if param.kind in (param.VAR_POSITIONAL, param.VAR_KEYWORD):
            continue
        if param_name == "self" and param.annotation is inspect._empty:
            continue

        annotation = type_hints.get(param_name, param.annotation)
        context_info = _resolve_context_annotation(annotation)
        if context_info:
            if context_param is not None:
                raise ValueError("Tool callable cannot declare multiple context parameters")
            context_type, optional_flag = context_info
            context_param = param_name
            context_required = (param.default is inspect._empty) and not optional_flag
            continue

        schema = _python_type_to_schema(annotation)
        if param.default is inspect._empty:
            required.append(param_name)
        else:
            schema["default"] = param.default
        properties[param_name] = schema

    parameters_schema: Dict[str, Any] = {
        "type": "object",
        "properties": properties,
    }
    if required:
        parameters_schema["required"] = required

    return_schema = None
    if signature.return_annotation is not inspect._empty:
        return_schema = _python_type_to_schema(signature.return_annotation)

    doc = description or inspect.getdoc(func) or ""
    tool_name = name or func.__name__

    async def handler(
        arguments: Dict[str, Any],
        context: Optional[BaseToolCallContext] = None,
    ) -> Any:
        call_arguments = dict(arguments)
        if context_param:
            if context is None and context_required:
                raise RuntimeError(
                    f"tool '{tool_name}' requires context parameter '{context_param}'"
                )
            if context is not None:
                call_arguments[context_param] = context
        bound = signature.bind_partial(**call_arguments)
        bound.apply_defaults()
        result = func(*bound.args, **bound.kwargs)
        if inspect.iscoroutine(result):
            return await result
        return result

    return Tool(
        name=tool_name,
        description=doc,
        parameters=parameters_schema,
        handler=handler,
        tags=list(tags or []),
        returns=return_schema,
        strict=strict,
        stream_arguments=list(stream_arguments or []),
        context_param=context_param,
        context_type=context_type,
        context_required=context_required,
        context_factory=context_factory,
        hint=hint,
    )


def tool(
    _func: Optional[Callable[..., Awaitable[Any]]] = None,
    *,
    name: Optional[str] = None,
    description: Optional[str] = None,
    tags: Optional[Iterable[str]] = None,
    stream_arguments: Optional[Iterable[str]] = None,
    strict: Optional[bool] = None,
    context_factory: Optional[ContextFactory] = None,
    hint: Optional[str] = None,
):
    """Decorator to declare agent tools."""

    def decorator(func: Callable[..., Awaitable[Any]]):
        spec = build_tool_from_callable(
            func,
            name=name,
            description=description,
            tags=tags,
            stream_arguments=stream_arguments,
            strict=strict,
            context_factory=context_factory,
            hint=hint,
        )
        setattr(func, "__agent_tool__", spec)
        return func

    if _func is not None:
        return decorator(_func)
    return decorator


class ToolService:
    """统一管理工具注册与执行。"""

    def __init__(
        self,
        *,
        name: Optional[str] = None,
        parent: Optional["ToolService"] = None,
    ) -> None:
        self._name = name or "root"
        self._parent = parent
        self._tools: Dict[str, Tool] = {}
        self._disabled: set[str] = set()
        self._disabled_tags: set[str] = set()
        self._children: List[ToolService] = []
        self._mcp_configs: Dict[str, Dict[str, Any]] = {}
        self._mcp_servers: Dict[str, MCPServerHandle] = {}
        self._mcp_lock = asyncio.Lock()
        self._logger = logging.getLogger(__name__)

    @property
    def name(self) -> str:
        return self._name

    # ------------------------------------------------------------------
    # 工具注册与查找
    # ------------------------------------------------------------------
    def create_child(self, name: Optional[str] = None) -> "ToolService":
        child = ToolService(name=name, parent=self)
        self._children.append(child)
        return child

    def register(self, spec: Tool | Callable[..., Awaitable[Any]]) -> None:
        if not isinstance(spec, Tool):
            if hasattr(spec, "__agent_tool__"):
                base: Tool = getattr(spec, "__agent_tool__")
                spec = Tool(
                    name=base.name,
                    description=base.description,
                    parameters=base.parameters,
                    handler=base.handler,
                    tags=list(base.tags),
                    returns=base.returns,
                    strict=base.strict,
                    stream_arguments=list(base.stream_arguments),
                    context_param=base.context_param,
                    context_type=base.context_type,
                    context_required=base.context_required,
                    context_factory=base.context_factory,
                    hint=base.hint,
                )
            else:
                spec = build_tool_from_callable(spec)

        root = self._root()
        if root._find_tool(spec.name) is not None:
            raise ValueError(f"tool {spec.name} already exists")
        self._tools[spec.name] = spec

    def _find_tool(self, tool_name: str) -> tuple["ToolService", Tool] | None:
        if tool_name in self._tools:
            return self, self._tools[tool_name]
        for child in self._children:
            found = child._find_tool(tool_name)
            if found:
                return found
        return None

    def _iter_services(self) -> Iterable["ToolService"]:
        yield self
        for child in self._children:
            yield from child._iter_services()

    def _iter_tools(self) -> Iterable[tuple["ToolService", Tool]]:
        for service in self._iter_services():
            for tool in service._tools.values():
                yield service, tool

    def _root(self) -> "ToolService":
        service: ToolService = self
        while service._parent is not None:
            service = service._parent
        return service

    # ------------------------------------------------------------------
    # 工具可见性控制
    # ------------------------------------------------------------------
    def remove(self, tool_name: str) -> None:
        found = self._root()._find_tool(tool_name)
        if not found:
            return
        service, _ = found
        service._tools.pop(tool_name, None)
        for svc in self._root()._iter_services():
            svc._disabled.discard(tool_name)

    def disable(self, tool_name: str) -> None:
        found = self._root()._find_tool(tool_name)
        if not found:
            return
        service, _ = found
        service._disabled.add(tool_name)

    def enable(self, tool_name: str) -> None:
        for service in self._root()._iter_services():
            service._disabled.discard(tool_name)

    def disable_tag(self, tag: str) -> None:
        self._disabled_tags.add(tag)

    def enable_tag(self, tag: str) -> None:
        self._disabled_tags.discard(tag)

    def clear(self) -> None:
        for service in self._root()._iter_services():
            service._tools.clear()
            service._disabled.clear()
            service._disabled_tags.clear()

    def _is_tool_disabled(self, tool: Tool, service: "ToolService") -> bool:
        current: Optional[ToolService] = service
        while current is not None:
            if tool.name in current._disabled:
                return True
            if current._disabled_tags and any(tag in current._disabled_tags for tag in tool.tags):
                return True
            current = current._parent
        return False

    # ------------------------------------------------------------------
    # Schema 生成
    # ------------------------------------------------------------------
    def build_prompt_bundle(
        self, exclude: Optional[Iterable[str]] = None
    ) -> ToolPromptBundle:
        exclude_set = set(exclude or [])
        llm_tools: List[Dict[str, Any]] = []
        context_index: Dict[str, Dict[str, Any]] = {}
        for service, spec in self._root()._iter_tools():
            if spec.name in exclude_set:
                continue
            if self._is_tool_disabled(spec, service):
                continue

            # 对工具参数进行裁剪，避免上游 LLM 的函数/语法约束不兼容
            safe_parameters = _prune_schema_for_llm(spec.parameters)

            fn_payload: Dict[str, Any] = {
                "name": spec.name,
                "description": spec.description,
                "parameters": safe_parameters,
            }
            if spec.strict is not None:
                fn_payload["strict"] = spec.strict
            if spec.context_param:
                context_index[spec.name] = {
                    "parameter": spec.context_param,
                    "type": spec.context_type.__name__ if spec.context_type else None,
                    "required": spec.context_required,
                }
            llm_tools.append({"type": "function", "function": fn_payload})
        return ToolPromptBundle(llm_tools=llm_tools, context_index=context_index)

    def list_prompt_specs(self, exclude: Optional[Iterable[str]] = None) -> List[Dict[str, Any]]:
        """兼容旧接口，仅返回 LLM 可见 schema。"""

        return self.build_prompt_bundle(exclude=exclude).llm_tools

    def stream_arguments_map(self, *, include_disabled: bool = False) -> Dict[str, List[Dict[str, Any]]]:
        mapping: Dict[str, List[Dict[str, Any]]] = {}
        for service, spec in self._root()._iter_tools():
            if spec.stream_arguments:
                if include_disabled or not self._is_tool_disabled(spec, service):
                    mapping[spec.name] = _normalize_stream_argument_entries(
                        spec.name, spec.stream_arguments
                    )
        return mapping

    def render_hint(self, tool_name: str, arguments: Dict[str, Any]) -> Optional[str]:
        found = self._root()._find_tool(tool_name)
        if not found:
            return None
        service, spec = found
        if self._is_tool_disabled(spec, service):
            return None
        return _format_hint(spec.hint, arguments)

    # ------------------------------------------------------------------
    # 工具执行
    # ------------------------------------------------------------------
    async def execute(
        self,
        session_id: str,
        turn: int,
        tool_name: str,
        arguments: Dict[str, Any],
        *,
        request_id: Optional[str] = None,
    ) -> BaseEvent:
        found = self._root()._find_tool(tool_name)
        if not found:
            raise KeyError(f"unknown tool {tool_name}")
        service, spec = found
        if self._is_tool_disabled(spec, service):
            raise RuntimeError(f"tool {tool_name} is disabled")

        raw_arguments = dict(arguments)

        ctx_obj: Optional[BaseToolCallContext] = None
        needs_context = spec.context_param is not None or spec.context_factory is not None
        if needs_context:
            base_context = BaseToolCallContext(
                session_id=session_id,
                turn=turn,
                tool_name=tool_name,
                arguments=dict(raw_arguments),
                root_service=self._root(),
                owner_service=service,
                metadata={"tags": list(spec.tags)},
            )
            ctx_obj = base_context
            if spec.context_factory is not None:
                maybe_ctx = spec.context_factory(base_context)
                if inspect.isawaitable(maybe_ctx):
                    maybe_ctx = await maybe_ctx  # type: ignore[assignment]
                if not isinstance(maybe_ctx, BaseToolCallContext):
                    raise TypeError(
                        f"context_factory for tool '{tool_name}' must return BaseToolCallContext"
                    )
                ctx_obj = maybe_ctx
            if spec.context_required and ctx_obj is None:
                raise RuntimeError(
                    f"tool '{tool_name}' requires context parameter '{spec.context_param}'"
                )

        try:
            result = await spec.handler(dict(raw_arguments), ctx_obj)
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # pragma: no cover - exercised via integration
            error_payload = {
                "message": str(exc),
                "type": exc.__class__.__name__,
            }
            self._logger.exception(
                "tool %s execution failed: %s", tool_name, exc, exc_info=exc
            )
            hint_text = _format_hint(spec.hint, raw_arguments)
            return tool_result_event(
                session_id=session_id,
                turn=turn,
                name=tool_name,
                result=None,
                arguments=raw_arguments,
                request_id=request_id,
                error=error_payload,
                hint=hint_text,
            )

        hint_text = _format_hint(spec.hint, raw_arguments)
        return tool_result_event(
            session_id=session_id,
            turn=turn,
            name=tool_name,
            result=result,
            arguments=raw_arguments,
            request_id=request_id,
            error=None,
            hint=hint_text,
        )

    # ------------------------------------------------------------------
    # 其他辅助方法
    # ------------------------------------------------------------------
    @property
    def tool_specs(self) -> Dict[str, Tool]:
        return {spec.name: spec for _, spec in self._root()._iter_tools()}

    async def register_mcp_configs(
        self,
        owner: str,
        configs: Dict[str, Any],
    ) -> None:
        if not configs:
            return
        await self._root()._register_mcp_for_service(self, owner, configs)

    @property
    def mcp_configs(self) -> Dict[str, Dict[str, Any]]:
        return dict(self._root()._mcp_configs)

    def set_stream_arguments(self, tool_name: str, fields: Iterable[str]) -> None:
        found = self._root()._find_tool(tool_name)
        if not found:
            raise KeyError(f"unknown tool {tool_name}")
        _, spec = found
        spec.stream_arguments = list(fields)

    def get_stream_arguments(self, tool_name: str) -> List[str]:
        found = self._root()._find_tool(tool_name)
        if not found:
            return []
        _, spec = found
        return list(spec.stream_arguments)

    async def close(self) -> None:
        await self._root()._close_all_mcp_servers()

    # ------------------------------------------------------------------
    # MCP 集成
    # ------------------------------------------------------------------
    async def _register_mcp_for_service(
        self,
        target_service: "ToolService",
        owner: str,
        configs: Dict[str, Any],
    ) -> None:
        async with self._mcp_lock:
            for server_name, config in configs.items():
                key = self._make_mcp_key(owner, server_name)
                if key in self._mcp_servers:
                    self._logger.debug(
                        "MCP server %s already registered for owner %s", server_name, owner
                    )
                    continue
                await self._start_mcp_server(target_service, owner, server_name, config)

    async def _start_mcp_server(
        self,
        target_service: "ToolService",
        owner: str,
        server_name: str,
        config: Dict[str, Any],
    ) -> None:
        key = self._make_mcp_key(owner, server_name)
        self._logger.info(
            "Starting MCP server '%s' for %s", server_name, owner
        )
        client: Client | None = None
        try:
            fastmcp_config = self._build_fastmcp_config(server_name, config)
            client = Client(fastmcp_config)
            await client.__aenter__()

            tool_objects = await client.list_tools()

            disabled = self._collect_disabled_tools(config)
            registered_names: List[str] = []

            for tool_obj in tool_objects:
                original_name = getattr(tool_obj, "name", None)
                if not original_name:
                    continue
                if original_name in disabled:
                    self._logger.debug(
                        "Skipping MCP tool '%s' (disabled)", original_name
                    )
                    continue

                published_name = self._select_available_tool_name(
                    owner=owner,
                    server=server_name,
                    base_name=original_name,
                )
                if published_name is None:
                    self._logger.warning(
                        "Could not register MCP tool '%s' from server '%s' because all candidate names are taken",
                        original_name,
                        server_name,
                    )
                    continue

                spec = self._create_mcp_tool_spec(
                    owner=owner,
                    server=server_name,
                    published_name=published_name,
                    original_name=original_name,
                    tool_obj=tool_obj,
                    client=client,
                )

                try:
                    target_service.register(spec)
                except ValueError:
                    self._logger.exception(
                        "Failed to register MCP tool '%s'", published_name
                    )
                    continue

                registered_names.append(published_name)

            handle = MCPServerHandle(
                owner=owner,
                server=server_name,
                key=key,
                client=client,
                tools=registered_names,
                disabled_tools=disabled,
                raw_config=dict(config),
            )
            self._mcp_servers[key] = handle
            self._mcp_configs[key] = dict(config)
            self._logger.info(
                "Registered %d MCP tools from %s (%s)",
                len(registered_names),
                server_name,
                owner,
            )
        except Exception:
            self._logger.exception(
                "Failed to start MCP server '%s' for owner '%s'", server_name, owner
            )
            if client is not None:
                await self._safe_close_client(client)
            raise

    async def _close_all_mcp_servers(self) -> None:
        async with self._mcp_lock:
            handles = list(self._mcp_servers.values())
            self._mcp_servers.clear()
            self._mcp_configs.clear()
        for handle in handles:
            for tool_name in handle.tools:
                self.remove(tool_name)
            await self._safe_close_client(handle.client)

    async def _safe_close_client(self, client: Client) -> None:
        try:
            await client.__aexit__(None, None, None)
        except Exception:
            self._logger.debug("Error closing MCP client", exc_info=True)

    def _make_mcp_key(self, owner: str, server_name: str) -> str:
        return f"{owner}:{server_name}"

    def _build_fastmcp_config(
        self,
        server_name: str,
        config: Dict[str, Any],
    ) -> Dict[str, Any]:
        transport = config.get("transport", "stdio")
        server_payload: Dict[str, Any]
        if transport == "stdio":
            if not config.get("command"):
                raise ValueError(
                    f"MCP server '{server_name}' requires a command for stdio transport"
                )
            server_payload = {
                "transport": "stdio",
                "command": config["command"],
                "args": config.get("args", []),
            }
            if config.get("cwd"):
                server_payload["cwd"] = config["cwd"]
            if config.get("env"):
                server_payload["env"] = config["env"]
        else:
            server_payload = {
                "type": config.get("type", transport),
                "url": config.get("url"),
            }
        return {"mcpServers": {server_name: server_payload}}

    def _collect_disabled_tools(self, config: Dict[str, Any]) -> set[str]:
        combined: set[str] = set()
        for key in ("disabled_tools", "excluded_tools", "tool_blacklist"):
            values = config.get(key, [])
            combined.update(str(item) for item in values)
        return combined

    def _select_available_tool_name(
        self,
        *,
        owner: str,
        server: str,
        base_name: str,
    ) -> Optional[str]:
        candidates = [
            base_name,
            f"{server}:{base_name}",
            f"{owner}:{server}:{base_name}",
        ]
        for candidate in candidates:
            if self._find_tool(candidate) is None:
                return candidate
        return None

    def _create_mcp_tool_spec(
        self,
        *,
        owner: str,
        server: str,
        published_name: str,
        original_name: str,
        tool_obj: Any,
        client: Client,
    ) -> Tool:
        description = getattr(tool_obj, "description", "") or "MCP tool"
        raw_schema = getattr(tool_obj, "inputSchema", None)
        parameters: Dict[str, Any]
        if isinstance(raw_schema, dict) and raw_schema:
            parameters = dict(raw_schema)
        else:
            parameters = {"type": "object", "properties": {}}
        if "type" not in parameters:
            parameters["type"] = "object"
        if "properties" not in parameters:
            parameters["properties"] = {}

        returns = getattr(tool_obj, "outputSchema", None)
        tags = ["mcp", f"mcp:{server}", f"plugin:{owner}"]

        async def handler(
            arguments: Dict[str, Any],
            _context: Optional[BaseToolCallContext] = None,
        ) -> Any:
            payload = dict(arguments)
            return await client.call_tool(original_name, payload)

        return Tool(
            name=published_name,
            description=f"[{server}] {description}",
            parameters=parameters,
            handler=handler,
            tags=tags,
            returns=returns if isinstance(returns, dict) else None,
        )
