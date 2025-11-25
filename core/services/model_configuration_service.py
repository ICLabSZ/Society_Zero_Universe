"""ModelConfigurationService：集中管理可用的 LLM 模型配置。

该服务聚合系统内置模型（来自 SecretsService）和用户自定义模型，
并提供统一的读写、校验与脱敏访问接口，以便上层按依赖注入方式使用。
"""

from __future__ import annotations
import os
import json
import logging
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

from simengine.llm_model_types import ModelConfig

logger = logging.getLogger(__name__)


class ModelConfigurationError(RuntimeError):
    """模型配置读写相关的错误。"""


@dataclass(slots=True)
class ModelValidationResult:
    """新增或更新模型配置后的校验结果。"""

    success: bool
    model: Optional[ModelConfig] = None
    errors: List[str] = field(default_factory=list)


class ModelConfigurationService:
    """模型配置服务，实现系统内置与用户自定义模型的统一管理。"""

    _MODELS_FILENAME = "custom_models.json"

    def __init__(
        self,
        *,
        project_root: Path,
        secrets_service: Optional["SecretsService"] = None,
        default_user_id: str = "test_user",
    ) -> None:
        self._project_root = Path(project_root)
        self._secrets_service = secrets_service
        self._default_user_id = default_user_id
        self._user_models_root = self._project_root / "data" / "users"
        self._lock = threading.RLock()

        self._builtin_models: Dict[str, ModelConfig] = self._load_builtin_models()

    # ------------------------------------------------------------------
    # 公开 API
    # ------------------------------------------------------------------
    def get_available_models(self, user_id: Optional[str] = None) -> Dict[str, Dict[str, Any]]:
        """返回指定用户可用的模型列表（已脱敏）。"""
        target_user = user_id or self._default_user_id
        items: Dict[str, Dict[str, Any]] = {
            model_id: config.as_public_dict()
            for model_id, config in self._builtin_models.items()
        }

        for model in self._iter_user_models(target_user):
            items[model.model_id] = model.as_public_dict()

        return items

    def get_default_model_id(self) -> Optional[str]:
        """返回系统推荐的默认模型 ID。"""
        if self._builtin_models:
            return next(iter(self._builtin_models))
        return None

    def resolve_model_config(
        self,
        model_id: str,
        *,
        user_id: Optional[str] = None,
    ) -> Optional[ModelConfig]:
        """解析完整模型配置，若不存在则返回 None。"""
        target_user = user_id or self._default_user_id
        config = self._builtin_models.get(model_id)
        if config:
            return config
        return self._get_user_model(target_user, model_id)

    def get_model_config(
        self,
        model_id: str,
        *,
        user_id: Optional[str] = None,
        include_secrets: bool = False,
    ) -> Optional[Dict[str, Any]]:
        """根据 model_id 获取配置，可选择是否包含敏感信息。"""
        target_user = user_id or self._default_user_id

        config = self._builtin_models.get(model_id)
        if config is None:
            config = self._get_user_model(target_user, model_id)

        if config is None:
            return None

        return config.as_secret_dict() if include_secrets else config.as_public_dict()

    def add_user_model(
        self,
        model_payload: Dict[str, Any],
        *,
        user_id: Optional[str] = None,
    ) -> ModelValidationResult:
        """新增用户模型配置。"""
        target_user = user_id or self._default_user_id
        try:
            config = self._parse_model_payload(model_payload)
        except ValueError as exc:
            return ModelValidationResult(success=False, errors=[str(exc)])

        with self._lock:
            existing = {model.model_id: model for model in self._iter_user_models(target_user)}
            if config.model_id in existing:
                return ModelValidationResult(
                    success=False,
                    errors=[f"模型 ID '{config.model_id}' 已存在"],
                )
            existing[config.model_id] = config
            self._persist_user_models(target_user, existing.values())

        return ModelValidationResult(success=True, model=config)

    def update_user_model(
        self,
        model_id: str,
        model_payload: Dict[str, Any],
        *,
        user_id: Optional[str] = None,
    ) -> ModelValidationResult:
        """更新用户已有的模型配置。"""
        target_user = user_id or self._default_user_id
        with self._lock:
            existing = {model.model_id: model for model in self._iter_user_models(target_user)}
            if model_id not in existing:
                return ModelValidationResult(
                    success=False,
                    errors=[f"模型 ID '{model_id}' 不存在"],
                )
            try:
                config = self._parse_model_payload(model_payload, model_id=model_id)
            except ValueError as exc:
                return ModelValidationResult(success=False, errors=[str(exc)])

            existing[model_id] = config
            self._persist_user_models(target_user, existing.values())

        return ModelValidationResult(success=True, model=config)

    def delete_user_model(
        self,
        model_id: str,
        *,
        user_id: Optional[str] = None,
    ) -> bool:
        """删除指定的用户模型配置。"""
        target_user = user_id or self._default_user_id
        with self._lock:
            existing = {model.model_id: model for model in self._iter_user_models(target_user)}
            if model_id not in existing:
                return False
            existing.pop(model_id)
            self._persist_user_models(target_user, existing.values())
        return True

    # ------------------------------------------------------------------
    # 内部工具方法
    # ------------------------------------------------------------------
    def _load_builtin_models(self) -> Dict[str, ModelConfig]:
        """从 SecretsService 读取系统默认模型配置。"""
        models: Dict[str, ModelConfig] = {}
        if not self._secrets_service:
            return models

        raw = self._secrets_service.get_llm_config()
        if not raw:
            return models

        model_id = "system_llm"
        config = ModelConfig(
            model_id=model_id,
            name=os.getenv('OPENAI_MODEL'),
            model_type="llm",
            base_url=os.getenv('OPENAI_BASE_URL'),
            model=os.getenv('OPENAI_MODEL'),
            api_key=os.getenv('OPENAI_API_KEY'),
            concurrency=self._safe_int(raw.get("LLM_CONCURRENCY")),
            timeout=self._safe_float(raw.get("LLM_TIMEOUT")),
            metadata={"source": "builtin"},
        )
        models[model_id] = config
        return models

    def _iter_user_models(self, user_id: str) -> Iterable[ModelConfig]:
        """迭代指定用户的模型配置。"""
        payloads = self._load_user_models(user_id)
        for payload in payloads:
            try:
                yield self._parse_model_payload(payload)
            except ValueError as exc:
                model_id = payload.get("model_id", "unknown")
                logger.warning(
                    "跳过无效的用户模型配置 (user_id=%s, model_id=%s): %s",
                    user_id,
                    model_id,
                    str(exc),
                )
                continue

    def _get_user_model(self, user_id: str, model_id: str) -> Optional[ModelConfig]:
        for model in self._iter_user_models(user_id):
            if model.model_id == model_id:
                return model
        return None

    def _load_user_models(self, user_id: str) -> List[Dict[str, Any]]:
        path = self._user_models_root / user_id / self._MODELS_FILENAME
        if not path.exists():
            return []
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(data, list):
                return [payload for payload in data if isinstance(payload, dict)]
        except json.JSONDecodeError as exc:  # pragma: no cover - 读写异常时返回空
            raise ModelConfigurationError(f"无法解析用户模型文件: {path}") from exc
        return []

    def _persist_user_models(self, user_id: str, models: Iterable[ModelConfig]) -> None:
        """将用户模型配置持久化到文件系统。"""
        user_dir = self._user_models_root / user_id
        user_dir.mkdir(parents=True, exist_ok=True)

        path = user_dir / self._MODELS_FILENAME
        payload = [model.as_secret_dict() for model in models]
        path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    @staticmethod
    def _parse_model_payload(payload: Dict[str, Any], *, model_id: Optional[str] = None) -> ModelConfig:
        """校验模型配置并转换为 ModelConfig。

        支持两种格式：
        1. 新格式（嵌套）：包含 config 字段
        2. 旧格式（扁平）：直接在顶层包含 base_url、model 等字段（兼容性支持）
        """
        # 检查必要的顶层字段
        required_top = ["model_id", "name", "type"]
        for key in required_top:
            if key not in payload:
                raise ValueError(f"模型配置缺少必要字段: {key}")

        # 判断是新格式还是旧格式
        if "config" in payload:
            # 新格式：嵌套结构
            config = payload.get("config") or {}
            if not isinstance(config, dict):
                raise ValueError("config 字段必须为对象")
        else:
            # 旧格式：扁平结构，兼容性处理
            logger.info("检测到旧格式的模型配置 (model_id=%s)，将自动转换", payload.get("model_id"))
            config = {
                "base_url": payload.get("base_url"),
                "model": payload.get("model"),
                "api_key": payload.get("api_key"),
                "concurrency": payload.get("concurrency"),
                "timeout": payload.get("timeout"),
                "metadata": payload.get("metadata", {}),
            }

        runtime_model_id = model_id or str(payload.get("model_id") or "").strip()
        if not runtime_model_id:
            raise ValueError("model_id 不能为空")

        model_type = str(payload.get("type") or "").strip()
        if model_type != "llm":
            raise ValueError("当前仅支持 type='llm'")

        base_url = str(config.get("base_url") or "").strip()
        model_name = str(config.get("model") or "").strip()
        if not base_url or not model_name:
            raise ValueError("config.base_url 与 config.model 不能为空")

        concurrency = ModelConfigurationService._safe_int(config.get("concurrency"))
        timeout = ModelConfigurationService._safe_float(config.get("timeout"))
        api_key = config.get("api_key")
        metadata = dict(config.get("metadata") or {})

        # 提取Azure特定字段
        provider_type = config.get("provider_type")
        api_version = config.get("api_version")
        deployment_name = config.get("deployment_name")

        return ModelConfig(
            model_id=runtime_model_id,
            name=str(payload.get("name") or runtime_model_id),
            model_type=model_type,
            base_url=base_url,
            model=model_name,
            api_key=str(api_key) if api_key is not None else None,
            concurrency=concurrency,
            timeout=timeout,
            metadata=metadata,
            provider_type=str(provider_type) if provider_type else None,
            api_version=str(api_version) if api_version else None,
            deployment_name=str(deployment_name) if deployment_name else None,
        )

    @staticmethod
    def _safe_int(value: Any) -> Optional[int]:
        if value is None:
            return None
        try:
            parsed = int(value)
        except (TypeError, ValueError):
            return None
        return parsed if parsed >= 0 else None

    @staticmethod
    def _safe_float(value: Any) -> Optional[float]:
        if value is None:
            return None
        try:
            parsed = float(value)
        except (TypeError, ValueError):
            return None
        return parsed if parsed >= 0 else None


__all__ = [
    "ModelConfig",
    "ModelConfigurationError",
    "ModelConfigurationService",
    "ModelValidationResult",
]
