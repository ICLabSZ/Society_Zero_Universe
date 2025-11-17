"""
模型配置管理 API。

提供简单的 CRUD 能力，根据当前登录用户进行配置归属。
"""

from __future__ import annotations

import re
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, field_validator, model_validator

from core.services.model_configuration_service import (
    ModelConfig,
    ModelConfigurationService,
    ModelValidationResult,
)

router = APIRouter(prefix="/models", tags=["models"])


def get_current_user_id(request: Request) -> str:
    """从请求状态中获取当前用户ID，如果不存在则抛出401异常。"""
    user_id = getattr(request.state, "user_id", None)
    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="用户未认证或会话已过期",
        )
    return user_id


class ModelUpsertPayload(BaseModel):
    """前端用于创建/更新模型配置的载荷。"""

    model_id: Optional[str] = Field(
        default=None,
        description="模型 ID；不提供时自动根据名称生成 slug",
    )
    name: str = Field(..., min_length=1, description="模型显示名称")
    base_url: str = Field(..., min_length=1, description="LLM 服务 Base URL")
    model: str = Field(..., min_length=1, description="模型标识")
    api_key: Optional[str] = Field(
        default=None,
        description="访问密钥；更新时不传表示沿用旧值，传空字符串表示清除",
    )
    concurrency: Optional[int] = Field(
        default=None,
        ge=1,
        description="并发上限（可选，缺省使用服务默认值）",
    )
    timeout: Optional[float] = Field(
        default=None,
        gt=0,
        description="请求超时时间，单位秒（可选）",
    )
    provider_type: Optional[str] = Field(
        default=None,
        description="服务提供商类型：openai, azure, other",
    )
    api_version: Optional[str] = Field(
        default=None,
        description="Azure OpenAI API版本，仅azure类型需要",
    )
    deployment_name: Optional[str] = Field(
        default=None,
        description="Azure OpenAI部署名称，仅azure类型需要",
    )
    metadata: Optional[Dict[str, Any]] = Field(
        default=None,
        description="额外的元数据配置",
    )

    @field_validator("base_url", "model", "name", mode="before")
    def strip_strings(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip()
        return value

    @field_validator("api_version", "deployment_name", mode="before")
    def strip_azure_fields(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip()
        return value

    @model_validator(mode="after")
    def validate_azure_fields(self) -> "ModelUpsertPayload":
        provider_type = self.provider_type
        api_version = self.api_version
        deployment_name = self.deployment_name

        # Azure特定验证
        if provider_type == "azure":
            if not api_version:
                raise ValueError("Azure OpenAI需要提供API版本")
            if not deployment_name:
                raise ValueError("Azure OpenAI需要提供部署名称")
        elif provider_type in ("openai", "other"):
            # 非Azure类型时，Azure字段应为空
            if api_version or deployment_name:
                raise ValueError("API版本和部署名称仅用于Azure OpenAI")

        return self


class ModelSummary(BaseModel):
    model_id: str
    name: str
    type: str
    base_url: str
    model: str
    concurrency: Optional[int]
    timeout: Optional[float]
    metadata: Dict[str, Any]
    has_api_key: bool
    api_key: Optional[str] = None


class ModelDetail(ModelSummary):
    pass


def _get_model_service(request: Request) -> ModelConfigurationService:
    service = getattr(request.app.state, "model_config_service", None)
    if service is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="ModelConfigurationService 未初始化",
        )
    return service


def _slugify(value: str) -> str:
    normalized = re.sub(r"[^a-zA-Z0-9-_]+", "-", value.strip().lower()).strip("-")
    return normalized or "model"


def _model_to_summary(model: ModelConfig) -> ModelSummary:
    metadata = dict(model.metadata)
    if model.provider_type:
        metadata["providerType"] = model.provider_type
    if model.api_version:
        metadata["apiVersion"] = model.api_version
    if model.deployment_name:
        metadata["deploymentName"] = model.deployment_name

    return ModelSummary(
        model_id=model.model_id,
        name=model.name,
        type=model.model_type,
        base_url=model.base_url,
        model=model.model,
        concurrency=model.concurrency,
        timeout=model.timeout,
        metadata=metadata,
        has_api_key=bool(model.api_key),
        api_key=model.api_key,
    )


@router.get("", response_model=list[ModelSummary])
async def list_models(
    user_id: str = Depends(get_current_user_id),
    service: ModelConfigurationService = Depends(_get_model_service),
) -> list[ModelSummary]:
    """返回可用模型列表。"""
    items = service.get_available_models(user_id)
    summaries: list[ModelSummary] = []
    for model_id, payload in items.items():
        config = service.resolve_model_config(model_id, user_id=user_id)
        if config is None:
            continue
        summaries.append(_model_to_summary(config))
    return summaries


@router.get("/{model_id}", response_model=ModelDetail)
async def get_model(
    model_id: str,
    user_id: str = Depends(get_current_user_id),
    service: ModelConfigurationService = Depends(_get_model_service),
) -> ModelDetail:
    """获取指定模型的详细信息（不返回真实密钥）。"""
    config = service.resolve_model_config(model_id, user_id=user_id)
    if config is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="模型不存在")
    return _model_to_summary(config)


