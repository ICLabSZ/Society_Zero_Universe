"""简易命令行界面，演示新的 Session/Tool/Function Call 流程。"""

import argparse
import asyncio
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

import tomllib  # type: ignore[attr-defined]

from rich.console import Console
from rich.panel import Panel
from rich.live import Live
from rich.table import Table

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT.parent) not in sys.path:
    sys.path.insert(0, str(ROOT.parent))

from libs.agent.examples.showcase_plugin import ShowcasePlugin
from libs.agent.examples.omni_plugin import OmniPlugin
from libs.agent.src.agent import Agent, ChatSession
from libs.agent.src.events import ToolCallRequest, system_event
from libs.agent.src.loop import LLMService, LiteLLMService
from libs.agent.src.tool_service import tool
from libs.agent.src.chunks import (
    BaseChunk,
    TextChunk,
    ToolChunk,
    PayloadChunk as StreamPayloadChunk,
    PluginChunk,
    SystemChunk,
    ErrorChunk,
)
from libs.agent.src.types import (
    StructuredActionChunk,
    StructuredFinalAnswerChunk,
    StructuredObservationChunk,
    StructuredThoughtChunk,
)
from libs.agent.src.turn_types import PayloadChunk
from libs.agent.src.state_coordinator import StateCoordinator
from libs.agent.src.session import InMemorySessionStore
from libs.agent.src.session_repository import SessionRepository
from libs.agent.src.caches import PassthroughCache

console = Console(highlight=False)


def _load_llm_service(config_path: Path) -> LLMService:
    if not config_path.exists():
        raise FileNotFoundError(f"配置文件不存在: {config_path}")

    with config_path.open("rb") as stream:
        config = tomllib.load(stream)

    llm_config = config.get("llm")
    if not isinstance(llm_config, dict):
        raise ValueError("配置中缺少 [llm] 段")

    base_url = llm_config.get("base_url")
    model = llm_config.get("model")
    if not base_url or not model:
        raise ValueError("[llm] 段需要提供 base_url 和 model")

    api_key = llm_config.get("api_key", "")
    return LiteLLMService(base_url=base_url, model=model, api_key=api_key)


def _print_panel(content: str, *, title: str, style: str = "green") -> None:
    console.print(Panel.fit(content, title=title, border_style=style))


def _print_tool_table(title: str, rows: Iterable[tuple[str, str]], style: str) -> None:
    table = Table.grid(expand=True)
    table.add_column(justify="left")
    for left, right in rows:
        table.add_row(f"[bold]{left}[/]: {right}")
    console.print(Panel(table, title=title, border_style=style))


class ToolPanelDisplay:
    """维护单个工具调用的流式面板。"""

    def __init__(self, console: Console, name: str | None, index: int) -> None:
        self.console = console
        self.name = name or ""
        self.index = index
        self.argument_order: List[str] = []
        self.argument_values: Dict[str, str] = {}
        self.argument_raw: Dict[str, Any] = {}
        self.streaming_fields: set[str] = set()
        self.result: Any | None = None
        self.live = Live(self._build_panel(), console=self.console, refresh_per_second=10)
        self.live.start()

    def _build_panel(self) -> Panel:
        table = Table.grid(expand=True)
        table.add_column(justify="left")
        table.add_row(f"[bold]工具[/]: {self.name}")
        for field in self.argument_order:
            value = self.argument_values.get(field, "")
            label = "[流式参数]" if field in self.streaming_fields else "[参数]"
            table.add_row(f"{label} {field} = {value}")
        if self.result is not None:
            table.add_row(f"[bold]返回值[/]: {self.result}")
        return Panel(table, title="工具执行", border_style="cyan")

    def refresh(self) -> None:
        self.live.update(self._build_panel())

    def ensure_field(self, field: str, *, streaming: bool = False) -> None:
        if field not in self.argument_order:
            self.argument_order.append(field)
        if streaming:
            self.streaming_fields.add(field)

    def append_stream(self, field: str, delta: str) -> None:
        self.ensure_field(field, streaming=True)
        current = self.argument_values.get(field, "")
        updated = f"{current}{delta}"
        self.argument_values[field] = updated
        self.argument_raw[field] = updated
        self.refresh()

    def set_value(self, field: str, value: Any, *, streaming: bool = False) -> None:
        self.ensure_field(field, streaming=streaming)
        text = value if isinstance(value, str) else str(value)
        self.argument_values[field] = text
        self.argument_raw[field] = value
        self.refresh()

    def set_arguments(self, arguments: Dict[str, Any]) -> None:
        for key, value in arguments.items():
            self.set_value(key, value)

    def set_result(self, result: Any) -> None:
        self.result = result if isinstance(result, str) else str(result)
        self.refresh()

    def stop(self) -> None:
        if self.live is not None:
            self.live.stop()
            self.live = None

    def matches(self, name: str, arguments: Dict[str, Any]) -> bool:
        if self.name != name:
            return False
        if arguments:
            for key, value in arguments.items():
                if key not in self.argument_raw:
                    return False
                stored = self.argument_raw.get(key)
                if stored == value:
                    continue
                if str(stored) != str(value):
                    return False
        return True


