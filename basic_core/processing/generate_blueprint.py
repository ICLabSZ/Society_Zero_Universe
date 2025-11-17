from typing import Optional, Dict, Any
from basic_core.mcp_manager import MCPManager
from src.basic.prompts import PROMPT_BLUEPRINT_GENERATION
from src.basic.prompts.create_world import PROMPT_RULE_GENERATION
from src.basic.structure.base import BaseStructure
from src.basic.utils.llms import LLMClient
from src.basic.utils.view_model_transform import transform_schema_for_ui, transform_schema_to_prompt


async def generate_blueprint(idea: str, structure: BaseStructure, previous_blueprint: Optional[Dict[str, Any]], model: str, mcp_manager: MCPManager, llm: LLMClient):
    """
    生成蓝图
    """
    print("generate_blueprint", idea, structure)
    # return


    structure_config = structure.Config.model_json_schema()

    # print(structure_config)
    # print("--------------------------------")
    ui_model_schema = transform_schema_to_prompt(structure_config)

    # print(ui_model_schema)
    # print("--------------------------------")


    # TODO: 生成蓝图所需要的上下文，还需要重新写


    prompt = PROMPT_BLUEPRINT_GENERATION.format(
        idea=idea,
        available_mcps=mcp_manager.available_mcps,
        structure_prompt=structure.blueprint_prompt,
        structure_requirements=structure.requirements,
        structure_config_schema=ui_model_schema
    )

    # print(prompt)
    # return

    if previous_blueprint:
        print("使用了之前的蓝图")
        prompt += f"\n\n你可以参考先前的蓝图，但是必须更符合用户当下的实验构想。\n<Previous_Blueprint>\n{previous_blueprint}\n</Previous_Blueprint>"

    return await llm.stream_json(prompt)

async def generate_code_rules(idea: str, model: str, mcp_manager: MCPManager, llm: LLMClient):
    """
    生成代码规则
    """
    prompt = PROMPT_RULE_GENERATION.format(idea=idea)
    # print("generate_code_rules", prompt)
    # print("--------------------------------")
    # print(llm.base_url, llm.model, llm.extra_body)
    # return
    # result = await llm.ask(prompt, system=None, timeout=None)

    # print("result", result)
    # yield result
    # return

    async for chunk in await llm.ask_stream(prompt):
        # print("generate_code_rules", chunk)
        choices = chunk.choices
        if len(choices) > 0 and choices[0].delta.content:
            yield choices[0].delta.content

# output:
# json
# {{
#     "world_logic": "str",
#     "time_rules": "str",
#     "world_params": [
#         {{
#             "name": "str",
#             "value": "str",
#             "description": "str"
#         }}
#     ],
#     "world_mcps": ["str"],
#     "actor_categories": [
#         {{
#             "type": "str",
#             "logic": "str",
#             "count": "int",
#             "params": [
#                 {{
#                     "name": "str",
#                     "value": "str",
#                     "description": "str"
#                 }}
#             ],
#             "attrs": [
#                 {{
#                     "name": "str",
#                     "value": "str",
#                     "description": "str"
#                 }}
#             ],
#             "mcps": ["str"]
#         }}
#     ],
#     "structure_config": ...        # 请根据 <Structure_Config_Schema> 中的结构生成
# }}