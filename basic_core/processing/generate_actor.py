import asyncio
import uuid
import json
from typing import Dict, Any, List, Callable, Optional
from basic_core.actor import Actor0
from src.basic.utils.llms import LLMClient

# 假设这些类和客户端在您的项目其他地方已有定义
# from core.actor import Actor0  # 您的 Actor 类
# from utils.llms import LLMClient # 您的 LLM 客户端

# --- 用于独立执行的占位符类 ---
# 您可以用您项目中的实际类来替换它们。
# class MockLLMClient:
#     """用于演示的模拟LLM客户端。"""
#     def __init__(self, batch_size=5):
#         self.batch_size = batch_size
#         print(f"模拟LLM客户端已初始化，并发上限为: {self.batch_size}")

#     async def ask_json(self, prompt: str, system: str = "") -> Dict[str, Any]:
#         print("\n--- LLM调用 (ask_json) ---")
#         print(f"系统提示: {system}")
#         print(f"用户提示: {prompt[:300]}...")
#         # 这里是实际调用大模型的地方。
#         # 我们根据提示返回一个模拟的计划。
#         await asyncio.sleep(0.5) # 模拟网络延迟
#         mock_plan = {
#             "市民": {
#                 "overall": "市民将模拟一个典型城市的人口结构，包含不同年龄段、职业和财富水平的群体。",
#                 "groups": [
#                     {"count": 8, "instruction": "生成符合'市民'模板的智能体。要求：年龄在18-25岁，职业为'学生'，财富值较低。"},
#                     {"count": 12, "instruction": "生成符合'市民'模板的智能体。要求：年龄在26-50岁，职业为'上班族'，财富值中等。"}
#                 ]
#             },
#             "警察": {
#                 "overall": "警察队伍将模拟一个小型警局的层级结构。",
#                 "groups": [
#                     {"count": 5, "instruction": "生成符合'警察'模板的智能体。要求：严格包含1名'警长'和4名'巡警'。"}
#                 ]
#             }
#         }
#         print("--- LLM响应 (模拟计划) ---")
#         return mock_plan

#     async def ask_json_list(self, prompt: str, system: str = "") -> List[Dict[str, Any]]:
#         print("\n--- LLM调用 (ask_json_list) ---")
#         print(f"系统提示: {system}")
#         print(f"用户提示: {prompt[:450]}...")
#         # 这里是实际调用大模型的地方。
#         # 我们返回一个模拟的智能体列表。
#         await asyncio.sleep(0.2) # 模拟网络延迟
#         # 一个简单的方法，用于从提示中获取数量以进行模拟
#         import re
#         count_match = re.search(r"生成不多不少，正好 (\d+) 个独立的智能体对象", prompt)
#         count = int(count_match.group(1)) if count_match else 1

#         mock_actors = []
#         for i in range(count):
#             mock_actors.append({
#                 "role": f"我是第{i+1}个生成的角色。",
#                 "attrs": {"name": f"角色_{uuid.uuid4().hex[:6]}", "age": 30 + i},
#                 "params": {"location": "120.67,24.15"}
#             })
#         print(f"--- LLM响应 (模拟的 {len(mock_actors)} 个智能体列表) ---")
#         return mock_actors

# class Actor0:
#     """用于演示的模拟Actor类。"""
#     def __init__(self, actor_id: str, type: str, logic: str, mcps: List[str], role: str, attrs: Dict, params: Dict, **kwargs):
#         self.id = actor_id
#         self.type = type
#         self.logic = logic
#         self.mcps = mcps
#         self.role = role
#         self.attrs = attrs
#         self.params = params
#         self.llm = kwargs.get('llm')
#         self.mcp_manager = kwargs.get('mcp_manager')
#         print(f"  [智能体已实例化] ID: {self.id}, 类型: {self.type}, 名称: {self.attrs.get('name')}")

#     def to_dict(self):
#         return {
#             "actor_id": self.id,
#             "type": self.type,
#             "role": self.role,
#             "attrs": self.attrs,
#             "params": self.params,
#         }

#     def __repr__(self):
#         return f"智能体(id={self.id}, type='{self.type}', name='{self.attrs.get('name')}')"

# --- 1. 提示词定义 ---

