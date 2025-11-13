import asyncio
import base64
import logging
import os
import shlex
import shutil
import time
from pathlib import Path

import aiodocker
from aiodocker.exceptions import DockerError
from docker.models.containers import Container
from typing import Any, AsyncGenerator, Dict, Iterable, List, Optional, Tuple



logger = logging.getLogger(__name__)


class AsyncSandboxInstance:
    """
    异步沙箱实例，代表一个具体的、独立的沙箱容器。
    """

    def __init__(self, container_obj, host_path: Path, sandbox_id: str):
        self._container = container_obj
        self.id = sandbox_id
        self.host_path = host_path  # 项目根目录 (projects/{project_id}/)
        self.sandbox_path = (
            host_path / "sandbox"
        )  # 沙箱工作目录 (projects/{project_id}/sandbox/)

    async def get_status(self) -> str:
        """获取容器的实时状态"""
        try:
            container_info = await self._container.show()
            return container_info["State"]["Status"]
        except Exception as e:
            logger.error(f"Failed to get status for container {self.id}: {e}")
            return "error"

    async def execute(self, command: str) -> Dict[str, any]:
        detailed = await self.execute_detailed(command)
        stdout = detailed.get("stdout", "")
        stderr = detailed.get("stderr", "")
        output = stdout
        if stderr:
            output = f"{output}\n{stderr}" if output else stderr
        return {
            "exit_code": detailed.get("exit_code", 1),
            "output": output.strip(),
        }

    async def execute_detailed(self, command: str) -> Dict[str, Any]:
        """
        在沙箱内部执行一条命令。

        Args:
            command (str): 要执行的命令。

        Returns:
            dict: 包含 'exit_code'、'stdout'、'stderr'、'duration' 的字典。
        """
        try:
            # 使用 bash -c 来执行复杂的 shell 命令
            exec_obj = await self._container.exec(
                ["bash", "-c", command],
                stdout=True,
                stderr=True,
            )

            # 启动执行并获取流
            stream = exec_obj.start()
            stdout_chunks: list[bytes] = []
            stderr_chunks: list[bytes] = []
            start_time = time.perf_counter()
            try:
                while True:
                    message = await stream.read_out()
                    if message is None:
                        break
                    channel = None
                    data: bytes | str | None = None
                    if isinstance(message, tuple):
                        if len(message) >= 2:
                            channel, data = message[0], message[1]
                        elif len(message) == 1:
                            data = message[0]
                    elif hasattr(message, "data"):
                        channel = getattr(message, "stream", None)
                        data = message.data
                    else:
                        data = message

                    if data is None:
                        continue
                    if isinstance(data, str):
                        data = data.encode("utf-8", "ignore")

                    if channel == 2:
                        stderr_chunks.append(data)
                    else:
                        stdout_chunks.append(data)
            except Exception:
                # 读取完成或出错
                pass

            # 等待执行完成并获取退出码
            result = await exec_obj.inspect()
            exit_code = result.get("ExitCode", 1)
            duration = time.perf_counter() - start_time

            stdout_text = b"".join(stdout_chunks).decode("utf-8", errors="replace").strip()
            stderr_text = b"".join(stderr_chunks).decode("utf-8", errors="replace").strip()

            return {
                "exit_code": exit_code,
                "stdout": stdout_text,
                "stderr": stderr_text,
                "duration": duration,
            }
        except Exception as e:
            logger.error(f"Command execution failed in container {self.id}: {e}")
            return {
                "exit_code": 1,
                "stdout": "",
                "stderr": f"Execution error: {str(e)}",
                "duration": 0.0,
            }

    async def execute_command(self, command: str) -> Tuple[int, str]:
        """执行命令并返回退出码和输出"""
        result = await self.execute(command)
        return result["exit_code"], result["output"]

    async def execute_command_detailed(self, command: str) -> Dict[str, Any]:
        """执行命令并返回拆分后的标准输出和标准错误信息"""
        return await self.execute_detailed(command)

    async def stop(self) -> bool:
        """停止沙箱"""
        try:
            logger.info(f"Stopping sandbox '{self.id}'...")
            await self._container.stop()
            return True
        except Exception as e:
            logger.error(f"Failed to stop sandbox '{self.id}': {e}")
            return False

    async def start(self) -> bool:
        """启动一个已停止的沙箱"""
        try:
            logger.info(f"Starting sandbox '{self.id}'...")
            await self._container.start()
            return True
        except Exception as e:
            logger.error(f"Failed to start sandbox '{self.id}': {e}")
            return False

    async def remove(self, force: bool = True, clean_volume: bool = False) -> bool:
        """
        销毁沙箱（删除容器）。

        Args:
            force (bool): 是否强制删除。
            clean_volume (bool): 是否同时删除宿主机上持久化的数据目录。
        """
        try:
            logger.info(f"Removing sandbox container '{self.id}'...")
            await self._container.delete(force=force)

            if clean_volume and self.host_path.exists():
                logger.info(f"Cleaning up host volume at '{self.host_path}'...")
                shutil.rmtree(self.host_path)
            else:
                logger.info(f"Host data for '{self.id}' remains at '{self.host_path}'")

            return True
        except Exception as e:
            logger.error(f"Failed to remove sandbox '{self.id}': {e}")
            return False


