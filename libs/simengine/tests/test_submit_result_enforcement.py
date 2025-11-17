#!/usr/bin/env python3
"""
验证 submit_result 强制机制与后校验/严格性生效：
- 首轮即注入 submit_result 工具
- LLM 返回包含 submit_result 的 tool_call，arguments.result 为结构化输出
- 结果应被正确提取为 structured_output，并标记 finish_instruction_called=True
"""

import asyncio


def test_submit_result_basic_flow():
    from simengine.core_data import World
    from simengine.agent.core import LLMAgent

    world = World(step=0)
    world.add_agent_data("alice", "tester", "llm")
    agent = LLMAgent("alice", world)

    async def mock_llm_call(payload: dict) -> dict:
        # 当工具被注入时，返回一次 submit_result 的 tool_call
        tools = payload.get("tools") or []
        has_submit = any(
            (t.get("function", {}) or {}).get("name") == "submit_result" for t in tools
        )
        if has_submit:
            return {
                "role": "assistant",
                "content": "-> STAGE_BEGIN: Actions\n提交结果",
                "tool_calls": [
                    {
                        "id": "call_1",
                        "type": "function",
                        "function": {
                            "name": "submit_result",
                            "arguments": '{"result": {"x": "ok"}}',
                        },
                    }
                ],
            }
        # 回退普通文本
        return {"role": "assistant", "content": "准备提交"}

    # 初始化认知系统（无需记忆）
    agent.initialize_cognitive_system(
        persona="你是一个认真的测试代理。",
        memory=None,
        llm_call=mock_llm_call,
    )

    async def run():
        # 简单的输出schema（不含required，代码应自动补齐并严格 additionalProperties=false）
        output_schema = {
            "type": "object",
            "properties": {
                "x": {"type": "string"}
            }
        }
        result = await agent.instruct(
            instruction="请生成一个包含字段x的JSON并通过submit_result提交",
            output_schema=output_schema,
        )
        return result

    res = asyncio.run(run())
    assert res.get("status") == "success"
    assert res.get("finish_instruction_called") is True
    so = res.get("structured_output")
    assert isinstance(so, dict) and so.get("x") == "ok"