PROMPT_ULTRA_COMPACT_PLAN = """
你是一位高效的世界架构师。你的任务是为AI社会模拟中的所有角色类别，一次性地设计出详尽、多样化且彼此协调的生成计划。你的首要目标是节约Token，同时保证计划的可执行性。

你将收到整个世界的背景信息和所有角色类别的定义。你的输出必须是单一的、极致紧凑的JSON对象。

<Input>
    <world_logic>
{world_logic}
    </world_logic>
    <all_actor_categories_definitions>
{all_actor_categories_definitions}
    </all_actor_categories_definitions>
</Input>

<Task>
为每个角色类别创建生成计划：
1.  **overall**: 为每个类别编写一段简短的、自然语言的总体策略。
2.  **groups**: 将该类别的总数，按照你的策略，划分成几个逻辑上的组。
3.  **instruction**: 为每个逻辑组，提供一条清晰、明确、无歧义的生成指令。

请将你的完整计划严格输出为以下 JSON 格式，直接以角色类别 `type` 作为顶层键。
</Task>

<Output Format Example>
```json
{{
    "市民": {{
        "overall": "市民将模拟一个典型城市的人口结构，包含不同年龄段、职业和财富水平的群体，以年轻人和中年上班族为主体。",
        "groups": [
            {{
                "count": 20,
                "instruction": "生成符合'市民'模板的智能体。要求：年龄在18-25岁，职业主要为'学生'或'服务业'，财富值较低。"
            }},
            {{
                "count": 50,
                "instruction": "生成符合'市民'模板的智能体。要求：年龄在26-50岁，职业主要为'上班族'或'技术人员'，财富值中等。"
            }}
        ]
    }}
}}
```
"""


PROMPT_INDIVIDUAL_ACTOR_GENERATION = """
你是一个极其精准和富有创造力的角色信息生成器。你的任务是严格遵循一个结构化模板和分层指令，生成一批符合要求的、独一无二的智能体。

# 1. 角色类别模板 (来自蓝图)
你正在为 **'{category_type}'** 类别生成智能体。这个类别的完整定义如下，你必须严格遵守其结构来生成 `attrs` 和 `params`：
```json
{category_template_json}
```

# 2. 生成策略 (来自计划)
在生成时，请遵循以下两层策略：
- **总体策略**: {overall_strategy}
- **本批次具体指令**: {group_instruction}

# 3. 任务
根据以上所有信息，生成不多不少，正好 **{count}** 个独立的智能体对象。
- 每个对象的 `role` 字段应该是一段符合其角色设定的、有代入感的第一人称描述。
- 每个对象的 `attrs` 和 `params` 字段的 **结构** 必须与模板中的定义完全一致（包含所有指定的键）。
- 每个对象的 `attrs` 和 `params` 字段的 **值** 必须根据**本批次具体指令**来创造性地生成。

# 4. 输出格式
返回一个JSON列表，其中每个对象代表一个智能体。不要在JSON列表之外添加任何其他文字。
例如：```json
[
  {{
    "name": "str",
    "role": "str",
    "attrs": {{
      "name": "艾拉",
      "age": 23
    }},
    "params": {{
      "location": "121.56,25.03"
    }}
  }}
]
```
"""


# --- 2. 主要生成函数 ---

