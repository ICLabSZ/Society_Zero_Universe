/**
 * Society Zero API 客户端和数据适配器
 *
 * 这个模块导出了与后端交互所需的所有功能：
 * - API 客户端和端点
 * - 数据适配器
 * - React hooks
 */

// 导出 API 客户端和端点
export * as api from '../api/endpoints';
export { default as apiClient } from '../api/client';

// 导出数据类型
export * from '../api/types';
export * from '../adapters/types';

// 导出数据适配器
export * from '../adapters/experiment';

// 导出 hooks
export { default as useExperimentManager } from '../../hooks/useExperimentManager';
export { default as useActorManager } from '../../hooks/useActorManager';
export { default as useSimulationManager } from '../../hooks/useSimulationManager';

// 导出工具函数
export * from '../utils/polling';

/**
 * 初始化Society Zero API客户端
 * @param baseUrl API基础URL
 */
export function initSocietyZeroApi(baseUrl: string) {
  // 设置API基础URL
  if (typeof window !== 'undefined') {
    // 仅在浏览器环境中设置
    (window as any).SOCIETY_ZERO_API_URL = baseUrl;
  }
}