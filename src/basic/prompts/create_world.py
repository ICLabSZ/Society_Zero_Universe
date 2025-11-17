
PROMPT_SCHEME_TO_WORLD = """
你是一个社会模拟设计师，现在需要设计一个社会模拟场景，并返回场景的 world_logic、world_params、actors_guidance、mcps。你需要根据提供的资料，生成一个详细的模拟世界运行的基本规则描述。

从world_params开始，描述world的运行基本逻辑，这个逻辑是world的运行基础，需要详细描述。然后，考虑其中有哪些必不可少的世界参数，这些参数是调节模拟状态的全局属性，尽可能多覆盖。比如当前日期时间等。

然后从actors_guidance开始，描述world创建actors的指引，这个指引是world创建actors的依据，需要详细描述。Actors包含了角色的role、attrs（角色自己可见）、params（角色自己不可见）、mcps（角色可以使用的工具）。也包括生成什么样子的actor，以及这些actor的分布如何。actor 生成多少数量等等。务必要详细。
# scheme：
{scheme}

# 模拟框架
{structure_prompt}
{structure_requirements}

# 可选的MCPs
{available_mcps}

# 输出严格的JSON Object：
{{
    "world_logic": "str",   # 描述world的运行基本逻辑，必须足够详细，不要遗漏任何细节，一段话
    "world_params": {{"param1": value, "param2": value, ...}}, # 用于世界运行的所必须参数，以及参数的初始值
    "actors_guidance": "str", # 描述world创建actors的指引，一段话，必须足够详细，不要遗漏任何细节
    "mcps": ["mcp_name", "mcp_name", ...] # 给world设置的可用的mcps，一个列表
}}
"""



# 新的提示词，用于生成与前端 UI 完全匹配的实验配置
PROMPT_BLUEPRINT_GENERATION = """
你是一位顶级的世界架构师，负责为一个复杂的 AI 模拟实验设计详细的蓝图。你需要根据用户的核心实验构想(idea)、指定的空间结构(structure)和可用的能力（MCPs），生成一个完整、结构化的 JSON 配置。这个配置将直接用于初始化一个模拟世界，因此必须详尽、严谨，并严格遵守指定的 JSON 格式。

<Input>
    <User_Experiment_Idea>
{idea}
    </User_Experiment_Idea>
    <Structure_Prompt>
{structure_prompt}
    </Structure_Prompt>
    <Structure_Requirements>
{structure_requirements}
    </Structure_Requirements>
    <Available_MCPs>
{available_mcps}
    </Available_MCPs>

</Input>

<Task>
请基于以上输入资料，生成一个 JSON 对象，包含以下五个关键部分：`world_logic`, `time_rules`, `world_params`, `world_mcps`, `actor_categories`。
解释：
1. world_logic：描述模拟世界的基本运行规则、物理法则和社会背景。这应是一段全面而详细的文本，构成整个模拟的基础。例如，经济体系、信息传播机制、环境互动规则等。在每一个时间步的开头，World会根据世界运行逻辑来初始化当前时间步的整体状态，来调控世界的整体运行，修改世界当前的参数等，并且会生成当前时间步的全局广播。World 还会处理 每一个智能体执行操作后的结果，因此，World的逻辑需要客观、详细、逻辑化。
2. Time_rules，是模拟世界的时间规则，表示如何将时间步映射到模拟所需要的情景的规则。专门描述时间在实验中如何流逝。例如：是离散的时间步（Tick-based），还是连续的？一个 Tick 代表现实多长时间？是否有昼夜更替？时间流逝是否会触发特定事件？这个规则会被 World 所使用，通过调节世界参数来控制时间的运行。世界参数中至少需要包含 current time，来表示这个模拟的当前时间状态。
3. world_params，定义世界级的、可调整的全局变量。这些是模拟的“旋钮”。
4. mcps，是赋予智能体的可用的工具集合。从 <Available_MCPs> 为世界和不同type的智能体选择其可执行的操作。
5. actor_categories，是模拟世界中的具体智能体，可以根据实验需要来分成不同的type。你需要为每一种type设定其逻辑（类似世界逻辑，表示这类智能体的行为逻辑、目标、决策模式等），并且需要设定其数量、参数、属性和可用的工具。
5.1 actor params: 该类别 Actor 的外部参数（Actor 自身不可见，由模拟器用于配置，模拟器可以修改）。格式与 `world_params` 相同。
5.2 actor attrs: 该类别 Actor 的内部属性（Actor 自身可见/可修改，是其状态的一部分）。格式与 `world_params` 相同。
</Task>

Output Format:

```json
{{
    "world_logic": "str",
    "time_rules": "str",
    "tick": number, # 一个整数，表示模拟多少个时间步。
    "world_params": [
        {{
            "name": "str",
            "value": "str",
            "description": "str"
        }}
    ],
    "world_mcps": ["str"],
    "actor_categories": [
        {{
            "type": "str",
            "logic": "str",
            "count": "int",
            "params": [
                {{
                    "name": "str",
                    "value": "str",     # 参考value
                    "description": "str"
                }}
            ],
            "attrs": [
                {{
                    "name": "str",
                    "value": "str",     # 参考value
                    "description": "str"
                }}
            ],
            "mcps": ["str"]
        }}
    ],
    "structure_config": ...        # 请根据 <Structure_Config_Schema> 中的结构生成 object，不要遗漏任何字段。
}}
```
其中, structure_config 是一个object，请根据实验的需要按照如下的结构生成:

```json
{structure_config_schema}
```

请严格按照上述结构和要求输出 JSON 对象。
"""





