import { useState, useCallback } from 'react';
import * as api from '../lib/api/endpoints';
import { transformExperiment, transformBlueprint } from '../lib/adapters/experiment';
import { FrontendExperiment } from '../lib/adapters/types';
import { ExperimentCreatePayload, BlueprintCreatePayload, BlueprintOut } from '../lib/api/types';

/**
 * 实验管理钩子 - 提供实验的创建、获取和蓝图生成等功能
 */
export function useExperimentManager() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentExperiment, setCurrentExperiment] = useState<FrontendExperiment | null>(null);

  const [isStreaming, setIsStreaming] = useState(false); // 新增：用于指示流是否正在进行

  const [streamingBlueprint, setStreamingBlueprint] = useState<Partial<BlueprintOut>>({});


  // 创建新实验
  const createExperiment = useCallback(async (experimentData: ExperimentCreatePayload) => {
    setLoading(true);
    setError(null);
    try {
      console.log("createExperiment 创建实验的请求", experimentData)
      const response = await api.createExperiment(experimentData);
      console.log("createExperiment 创建实验的响应", response)
      const transformedExperiment = transformExperiment(response);
      setCurrentExperiment(transformedExperiment);
      return transformedExperiment;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '创建实验失败';
      setError(errorMessage);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  // 获取实验数据
  const getExperiment = useCallback(async (experimentId: string) => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.getExperimentData(experimentId);
      const transformedExperiment = transformExperiment(response);
      setCurrentExperiment(transformedExperiment);
      return transformedExperiment;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '获取实验数据失败';
      setError(errorMessage);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  // 生成蓝图
  // const generateBlueprint = useCallback(async (experimentId: string, blueprintData: BlueprintCreatePayload) => {
  //   setLoading(true);
  //   setError(null);
  //   try {
  //     const response = await api.generateBlueprint(experimentId, blueprintData);
  //     const transformedBlueprint = transformBlueprint(response);

  //     // 重新获取实验数据以更新状态
  //     await getExperiment(experimentId);

  //     return transformedBlueprint;
  //   } catch (err) {
  //     const errorMessage = err instanceof Error ? err.message : '生成蓝图失败';
  //     setError(errorMessage);
  //     throw err;
  //   } finally {
  //     setLoading(false);
  //   }
  // }, [getExperiment]);



  const generateBlueprintStream = useCallback((
    experimentId: string,
    blueprintData: BlueprintCreatePayload,
    callbacks?: {
      onSuccess?: (data: Partial<BlueprintOut>) => void;
      onError?: (err: Error) => void;
    }
  ) => {
    // 1. 准备开始流式请求，设置好初始状态
    setStreamingBlueprint({}); // 清空上一次的蓝图数据
    setIsStreaming(true);
    setError(null);

    // 6. 调用新的API函数，发起请求
    api.generateBlueprintStream(experimentId, blueprintData, {
      onMessage: (dataChunk: Partial<BlueprintOut>) => {
        // 3. 收到新的数据块，将其合并到现有状态中
        // 这里的 `transformBlueprint` 可能需要调整，或者直接合并原始数据
        // 为简化，我们假设服务器发来的字段名和前端一致
        setStreamingBlueprint((prev: Partial<BlueprintOut>) => ({ ...prev, ...dataChunk }));
      },
      onClose: async () => {
        // 4. 流结束，更新最终状态
        console.log("Blueprint stream finished.");
        setIsStreaming(false);
        // 流结束后，可以重新获取一次完整的实验数据来同步最终状态
        await getExperiment(experimentId);
        callbacks?.onSuccess?.(streamingBlueprint);
      },
      onError: (err: Error) => {
        // 5. 处理错误
        setIsStreaming(false);
        setError(err.message || '生成蓝图时发生流式传输错误');

        callbacks?.onError?.(err);
      }
    });

  }, [getExperiment]); // 依赖 getExperiment



  // 确认实验
  const confirmExperiment = useCallback(async (experimentId: string) => {
    setLoading(true);
    setError(null);
    try {
      await api.confirmExperiment(experimentId);
      // 重新获取实验数据以更新状态
      await getExperiment(experimentId);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '确认实验失败';
      setError(errorMessage);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [getExperiment]);

  // 更新实验
  const updateExperiment = useCallback(async (
    experimentId: string,
    updates: { name?: string; description?: string; structure_type?: string }
  ) => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.updateExperiment(experimentId, updates);
      const transformedExperiment = transformExperiment(response);
      setCurrentExperiment(transformedExperiment);
      return transformedExperiment;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '更新实验失败';
      setError(errorMessage);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  // 保存和加载实验
  const saveExperiment = useCallback(async (experimentId: string) => {
    try {
      return await api.saveExperiment(experimentId);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '保存实验失败';
      setError(errorMessage);
      throw err;
    }
  }, []);

  const loadExperiment = useCallback(async (experimentId: string) => {
    try {
      await api.loadExperiment(experimentId);
      return getExperiment(experimentId);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '加载实验失败';
      setError(errorMessage);
      throw err;
    }
  }, [getExperiment]);

  return {
    loading,
    error,
    currentExperiment,
    createExperiment,
    getExperiment,
    // generateBlueprint,
    generateBlueprintStream,
    isStreaming,
    streamingBlueprint,
    confirmExperiment,
    updateExperiment,
    saveExperiment,
    loadExperiment,
    setCurrentExperiment
  };
}

export default useExperimentManager;