async def generate_actors_from_blueprint(
    blueprint: Dict[str, Any],
    llm: LLMClient,
    execution_batch_size: int = 5,
    progress_callback: Optional[Callable] = None
) -> Dict[str, Dict[str, Any]]:
    """
    根据世界蓝图，通过两阶段流程生成智能体字典。

    Args:
        blueprint: 一个包含 'world_logic' 和 'actor_categories' 的字典。
        llm: 用于进行 API 调用的 LLM 客户端实例。
        execution_batch_size: 单次 LLM 调用中请求生成的智能体数量。
        progress_callback: 用于进度更新的可选回调函数。
                           签名: callback(event_type, data)
                           事件: "plan_started", "plan_completed", "generation_started",
                                 "batch_completed", "generation_completed"

    Returns:
        一个包含 Actor 数据的字典，以其唯一 ID 为键。
    """
    if progress_callback:
        progress_callback("plan_started", {})

    # --- 阶段 1: 生成总计划 ---
    plan_prompt = PROMPT_ULTRA_COMPACT_PLAN.format(
        world_logic=blueprint.get("world_logic", ""),
        all_actor_categories_definitions=blueprint.get("actor_categories", [])
    )
    generation_plan = await llm.ask_json(
        plan_prompt,
        system="你是一位高效且富有创造力的世界架构师。"
    )
    print(f"\n[生成器] 已收到智能体创建计划: {generation_plan}")
    if progress_callback:
        progress_callback("plan_completed", {"plan": generation_plan})


    # --- 阶段 2: 并发执行计划 ---
    if progress_callback:
        progress_callback("generation_started", {})

    semaphore = asyncio.Semaphore(llm.batch_size) # 控制并发
    actor_creation_tasks = []
    global_actor_offset = 0

    # 将类别类型映射到其模板，便于查找
    category_templates = {cat['type']: cat for cat in blueprint.get('actor_categories', [])}

    for category_type, plan in generation_plan.items():
        category_template = category_templates.get(category_type)
        if not category_template:
            print(f"警告: 在蓝图中未找到类别 '{category_type}' 的模板。正在跳过。")
            continue

        overall_strategy = plan.get("overall", "") # 获取该类别的总体策略

        for group in plan.get("groups", []):
            target_group_count = group.get("count", 0)
            instruction = group.get("instruction", "")

            generated_in_group = 0
            while generated_in_group < target_group_count:
                num_to_request = min(execution_batch_size, target_group_count - generated_in_group)
                if num_to_request <= 0:
                    break

                task_offset = global_actor_offset + generated_in_group

                task = asyncio.create_task(
                    _generate_actor_batch(
                        semaphore=semaphore,
                        llm=llm,
                        category_template=category_template,
                        overall_strategy=overall_strategy,
                        group_instruction=instruction,
                        count=num_to_request,
                        offset=task_offset,
                        progress_callback=progress_callback
                    )
                )
                actor_creation_tasks.append(task)
                generated_in_group += num_to_request

            global_actor_offset += target_group_count


    print(f"\n[生成器] 已创建 {len(actor_creation_tasks)} 个批处理任务。正在等待完成...")
    all_actor_batches = await asyncio.gather(*actor_creation_tasks)

    # 将列表的列表展平，并创建最终的字典
    final_actors_map = {
        actor['id']: actor
        for batch in all_actor_batches
        for actor in batch
    }

    if progress_callback:
        progress_callback("generation_completed", {"total_actors": len(final_actors_map)})

    print(f"\n[生成器] 智能体生成完成。共创建 {len(final_actors_map)} 个智能体。")
    return final_actors_map


def format_template_for_actor_generation(template):
    """
    将Blueprint中的数组形式的参数转换为键值对对象形式，更适合大模型理解

    例如，将:
    "params": [
        {"name": "followers_count", "value": "0", "description": "关注该用户的用户数量。系统根据关注关系自动更新。"}
    ]

    转换为:
    "params": {
        "followers_count": "0"  # {description}" if description else value
    }
    """
    result = template.copy()

    # 处理params
    if "params" in result and isinstance(result["params"], list):
        params_dict = {}
        for param in result["params"]:
            name = param.get("name")
            value = param.get("value")
            description = param.get("description", "")
            # 添加注释格式的描述
            params_dict[name] = f"{value}  # {description}" if description else value
        result["params"] = params_dict

    # 处理attrs
    if "attrs" in result and isinstance(result["attrs"], list):
        attrs_dict = {}
        for attr in result["attrs"]:
            name = attr.get("name")
            value = attr.get("value")
            description = attr.get("description", "")
            # 添加注释格式的描述
            attrs_dict[name] = f"{value}  # {description}" if description else value
        result["attrs"] = attrs_dict

    return result