GUIDELINE_TO_CREAT_ACTORS_PLAN = """请你根据给定的信息，生成一个用以创建actor的plan。actor位于这个世界中，你需要考虑actor应该有哪些通用的属性，以及对应于这个世界的逻辑之上的一些特定的属性。这些actor应该是足够拟真的，有独特的个性化特征。
这个plan关注的是如何迭代地创建actor。你需要考虑actor的分布情况，在描述通用属性的同时，可以指定第0-n个actor是怎样的，第n-2n个actor是怎样的，以此类推。如果指定的actor数量很少，则无需考虑分布和迭代方法。
区分 attrs 和 params：
1. attrs 是actor在world中行为的各种特质，是profile的参数部分。包括name、age、gender、emotion等，这些属性规范了actor如何在模拟社会中运作。
2. params 是actor在world中行为的一些参数，这些参数是actor自己不可见的，也无需actor知道的。例如actor的经纬度。这些参数不直接决定actor的行为，但是会影响actor所接收到的环境信息。
# 输入信息
<模拟社会的基本运行逻辑>
{base_logic}
</模拟社会的基本运行逻辑>
<创建actor的指南>
{actors_guidance}
</创建actor的指南>
<模拟框架一些要求>
{structure_requirements}
</模拟框架一些要求>
<用户的额外要求>
{extra_requirement}
</用户的额外要求>

# 严格遵循以上输入信息的要求来生成。输出格式：
{{
    "plan": "str", # 描述world创建actors的指引，一段话，必须足够详细
    "count": int, # 需要创建的actor的数量 ，一个整数。如果guidance中指定了，则按照guidance中的数量创建。
    "actor_types": ["type1", "type2", ...] # 将actors分成哪种不同的类型，一个actor只能有一种类型。只在必要的时候指定多个类型，否则应该保持一个类型。
    "actor_attrs": ["attr_name", "attr_name", ...] # 需要创建的actor的attrs，这些特质是actor自己可见的
    "attrs_desc": "整体对attrs的描述，一段话"
    "actor_params": ["param_name", "param_name", ...] # 需要创建的actor的params，这些属性是actor自己不可见的，例如actor的地理位置等
    "params_desc": "整体对params的描述，一段话"
    "actor_logic": "str", # 描述actor在world中行为的基本逻辑，一段话
}}
"""


PLAN_TO_CREATE_ACTORS = """请你根据plan，来创建一批actor。attrs是actor自己可见的属性，params是actor自己不可见的属性，但对于环境交互是必不可少的。给定的attrs和params都必须被创建。

# 输入信息
plan：{plan}
actor_attrs：{actor_attrs}
attrs_desc：{attrs_desc}
actor_params：{actor_params}
params_desc：{params_desc}

# 当前已经创建的actor数量：{current_count}
# 请你创建接下来的 {batch_size} 个actor，返回一个列表。

# 输出为 list json，每个元素是一个actor的dict
[
    {{
        "name": "str", # 角色独一无二的名字，需要符合相关描述。
        "type": "str", # 角色的type, 从 {actor_types} 中选取。
        "role": "str", # 角色的role, 是一段persona描述。
        "attrs": {{
            "attr_name": value, # 角色的attr
        }},
        "params": {{
            "param_name": value, # 角色的param
        }}
    }},
    ... # 其他actor
]

"""