def _ensure_tool_display(
    *,
    tool_displays: Dict[tuple[str, int], ToolPanelDisplay],
    console: Console,
    name: str,
    index: Optional[int],
    display_counters: Dict[str, int],
) -> tuple[tuple[str, int], ToolPanelDisplay]:
    name = name or ""
    if index is None:
        index = display_counters[name]
        display_counters[name] += 1
    else:
        display_counters[name] = max(display_counters[name], index + 1)

    key = (name, index)
    display = tool_displays.get(key)
    if display is None:
        display = ToolPanelDisplay(console, name, index)
        tool_displays[key] = display
    return key, display


def _find_display_by_arguments(
    tool_displays: Dict[tuple[str, int], ToolPanelDisplay],
    name: str,
    arguments: Dict[str, Any],
) -> Optional[tuple[tuple[str, int], ToolPanelDisplay]]:
    name = name or ""
    for key, display in tool_displays.items():
        if display.matches(name, arguments):
            return key, display
    return None


def _ensure_display_for_request(
    *,
    tool_displays: Dict[tuple[str, int], ToolPanelDisplay],
    console: Console,
    request: ToolCallRequest,
    display_counters: Dict[str, int],
) -> tuple[tuple[str, int], ToolPanelDisplay]:
    name = request.name or ""
    arguments = request.arguments or {}

    found = _find_display_by_arguments(tool_displays, name, arguments)
    if found:
        key, display = found
    else:
        key, display = _ensure_tool_display(
            tool_displays=tool_displays,
            console=console,
            name=name,
            index=None,
            display_counters=display_counters,
        )
        if arguments:
            display.set_arguments(arguments)
    return key, display


def _notify_tool_request(request: ToolCallRequest) -> None:
    _print_tool_table(
        "工具请求",
        (("工具", request.name), ("参数", str(request.arguments))),
        style="cyan",
    )


def _make_request_key(
    name: Optional[str],
    arguments: Optional[Dict[str, Any]],
    *,
    request_id: Optional[str] = None,
) -> tuple[str, tuple[tuple[str, Any], ...]]:
    canonical_name = name or ""
    if request_id:
        return canonical_name, (("__request_id__", request_id),)
    items = tuple(sorted((arguments or {}).items()))
    return canonical_name, items


def _cleanup_skipped_displays(
    *,
    tool_displays: Dict[tuple[str, int], ToolPanelDisplay],
    request_display_keys: Dict[tuple[str, tuple[tuple[str, Any], ...]], tuple[str, int]],
    decision_registry: Dict[tuple[str, tuple[tuple[str, Any], ...]], bool],
    processed_skips: set[tuple[str, tuple[tuple[str, Any], ...]]],
) -> None:
    for req_key, allowed in list(decision_registry.items()):
        if allowed or req_key in processed_skips:
            continue
        display_key = request_display_keys.pop(req_key, None)
        if display_key is not None:
            display = tool_displays.pop(display_key, None)
            if display is not None:
                display.stop()
        processed_skips.add(req_key)
        decision_registry.pop(req_key, None)


