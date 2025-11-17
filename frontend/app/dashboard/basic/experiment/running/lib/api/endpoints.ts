import apiClient from './client';
import axios from 'axios';
import {
  ExperimentCreatePayload,
  SimulationData,
  BlueprintCreatePayload,
  BlueprintOut,
  ActorsResponse,
  SimulationStartPayload,
  MessageResponse
} from './types';

// 创建实验
export async function createExperiment(payload: ExperimentCreatePayload): Promise<SimulationData> {
  return apiClient.post('/experiments', payload);
}

// 获取所有实验
export async function getAllExperiments(): Promise<{ id: string; name: string }[]> {
  return apiClient.get('/experiments');
}

// 获取单个实验数据
export async function getExperimentData(experimentId: string): Promise<SimulationData> {
  return apiClient.get(`/experiments/${experimentId}/data`);
}

// 生成蓝图
// export async function generateBlueprint(experimentId: string, payload: BlueprintCreatePayload): Promise<BlueprintOut> {
//   return apiClient.post(`/experiments/${experimentId}/blueprint`, payload);
// }

// 通用SSE流处理函数
export function sseStreamRequest<T>(
  url: string,
  payload: any,
  callbacks: {
    onMessage: (data: T) => void;
    onClose?: () => void;
    onError?: (error: Error) => void;
  }
) {
  let lastResponseLength = 0;

  apiClient.post(url, payload, {
    onDownloadProgress: progressEvent => {
      const xhr = progressEvent.event.target;
      const { responseText } = xhr;

      const newText = responseText.substring(lastResponseLength);
      lastResponseLength = responseText.length;

      const messages = newText.split('\n\n').filter(Boolean);

      messages.forEach((message: string) => {
        if (message.startsWith('data:')) {
          const jsonString = message.substring(5).trim();
          if (jsonString) {
            try {
              const parsedData = JSON.parse(jsonString);
              callbacks.onMessage(parsedData);
            } catch (e) {
              console.error("Failed to parse SSE message chunk:", jsonString, e);
            }
          }
        }
      });
    }
  })
  .then(() => {
    callbacks.onClose?.();
  })
  .catch(err => {
    callbacks.onError?.(err);
  });
}

// generateBlueprintStream基于通用SSE函数实现
export function generateBlueprintStream(
  experimentId: string,
  payload: BlueprintCreatePayload,
  callbacks: {
    onMessage: (data: Partial<BlueprintOut>) => void;
    onClose?: () => void;
    onError?: (error: Error) => void;
  }
) {
  sseStreamRequest<Partial<BlueprintOut>>(
    `/experiments/${experimentId}/blueprint/stream`,
    payload,
    callbacks
  );
}


// 启动Actor生成
export async function generateActors(experimentId: string, extraRequirement?: string): Promise<MessageResponse> {
  const payload = extraRequirement ? { extra_requirement: extraRequirement } : {};
  return apiClient.post(`/experiments/${experimentId}/actors`, payload);
}

// 导出Actor
export async function exportActors(experimentId: string): Promise<any> {
  // return apiClient.post(`/experiments/${experimentId}/actors/export`);

  const response = await apiClient.post(
    `/experiments/${experimentId}/actors/export`,
    {},
    {
      responseType: 'arraybuffer', // 设置响应类型为 blob
      headers: {
        Accept: 'application/json',
      },
    }
  );
  // 响应拦截器已返回数据本身，这里将二进制内容直接封装为 blob
  const blob = new Blob([response], { type: 'application/json' });

  // console.log("blob", blob)

    // 创建下载链接
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `actors_${experimentId}.json`;

  // 触发下载
  document.body.appendChild(link);
  link.click();

  // 清理
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
  return response;
}

// 导入Actor
export async function importActors(experimentId: string, file: File): Promise<any> {
  // 创建FormData对象
  const formData = new FormData();
  formData.append('file', file);

  return apiClient.post(`/experiments/${experimentId}/actors/import`, formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
}

// 获取Actor状态
export async function getActors(experimentId: string): Promise<ActorsResponse> {
  return apiClient.get(`/experiments/${experimentId}/actors`);
}

// 确认实验
export async function confirmExperiment(experimentId: string): Promise<MessageResponse> {
  return apiClient.post(`/experiments/${experimentId}/confirm`);
}

// 启动模拟
export async function startSimulation(experimentId: string, expectedTickCount: number): Promise<MessageResponse> {
  const payload: SimulationStartPayload = { expected_tick_count: expectedTickCount };
  return apiClient.post(`/experiments/${experimentId}/start`, payload);
}

// 获取实验状态
export async function getExperimentStatus(experimentId: string): Promise<any> {
  return apiClient.get(`/experiments/${experimentId}/status`);
}

// 更新显示的tick
export async function updateDisplayTick(experimentId: string, tick: number): Promise<MessageResponse> {
  return apiClient.put(`/experiments/${experimentId}/tick`, { tick });
}

// 保存实验
export async function saveExperiment(experimentId: string): Promise<MessageResponse> {
  return apiClient.post(`/experiments/${experimentId}/save`);
}

// 加载实验
export async function loadExperiment(experimentId: string): Promise<MessageResponse> {
  return apiClient.post(`/experiments/${experimentId}/load`);
}

// 删除实验
export async function deleteExperiment(experimentId: string): Promise<MessageResponse> {
  return apiClient.delete(`/experiments/${experimentId}`);
}

// 更新实验基本信息
export async function updateExperiment(
  experimentId: string,
  updates: { name?: string; description?: string; structure_type?: string }
): Promise<SimulationData> {
  return apiClient.put(`/experiments/${experimentId}`, updates);
}

// 导出实验
export function getExperimentExportUrl(experimentId: string): string {
  const baseURL = apiClient.defaults.baseURL || '';
  // 确保baseURL没有尾部斜杠，而路径有前导斜杠
  const cleanBaseURL = baseURL.endsWith('/') ? baseURL.slice(0, -1) : baseURL;
  return `${cleanBaseURL}/experiments/${experimentId}/export`;
}

// 导入实验
export async function importExperiment(file: File): Promise<SimulationData> {
  // 创建FormData对象
  const formData = new FormData();
  formData.append('file', file);

  return apiClient.post('/experiments/import', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
}