async def _generate_actor_batch(
    semaphore: asyncio.Semaphore,
    llm: LLMClient,
    category_template: Dict[str, Any],
    overall_strategy: str,
    group_instruction: str,
    count: int,
    offset: int,
    progress_callback: Optional[Callable]
) -> List[Dict[str, Any]]:
    """一个辅助函数，用于生成单批次的智能体（纯数据）。"""
    async with semaphore:
        print(f"[任务开始] 请求为类型 '{category_template['type']}' 生成一批 {count} 个智能体。偏移量: {offset}")

        # 转换模板，使其更符合大模型理解的格式
        formatted_template = format_template_for_actor_generation(category_template)

        # 准备包含所有必要细节的提示
        actor_gen_prompt = PROMPT_INDIVIDUAL_ACTOR_GENERATION.format(
            category_type=category_template.get('type', 'N/A'),
            category_template_json=json.dumps(formatted_template, ensure_ascii=False, indent=2),
            overall_strategy=overall_strategy,
            group_instruction=group_instruction,
            count=count
        )

        try:
            print(f"actor_gen_prompt: {actor_gen_prompt}")
            # return
            # LLM 应返回一个包含智能体数据字典的列表
            generated_data_list = await llm.ask_json_list(
                actor_gen_prompt,
                system=f"你正在为一个模拟世界生成智能体。"
            )

            if not isinstance(generated_data_list, list):
                print(f"警告: LLM在处理偏移量 {offset} 的批次时未返回列表。得到类型 {type(generated_data_list)}")
                return []

            created_actors_data = []
            for i, actor_data in enumerate(generated_data_list):
                actor_id = f"actor_{offset + i}_{uuid.uuid4().hex[:4]}"
                # 直接将生成的数据与元数据合并为字典，不进行实例化

                # 确保基础字段存在
                final_actor_data = {
                    "id": actor_id,
                    "type": category_template.get('type', 'N/A'),
                    "name": actor_data.get('name', ''),
                    "role": actor_data.get('role', ''),
                    "attrs": actor_data.get('attrs', {}),
                    "params": actor_data.get('params', {}),
                    "mcps": category_template.get('mcps', []),
                    "logic": category_template.get('logic', ''),
                }
                created_actors_data.append(final_actor_data)

            if progress_callback:
                progress_callback("batch_completed", {"actors": created_actors_data, "offset": offset})

            return created_actors_data

        except Exception as e:
            print(f"错误: 在处理偏移量 {offset} 的批次时发生错误: {e}")
            return []


# --- 3. 使用示例 ---

# async def main():
#     """主函数，用于运行智能体生成过程。"""
#     # 为模拟定义一个蓝图示例
#     mock_blueprint = {
#         "world_logic": "一个模拟现代城市日常运作的赛博朋克世界，信息自由流动，公司权力巨大。",
#         "actor_categories": [
#             {
#                 "type": "市民",
#                 "logic": "普通市民，目标是过好自己的生活，可能会参与到城市的各种事件中。",
#                 "count": 20,
#                 "params": [{"name": "location", "value": "str", "description": "地理位置"}],
#                 "attrs": [{"name": "name", "value": "str", "description": "姓名"}, {"name": "age", "value": "int", "description": "年龄"}],
#                 "mcps": ["chat", "move"]
#             },
#             {
#                 "type": "警察",
#                 "logic": "维护城市秩序，应对突发事件，拥有更高的权限。",
#                 "count": 5,
#                 "params": [{"name": "location", "value": "str", "description": "地理位置"}],
#                 "attrs": [{"name": "name", "value": "str", "description": "姓名"}, {"name": "rank", "value": "str", "description": "警衔"}],
#                 "mcps": ["chat", "move", "arrest"]
#             }
#         ]
#     }

#     # 初始化 LLM 客户端
#     llm_client = LLMClient(batch_size=3)

#     # 定义一个简单的进度回调函数
#     def my_progress_callback(event_type: str, data: Dict):
#         print(f"\n>>> 进度更新 <<< 事件: '{event_type}'")
#         if event_type == "plan_completed":
#             print(f"  计划: {data['plan']}")
#         elif event_type == "batch_completed":
#             print(f"  从偏移量 {data['offset']} 开始的一批 {len(data['actors'])} 个智能体已创建。")
#         elif event_type == "generation_completed":
#             print(f"  生成的智能体总数: {data['total_actors']}")

#     # 运行主生成函数
#     generated_actors = await generate_actors_from_blueprint(
#         blueprint=mock_blueprint,
#         llm=llm_client,
#         execution_batch_size=4, # 每个LLM调用将请求最多4个智能体
#         progress_callback=my_progress_callback
#     )

#     print("\n--- 最终结果 ---")
#     print(f"成功生成 {len(generated_actors)} 个智能体:")
#     for actor_id, actor in generated_actors.items():
#         print(f"- {actor}")

# if __name__ == "__main__":
#     asyncio.run(main())