def _handle_tool_request_chunk(
    payload: Dict[str, Any],
    *,
    tool_displays: Dict[tuple[str, int], ToolPanelDisplay],
    display_counters: Dict[str, int],
    request_display_keys: Dict[tuple[str, tuple[tuple[str, Any], ...]], tuple[str, int]],
) -> ToolCallRequest:
    request = ToolCallRequest(
        name=str(payload.get("name", "")),
        arguments=dict(payload.get("arguments", {})),
    )
    display_key, display = _ensure_display_for_request(
        tool_displays=tool_displays,
        console=console,
        request=request,
        display_counters=display_counters,
    )
    if request.arguments:
        display.set_arguments(request.arguments)
    request_key = _make_request_key(
        request.name,
        request.arguments,
        request_id=request.request_id,
    )
    request_display_keys[request_key] = display_key
    return request


def _handle_tool_stream_payload(
    payload: Dict[str, Any],
    *,
    tool_displays: Dict[tuple[str, int], ToolPanelDisplay],
    display_counters: Dict[str, int],
) -> None:
    name = str(payload.get("name") or "")
    index = payload.get("index")
    _, display = _ensure_tool_display(
        tool_displays=tool_displays,
        console=console,
        name=name,
        index=index,
        display_counters=display_counters,
    )
    stage = payload.get("stage")
    field = payload.get("field")
    if stage == "announce":
        arguments = payload.get("arguments")
        if isinstance(arguments, dict) and arguments:
            display.set_arguments(arguments)
        display.refresh()
    elif stage == "stream_start" and field:
        display.ensure_field(field, streaming=True)
        display.refresh()
    elif stage == "stream_delta" and field:
        delta = payload.get("delta", "")
        if delta:
            display.append_stream(field, str(delta))
    elif stage == "field_complete" and field:
        value = payload.get("value", "")
        display.set_value(field, value, streaming=field in display.streaming_fields)


def _handle_observation_chunk(
    chunk: StructuredObservationChunk,
    *,
    tool_displays: Dict[tuple[str, int], ToolPanelDisplay],
    request_display_keys: Dict[tuple[str, tuple[tuple[str, Any], ...]], tuple[str, int]],
) -> None:
    result_payload = chunk.result
    arguments: Dict[str, Any] = {}
    result_value: Any = result_payload
    if isinstance(result_payload, dict) and "output" in result_payload:
        result_value = result_payload.get("output")
        arguments = dict(result_payload.get("arguments", {}))
    request_key = _make_request_key(
        chunk.tool_name,
        arguments,
        request_id=getattr(chunk, "request_id", None),
    )
    display_key = request_display_keys.pop(request_key, None)
    display = tool_displays.pop(display_key, None) if display_key is not None else None
    if display is not None:
        display.set_result(result_value)
        display.stop()
    else:
        pretty = result_value if isinstance(result_value, str) else str(result_value)
        _print_panel(pretty, title=f"工具 {chunk.tool_name}")


