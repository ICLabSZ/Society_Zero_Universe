import { useState, useCallback } from 'react';
import * as api from '../lib/api/endpoints';
import { transformActor } from '../lib/adapters/experiment';
import { FrontendActor } from '../lib/adapters/types';
import { pollUntil } from '../lib/utils/polling';

interface UseActorManagerOptions {
  onActorsGenerated?: (actors: FrontendActor[]) => void;
}

/**
 * Actor管理钩子 - 提供Actor的生成和获取功能，包含轮询机制
 */
export function useActorManager(options: UseActorManagerOptions = {}) {
  const { onActorsGenerated } = options;

  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actors, setActors] = useState<FrontendActor[]>([]);
  const [actorsStatus, setActorsStatus] = useState<string>('');
  const [pollingStop, setPollingStop] = useState<(() => void) | null>(null);

  // 启动Actor生成任务
  const generateActors = useCallback(async (experimentId: string, extraRequirement?: string) => {
    setLoading(true);
    setGenerating(true);
    setError(null);
    try {
      // 启动生成任务
      await api.generateActors(experimentId, extraRequirement);
      // 当前的 pollingStop
      console.log('当前的 pollingStop', pollingStop);

      // 开始轮询获取状态
      const stopPolling = pollUntil(
        () => api.getActors(experimentId),
        (data) => data.actors_status === 'actors_generated',
        {
          interval: 3000,
          onPolling: (data) => {
            console.log('onPolling', data);
            const transformedActors = data.actors.map(transformActor);
            setActors(transformedActors);
            setActorsStatus(data.actors_status);
          },
          onSuccess: (data) => {
            console.log('onSuccess', data);
            const transformedActors = data.actors.map(transformActor);
            setActors(transformedActors);
            setActorsStatus('actors_generated');
            setGenerating(false);
            if (onActorsGenerated) onActorsGenerated(transformedActors);
          },
          onError: (err) => {
            console.log('onError', err);
            setError(err.message);
            setGenerating(false);
          }
        }
      );
      // 设置停止轮询函数
      setPollingStop(() => stopPolling);

      // 立即获取一次初始状态
      const initialData = await api.getActors(experimentId);
      const transformedActors = initialData.actors.map(transformActor);
      setActors(transformedActors);
      setActorsStatus(initialData.actors_status);

      return transformedActors;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Actor生成启动失败';
      setError(errorMessage);
      setGenerating(false);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [onActorsGenerated]);

  // 获取当前的Actor状态（不启动轮询）
  const getActors = useCallback(async (experimentId: string) => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.getActors(experimentId);
      const transformedActors = response.actors.map(transformActor);
      setActors(transformedActors);
      setActorsStatus(response.actors_status);
      return transformedActors;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '获取Actor状态失败';
      setError(errorMessage);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  // // 停止轮询
  const stopPolling = useCallback(() => {
    if (pollingStop) {
      pollingStop();
      setPollingStop(null);
    }
  }, [pollingStop]);

  // // 组件卸载时自动停止轮询
  // const cleanup = useCallback(() => {
  //   stopPolling();
  // }, [stopPolling]);


  const exportActors = useCallback(async (experimentId: string) => {
    const data = await api.exportActors(experimentId);

    return data;
  }, []);

  const importActors = useCallback(async (experimentId: string, file: File) => {
    setLoading(true);
    setError(null);
    try {
      // 导入Actors
      const response = await api.importActors(experimentId, file);
      // 导入成功后刷新Actor列表
      const actorData = await api.getActors(experimentId);
      const transformedActors = actorData.actors.map(transformActor);
      setActors(transformedActors);
      setActorsStatus(actorData.actors_status);

      if (onActorsGenerated) onActorsGenerated(transformedActors);

      return {
        success: true,
        data: response,
        actors: transformedActors
      };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Actor导入失败';
      setError(errorMessage);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [onActorsGenerated]);

  return {
    loading,
    generating,
    error,
    actors,
    actorsStatus,
    generateActors,
    exportActors,
    importActors,
    getActors,
    stopPolling,
    // cleanup
  };
}

export default useActorManager;