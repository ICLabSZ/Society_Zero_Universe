"""Interactive 插件相关端点：负责处理前端上下文注入等操作。"""

from __future__ import annotations

from typing import Any, List, Optional, Sequence, Union

from fastapi import APIRouter, Depends, status, Response
from pydantic import BaseModel, Field, ConfigDict
from typing_extensions import Literal

from api.core.dependencies import CommonDependencies
from core.plugins.interactive_plugin import (
    LogicFunctionContext,
    LogicModuleContext,
    LogicParameterContext,
    InteractivePlugin,
)

router = APIRouter(tags=["interactive"])


class LogicParameterPayload(BaseModel):
    name: str
    type: str = "Any"
    optional: bool = False
    default: Optional[Any] = None
    description: Optional[str] = None


class LogicFunctionPayload(BaseModel):
    func_name: str = Field(..., alias="funcName")
    logic_kind: Literal["rule", "behavior"] = Field(..., alias="logicKind")
    name: str
    description: Optional[str] = None
    docstring: Optional[str] = None
    tags: List[str] = Field(default_factory=list)
    parameters: List[LogicParameterPayload] = Field(default_factory=list)
    target_env_type: Optional[Union[str, List[str]]] = Field(
        default=None, alias="targetEnvType"
    )
    target_agent_type: Optional[Union[str, List[str]]] = Field(
        default=None, alias="targetAgentType"
    )
    is_async: bool = Field(default=False, alias="isAsync")

    model_config = ConfigDict(populate_by_name=True)


class LogicMetadataPayload(BaseModel):
    display_name: str = Field(..., alias="displayName")
    description: Optional[str] = None
    tags: List[str] = Field(default_factory=list)
    author: Optional[str] = None
    version: Optional[str] = None

    model_config = ConfigDict(populate_by_name=True)


class InjectLogicContextRequest(BaseModel):
    module_name: str = Field(..., alias="moduleName")
    metadata: LogicMetadataPayload
    functions: List[LogicFunctionPayload] = Field(default_factory=list)
    code: str

    model_config = ConfigDict(populate_by_name=True)

    def to_context(self) -> LogicModuleContext:
        metadata = self.metadata
        functions = [
            LogicFunctionContext(
                func_name=item.func_name,
                logic_kind=item.logic_kind,
                name=item.name,
                description=item.description,
                docstring=item.docstring,
                tags=_normalize_sequence(item.tags),
                parameters=[
                    LogicParameterContext(
                        name=param.name,
                        type=param.type or "Any",
                        optional=bool(param.optional),
                        default=param.default,
                        description=param.description,
                    )
                    for param in item.parameters
                ],
                target_env_type=_normalize_targets(item.target_env_type),
                target_agent_type=_normalize_targets(item.target_agent_type),
                is_async=bool(item.is_async),
            )
            for item in self.functions
        ]
        return LogicModuleContext(
            module_name=self.module_name,
            display_name=metadata.display_name or self.module_name,
            description=metadata.description or "",
            tags=_normalize_sequence(metadata.tags),
            author=metadata.author,
            version=metadata.version,
            functions=functions,
            code=self.code,
        )


def _normalize_sequence(items: Optional[Sequence[str]]) -> List[str]:
    if not items:
        return []
    result: List[str] = []
    seen = set()
    for value in items:
        if not value:
            continue
        text = str(value).strip()
        if text and text not in seen:
            seen.add(text)
            result.append(text)
    return result


def _normalize_targets(
    value: Optional[Union[str, Sequence[str]]]
) -> Optional[List[str]]:
    if value is None:
        return None
    if isinstance(value, str):
        return _normalize_sequence([value]) or None
    normalized = _normalize_sequence(value)
    return normalized or None


@router.post(
    "/magic-context/logic",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    summary="注入 Logic 模块上下文到交互提醒队列",
)
async def inject_logic_context(
    body: InjectLogicContextRequest,
    deps: CommonDependencies = Depends(),
) -> Response:
    context = body.to_context()
    reminder = InteractivePlugin.build_logic_context_reminder(context)
    await deps.agent_manager.enqueue_interactive_reminder(deps.project_id, reminder)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
