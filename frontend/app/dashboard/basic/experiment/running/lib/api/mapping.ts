// import {
//   SimulationData,
//   Actor,
//   Tick,
//   BlueprintOut
// } from './types';
// import {
//   FrontendExperiment,
//   FrontendActor,
//   FrontendTick,
//   FrontendExperimentListItem
// } from '../adapters/types';

// // 旧版API的实验类型
// export interface LegacyExperiment {
//   id: string;
//   name: string;
//   description?: string;
//   status: string;
//   scheme?: string;
//   structure?: string;
//   blueprint?: any;
//   actors?: any[];
//   ticks?: number;
//   results?: any;
//   simulation_progress?: {
//     status: string;
//     total_ticks: number;
//     completed_ticks: number;
//     error?: string;
//   };
//   actor_generation_progress?: {
//     status: string;
//     total: number;
//     completed: number;
//     error?: string;
//   };
// }

// /**
//  * 将新API的FrontendExperiment对象转换为旧API的Experiment对象
//  */
// export function mapToLegacyExperiment(frontendExperiment: FrontendExperiment): LegacyExperiment {
//   return {
//     id: frontendExperiment.id,
//     name: frontendExperiment.name,
//     description: frontendExperiment.description,
//     status: frontendExperiment.status,
//     scheme: frontendExperiment.scheme,
//     structure: frontendExperiment.structureType,
//     blueprint: frontendExperiment.blueprint ? {
//       world_logic: frontendExperiment.blueprint.worldLogic,
//       world_params: frontendExperiment.blueprint.worldParams,
//       actors_guidance: frontendExperiment.blueprint.actorsGuidance,
//       mcps: frontendExperiment.blueprint.mcps
//     } : undefined,
//     actors: frontendExperiment.actors.map(actor => ({
//       id: actor.id,
//       role: actor.role,
//       type: actor.type,
//       attrs: actor.attributes,
//       params: actor.params,
//       actor_logic: actor.logic
//     })),
//     ticks: frontendExperiment.completedTicks,
//     // 模拟进度数据
//     simulation_progress: {
//       status: frontendExperiment.creatingStatus === 'simulation_running'
//         ? 'running'
//         : frontendExperiment.creatingStatus === 'completed'
//           ? 'completed'
//           : frontendExperiment.creatingStatus,
//       total_ticks: frontendExperiment.expectedTicks,
//       completed_ticks: frontendExperiment.completedTicks,
//       error: frontendExperiment.error
//     },
//     // Actor生成进度（不直接对应，但尝试提供兼容数据）
//     actor_generation_progress: {
//       status: frontendExperiment.creatingStatus === 'actors_processing'
//         ? 'processing'
//         : frontendExperiment.creatingStatus === 'actors_generated'
//           ? 'completed'
//           : frontendExperiment.creatingStatus,
//       total: frontendExperiment.actors.length,
//       completed: frontendExperiment.actors.length,
//       error: frontendExperiment.error
//     }
//   };
// }

// /**
//  * 将FrontendExperimentListItem转换为旧版的Experiment对象
//  */
// export function mapListItemToLegacyExperiment(item: FrontendExperimentListItem): LegacyExperiment {
//   return {
//     id: item.id,
//     name: item.name,
//     description: item.description,
//     status: item.status,
//     structure: "default",
//     actors: Array(item.actorCount),
//     ticks: item.tickCount,
//     simulation_progress: {
//       status: item.status,
//       total_ticks: item.tickCount,
//       completed_ticks: item.tickCount,
//     }
//   };
// }

// /**
//  * 获取特定tick的世界行动和广播消息
//  */
// export function getWorldActionForTick(frontendExperiment: FrontendExperiment, tickNumber: number): {
//   action: string | null;
//   broadcast: string | null;
// } {
//   const tick = frontendExperiment.ticks.find(t => t.number === tickNumber);
//   if (!tick) return { action: null, broadcast: null };

//   return {
//     action: tick.worldAction,
//     broadcast: tick.broadcastMessage
//   };
// }

// /**
//  * 获取特定tick的Actor状态
//  */
// export function getActorStateForTick(frontendExperiment: FrontendExperiment, actorId: string, tickNumber: number): any {
//   const tick = frontendExperiment.ticks.find(t => t.number === tickNumber);
//   if (!tick) return null;

//   return tick.actorStates[actorId];
// }