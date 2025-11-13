"""
聊天功能API路由
"""

import json
import logging
from typing import Any, Dict, List, Optional, Sequence
from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from api.models.requests import (
    ChatRequest,
    ConversationChatRequest,
    AutoTitleRequest,
    GetMessagesRequest,
    DeleteConversationRequest,
)
from api.core.dependencies import (
    CommonDependencies,
    ConversationDependencies,
    get_llm_client,
)
from api.core.exceptions import ChatError

logger = logging.getLogger(__name__)
router = APIRouter(tags=["chat"])


# 仅用于自动命名的历史提取上限（用户+助手消息各计入）
_MAX_HISTORY_MESSAGES = 6


def _stringify_value(value: Any, *, limit: int = 160) -> str:
    """将任意值转换为简短字符串，避免提示词爆炸。"""
    if isinstance(value, str):
        text = value.strip()
    else:
        try:
            text = json.dumps(value, ensure_ascii=False)
        except TypeError:
            text = str(value)
        text = text.strip()

    if len(text) <= limit:
        return text
    return text[:limit].rstrip() + "..."


def _extract_user_message(turn_record: Dict[str, Any]) -> str | None:
    """从单个 turn 记录中提取用户输入文本。"""
    user_input = turn_record.get("user_input", {})
    if not isinstance(user_input, dict):
        return None
    content = user_input.get("content")
    if isinstance(content, str):
        stripped = content.strip()
        return stripped or None
    return None


def _extract_assistant_summary(turn_record: Dict[str, Any]) -> str | None:
    """基于聚合后的 responses 构造助手侧摘要。"""
    turn_payload = turn_record.get("turn")
    if not isinstance(turn_payload, dict):
        return None

    responses = turn_payload.get("responses", [])
    if not isinstance(responses, list):
        return None

    assistant_texts: List[str] = []
    tool_results: List[str] = []
    tool_calls: List[str] = []
    feature_notes: List[str] = []

    for response in responses:
        if not isinstance(response, dict):
            continue
        kind = str(response.get("kind", "")).lower()
        if kind == "assistant":
            content = response.get("content")
            if isinstance(content, str) and content.strip():
                assistant_texts.append(content.strip())
        elif kind == "tool_result":
            name = str(response.get("name") or "").strip()
            result_summary = _stringify_value(response.get("content"))
            if name:
                tool_results.append(f"{name}: {result_summary}")
            else:
                tool_results.append(result_summary)
        elif kind == "tool_call":
            name = str(response.get("name") or "").strip()
            if name:
                tool_calls.append(name)
        elif kind == "feature":
            feature_notes.append(_stringify_value(response.get("content")))

    if assistant_texts:
        return "\n".join(assistant_texts)
    if tool_results:
        return "工具结果: " + "; ".join(tool_results)
    if tool_calls:
        return f"调用工具: {', '.join(tool_calls)}"
    if feature_notes:
        return "; ".join(note for note in feature_notes if note)
    return None


def _build_history_from_turns(
    turn_records: Sequence[Dict[str, Any]], *, max_messages: int = _MAX_HISTORY_MESSAGES
) -> List[Dict[str, str]]:
    """根据 turn 记录构造用于标题生成的简化对话历史。"""
    history: List[Dict[str, str]] = []

    for record in turn_records:
        if not isinstance(record, dict):
            continue

        user_content = _extract_user_message(record)
        if user_content:
            history.append({"role": "user", "content": user_content})

        assistant_summary = _extract_assistant_summary(record)
        if assistant_summary:
            history.append({"role": "assistant", "content": assistant_summary})

        if len(history) >= max_messages:
            history = history[:max_messages]
            break

    return [item for item in history if item.get("content")]


