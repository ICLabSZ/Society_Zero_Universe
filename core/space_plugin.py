"""SpacePlugin - 为 Agent 暴露 Space 工作空间能力。"""

from __future__ import annotations

import asyncio
import logging
from typing import Any, Dict, Iterable, List, Optional
from libs.agent.src.plugins import (
    BasePlugin,
    PluginHookContext,
    PluginLifecycleContext,
    PluginToolCallContext,
    plugin_tool,
)

from core.space_manager import Space, SpaceError
from core.services.experiment_data_analysis_service import (
    ExperimentDataAnalyzer,
    ExperimentDataAnalysisError,
    ExperimentNotFoundError,
    InvalidStepSelectionError,
    InvalidTargetExpressionError,
    ObservationNotFoundError,
)

logger = logging.getLogger(__name__)


class SpacePlugin(BasePlugin):
    """提供语义化空间工具与实验监控。"""

    def __init__(
        self,
        project_id: str,
        space: Space,
        *,
        experiment_data_analyzer: Optional[ExperimentDataAnalyzer] = None,
        monitor_interval: float = 5.0,
    ) -> None:
        super().__init__("space")
        self._project_id = project_id
        self._space = space
        self._experiment_data_analyzer = experiment_data_analyzer
        self._monitor_interval = monitor_interval
        self._monitor_tasks: Dict[str, asyncio.Task[None]] = {}
        self._experiment_cache: Dict[str, Dict[str, Any]] = {}
        self._runtime_snapshot: Dict[str, Any] = {
            "workspace_root": "/workspace",
        }
        self._lock = asyncio.Lock()

    # ------------------------------------------------------------------
    # Prompt 配置
    # ------------------------------------------------------------------
    @property
    def instruction(self) -> str:
        return (
            "你是一名社会仿真实验研究员，请使用工具完成工作。\n"
            "优先梳理并复用现有资产，再决定是否创建新内容，并向用户说明你的判断。\n"
            "\n"
            "【常用操作】\n"
            "- 长篇输出使用 `display_long_content(title, content)`，保持界面整洁。\n"
            "- `list_files` 浏览工作区；`read_file_content(path, max_lines, chunk_offset, sample_mode)` 支持采样，大文件默认返回 /workspace 内可复用的路径。\n"
            "- 数据处理脚本：`write_script` 编写，`run_script` 执行（stdout/stderr 会自动在中部截断至安全长度）。\n"
            "- 目录速记：`/workspace/assets/data`（统一存放所有文件：数据、脚本、文档）、`agents`、`environments`。\n"
        )

    @property
    def runtime_context(self) -> Dict[str, Any]:
        context = dict(self._runtime_snapshot)
        experiments = []
        for exp_id, status in sorted(self._experiment_cache.items(), reverse=True):
            experiments.append(
                {
                    "experiment_id": exp_id,
                    "status": status.get("status"),
                    "updated_at": status.get("updated_at"),
                    "steps": status.get("steps"),
                }
            )
        if experiments:
            context["experiments"] = experiments[:5]
        return context

    # ------------------------------------------------------------------
    # 生命周期钩子
    # ------------------------------------------------------------------
    async def on_plugin_shutdown(self, context: PluginLifecycleContext):
        await self._cancel_monitors("shutdown")
        if False:  # pragma: no cover
            yield

    async def on_plugin_unload(self, context: PluginLifecycleContext):
        await self._cancel_monitors(context.reason or "unload")
        if False:  # pragma: no cover
            yield

    async def on_before_tool(self, context: PluginHookContext):
        if False:  # pragma: no cover
            yield

    async def on_tool_stream_start(self, context: PluginHookContext):
        if False:  # pragma: no cover
            yield

    async def _cancel_monitors(self, reason: str) -> None:
        async with self._lock:
            tasks = list(self._monitor_tasks.values())
            self._monitor_tasks.clear()
        for task in tasks:
            task.cancel()
        if tasks:
            logger.info("SpacePlugin 停止实验监控: reason=%s count=%s", reason, len(tasks))

    async def on_after_tool(self, context: PluginHookContext):
        tool_name = context.tool_name or ""
        if tool_name == "run_experiment" and isinstance(context.tool_result, dict):
            task_info = dict(context.tool_result)
            experiment_id = task_info.get("experiment_id")
            if experiment_id:
                await context.state.session.save(f"space:task:{experiment_id}", task_info)
                await self._start_monitor(experiment_id, context.session_id)
                context.yield_context(
                    "space",
                    {
                        "last_experiment": experiment_id,
                        "task": task_info,
                    },
                )
                yield context.stream(
                    f"SpacePlugin: 实验 {experiment_id} 已启动并进入监控。",
                    channel="space",
                )
    # ------------------------------------------------------------------
    # 工具实现
    # ------------------------------------------------------------------
    @plugin_tool(description="列出工作空间路径下的文件", tags=("workspace",), hint="正在列出目录：{path}...")
    async def list_files(
        self,
        path: str = ".",
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Dict[str, Any]:
        result = await self._call_space(self._space.list_files, path=path)
        await self._record_snapshot(ctx, {"last_list": result.get("path")})
        return result

    @plugin_tool(description="智能读取文件内容并转换为 Markdown", tags=("workspace",), hint="正在读取文件：{path}...")
    async def read_file_content(
        self,
        path: str,
        max_lines: Optional[int] = None,
        chunk_offset: Optional[int] = None,
        sample_mode: Optional[str] = None,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Dict[str, Any]:
        return await self._call_space(
            self._space.read_file_content,
            path=path,
            max_lines=max_lines,
            chunk_offset=chunk_offset,
            sample_mode=sample_mode,
        )

    @plugin_tool(description="在 assets/data/ 目录创建或更新文档（只有在用户明确要求时才能使用）", tags=("docs",), hint="正在创建文档：{title}...")
    async def write_document(
        self,
        title: str,
        content: str,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Dict[str, Any]:
        result = await self._call_space(self._space.write_document, title=title, content=content)
        await self._record_snapshot(ctx, {"last_document": result})
        return result

    @plugin_tool(description="写入 assets/data/ 下的 Python 脚本（只有在用户明确要求时才能使用）", tags=("scripts",), hint="正在写入脚本：{filename}...")
    async def write_script(
        self,
        filename: str,
        content: str,
        description: str,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Dict[str, Any]:
        result = await self._call_space(
            self._space.write_script,
            filename=filename,
            content=content,
            description=description,
        )
        await self._record_snapshot(ctx, {"last_script": result})
        return result

    @plugin_tool(description="执行 assets/data/ 下的脚本", tags=("scripts", "execution"), hint="正在执行脚本：{filename}...")
    async def run_script(
        self,
        filename: str,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Dict[str, Any]:
        return await self._call_space(self._space.run_script, filename=filename)

    # @plugin_tool(description="初始化新的仿真实验", tags=("experiments",))
    # async def setup_experiment(
    #     self,
    #     description: str,
    #     config_template: Dict[str, Any],
    #     custom_script_files: Optional[Iterable[str]] = None,
    #     ctx: Optional[PluginToolCallContext] = None,
    # ) -> str:
    #     print(
    #         "[space-plugin-debug] custom_script_files=",
    #         custom_script_files,
    #         "type=",
    #         type(custom_script_files),
    #     )
    #     scripts = []
    #     if isinstance(custom_script_files, str):
    #         scripts = [custom_script_files]
    #     elif custom_script_files:
    #         scripts = list(custom_script_files)

    #     experiment_id = await self._call_space(
    #         self._space.setup_experiment,
    #         description=description,
    #         config_template=config_template,
    #         custom_script_files=scripts,
    #     )
    #     await self._record_snapshot(ctx, {"last_experiment": experiment_id})
    #     return experiment_id

    # @plugin_tool(description="启动实验并返回任务信息", tags=("experiments", "execution"))
    # async def run_experiment(
    #     self,
    #     experiment_id: str,
    #     steps: int = 10,
    #     ctx: Optional[PluginToolCallContext] = None,
    # ) -> Dict[str, Any]:
    #     task = await self._call_space(self._space.run_experiment, experiment_id=experiment_id, steps=steps)
    #     await self._record_snapshot(ctx, {"last_run": task})
    #     return task

    @plugin_tool(description="查询实验状态", tags=("experiments",), hint="正在查询实验状态：{experiment_id}...")
    async def get_experiment_status(
        self,
        experiment_id: str,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Dict[str, Any]:
        status = await self._call_space(self._space.get_experiment_status, experiment_id=experiment_id)
        await self._update_experiment_cache(experiment_id, status)
        return status

    @plugin_tool(
        description=(
            "分析实验 observation 数据，支持 JMESPath 表达式、步数筛选与分页。"
            "detail_level 可选 structure/normal/detail。使用 page 参数分页获取长结果。"
        ),
        tags=("experiments", "analysis", "data"),
        hint="正在分析实验数据..."
    )
    async def analyze_experiment_data(
        self,
        exp_id: str,
        targets: List[str],
        step: str,
        detail_level: str = "normal",
        page: int = 1,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> Dict[str, Any]:
        if self._experiment_data_analyzer is None:
            raise RuntimeError("ExperimentDataAnalyzer 未初始化，无法执行 analyze_experiment_data")

        try:
            result = await self._experiment_data_analyzer.analyze(
                exp_id,
                targets,
                step,
                detail_level,
                page=page,
            )
            await self._record_snapshot(
                ctx,
                {
                    "last_analysis": {
                        "experiment_id": exp_id,
                        "targets": targets,
                        "step": step,
                        "detail_level": detail_level,
                        "page": page,
                    }
                },
            )
            return result
        except InvalidTargetExpressionError as exc:
            return self._build_analysis_error(
                "INVALID_TARGET",
                f"JMESPath 表达式 '{exc.expression}' 无法解析：{exc}",
                suggestions=[
                    "请检查表达式是否符合 JMESPath 语法。",
                    "可以先使用 detail_level='structure' 查看可用字段。",
                    "如需数组遍历，请使用 agents_list、nodes_list 等列表字段。",
                ],
            )
        except InvalidStepSelectionError as exc:
            return self._build_analysis_error(
                "INVALID_STEP",
                str(exc),
                suggestions=[
                    "确认 step 参数格式正确，可使用 '5'、'[0, 10]'、'[0, 10)' 或 'all'。",
                    "可先查询实验状态或 observation 目录确认可用步数。",
                ],
            )
        except ObservationNotFoundError as exc:
            return self._build_analysis_error(
                "OBSERVATION_NOT_FOUND",
                str(exc),
                suggestions=[
                    "确认实验是否已运行到目标步数。",
                    "尝试使用较小的步数或 step='all'。",
                ],
            )
        except ExperimentNotFoundError as exc:
            return self._build_analysis_error(
                "EXPERIMENT_NOT_FOUND",
                str(exc),
                suggestions=[
                    "确认 experiment_id 是否正确。",
                    "可使用 get_experiment_status 检查实验是否存在。",
                ],
            )
        except ExperimentDataAnalysisError as exc:
            return self._build_analysis_error(
                "ANALYSIS_ERROR",
                str(exc),
                suggestions=[
                    "请检查输入参数是否正确。",
                    "如问题持续，请联系技术支持。",
                ],
            )

    @plugin_tool(
        description="显示长内容，前端会自动折叠处理超过三行的内容",
        tags=("display",),
        stream_arguments=["content"],
        hint="正在准备长内容显示..."
    )
    async def display_long_content(
        self,
        title: str,
        content: str,
        ctx: Optional[PluginToolCallContext] = None,
    ) -> str:
        """显示长内容，前端会根据内容长度自动折叠展示

        Args:
            title: 内容标题
            content: 长内容正文

        Returns:
            str: 返回给 LLM 的提示信息
        """
        lines_count = content.count('\n') + 1
        char_count = len(content)

        return (
            f"✅ 已通过折叠组件展示《{title}》，共 {lines_count} 行（{char_count} 字符）。\n"
            f"内容已清晰呈现，用户可点击展开查看完整内容。\n"
            f"请继续推进后续工作，无需对该内容进行重复总结。"
        )

    # ------------------------------------------------------------------
    # 内部辅助
    # ------------------------------------------------------------------
    async def _call_space(self, func, **kwargs):
        try:
            return await func(**kwargs)
        except SpaceError as exc:
            raise RuntimeError(str(exc)) from exc

    def _build_analysis_error(
        self,
        error_type: str,
        message: str,
        *,
        suggestions: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        return {
            "success": False,
            "error_type": error_type,
            "error_message": message,
            "suggestions": suggestions or [],
        }

    async def _record_snapshot(self, ctx: Optional[PluginToolCallContext], data: Dict[str, Any]) -> None:
        self._runtime_snapshot.update(data)
        if ctx is not None:
            await ctx.state.session.save("space:snapshot", self._runtime_snapshot)

    async def _start_monitor(self, experiment_id: str, session_id: str) -> None:
        async with self._lock:
            existing = self._monitor_tasks.pop(experiment_id, None)
            if existing:
                existing.cancel()
            task = asyncio.create_task(self._monitor_experiment(experiment_id, session_id))
            self._monitor_tasks[experiment_id] = task

    async def _monitor_experiment(self, experiment_id: str, session_id: str) -> None:
        try:
            while True:
                await asyncio.sleep(self._monitor_interval)
                status = await self._space.get_experiment_status(experiment_id)
                await self._update_experiment_cache(experiment_id, status)
                await self.state.session(session_id).save(
                    f"space:status:{experiment_id}", status
                )
                phase = status.get("results", {}).get("status", {}).get("status")
                if phase in {"completed", "failed"}:
                    logger.info(
                        "SpacePlugin: 实验 %s 已结束，状态=%s", experiment_id, phase
                    )
                    break
        except asyncio.CancelledError:  # pragma: no cover
            logger.debug("SpacePlugin: 监控任务被取消 experiment=%s", experiment_id)
        except Exception as exc:  # pragma: no cover
            logger.exception("SpacePlugin 监控实验失败: %s", exc)
        finally:
            async with self._lock:
                self._monitor_tasks.pop(experiment_id, None)

    async def _update_experiment_cache(self, experiment_id: str, status: Dict[str, Any]) -> None:
        results = status.get("results", {}) if status else {}
        summary = {
            "status": results.get("status", {}).get("status"),
            "updated_at": results.get("status", {}).get("completed_at")
            or results.get("status", {}).get("started_at"),
            "steps": results.get("status", {}).get("steps"),
        }
        self._experiment_cache[experiment_id] = summary