def _process_chunk(
    chunk: object,
    *,
    tool_displays: Dict[tuple[str, int], ToolPanelDisplay],
    display_counters: Dict[str, int],
    request_display_keys: Dict[tuple[str, tuple[tuple[str, Any], ...]], tuple[str, int]],
) -> None:
    # 新协议 Chunk
    if isinstance(chunk, TextChunk):
        console.print(chunk.content, end="", highlight=False)
        return
    if isinstance(chunk, ToolChunk):
        request = ToolCallRequest(
            name=chunk.tool,
            arguments=dict(chunk.arguments),
            request_id=chunk.request_id,
        )
        display_key, display = _ensure_display_for_request(
            tool_displays=tool_displays,
            console=console,
            request=request,
            display_counters=display_counters,
        )

        stage = chunk.stage
        if stage == "request":
            if chunk.arguments:
                display.set_arguments(chunk.arguments)
            if chunk.stream_key and (chunk.content or chunk.stream_delta):
                display.ensure_field(chunk.stream_key, streaming=True)
        elif stage == "stream" and chunk.stream_key:
            display.ensure_field(chunk.stream_key, streaming=True)
            delta = chunk.stream_delta
            if delta:
                display.append_stream(chunk.stream_key, delta)
            elif chunk.content is not None:
                display.set_value(chunk.stream_key, str(chunk.content), streaming=True)
        elif stage == "result":
            display.set_result(chunk.result)
            display.stop()
        elif stage == "error":
            display.set_result(chunk.error or "工具执行失败")
            display.stop()

        request_key = _make_request_key(
            request.name,
            request.arguments,
            request_id=request.request_id,
        )
        request_display_keys[request_key] = display_key
        return
    if isinstance(chunk, StreamPayloadChunk):
        payload_type = chunk.name
        if payload_type == "tool_stream":
            _handle_tool_stream_payload(
                chunk.payload,
                tool_displays=tool_displays,
                display_counters=display_counters,
            )
        elif payload_type == "tool_request":
            _handle_tool_request_chunk(
                chunk.payload,
                tool_displays=tool_displays,
                display_counters=display_counters,
                request_display_keys=request_display_keys,
            )
        elif payload_type == "feature":
            channel = chunk.payload.get("channel", "feature")
            content = chunk.payload.get("content", "")
            _print_panel(str(content), title=f"特性 {channel}", style="magenta")
        elif payload_type == "system":
            content = chunk.payload.get("content")
            if content:
                _print_panel(str(content), title="系统", style="blue")
        return
    if isinstance(chunk, PluginChunk):
        _print_panel(chunk.content, title=f"插件 {chunk.channel}", style="magenta")
        return
    if isinstance(chunk, SystemChunk):
        _print_panel(chunk.content, title="系统", style="blue")
        return
    if isinstance(chunk, ErrorChunk):
        _print_panel(chunk.message, title="错误", style="red")
        return

    # 兼容旧 Structured*Chunk
    if isinstance(chunk, StructuredThoughtChunk):
        console.print(chunk.text, end="", highlight=False)
        return
    if isinstance(chunk, StructuredFinalAnswerChunk):
        console.print(chunk.text, end="", highlight=False)
        return
    if isinstance(chunk, StructuredActionChunk):
        request = ToolCallRequest(
            name=chunk.tool_name,
            arguments=dict(chunk.params),
            request_id=getattr(chunk, "request_id", None),
        )
        display_key, display = _ensure_display_for_request(
            tool_displays=tool_displays,
            console=console,
            request=request,
            display_counters=display_counters,
        )
        if chunk.params:
            display.set_arguments(chunk.params)
        request_key = _make_request_key(
            request.name,
            request.arguments,
            request_id=request.request_id,
        )
        request_display_keys[request_key] = display_key
        return
    if isinstance(chunk, StructuredObservationChunk):
        _handle_observation_chunk(
            chunk,
            tool_displays=tool_displays,
            request_display_keys=request_display_keys,
        )
        return
    if isinstance(chunk, PayloadChunk):
        payload_type = chunk.payload_type
        if payload_type == "tool_stream":
            _handle_tool_stream_payload(
                chunk.payload,
                tool_displays=tool_displays,
                display_counters=display_counters,
            )
        elif payload_type == "tool_request":
            _handle_tool_request_chunk(
                chunk.payload,
                tool_displays=tool_displays,
                display_counters=display_counters,
                request_display_keys=request_display_keys,
            )
        elif payload_type == "feature":
            channel = chunk.payload.get("channel", "feature")
            content = chunk.payload.get("content", "")
            _print_panel(str(content), title=f"特性 {channel}", style="magenta")
        elif payload_type == "system":
            content = chunk.payload.get("content")
            if content:
                _print_panel(str(content), title="系统", style="blue")
        return
async def _record_user_cancel(agent: Agent, session: ChatSession) -> None:
    turn = session.metadata.get("turn", 1)
    event = system_event(session.session_id, turn, "[USER CANCELED]")
    await agent.session_store.append_events(session.session_id, [event])
    console.print("[bold red][USER CANCELED][/]")

@tool
async def echo(whatever: str) -> str:
    """返回输入内容。"""
    return whatever


@tool(description="Add two integers and return the sum")
async def add(a: int, b: int) -> int:
    return a + b


@tool(description="Count words in a text (tokens separated by whitespace)")
async def word_count(text: str) -> int:
    return len([t for t in text.split() if t])


@tool(description="Reverse a string")
async def reverse(text: str) -> str:
    return text[::-1]


@tool(
    description="Create a file with given path and content",
    stream_arguments=["content"],
    strict=True,
)
async def create_file(path: str, content: str) -> str:
    target = Path(path).expanduser()
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content)
    return f"Created file at {target} with {len(content)} characters."