async def chat_sse_stream(
    project_id: str,
    message: str,
    agent_manager,
    conversation_id: str | None = None,
    attachments: Optional[List[Dict[str, Any]]] = None,
):
    """聊天SSE流生成器"""
    try:
        # 流式处理用户消息
        if conversation_id:
            # 使用指定对话进行聊天
            async for chunk in agent_manager.chat_with_conversation(
                project_id,
                conversation_id,
                message,
                attachments=attachments,
            ):
                print("[SSE_DEBUG] send chunk", json.dumps(chunk, ensure_ascii=False), flush=True)
                yield f"data: {json.dumps(chunk, ensure_ascii=False)}\n\n"
        else:
            # 使用项目级聊天（会自动创建新对话）
            async for chunk in agent_manager.stream_chat(
                project_id, message, attachments=attachments
            ):
                yield f"data: {json.dumps(chunk, ensure_ascii=False)}\n\n"

    except Exception as e:
        print(f"[CHAT_DEBUG] Exception caught in chat_sse_stream. Type: {type(e)}, Repr: {repr(e)}")
        logger.error(f"聊天流式处理出错: {e}")
        raise ChatError(f"流式处理失败: {str(e)}", project_id)

    # 结束标记
    yield f"data: {json.dumps({'type': 'end'})}\n\n"


async def chat_sse_stream_with_conversation(
    project_id: str,
    conversation_id: str,
    message: str,
    agent_manager,
    attachments: Optional[List[Dict[str, Any]]] = None,
):
    """与指定对话进行聊天的SSE流生成器"""
    async for chunk in chat_sse_stream(
        project_id,
        message,
        agent_manager,
        conversation_id,
        attachments,
    ):
        yield chunk


