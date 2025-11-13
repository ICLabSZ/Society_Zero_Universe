"""
Agent组件系统 - 为Feature提供统一的依赖注入接口

这个模块定义了Feature系统所需的核心组件接口和上下文数据类。
通过FeatureSetupContext，Feature可以按需获取所需的Agent组件引用。
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any, Dict, Optional, TYPE_CHECKING
from pathlib import Path
import json
import logging

if TYPE_CHECKING:
    from .tools import ToolRegistry
    from .llm import LLMClient

logger = logging.getLogger(__name__)


class StateManager(ABC):
    """状态管理器抽象接口"""
    
    @abstractmethod
    def save(self, key: str, data: Any) -> None:
        """保存状态数据"""
        pass
    
    @abstractmethod
    def load(self, key: str) -> Optional[Any]:
        """加载状态数据"""
        pass
    
    @abstractmethod
    def list_all(self) -> Dict[str, Any]:
        """列出所有状态数据"""
        pass
    
    @abstractmethod
    def delete(self, key: str) -> bool:
        """删除状态数据"""
        pass


class ConversationStateManager(StateManager):
    """Conversation级别的状态管理"""
    
    def __init__(self, conversation_id: str, base_dir: Path):
        self.conversation_id = conversation_id
        self.base_dir = Path(base_dir)
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self.state_file = self.base_dir / f"conversation_{conversation_id}.json"
        self._cache = {}
        self._load_from_disk()
    
    def save(self, key: str, data: Any) -> None:
        """保存状态（自动持久化到磁盘）"""
        self._cache[key] = data
        self._save_to_disk()
    
    def load(self, key: str) -> Optional[Any]:
        """加载状态数据"""
        return self._cache.get(key)
    
    def list_all(self) -> Dict[str, Any]:
        """列出所有状态数据"""
        return self._cache.copy()
    
    def delete(self, key: str) -> bool:
        """删除状态数据"""
        if key in self._cache:
            del self._cache[key]
            self._save_to_disk()
            return True
        return False
    
    def _load_from_disk(self) -> None:
        """从磁盘加载状态"""
        try:
            if self.state_file.exists():
                with open(self.state_file, 'r', encoding='utf-8') as f:
                    self._cache = json.load(f)
        except Exception as e:
            logger.warning(f"Failed to load conversation state from {self.state_file}: {e}")
            self._cache = {}
    
    def _save_to_disk(self) -> None:
        """保存状态到磁盘"""
        try:
            with open(self.state_file, 'w', encoding='utf-8') as f:
                json.dump(self._cache, f, ensure_ascii=False, indent=2)
        except Exception as e:
            logger.error(f"Failed to save conversation state to {self.state_file}: {e}")


class AgentStateManager(StateManager):
    """Agent级别的状态管理"""
    
    def __init__(self, base_dir: Path):
        self.base_dir = Path(base_dir)
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self.state_file = self.base_dir / "agent_state.json"
        self._cache = {}
        self._load_from_disk()
    
    def save(self, key: str, data: Any) -> None:
        """保存状态（自动持久化到磁盘）"""
        self._cache[key] = data
        self._save_to_disk()
    
    def load(self, key: str) -> Optional[Any]:
        """加载状态数据"""
        return self._cache.get(key)
    
    def list_all(self) -> Dict[str, Any]:
        """列出所有状态数据"""
        return self._cache.copy()
    
    def delete(self, key: str) -> bool:
        """删除状态数据"""
        if key in self._cache:
            del self._cache[key]
            self._save_to_disk()
            return True
        return False
    
    def _load_from_disk(self) -> None:
        """从磁盘加载状态"""
        try:
            if self.state_file.exists():
                with open(self.state_file, 'r', encoding='utf-8') as f:
                    self._cache = json.load(f)
        except Exception as e:
            logger.warning(f"Failed to load agent state from {self.state_file}: {e}")
            self._cache = {}
    
    def _save_to_disk(self) -> None:
        """保存状态到磁盘"""
        try:
            with open(self.state_file, 'w', encoding='utf-8') as f:
                json.dump(self._cache, f, ensure_ascii=False, indent=2)
        except Exception as e:
            logger.error(f"Failed to save agent state to {self.state_file}: {e}")


class FeatureStateManager(StateManager):
    """Feature专用的状态管理器包装
    
    为Feature提供命名空间隔离的状态管理，自动添加Feature名称前缀
    """
    
    def __init__(self, base_manager: StateManager, feature_name: str):
        self._base = base_manager
        self._prefix = f"{feature_name}."
    
    def save(self, key: str, data: Any) -> None:
        """保存Feature状态（自动添加前缀）"""
        self._base.save(f"{self._prefix}{key}", data)
    
    def load(self, key: str) -> Optional[Any]:
        """加载Feature状态（自动添加前缀）"""
        return self._base.load(f"{self._prefix}{key}")
    
    def list_all(self) -> Dict[str, Any]:
        """列出当前Feature的所有状态"""
        all_states = self._base.list_all()
        feature_states = {}
        for key, value in all_states.items():
            if key.startswith(self._prefix):
                # 去掉前缀返回
                clean_key = key[len(self._prefix):]
                feature_states[clean_key] = value
        return feature_states
    
    def delete(self, key: str) -> bool:
        """删除Feature状态（自动添加前缀）"""
        return self._base.delete(f"{self._prefix}{key}")


@dataclass
class FeatureSetupContext:
    """Feature初始化时接收的上下文
    
    包含Feature需要的Agent级别组件引用。
    
    Attributes:
        tool_registry: 工具注册表，用于执行工具调用
        llm_client: LLM客户端，用于直接调用大语言模型
        agent_state: Agent级别的状态管理器（已经是Feature专用的）
        feature_name: 当前Feature的名称
    """
    tool_registry: "ToolRegistry"
    llm_client: "LLMClient"
    agent_state: FeatureStateManager  # 直接是Feature专用的状态管理器
    feature_name: str