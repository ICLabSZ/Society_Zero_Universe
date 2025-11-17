from tabnanny import verbose
from src.basic.prompts import *  # noqa: F403
from src.basic.utils.dict_str import dict_to_str
from src.basic.utils.llms import LLMClient
from basic_core.mcp_manager import MCPManager
from uuid import uuid4
import copy
from src.basic.config import qwen3_llm_no_thinking
from typing import TYPE_CHECKING
if TYPE_CHECKING:
    from basic_core.data_collector import DataCollector

class Actor0():

    def __init__(self,actor_id: str, role, type: str, attrs: dict, params: dict, attrs_desc: str, params_desc: str, mcps: list[str], actor_logic: str, llm: LLMClient,name: str = None, mcp_manager: MCPManager | None = None, data_collector: 'DataCollector' = None) -> None:
        self.id = actor_id
        self.name = name
        self.role = role
        self.type = type
        self.attrs = attrs
        self.params = params
        self.mcps = mcps
        self.actor_logic = actor_logic
        self.llm = llm
        self.mcp_manager = mcp_manager
        self.attrs_desc = attrs_desc
        self.params_desc = params_desc
        self.data_collector = data_collector

    @property
    def _mcps(self):
        if self.mcp_manager is None:
            self.mcps = []
        if "simulator" not in self.mcps:
            self.mcps.append("simulator")
        return self.mcps

    @property
    def PROMPT_ATTRS(self):
        attrs_str = "\n".join([f"{k}: {v}" for k, v in self.attrs.items()])
        attrs_str += f"\n【attrs description】{self.attrs_desc}"
        return attrs_str
    @property
    def PROMPT_PARAMS(self):
        params_str = "\n".join([f"{k}: {v}" for k, v in self.params.items()])
        params_str += f"\n【params description】{self.params_desc}"
        return params_str

    @property
    def PROMPT_INFO(self):
        return f"""Name: {self.name}
Role: {self.role}
ATTRS:
{self.PROMPT_ATTRS}
PARAMS:
{self.PROMPT_PARAMS}
"""
    @property
    def SYSTEM_PROMPT(self):
        return ACTOR_SYSTEM_PROMPT.format(
            actor_logic=self.actor_logic,
            role=self.role,
            type=self.type
        )

    # async def update_attrs(self, update_data):
        # self.attrs.update(update_data)
        # if self.data_collector:

    async def update_attrs(self, update_data):
        self.attrs.update(update_data)      # 部分更新
        if self.data_collector:
            self.data_collector.collect_actor_data_on_tick(self.id, {"attrs": self.attrs})        # 全量

    async def update_params(self, update_data):
        self.params.update(update_data)     # 部分更新
        if self.data_collector:
            self.data_collector.collect_actor_data_on_tick(self.id, {"params": self.params})        # 全量

    async def tick(self, info: str):

        print(f"Actor0({self.id}) is acting...")

        # TODO：这里先强制llm为qwen
        self.llm = qwen3_llm_no_thinking

        # 角色首先思考
        prompt = ACTOR_INNER_PROMPT.format(
            attrs=self.PROMPT_ATTRS,
            info=info,
            # broadcast_message=broadcast_message
        )
        thought = await self.llm.ask(prompt, system=self.SYSTEM_PROMPT)
        print(f"Actor0({self.id}) thought: {thought}")
        if self.data_collector:
            self.data_collector.collect_actor_data_on_tick(self.id, {"thought": thought})

        # 然后使用MCP来执行
        prompt = ACTOR_ACTION_PROMPT.format(
            attrs=self.PROMPT_ATTRS,
            # TODO: 暂时性让actor能够修改自己的 params
            # params=self.PROMPT_PARAMS,
            info=info,
            thought=thought,
            actor_id=self.id,

        )
        print(f"Actor0({self.id}) mcps: {self._mcps}")
        action_result, history = await self.mcp_manager.reasoning(
            prompt,
            allowed_mcps=self._mcps,
            as_json=True,
            llm_client=self.llm,
            verbose=True,
            system=self.SYSTEM_PROMPT
        )
        # 更新一下自己的属性
        if self.data_collector:
            self.data_collector.collect_actor_data_on_tick(self.id, {
                "action": action_result,
                "action_reasoning": history,
            })

        print(f"Actor0({self.id}) action: {action_result}")
        return action_result, history


        # # 角色根据思考，生成行动
        # prompt = ACTOR_ACTION_PROMPT.format(
        #     actor_logic=self.actor_logic,
        #     role=self.role,



        # # 根据上下文，修改当前的状态
        # prompt = ATTRS_UPDATE_PROMPT.format(
        #     actor_logic=self.actor_logic,
        #     role= self.role,
        #     attrs=self.PROMPT_ATTRS,
        #     circumstance=circumstance
        # )
        # result, history = await self.mcp_manager.reasoning(prompt, allowed_mcps=[], as_json=True)
        # print(f"Actor0 attrs update: {result}")
        # if result.get("attrs") is not None:
        #     if isinstance(result["attrs"], dict):
        #         self.attrs.update(result["attrs"])
        #     else:
        #         print(f"警告: Actor {self.id} 的 attrs 更新期望一个字典，但收到了 {type(result['attrs'])}")

        # # 生成下一步要做的事情
        # prompt = ACTINT_PROMPT.format(
        #     actor_logic=self.actor_logic,
        #     role=self.role,
        #     attrs=self.PROMPT_ATTRS,
        #     circumstance=circumstance
        # )
        # result = await self.llm.ask(prompt)
        # # result, history = await self.mcp_manager.reasoning(prompt, allowed_mcps=[])
        # print(f"Actor0 action: {result}")
        # return result

    def to_dict(self):
        return {
            "id": self.id,
            "type": getattr(self, "type", "default"),
            "name": self.name,
            "role": self.role,
            "actor_logic": self.actor_logic,
            "attrs": copy.deepcopy(self.attrs),
            "params": copy.deepcopy(self.params),
            "mcps": self.mcps,
            "attrs_desc": self.attrs_desc,
            "params_desc": self.params_desc,
        }

