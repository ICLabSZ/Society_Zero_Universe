"""SecretsService - 集中管理 LLM、Embedding 等服务的敏感配置。

本服务作为项目中所有敏感配置的唯一来源，提供统一的配置注入接口。
目前配置被硬编码在服务内部，未来可以轻松扩展为从主机环境变量、
HashiCorp Vault 或其他配置中心读取。
"""
import os
from typing import Dict, List


class SecretsService:
    """集中管理 LLM、Embedding 等服务的敏感配置。

    设计原则:
    1. 配置不落盘 - 所有配置只存在于内存中
    2. 通过环境变量注入 - 通过 Docker 环境变量传递给沙箱
    3. 易于扩展 - 预留接口支持未来的 per-project 配置
    """

    def __init__(self):
        """初始化配置服务。

        当前使用硬编码配置，与 test_run_experiment.py 中的配置保持一致。
        未来可以改为从环境变量、配置中心等读取。
        """
        # LLM 配置 - 暂时写死一套配置
        self._llm_config = {
            "LLM_BASE_URL": os.getenv('OPENAI_BASE_URL'),
            "LLM_MODEL": os.getenv('OPENAI_MODEL'),
            "LLM_API_KEY": os.getenv('OPENAI_API_KEY'),
            "LLM_CONCURRENCY": "1000",
            "LLM_TIMEOUT": "6000",
        }

        # Embedding 配置
        self._embedding_config = {
            "EMBEDDING_BASE_URL": os.getenv('OPENAI_BASE_URL'),
            "EMBEDDING_MODEL": os.getenv('EMBEDDING_MODEL'),
            "EMBEDDING_API_KEY": os.getenv('EMBEDDING_API_KEY'),
            "EMBEDDING_CONCURRENCY": "100",
        }

    def get_all_env_vars(self, project_id: str | None = None) -> Dict[str, str]:
        """获取所有需要注入到沙箱的环境变量。

        Args:
            project_id: 项目 ID，预留用于未来的 per-project 配置支持

        Returns:
            环境变量字典，key-value 都是字符串
        """
        # 预留 project_id 参数用于未来扩展，当前忽略
        # 未来可以根据 project_id 返回不同的配置
        return {**self._llm_config, **self._embedding_config}

    def get_llm_config(self, project_id: str | None = None) -> Dict[str, str]:
        """获取 LLM 配置的环境变量。

        Args:
            project_id: 项目 ID，预留用于未来的 per-project 配置支持

        Returns:
            LLM 相关的环境变量字典
        """
        return dict(self._llm_config)

    def get_embedding_config(self, project_id: str | None = None) -> Dict[str, str]:
        """获取 Embedding 配置的环境变量。

        Args:
            project_id: 项目 ID，预留用于未来的 per-project 配置支持

        Returns:
            Embedding 相关的环境变量字典
        """
        return dict(self._embedding_config)

    def get_env_list(self, project_id: str | None = None) -> List[str]:
        """获取 Docker 格式的环境变量列表。

        Docker Python SDK 需要的格式是 ["KEY=VALUE", ...] 的列表。

        Args:
            project_id: 项目 ID，预留用于未来的 per-project 配置支持

        Returns:
            Docker 格式的环境变量列表
        """
        env_dict = self.get_all_env_vars(project_id)
        return [f"{key}={value}" for key, value in env_dict.items()]


__all__ = ["SecretsService"]
