// types/blueprint.ts

export interface BaseParam {
  id: string
  name: string
  value: string
  description: string
}

export interface WorldParam extends BaseParam {}
export interface ActorParam extends BaseParam {}
export interface ActorAttr extends BaseParam {}

export interface ActorCategoryData {
  id: string
  type: string
  logic: string
  count: number
  params: ActorParam[]
  attrs: ActorAttr[]
  mcps: string[]
}

export interface Blueprint {
  world_logic: string
  time_rules: string
  tick: number
  world_params: WorldParam[]
  world_mcps: string[]
  actor_categories: ActorCategoryData[]
  structure_config: Record<string, any>
}