@router.post("", response_model=ModelDetail, status_code=status.HTTP_201_CREATED)
async def create_model(
    payload: ModelUpsertPayload,
    user_id: str = Depends(get_current_user_id),
    service: ModelConfigurationService = Depends(_get_model_service),
) -> ModelDetail:
    """创建新的用户模型配置。"""
    model_id = payload.model_id.strip() if payload.model_id else None
    if not model_id:
        model_id = _slugify(payload.name or payload.model)

    if model_id in service.get_available_models(user_id):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="模型 ID 已存在")

    request_payload = _build_service_payload(model_id, payload)
    result = service.add_user_model(request_payload, user_id=user_id)
    _ensure_success(result)
    return _model_to_summary(result.model)  # type: ignore[arg-type]


@router.put("/{model_id}", response_model=ModelDetail)
async def update_model(
    model_id: str,
    payload: ModelUpsertPayload,
    user_id: str = Depends(get_current_user_id),
    service: ModelConfigurationService = Depends(_get_model_service),
) -> ModelDetail:
    """更新既有的模型配置。"""
    existing = service.resolve_model_config(model_id, user_id=user_id)
    if existing is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="模型不存在")

    merged_payload = _build_service_payload(
        model_id,
        payload,
        fallback_config=existing,
    )
    result = service.update_user_model(
        model_id=model_id,
        model_payload=merged_payload,
        user_id=user_id,
    )
    _ensure_success(result)
    updated = service.resolve_model_config(model_id, user_id=user_id)
    if updated is None:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="模型更新失败")
    return _model_to_summary(updated)


@router.delete(
    "/{model_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
)
async def delete_model(
    model_id: str,
    user_id: str = Depends(get_current_user_id),
    service: ModelConfigurationService = Depends(_get_model_service),
) -> Response:
    """删除指定模型配置。"""
    if model_id == "system_llm":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="系统默认模型不可删除")
    success = service.delete_user_model(model_id, user_id=user_id)
    if not success:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="模型不存在")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _ensure_success(result: ModelValidationResult) -> None:
    if result.success:
        return
    detail = "；".join(result.errors) if result.errors else "模型配置校验失败"
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)


def _build_service_payload(
    model_id: str,
    payload: ModelUpsertPayload,
    *,
    fallback_config: Optional[ModelConfig] = None,
) -> Dict[str, Any]:
    base_config: Dict[str, Any] = {
        "model_id": model_id,
        "name": payload.name or model_id,
        "type": "llm",
        "config": {
            "base_url": payload.base_url,
            "model": payload.model,
            "metadata": payload.metadata or {},
        },
    }

    if payload.concurrency is not None:
        base_config["config"]["concurrency"] = payload.concurrency
    elif fallback_config and fallback_config.concurrency is not None:
        base_config["config"]["concurrency"] = fallback_config.concurrency

    if payload.timeout is not None:
        base_config["config"]["timeout"] = payload.timeout
    elif fallback_config and fallback_config.timeout is not None:
        base_config["config"]["timeout"] = fallback_config.timeout

    if payload.api_key is not None:
        stripped = payload.api_key.strip()
        base_config["config"]["api_key"] = stripped or ""
    elif fallback_config:
        base_config["config"]["api_key"] = fallback_config.api_key

    # Azure特定字段
    if payload.provider_type:
        base_config["config"]["provider_type"] = payload.provider_type
    elif fallback_config and fallback_config.provider_type:
        base_config["config"]["provider_type"] = fallback_config.provider_type

    if payload.api_version:
        base_config["config"]["api_version"] = payload.api_version
    elif fallback_config and fallback_config.api_version:
        base_config["config"]["api_version"] = fallback_config.api_version

    if payload.deployment_name:
        base_config["config"]["deployment_name"] = payload.deployment_name
    elif fallback_config and fallback_config.deployment_name:
        base_config["config"]["deployment_name"] = fallback_config.deployment_name

    return base_config


__all__ = ["router"]