class AsyncDockerSandbox:
    """
    异步 Docker 沙箱管理器，提供完整的沙箱生命周期管理。
    """

    def __init__(
        self,
        image_name: str = "society0/python:latest",
        host_base_path: str = "./data/docker_sandboxes",
        *,
        memory_limit_bytes: int | None = None,
        memory_swap_bytes: int | None = None,
    ):
        """
        初始化异步沙箱管理器。

        Args:
            image_name (str): 用于创建沙箱的基础 Docker 镜像名称。
            host_base_path (str): 宿主机上用于存放所有沙箱数据的根目录。
        """

        self.image_name = image_name
        self.host_base_path = Path(host_base_path).resolve()
        self._docker_client: Optional[aiodocker.Docker] = None
        self._sandboxes: Dict[str, AsyncSandboxInstance] = {}
        self._memory_limit_bytes = memory_limit_bytes
        self._memory_swap_bytes = memory_swap_bytes

        # 确保基础目录存在
        self.host_base_path.mkdir(parents=True, exist_ok=True)
        logger.info(f"Sandbox data will be stored under: {self.host_base_path}")

    async def __aenter__(self):
        """异步上下文管理器入口"""
        await self._ensure_client()
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        """异步上下文管理器出口"""
        await self.close()

    async def _ensure_client(self):
        """确保 Docker 客户端已连接"""
        if self._docker_client is None:
            try:
                # 尝试不同的连接方式
                try:
                    # 首先尝试默认连接
                    self._docker_client = aiodocker.Docker()
                except ValueError:
                    # 如果默认连接失败，尝试使用 Unix socket
                    import os

                    docker_host = os.environ.get(
                        "DOCKER_HOST", "unix:///var/run/docker.sock"
                    )
                    self._docker_client = aiodocker.Docker(url=docker_host)

                # 测试连接
                containers = await self._docker_client.containers.list()
                logger.info(
                    f"Successfully connected to Docker daemon, found {len(containers)} containers"
                )
            except Exception as e:
                logger.error(f"Failed to connect to Docker daemon: {e}")
                raise ConnectionError(
                    f"Failed to connect to Docker daemon. Is it running? Error: {e}"
                )

    async def close(self):
        """关闭 Docker 客户端连接"""
        if self._docker_client:
            await self._docker_client.close()
            self._docker_client = None
            logger.info("Docker client connection closed")

    async def _list_containers_with_prefix(self, prefix: str) -> list[str]:
        """列出所有名称以给定前缀开头的容器名称。"""

        await self._ensure_client()
        try:
            # Docker API 的 name 过滤器执行模糊匹配，仍需二次判定前缀
            containers = await self._docker_client.containers.list(  # type: ignore[arg-type]
                all=True,
                filters={"name": prefix},
            )
        except Exception as exc:  # pragma: no cover - 运行时调试
            logger.exception("列出沙箱容器失败: %s", exc)
            return []

        names: set[str] = set()
        for container in containers:
            # aiodocker 返回 DockerContainer 对象，其 _container 属性包含元信息
            raw_info = getattr(container, "_container", None)
            if not raw_info:
                try:
                    raw_info = await container.show()
                except Exception:  # pragma: no cover - 防御
                    continue
            raw_names = raw_info.get("Names") if isinstance(raw_info, dict) else None
            if not raw_names:
                continue
            for raw_name in raw_names:
                name = raw_name.lstrip("/")
                if name.startswith(prefix):
                    names.add(name)
        return sorted(names)

    async def _ensure_container_alive(
        self, sandbox_id: str, instance: AsyncSandboxInstance
    ) -> bool:
        """确认缓存中的容器是否依旧存在。"""
        try:
            await instance._container.show()
            return True
        except DockerError as exc:
            if exc.status == 404:
                logger.warning(
                    "Sandbox container '%s' no longer exists in Docker, recreating",
                    sandbox_id,
                )
                return False
            raise
        except Exception as exc:  # pragma: no cover - 防御性日志
            logger.exception(
                "Unexpected error probing sandbox '%s' existence: %s",
                sandbox_id,
                exc,
            )
            raise

    async def destroy_all(
        self,
        *,
        name_prefix: str = "sandbox-",
        clean_volume: bool = False,
        additional_sandbox_ids: Optional[Iterable[str]] = None,
    ) -> None:
        """销毁所有受管理的沙箱容器，并可选清理缓存映射。"""

        tracked_ids = list(self._sandboxes.keys())
        extra_ids = list(additional_sandbox_ids or [])
        logger.info(
            "准备销毁所有沙箱容器: prefix=%s tracked=%s extras=%s",
            name_prefix,
            tracked_ids,
            extra_ids,
        )

        target_ids: set[str] = set(tracked_ids)
        target_ids.update(extra_ids)

        for sandbox_id in list(target_ids):
            try:
                await self.destroy_sandbox(sandbox_id, clean_volume=clean_volume)
            except Exception as exc:  # pragma: no cover - 防御
                logger.exception("销毁沙箱失败: %s -> %s", sandbox_id, exc)

        orphan_ids = await self._list_containers_with_prefix(name_prefix)
        for sandbox_id in orphan_ids:
            if sandbox_id in target_ids:
                continue
            try:
                await self.destroy_sandbox(sandbox_id, clean_volume=clean_volume)
                logger.info("销毁孤立沙箱: %s", sandbox_id)
            except Exception as exc:  # pragma: no cover - 防御
                logger.exception("销毁孤立沙箱失败: %s -> %s", sandbox_id, exc)

    async def get_or_create(
        self, sandbox_id: str, mounts: list[tuple[str, str]] | None = None, env: list[str] | None = None
    ) -> "AsyncSandboxInstance":
        """
        获取或创建沙箱实例。

        Args:
            sandbox_id (str): 沙箱的唯一ID。
            mounts (list[tuple[str, str]], optional): 挂载列表，格式为 [(host_path, container_path), ...]
            env (list[str], optional): 环境变量列表，格式为 ["KEY=VALUE", ...]

        Returns:
            AsyncSandboxInstance: 沙箱实例。
        """
        await self._ensure_client()

        # 如果已经在内存中，直接返回
        if sandbox_id in self._sandboxes:
            instance = self._sandboxes[sandbox_id]
            if await self._ensure_container_alive(sandbox_id, instance):
                return instance
            # 删除缓存的失效实例，继续走创建流程
            self._sandboxes.pop(sandbox_id, None)

        # 尝试获取已存在的容器
        try:
            container = await self._docker_client.containers.get(sandbox_id)
            project_path = self.host_base_path / sandbox_id
            project_path.mkdir(exist_ok=True)
            # 确保sandbox子目录存在
            (project_path / "sandbox").mkdir(exist_ok=True)

            instance = AsyncSandboxInstance(container, project_path, sandbox_id)
            self._sandboxes[sandbox_id] = instance
            logger.info(f"Retrieved existing sandbox '{sandbox_id}'")
            return instance
        except Exception:
            # 容器不存在，创建新的
            pass

        # 创建新容器
        return await self._create_new_sandbox(sandbox_id, mounts=mounts, env=env)

    async def _create_new_sandbox(
        self, sandbox_id: str, mounts: list[tuple[str, str]] | None = None, env: list[str] | None = None
    ) -> "AsyncSandboxInstance":
        """创建新的沙箱容器

        Args:
            sandbox_id: 沙箱唯一ID
            mounts: 挂载列表
            env: 环境变量列表，格式为 ["KEY=VALUE", ...]
        """
        # 创建项目目录结构：projects/{project_id}/sandbox/
        project_path = self.host_base_path / sandbox_id
        sandbox_path = project_path / "sandbox"

        # 确保目录存在
        project_path.mkdir(exist_ok=True)
        sandbox_path.mkdir(exist_ok=True)

        # 配置容器 - 将sandbox目录绑定为/workspace，但设置工作目录为/workspace
        bind_mounts: list[str] = [f"{sandbox_path}:/workspace:rw"]
        for src, dst in mounts or []:
            bind_mounts.append(f"{src}:{dst}:ro")

        # 🔧 FIX: 使用宿主机用户ID运行容器，解决Linux环境权限问题
        # 获取当前用户的UID和GID
        host_uid = os.getuid()
        host_gid = os.getgid()
        user_spec = f"{host_uid}:{host_gid}"

        host_config: Dict[str, Any] = {"Binds": bind_mounts}
        if self._memory_limit_bytes is not None:
            host_config["Memory"] = int(self._memory_limit_bytes)
        if self._memory_swap_bytes is not None:
            host_config["MemorySwap"] = int(self._memory_swap_bytes)

        config = {
            "Image": self.image_name,
            "Cmd": ["tail", "-f", "/dev/null"],  # 保持容器运行
            "WorkingDir": "/workspace",  # 工作目录设为/workspace
            "User": user_spec,  # 以宿主机用户身份运行
            "HostConfig": host_config,
        }

        # 注入环境变量（如果提供）
        if env:
            config["Env"] = env
            logger.debug(f"Injecting {len(env)} environment variables into container '{sandbox_id}'")

        try:
            logger.info(
                f"Creating new sandbox '{sandbox_id}' from image '{self.image_name}'..."
            )
            container = await self._docker_client.containers.create(config, name=sandbox_id)
            await container.start()

            instance = AsyncSandboxInstance(container, project_path, sandbox_id)
            self._sandboxes[sandbox_id] = instance
            logger.info(f"Successfully created sandbox '{sandbox_id}'")
            return instance

        except Exception as e:
            if "409" in str(e) or "Conflict" in str(e):
                # 容器已存在，获取它
                logger.info(f"Sandbox '{sandbox_id}' already exists, retrieving...")
                container = await self._docker_client.containers.get(sandbox_id)
                project_path = self.host_base_path / sandbox_id
                instance = AsyncSandboxInstance(container, project_path, sandbox_id)
                self._sandboxes[sandbox_id] = instance
                return instance
            else:
                logger.error(f"Failed to create sandbox '{sandbox_id}': {e}")
                raise

    async def execute_command(
        self, sandbox_id: str, command: str, timeout: int = 300, env: list[str] | None = None
    ) -> tuple[int, str]:
        """
        在指定沙箱中执行命令。

        Args:
            sandbox_id (str): 沙箱ID。
            command (str): 要执行的命令。
            timeout (int): 超时时间（秒）。
            env (list[str], optional): 额外的环境变量列表，格式为 ["KEY=VALUE", ...]
                注意：这些环境变量只在本次命令执行时生效

        Returns:
            Tuple[int, str]: (退出码, 输出)
        """
        sandbox = await self.get_or_create(sandbox_id)

        # 如果提供了环境变量，需要通过 shell export 注入
        if env:
            # 将环境变量列表转换为 export 命令
            export_cmds = []
            for env_var in env:
                if "=" in env_var:
                    key, value = env_var.split("=", 1)
                    # 使用 shlex.quote 确保安全
                    export_cmds.append(f"export {shlex.quote(key)}={shlex.quote(value)}")

            if export_cmds:
                # 将 export 命令和原命令组合
                command = " && ".join(export_cmds + [command])
                logger.debug(f"Injecting {len(env)} environment variables for command execution")

        try:
            return await asyncio.wait_for(
                sandbox.execute_command(command), timeout=timeout
            )
        except asyncio.TimeoutError:
            logger.error(
                "Command timeout: sandbox_id=%s command=%s timeout=%s",
                sandbox_id,
                command,
                timeout,
            )
            return 124, f"Command timed out after {timeout} seconds"

    async def execute_command_detailed(
        self, sandbox_id: str, command: str, timeout: int = 300, env: list[str] | None = None
    ) -> Dict[str, Any]:
        """
        在指定沙箱中执行命令，返回拆分后的标准输出和标准错误。
        """
        sandbox = await self.get_or_create(sandbox_id)

        if env:
            export_cmds = []
            for env_var in env:
                if "=" in env_var:
                    key, value = env_var.split("=", 1)
                    export_cmds.append(f"export {shlex.quote(key)}={shlex.quote(value)}")
            if export_cmds:
                command = " && ".join(export_cmds + [command])
                logger.debug(
                    "Injecting %s environment variables for detailed command execution",
                    len(env),
                )

        try:
            return await asyncio.wait_for(
                sandbox.execute_command_detailed(command),
                timeout=timeout,
            )
        except asyncio.TimeoutError:
            logger.error(
                "Command timeout (detailed): sandbox_id=%s command=%s timeout=%s",
                sandbox_id,
                command,
                timeout,
            )
            return {
                "exit_code": 124,
                "stdout": "",
                "stderr": f"Command timed out after {timeout} seconds",
                "duration": float(timeout),
            }

    async def run_python_code(
        self, sandbox_id: str, code: str, timeout: int = 300
    ) -> Tuple[int, str]:
        """
        在指定沙箱中运行 Python 代码。

        Args:
            sandbox_id (str): 沙箱ID。
            code (str): Python 代码。
            timeout (int): 超时时间（秒）。

        Returns:
            Tuple[int, str]: (退出码, 输出)
        """
        # 将代码保存到临时文件并执行
        temp_file = f"/tmp/temp_script_{sandbox_id}.py"
        await self.write_file(sandbox_id, temp_file, code)
        return await self.execute_command(sandbox_id, f"python {temp_file}")

    async def write_file(self, sandbox_id: str, file_path: str, content: str) -> None:
        """
        在指定沙箱中写入文件。

        Args:
            sandbox_id (str): 沙箱ID。
            file_path (str): 文件路径。
            content (str): 文件内容。
        """
        # 使用 base64 编码来安全传输文件内容
        encoded_content = base64.b64encode(content.encode("utf-8")).decode("utf-8")
        # 使用 shlex.quote 确保文件路径安全，支持包含空格的路径
        safe_file_path = shlex.quote(file_path)
        command = f"echo '{encoded_content}' | base64 -d > {safe_file_path}"

        exit_code, output = await self.execute_command(sandbox_id, command)
        if exit_code != 0:
            raise IOError(f"Failed to write file '{file_path}': {output}")

    async def read_file(self, sandbox_id: str, file_path: str) -> str:
        """
        从指定沙箱中读取文件。

        Args:
            sandbox_id (str): 沙箱ID。
            file_path (str): 文件路径。

        Returns:
            str: 文件内容。
        """
        # 使用 shlex.quote 确保文件路径安全，支持包含空格的路径
        safe_file_path = shlex.quote(file_path)
        exit_code, content = await self.execute_command(
            sandbox_id, f"cat {safe_file_path}"
        )
        if exit_code != 0:
            raise FileNotFoundError(f"Failed to read file '{file_path}': {content}")
        return content

    async def destroy_sandbox(
        self, sandbox_id: str, clean_volume: bool = False
    ) -> bool:
        """
        销毁指定的沙箱。

        Args:
            sandbox_id (str): 沙箱ID。
            clean_volume (bool): 是否清理数据卷。

        Returns:
            bool: 是否成功销毁。
        """
        if sandbox_id in self._sandboxes:
            sandbox = self._sandboxes.pop(sandbox_id)
            return await sandbox.remove(force=True, clean_volume=clean_volume)

        # 如果不在内存中，尝试直接删除容器
        try:
            await self._ensure_client()
            container = await self._docker_client.containers.get(sandbox_id)
            await container.delete(force=True)

            if clean_volume:
                sandbox_path = self.host_base_path / sandbox_id
                if sandbox_path.exists():
                    shutil.rmtree(sandbox_path)

            return True
        except Exception:
            logger.warning(f"Sandbox '{sandbox_id}' not found for destruction")
            return False

    async def list_sandboxes(self) -> Dict[str, str]:
        """
        列出所有沙箱及其状态。

        Returns:
            Dict[str, str]: 沙箱ID到状态的映射。
        """
        await self._ensure_client()
        result = {}

        # 检查内存中的沙箱
        for sandbox_id, sandbox in self._sandboxes.items():
            status = await sandbox.get_status()
            result[sandbox_id] = status

        return result