@router.post("")
async def chat_with_agent(request: ChatRequest, deps: CommonDependencies = Depends()):
    """
    与指定项目的Agent进行对话
    支持项目级和对话级聊天（通过conversation_id区分）
    返回SSE流式响应
    """
    return StreamingResponse(
        chat_sse_stream(
            deps.project_id,
            request.message,
            deps.agent_manager,
            request.conversation_id,
            request.attachments,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/{conversation_id}/chat")
async def chat_with_conversation(
    request: ConversationChatRequest, deps: ConversationDependencies = Depends()
):
    """与指定对话进行聊天"""
    # 使用AgentManager的chat_with_conversation方法处理对话
    return StreamingResponse(
        chat_sse_stream_with_conversation(
            deps.project_id,
            deps.conversation_id,
            request.message,
            deps.agent_manager,
            request.attachments,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post("/clear")
async def clear_conversation(request: dict, deps: CommonDependencies = Depends()):
    """清空指定对话的记录"""
    conversation_id = request.get("conversation_id")
    success = await deps.agent_manager.clear_conversation(
        deps.project_id, conversation_id
    )
    return {
        "success": success,
        "message": "对话已清空" if success else "清空失败",
    }


TITLE_GENERATION_SCHEMA: Dict[str, Any] = {
    "type": "json_object",
    "schema": {
        "type": "object",
        "properties": {
            "title": {
                "type": "string",
                "description": "生成的对话标题，需准确概括主题，语句通顺自然，避免简单词语堆叠",
            }
        },
        "required": ["title"],
        "additionalProperties": False,
    },
}


async def auto_title_conversation_structured(
    project_id: str,
    conversation_id: str,
    conversation_manager,
    llm_client,
    agent_manager,
) -> Dict[str, Any]:
    """对话自动命名（结构化，非流式）。"""
    try:
        conversations = await conversation_manager.get_project_conversations(project_id)
        current_conversation = next(
            (conv for conv in conversations if conv["conversation_id"] == conversation_id),
            None,
        )

        if current_conversation is None:
            logger.warning("对话不存在，无法自动命名: %s", conversation_id)
            return {"type": "error", "error": "对话不存在"}

        if not current_conversation.get("is_default_title", True):
            logger.info("对话 %s 已有自定义标题，跳过自动命名", conversation_id)
            return {"type": "error", "error": "对话已有自定义标题，不进行自动命名"}

        messages_payload = await agent_manager.get_conversation_messages(
            project_id, conversation_id
        )
        turn_records = []
        if isinstance(messages_payload, dict):
            turn_records = messages_payload.get("turns", []) or []
        elif isinstance(messages_payload, list):
            turn_records = messages_payload

        first_user_message = None
        for record in turn_records:
            if not isinstance(record, dict):
                continue
            user_content = _extract_user_message(record)
            if user_content:
                first_user_message = user_content
                break

        if not first_user_message:
            logger.warning("对话 %s 未找到首条用户消息，无法生成标题", conversation_id)
            return {"type": "error", "error": "未找到用户消息"}

        prompt = f"""你是一名标题生成助手，需要基于用户的第一条消息生成对话标题。

用户的第一条消息：
{first_user_message}

请直接输出 JSON 中的 title 字段内容，遵守以下要求：
1. 识别上述消息所使用的主要语言，并使用同一种语言生成标题；如果消息混合多种语言，请优先使用非英文语言；
2. 标题需要是完整的短句或短语，避免简单词语堆叠；
3. 标题要能准确反映该消息的主要意图或主题，保持语义自然；
4. 若为中文标题，长度控制在 8-15 个字；若为英文标题，控制在 5-10 个词；
5. 直接返回结果，不要输出额外解释。
"""

        try:
            llm_result = await llm_client.structured_chat(
                [{"role": "user", "content": prompt}],
                response_format=TITLE_GENERATION_SCHEMA,
            )
        except Exception as exc:
            logger.error("结构化标题生成失败: %s", exc, exc_info=True)
            return {"type": "error", "error": f"标题生成失败: {exc}"}

        if not isinstance(llm_result, dict):
            logger.error("LLM 返回结果格式异常: %r", llm_result)
            return {"type": "error", "error": "标题生成失败: 非预期结果"}

        raw_title = llm_result.get("title")
        if not isinstance(raw_title, str):
            logger.error("LLM 返回的标题类型异常: %r", raw_title)
            return {"type": "error", "error": "标题生成失败: 内容缺失"}

        title = raw_title.strip()
        if not title:
            logger.error("LLM 返回的标题为空")
            return {"type": "error", "error": "生成的标题为空"}

        success = await conversation_manager.update_conversation_title(
            project_id, conversation_id, title
        )
        if success:
            logger.info("对话 %s 自动标题更新成功: %s", conversation_id, title)
            return {"type": "title_complete", "title": title, "success": True}

        logger.error("对话 %s 自动标题保存失败", conversation_id)
        return {
            "type": "title_complete",
            "title": title,
            "success": False,
            "error": "保存标题失败",
        }

    except Exception as exc:  # pragma: no cover - 兜底保护
        logger.error("自动命名处理失败: %s", exc, exc_info=True)
        return {"type": "error", "error": str(exc)}


@router.post("/auto-title")
async def auto_title_conversation(
    request: AutoTitleRequest,
    deps: CommonDependencies = Depends(),
    llm_client=Depends(get_llm_client),
):
    """基于对话内容自动生成标题（结构化，非流式）"""
    return await auto_title_conversation_structured(
        deps.project_id,
        request.conversation_id,
        deps.conversation_manager,
        llm_client,
        deps.agent_manager,
    )


@router.post("/messages")
async def get_conversation_messages(
    request: GetMessagesRequest, deps: CommonDependencies = Depends()
):
    """获取指定对话的历史消息和 Plugin 状态"""
    result = await deps.agent_manager.get_conversation_messages(
        deps.project_id, request.conversation_id
    )
    return {
        "turns": result.get("turns", []),
        "plugin_session_states": result.get("plugin_session_states", {}),
        "conversation_id": request.conversation_id,
    }


@router.post("/delete")
async def delete_conversation(
    request: DeleteConversationRequest, deps: CommonDependencies = Depends()
):
    """删除指定对话"""
    success = await deps.agent_manager.delete_conversation(
        deps.project_id, request.conversation_id
    )
    return {"success": success, "conversation_id": request.conversation_id}