async def _drive_turn(
    session: ChatSession,
    agent: Agent,
    user_input: str,
    *,
    auto_execute_tools: bool,
) -> None:
    tool_displays: Dict[tuple[str, int], ToolPanelDisplay] = {}
    display_counters: Dict[str, int] = defaultdict(int)
    request_display_keys: Dict[tuple[str, tuple[tuple[str, Any], ...]], tuple[str, int]] = {}
    decision_registry: Dict[tuple[str, tuple[tuple[str, Any], ...]], bool] = {}
    processed_skips: set[tuple[str, tuple[tuple[str, Any], ...]]] = set()

    async def tool_handler(request: ToolCallRequest) -> bool:
        _notify_tool_request(request)
        decision = console.input("执行该工具? [y/N]: ").strip().lower()
        allow = decision in {"y", "yes", "好", "是"}
        key = _make_request_key(
            request.name,
            request.arguments,
            request_id=request.request_id,
        )
        decision_registry[key] = allow
        if not allow:
            console.print("[bold yellow]工具调用已跳过。[/]")
        return allow

    handler = None if auto_execute_tools else tool_handler
    stream = await session.stream_chat(user_input, tool_handler=handler)

    try:
        async for chunk in stream:
            _process_chunk(
                chunk,
                tool_displays=tool_displays,
                display_counters=display_counters,
                request_display_keys=request_display_keys,
            )
            _cleanup_skipped_displays(
                tool_displays=tool_displays,
                request_display_keys=request_display_keys,
                decision_registry=decision_registry,
                processed_skips=processed_skips,
            )
        console.print()
    except KeyboardInterrupt:
        console.print("\n[bold yellow]对话被中断，可稍后恢复。[/]")
        await stream.aclose()
        await _record_user_cancel(agent, session)


async def interactive_chat() -> None:
    parser = argparse.ArgumentParser(description="Agent CLI")
    parser.add_argument(
        "--no-auto-tools",
        action="store_true",
        help="禁用自动工具执行，所有工具调用将等待人工确认",
    )
    parser.add_argument(
        "--queries",
        nargs="+",
        help="脚本模式：按照提供的多条用户输入依次对话并退出",
    )
    args = parser.parse_args()

    auto_tools = not args.no_auto_tools
    scripted_queries: List[str] = list(args.queries or [])
    plugins = [ShowcasePlugin(), OmniPlugin()]


    llm_service = _load_llm_service(ROOT / "agent/config.toml")

    console.print("[bold green]欢迎使用 Agent CLI，输入 /exit 退出。[/]")
    if scripted_queries:
        console.print(
            f"[bold green]脚本模式启动[/]：共 {len(scripted_queries)} 条用户输入"
        )
    console.print("[bold blue]已加载插件：showcase, omni。[/]")


    state_root = ROOT / "agent_state"
    state_coordinator = StateCoordinator.from_root(state_root)

    session_store = InMemorySessionStore()
    session_repository = SessionRepository(
        session_store,
        checkpoint_cache=PassthroughCache(),
    )

    agent = Agent(
        tools=[reverse, create_file],
        plugins=plugins,
        auto_execute_tools=auto_tools,
        llm_service=llm_service,
        state_coordinator=state_coordinator,
        session_store=session_store,
        session_repository=session_repository,
    )
    session = await agent.start_session()

    if scripted_queries:
        try:
            for index, query in enumerate(scripted_queries, 1):
                console.print(
                    f"[bold yellow]你 ({index}/{len(scripted_queries)})[/]: {query}"
                )
                await _drive_turn(
                    session,
                    agent,
                    query,
                    auto_execute_tools=auto_tools,
                )
            console.print("\n[bold green]脚本对话结束。[/]")
        except KeyboardInterrupt:
            console.print("\n[bold yellow]脚本执行被中断。[/]")
            await _record_user_cancel(agent, session)
        return

    while True:
        try:
            user_input = console.input("[bold yellow]你[/]: ").strip()
        except (EOFError, KeyboardInterrupt):
            console.print("\n[bold green]再见！[/]")
            break

        if not user_input:
            continue
        if user_input in {"/exit", "退出", "exit"}:
            console.print("[bold green]再见！[/]")
            break

        await _drive_turn(session, agent, user_input, auto_execute_tools=auto_tools)


if __name__ == "__main__":
    asyncio.run(interactive_chat())