# 为了向后兼容，提供别名
DockerSandboxManager = AsyncDockerSandbox
SandboxInstance = AsyncSandboxInstance


# --- 异步使用示例 ---
async def main():
    """异步使用示例"""
    async with AsyncDockerSandbox() as sandbox_manager:
        sandbox_id = "test-async-sandbox"

        try:
            # 创建或获取沙箱
            print(f"Creating sandbox '{sandbox_id}'...")
            sandbox = await sandbox_manager.get_or_create(sandbox_id)

            # 执行命令
            print("Executing command...")
            exit_code, output = await sandbox_manager.execute_command(
                sandbox_id, "echo 'Hello from async sandbox!'"
            )
            print(f"Command output: {output}")

            # 写入文件
            print("Writing file...")
            await sandbox_manager.write_file(
                sandbox_id, "/workspace/test.txt", "Hello World!"
            )

            # 读取文件
            print("Reading file...")
            content = await sandbox_manager.read_file(sandbox_id, "/workspace/test.txt")
            print(f"File content: {content}")

            # 运行 Python 代码
            print("Running Python code...")
            exit_code, output = await sandbox_manager.run_python_code(
                sandbox_id, "import sys; print(f'Python version: {sys.version}')"
            )
            print(f"Python output: {output}")

        except Exception as e:
            print(f"Error: {e}")
        finally:
            # 清理
            print("Cleaning up...")
            await sandbox_manager.destroy_sandbox(sandbox_id, clean_volume=True)
            print("Done!")


if __name__ == "__main__":
    import asyncio

    asyncio.run(main())
