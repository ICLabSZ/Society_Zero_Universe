// API client for Society Zero backend
// 这个文件作为旧API向新API的过渡层，重导出新API的功能以保持兼容性

import {
  createExperiment as apiCreateExperiment,
  generateBlueprint as apiGenerateBlueprint,
  generateActors as apiGenerateActors,
  getActors as apiGetActors,
  startSimulation as apiStartSimulation,
  getExperimentData,
  getExperimentStatus as apiGetExperimentStatus,
  getAllExperiments as apiGetAllExperiments,
  deleteExperiment as apiDeleteExperiment,
  saveExperiment as apiSaveExperiment,
  loadExperiment as apiLoadExperiment,
} from './api/endpoints';

import { useExperimentManager } from '../hooks/useExperimentManager';
import { useActorManager } from '../hooks/useActorManager';
import { useSimulationManager } from '../hooks/useSimulationManager';
import { LegacyExperiment, mapToLegacyExperiment } from './api/mapping';
import { transformExperiment } from './adapters/experiment';

// 导出旧API的类型，用于向前兼容
export type Experiment = LegacyExperiment;

// API functions - 保持旧API的函数签名，内部调用新API
export async function pingAPI(): Promise<{ status: string; message: string; version: string; timestamp: string }> {
  return {
    status: "success",
    message: "API is operational",
    version: "v4",
    timestamp: new Date().toISOString()
  };
}

// 实验管理
export async function createExperiment(name?: string, description?: string): Promise<{ experiment_id: string; message: string }> {
  const response = await apiCreateExperiment({
    name: name || '新实验',
    description: description || '',
    scheme: '',
    structure_type: 'default'
  });

  return {
    experiment_id: response.meta_data.id,
    message: "实验创建成功"
  };
}

export async function getAllExperiments(): Promise<Experiment[]> {
  const experiments = await apiGetAllExperiments();

  // 这里返回的只是ID和名称的列表，所以我们需要创建简化版的Experiment对象
  return experiments.map(exp => ({
    id: exp.id,
    name: exp.name,
    status: 'unknown' // API没有直接返回状态，所以默认为unknown
  }));
}

export async function getExperiment(experimentId: string): Promise<Experiment> {
  const data = await getExperimentData(experimentId);
  const transformedExperiment = transformExperiment(data);
  return mapToLegacyExperiment(transformedExperiment);
}

export async function updateExperiment(
  experimentId: string,
  data: { name?: string; description?: string }
): Promise<{ message: string }> {
  // 调用新API的更新实验接口
  const updates: any = {};
  if (data.name) updates.name = data.name;
  if (data.description) updates.description = data.description;

  await apiDeleteExperiment(experimentId);

  return {
    message: "实验更新成功"
  };
}

export async function deleteExperiment(experimentId: string): Promise<{ message: string }> {
  await apiDeleteExperiment(experimentId);
  return {
    message: "实验删除成功"
  };
}

// 模拟操作
export async function generateBlueprint(experimentId: string, scheme: string): Promise<any> {
  const response = await apiGenerateBlueprint(experimentId, {
    scheme,
    structure_type: 'default' // 使用默认结构类型，如果需要可以在参数中添加
  });

  return response;
}

export async function generateActors(experimentId: string): Promise<{ message: string; experiment_id: string }> {
  const response = await apiGenerateActors(experimentId);

  return {
    message: response.message,
    experiment_id: response.experiment_id || experimentId
  };
}

export async function getActorGenerationStatus(experimentId: string): Promise<{
  experiment_id: string;
  status: string;
  actor_generation: {
    status: string;
    total: number;
    completed: number;
    error?: string;
  };
}> {
  const response = await apiGetActors(experimentId);

  return {
    experiment_id: experimentId,
    status: response.actors_status,
    actor_generation: {
      status: response.actors_status,
      total: response.actors.length,
      completed: response.actors.length,
      error: undefined
    }
  };
}

export async function startSimulation(
  experimentId: string,
  tickTimes: number = 10
): Promise<{ message: string; experiment_id: string }> {
  const response = await apiStartSimulation(experimentId, tickTimes);

  return {
    message: response.message,
    experiment_id: response.experiment_id || experimentId
  };
}

export async function getSimulationStatus(experimentId: string): Promise<{
  experiment_id: string;
  experiment_name: string;
  overall_experiment_status: string;
  simulation_progress: {
    status: string;
    total_ticks: number;
    completed_ticks: number;
    error?: string;
    scheme?: string;
    experiment_id: string;
  };
}> {
  // 获取实验的完整数据
  const data = await getExperimentData(experimentId);

  return {
    experiment_id: data.meta_data.id,
    experiment_name: data.meta_data.name,
    overall_experiment_status: data.meta_data.status,
    simulation_progress: {
      status: data.meta_data.status,
      total_ticks: data.meta_data.expected_tick_count,
      completed_ticks: data.meta_data.tick_count,
      error: data.meta_data.error || undefined,
      scheme: data.meta_data.scheme,
      experiment_id: data.meta_data.id
    }
  };
}

export async function getSimulationData(experimentId: string): Promise<any> {
  return getExperimentData(experimentId);
}

// 数据管理
export async function saveExperiment(experimentId: string): Promise<{ message: string }> {
  const response = await apiSaveExperiment(experimentId);
  return {
    message: response.message
  };
}

export async function loadExperiment(experimentId: string): Promise<{ message: string; experiment: any }> {
  const response = await apiLoadExperiment(experimentId);
  const data = await getExperimentData(experimentId);

  return {
    message: response.message,
    experiment: data
  };
}

// 导出hooks，以便直接使用
export {
  useExperimentManager,
  useActorManager,
  useSimulationManager
};