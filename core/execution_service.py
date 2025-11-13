"""ExecutionService - 统一封装对 Docker 沙箱的指令执行能力。"""

from __future__ import annotations

import asyncio
import logging
import shlex
import uuid
from pathlib import Path
from typing import Any, Dict, Iterable, Mapping, Optional, Set, Tuple, Union

from libs.docker_sandbox.sandbox import AsyncDockerSandbox

logger = logging.getLogger(__name__)


class ExecutionService:
    """为上层空间管理提供最小必要的执行能力。"""

    def __init__(
        self,
        image_name: str = "society0/python:latest",
        host_base_path: Path | str = Path("data/projects"),
        secrets_service: Optional["SecretsService"] = None,
        *,
        sandbox_memory_limit_bytes: int | None = None,
        sandbox_memory_swap_bytes: int | None = None,
    ) -> None:
        base_path = Path(host_base_path).resolve()
        base_path.mkdir(parents=True, exist_ok=True)
        print(
            "[ExecutionService] 初始化: "
            f"image_name={image_name}, host_base_path={base_path}, "
            f"sandbox_memory_limit={sandbox_memory_limit_bytes}, "
            f"sandbox_memory_swap={sandbox_memory_swap_bytes}",
            flush=True,
        )

        self._sandbox = AsyncDockerSandbox(
            image_name=image_name,
            host_base_path=str(base_path),
            memory_limit_bytes=sandbox_memory_limit_bytes,
            memory_swap_bytes=sandbox_memory_swap_bytes,
        )
        self._initialized = False
        self._init_lock = asyncio.Lock()
        self._active_sandboxes: Set[str] = set()
        self._sandbox_name_prefix = "sandbox-"
        self._host_base_path = base_path
        self._secrets_service = secrets_service

        if secrets_service:
            print("[ExecutionService] SecretsService 已注入，将在容器创建和命令执行时注入环境变量", flush=True)
        else:
            print("[ExecutionService] 未提供 SecretsService，将不注入环境变量", flush=True)

    async def _ensure_ready(self) -> None:
        if self._initialized:
            return
        async with self._init_lock:
            if self._initialized:
                return
            await self._sandbox._ensure_client()
            self._initialized = True
            logger.info("ExecutionService 初始化完成")
            print("[ExecutionService] Docker 客户端已准备就绪", flush=True)

    async def ensure_sandbox(
        self,
        project_id: str,
        *,
        mounts: list[tuple[str, str]] | None = None,
    ) -> None:
        await self._ensure_ready()

        # 获取环境变量（如果提供了 SecretsService）
        env = None
        if self._secrets_service:
            env = self._secrets_service.get_env_list(project_id)
            logger.debug(f"从 SecretsService 获取 {len(env)} 个环境变量用于项目 {project_id}")

        await self._sandbox.get_or_create(project_id, mounts=mounts, env=env)
        self._active_sandboxes.add(project_id)

    async def execute_in_sandbox(
        self,
        project_id: str,
        command: Union[str, Iterable[str]],
        *,
        working_dir: str = "/workspace",
        env: Mapping[str, str] | None = None,
        timeout: int = 300,
        mounts: list[tuple[str, str]] | None = None,
    ) -> Tuple[int, str]:
        await self._ensure_ready()

        # 获取容器创建时的环境变量
        container_env = None
        if self._secrets_service:
            container_env = self._secrets_service.get_env_list(project_id)

        await self._sandbox.get_or_create(project_id, mounts=mounts, env=container_env)

        if isinstance(command, str):
            raw_command = command
        else:
            raw_command = " ".join(shlex.quote(part) for part in command)

        # 构建命令：先处理工作目录，然后处理额外的环境变量
        script_segments: list[str] = []

        # 方案B：命令执行时注入额外的环境变量（通过 export）
        # 这些环境变量会覆盖容器创建时的同名变量
        command_env_list: list[str] = []
        if env:
            export_commands = [
                f"export {shlex.quote(str(key))}={shlex.quote(str(value))}"
                for key, value in env.items()
            ]
            if export_commands:
                script_segments.extend(export_commands)
            # 同时也准备 Docker execute_command 的格式（虽然我们用 shell export，但保留兼容性）
            command_env_list = [f"{key}={value}" for key, value in env.items()]

        if working_dir:
            script_segments.append(f"cd {shlex.quote(working_dir)}")
        script_segments.append(raw_command)
        final_command = " && ".join(script_segments)

        logger.debug(
            "执行命令: project=%s cwd=%s env=%s command=%s",
            project_id,
            working_dir,
            list(env.keys()) if env else None,
            raw_command,
        )

        # 注意：这里我们通过 shell export 注入环境变量，而不是通过 Docker API 的 env 参数
        # 因为 shell export 可以被 nohup 后台进程继承
        return await self._sandbox.execute_command(project_id, final_command, timeout, env=None)

    async def execute_in_sandbox_detailed(
        self,
        project_id: str,
        command: Union[str, Iterable[str]],
        *,
        working_dir: str = "/workspace",
        env: Mapping[str, str] | None = None,
        timeout: int = 300,
        mounts: list[tuple[str, str]] | None = None,
    ) -> Dict[str, Any]:
        await self._ensure_ready()

        container_env = None
        if self._secrets_service:
            container_env = self._secrets_service.get_env_list(project_id)

        await self._sandbox.get_or_create(project_id, mounts=mounts, env=container_env)

        if isinstance(command, str):
            raw_command = command
        else:
            raw_command = " ".join(shlex.quote(part) for part in command)

        script_segments: list[str] = []
        if env:
            export_commands = [
                f"export {shlex.quote(str(key))}={shlex.quote(str(value))}"
                for key, value in env.items()
            ]
            if export_commands:
                script_segments.extend(export_commands)

        if working_dir:
            script_segments.append(f"cd {shlex.quote(working_dir)}")
        script_segments.append(raw_command)
        final_command = " && ".join(script_segments)

        logger.debug(
            "执行命令(详细): project=%s cwd=%s env=%s command=%s",
            project_id,
            working_dir,
            list(env.keys()) if env else None,
            raw_command,
        )

        return await self._sandbox.execute_command_detailed(
            project_id,
            final_command,
            timeout=timeout,
            env=None,
        )

    async def execute(
        self,
        project_id: str,
        command: Union[str, Iterable[str]],
        *,
        timeout: int = 300,
    ) -> Tuple[int, str]:
        return await self.execute_in_sandbox(
            project_id,
            command,
            working_dir="/workspace",
            env=None,
            timeout=timeout,
        )

    async def run_python(
        self,
        project_id: str,
        code: str,
        timeout: int = 300,
        *,
        working_dir: str = "/workspace",
        env: Mapping[str, str] | None = None,
    ) -> Tuple[int, str]:
        await self._ensure_ready()
        logger.debug("执行 Python 代码: project=%s", project_id)
        if working_dir == "/workspace" and not env:
            return await self._sandbox.run_python_code(project_id, code, timeout)

        temp_name = f"/tmp/exec_{uuid.uuid4().hex}.py"
        await self._sandbox.write_file(project_id, temp_name, code)
        try:
            return await self.execute_in_sandbox(
                project_id,
                ["python", temp_name],
                working_dir=working_dir,
                env=env,
                timeout=timeout,
            )
        finally:
            await self._sandbox.execute_command(
                project_id, f"rm -f {shlex.quote(temp_name)}", 30
            )

    async def write_file(self, project_id: str, path: str, content: str) -> None:
        await self._ensure_ready()
        logger.debug("写入文件: project=%s path=%s bytes=%s", project_id, path, len(content))
        await self._sandbox.write_file(project_id, path, content)

    async def read_file(self, project_id: str, path: str) -> str:
        await self._ensure_ready()
        logger.debug("读取文件: project=%s path=%s", project_id, path)
        return await self._sandbox.read_file(project_id, path)

    async def destroy(self, project_id: str, clean_volume: bool = False) -> bool:
        await self._ensure_ready()
        logger.info("销毁沙箱: project=%s", project_id)
        self._active_sandboxes.discard(project_id)
        return await self._sandbox.destroy_sandbox(project_id, clean_volume=clean_volume)

    async def terminate_process(self, project_id: str, pid: int) -> Tuple[int, str]:
        """终止指定 PID 的进程。"""

        logger.info("终止进程: project=%s pid=%s", project_id, pid)
        return await self.execute_in_sandbox(
            project_id,
            ["kill", "-9", str(pid)],
            working_dir="/workspace",
            env=None,
            timeout=30,
        )

    async def shutdown(self) -> None:
        """释放 Docker 连接但保持容器运行，以便后端重启后实验可以继续。"""

        if not self._initialized:
            logger.info("ExecutionService 尚未初始化，无需关闭")
            return

        logger.info("ExecutionService 开始关闭，保持容器运行以便实验继续")

        # 注释掉 destroy_all 调用，保持容器运行
        # await self._sandbox.destroy_all(
        #     name_prefix=self._sandbox_name_prefix,
        #     clean_volume=False,
        #     additional_sandbox_ids=sorted(additional_ids),
        # )

        await self._sandbox.close()
        self._active_sandboxes.clear()
        self._initialized = False
        logger.info("ExecutionService 已关闭，Docker 容器保持运行状态")