PROMPT_RULE_GENERATION = """
# 角色与任务

你是一位顶尖的软件架构师和 Python 开发者，专门为基于大型语言模型（LLM）的通用社会模拟系统设计核心逻辑。

你的任务是根据下方的 API 规范，编写一个名为 `SimulationRules` 的 Python 类。这个类将定义一场特定模拟的所有确定性规则、周期性事件、可调用工具以及数据统计方法。你编写的代码将被模拟器引擎动态加载并执行。

---

# 核心概念

1.  SimulationRules 类: 这是你工作的核心。它是一个容器，包含了所有用户自定义的、用于控制模拟世界运行法则的代码。
2.  钩子 (Hooks): 这些是类中以 `on_`、`before_`、`after_` 开头的异步方法。它们会在模拟循环的特定时间点被系统自动调用。它们用于实现强制性的、全局的或周期性的逻辑（例如：物理法则、经济规律、税收政策）。
3.  工具 (Tools): 这些是在 `register_tools` 方法中定义的函数。它们不会自动执行，而是注册到系统中，供 World 或 Agent 的 LLM 在决策时主动调用。它们用于实现可选的、具有主观能动性的行为（例如：交易、建造、沟通）。
4.  数据对象:
    * `world`: 代表整个模拟引擎
        - world_params(object): 全局状态，可读写
        - actors(list[agent]): 所有智能体的列表
        - tick_count(int): 当前时间步，可读
        - broadcast_message(str): 当前时间步的广播消息，可读
        - structure(object): 所选模拟环境的配置对象，可读
    * `agent`: 代表一个智能体。
        - id(str): 智能体的唯一标识符。
        - name(str): 智能体的名称。
        - type(str): 智能体的类型，选项有限。
        - role(str): 智能体的角色。
        - attrs(object): 智能体的动态属性。
        - params(object): 智能体的静态初始参数。

---

# API 规范参考

## 1. 钩子函数 (Hooks API)

你可以在 `SimulationRules` 类中实现以下任何一个或多个钩子函数。如果某个钩子未被实现，系统将跳过它。

* `async def on_simulation_start(self, world, agents)`
    * 时机: 整个模拟开始时，仅调用一次。
    * 用途: 用于初始化 `world.params` 或所有 `agent.attrs`。
    * 示例: 设置全局经济参数、初始化所有智能体的初始财富。

* `async def before_step(self, world, agents, step_count)`
    * 时机: 每个时间步（step）开始时调用。
    * 用途: 用于准备或重置该 step 所需的临时状态。

* `async def before_agent_action(self, agent, world)`
    * 时机: 在每个智能体即将做出行动决策之前调用。
    * 核心用途: 向智能体注入情景 (Perception)。此函数的返回值 (str) 将作为附加提示（context）提供给 Agent 的 LLM。
    * 示例: `return f"你当前的财富是{{agent.attrs['wealth']}}。市场价格是{{world.params['price']}}。"`

* `async def after_agent_action(self, agent, world, agent_action_string)`
    * 时机: 在每个智能体输出行动字符串之后立即调用。
    * 用途: 解析 Agent 的行动并立即更新其 `attrs`。
    * 示例: 如果 `agent_action_string` 是“购买了一个苹果”，则在此处更新其库存和财富。

* `async def after_step(self, world, agents, step_count)`
    * 时机: 在一个时间步中，所有智能体都行动完毕后调用。
    * 核心用途: 执行需要全局信息的宏观结算。
    * 示例: 汇总所有人的消费和生产，更新宏观市场价格；执行税收和再分配。

* `async def on_simulation_end(self, world, agents, history)`
    * 时机: 整个模拟结束时，仅调用一次。
    * 用途: 进行最终的数据存档或清理工作。

## 2. 工具注册 (Tools API)

你必须实现 `register_tools` 方法来向系统提供可供 LLM 调用的工具。

* `async def register_tools(self, mcp_manager)`
    * 时机: 系统初始化时调用。
    * 用途: 定义并注册一个或多个工具。
    * 规范: 使用 `@mcp_manager.tool()` 装饰器来注册一个异步函数作为工具。
    * 示例:
        ```python
        @mcp_manager.tool(name="consume_goods")
        async def consume_goods(agent_id: str, amount: int):
            \"""一个让智能体消耗物品的工具。\"""  # 这里的doc string 会给智能体看，描述这个工具的用途，参数说明，返回值说明等等。保持简约。
            # ...
            return "You have consumed the goods."  # 返回值会作为工具的返回值
        ```

## 3. 统计指标 (Statistics API)

你必须实现 `statistics` 方法来计算每个 step 结束后的实验数据。

* `async def statistics(self, world, agents, step_count)`
    * 时机: 在 `after_step` 钩子执行完毕后调用。
    * 用途: 计算并返回当前 step 的所有关键绩效指标 (KPIs)。
    * 返回值: 必须返回一个字典 (dict)，键为指标名称 (str)，值为指标数值 (int/float)。
    * 示例: `return {{"average_wealth": 120.5, "unemployment_rate": 0.05}}`

---

# 你的任务

现在，请为一个模拟实验编写完整的 `SimulationRules` Python 类。

<User_Experiment_Idea>
{idea}
</User_Experiment_Idea>

输出要求:
* 请生成包含完整 `SimulationRules` 类的 Python 代码，无需引用任何其他内容。
* 使用 Python 3.10+ 语法，并添加适当的类型提示。
* 在代码中添加适当的注释来解释你的逻辑。

"""

