import {
  SimulationData,
  Actor,
  Tick,
  ActorTickData,
  BlueprintOut
} from '../api/types';
import {
  FrontendExperiment,
  FrontendActor,
  FrontendTick,
  FrontendActorState,
  FrontendExperimentListItem
} from './types';

/**
 * 将API返回的Actor对象转换为前端友好的格式
 */
export function transformActor(actor: Actor): FrontendActor {
  return {
    id: actor.id,
    name: actor.name,
    role: actor.role,
    type: actor.type,
    // 提取常用属性到顶层
    say: actor.attrs?.say as string || '',
    lnglat: actor.params?.lnglat as number[] | undefined,
    // 存储完整属性
    attrs: { ...actor.attrs },
    params: { ...actor.params },
    logic: actor.actor_logic
  };
}

/**
 * 转换tick中的单个Actor状态
 */
function transformActorTickState(actorId: string, tickData: ActorTickData, primitiveActor: FrontendActor | undefined): FrontendActorState {
  // 优先 tickData，没有的话从primitiveActor中获取
  const attrs = tickData.attrs || primitiveActor?.attrs || {};
  const params = tickData.params || primitiveActor?.params || {};
  const say = tickData.attrs?.say || primitiveActor?.say || '';
  const lnglat = tickData.attrs?.lnglat || primitiveActor?.lnglat || undefined;
  // 这里可以给actor身上添加更多的属性，前提是后端返回了这些属性
  return {
    id: actorId,
    thought: tickData.thought || undefined,
    action: tickData.action ? {
      taken: tickData.action.action_taken || '',
      result: tickData.action.result || '',
      ...tickData.action
    } : undefined,
    feedback: tickData.feedback || undefined,
    action_reasoning: tickData.action_reasoning || undefined,
    // 提取常用属性
    say: say,
    lnglat: lnglat,
    attrs: attrs,
    params: params
  };
}

/**
 * 转换单个tick数据
 */
function transformTick(tick: Tick, worldParams: Record<string, any>, actors: FrontendActor[]): FrontendTick {
  const actorStates: Record<string, FrontendActorState> = {};

  // 处理每个actor的状态
  for (const actorId in tick.actors) {
    const primitiveActor = actors.find(actor => actor.id === actorId);
    actorStates[actorId] = transformActorTickState(actorId, tick.actors[actorId], primitiveActor);
  }

  // 如果引擎中有世界参数更新，合并到累积的世界参数中
  if (tick.engine.world_params) {
    worldParams = { ...worldParams, ...tick.engine.world_params };
  }

  return {
    number: tick.tick_number,
    worldAction: tick.engine.world_action,
    broadcastMessage: tick.engine.broadcast_message,
    worldParams: { ...worldParams }, // 使用累积的世界参数
    actorStates,
    statistics: tick.statistics || {},
    structure: tick.structure || {}
  };
}

/**
 * 转换蓝图数据
 */
export function transformBlueprint(blueprint: BlueprintOut) {
  return {
    worldLogic: blueprint.world_logic,
    worldParams: blueprint.world_params,
    actorsGuidance: blueprint.actors_guidance,
    mcps: blueprint.mcps,
    summary: blueprint.experiment_summary
  };
}

/**
 * 将API返回的完整实验数据转换为前端友好的格式。这里最好是提供实验的非常全面的数据，方便前端进行展示。
 */
export function transformExperiment(data: SimulationData): FrontendExperiment {
  // 转换actors
  const actors = data.actors.map(transformActor);
  const ticks = data.ticks.map(tick => transformTick(tick, data.meta_data.blueprint?.world_params || {}, actors));

  console.log("【transformExperiment】转换前", data);

  const result = {
    ...data.meta_data,
    ticks: ticks,
    actors: actors,
    structureType: data.meta_data.structure_type,
    creatingStatus: data.meta_data._creating_status,
    createdAt: new Date(data.meta_data.created_at),
    blueprint: {
      worldLogic: data.meta_data.blueprint?.world_logic,
      actorsGuidance: data.meta_data.blueprint?.actors_guidance,
      mcps: data.meta_data.blueprint?.mcps,
      worldParams: data.meta_data.blueprint?.world_params,
      summary: data.meta_data.blueprint.experiment_summary,
      structure_config: data.meta_data.blueprint?.structure_config
    },
    lastModified: new Date(data.meta_data.last_modified),
    expectedTicks: data.meta_data.expected_tick_count,
    completedTicks: data.meta_data.tick_count,
    displayTick: data.meta_data.display_tick,
    scheme: data.meta_data.scheme,
    error: data.meta_data.error || undefined,
    codeRules: data.meta_data.code_rules || undefined,
    user_id: data.meta_data.user_id || 'default_user',
  }
  console.log("【transformExperiment】转换后", result);
  return result;

  // 处理ticks，累积世界参数
  // const ticks: FrontendTick[] = [];
  // 初始世界参数，可能来自meta_data或其他地方
  // let worldParams: Record<string, any> = {};

  // 如果有蓝图，从蓝图中获取初始世界参数
  // if ((data.meta_data as any).blueprint?.world_params) {
  //   worldParams = { ...(data.meta_data as any).blueprint.world_params };
  // }

  // for (const tick of data.ticks) {
  //   ticks.push(transformTick(tick, worldParams));
  // }

  // return {
    // id: data.meta_data.id,
    // name: data.meta_data.name,
    // description: data.meta_data.description,
    // status: data.meta_data.status,
    // creatingStatus: data.meta_data._creating_status,
    // createdAt: new Date(data.meta_data.created_at),
    // lastModified: new Date(data.meta_data.last_modified),
    // // 下面是涉及实验里的重要数据
    // scheme: data.meta_data.scheme,
    // expectedTicks: data.meta_data.expected_tick_count,
    // completedTicks: data.meta_data.tick_count,
    // displayTick: data.meta_data.display_tick,
    // structureType: data.meta_data.structure_type,
    // 下面是actors
    // actors,
    // ticks,
    // error: data.meta_data.error || undefined,
    // 如果有蓝图数据，则填充
    // blueprint: (data.meta_data as any).blueprint ?
    //   transformBlueprint((data.meta_data as any).blueprint) : undefined
  // };
}

/**
 * 转换为实验列表项（用于概览页面）
 */

// export function transformExperimentToListItem(data: SimulationData): FrontendExperimentListItem {
//   return {
//     id: data.meta_data.id,
//     name: data.meta_data.name,
//     description: data.meta_data.description,
//     status: data.meta_data.status,
//     creatingStatus: data.meta_data._creating_status,
//     createdAt: new Date(data.meta_data.created_at),
//     lastModified: new Date(data.meta_data.last_modified),
//     actorCount: data.actors.length,
//     tickCount: data.meta_data.tick_count,
//     structureType: data.meta_data.structure_type
//   };
// }

// 新版本的实验列表转换（简化版本的实验信息）
export function transformExperimentList(data: Record<string, any>): FrontendExperimentListItem[] {

  return data.map((item: Record<string, any>) => {
    return {
      ...item,
      actorCount: item.actor_count,
      structureType: item.structure_type,
      createdAt: new Date(item.created_at),
      lastModified: new Date(item.last_modified),
      status: item.status,
      creatingStatus: item._creating_status,
      expectedTicks: item.expected_tick_count,
      completedTicks: item.tick_count,
      displayTick: item.display_tick,
      blueprint: item.blueprint,
      error: item.error,
      results: item.results,
      scheme: item.scheme,
      user_id: item.user_id || 'default_user',
    }
  })
}

//