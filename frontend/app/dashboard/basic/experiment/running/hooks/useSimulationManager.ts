import { useState, useCallback, useEffect, useRef } from 'react';
import isEqual from 'fast-deep-equal';
import * as api from '../lib/api/endpoints';
import { transformExperiment } from '../lib/adapters/experiment';
import { FrontendExperiment, FrontendTick } from '../lib/adapters/types';
import { pollUntil } from '../lib/utils/polling';

interface UseSimulationManagerOptions {
  onSimulationStarted?: () => void;
  onSimulationProgress?: (currentTick: number, totalTicks: number) => void;
  onSimulationCompleted?: (experiment: FrontendExperiment) => void;
}

/**
 * 模拟运行管理钩子 - 提供模拟的启动、数据获取和进度跟踪功能
 */
export function useSimulationManager(options: UseSimulationManagerOptions = {}) {
  const { onSimulationStarted, onSimulationProgress, onSimulationCompleted } = options;

  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [experiment, setExperiment] = useState<FrontendExperiment | null>(null);
  // currentTick表示模拟已完成的最新tick数量，等同于completedTicks
  const [currentTick, setCurrentTick] = useState<number>(0);
  // completedTicks表示已完成的tick总数，从后端获取
  const [completedTicks, setCompletedTicks] = useState<number>(0);
  // displayTick表示用户当前选择查看的tick，用于UI渲染
  const [displayTick, setDisplayTick] = useState<number>(0);
  const pollingStopRef = useRef<(() => void) | null>(null);

  const stopPolling = useCallback(() => {
    if (pollingStopRef.current) {
      pollingStopRef.current();
      pollingStopRef.current = null;
    }
    setRunning(false);
  }, []);

  const _startPolling = useCallback((experimentId: string) => {
    // 确保之前的轮询已停止
    stopPolling();
    setRunning(true);

    const stop = pollUntil(
      () => api.getExperimentData(experimentId),
      (data) => {
        const isCompleted =
          data.meta_data.status === 'completed' ||
          data.meta_data._creating_status === 'completed' ||
          data.meta_data.status === 'error' ||
          data.meta_data._creating_status === 'error';
        return isCompleted;
      },
      {
        interval: 2000,
        onPolling: (data) => {
          const transformedExperiment = transformExperiment(data);
          setExperiment(transformedExperiment);
          // setCompletedTicks(transformedExperiment.completedTicks);
          setCompletedTicks(transformedExperiment.ticks.length);
          if (onSimulationProgress) {
            onSimulationProgress(
              transformedExperiment.completedTicks,
              transformedExperiment.expectedTicks
            );
          }
        },
        onSuccess: (data) => {
          const transformedExperiment = transformExperiment(data);
          setExperiment(transformedExperiment);
          setRunning(false);
          if (onSimulationCompleted) {
            onSimulationCompleted(transformedExperiment);
          }
        },
        onError: (err) => {
          setError(err.message);
          setRunning(false);
        }
      }
    );
    pollingStopRef.current = stop;
  }, [onSimulationCompleted, onSimulationProgress, stopPolling]);

  // 启动模拟的函数
  const startSimulation = useCallback(async (experimentId: string, expectedTickCount: number) => {
    setLoading(true);
    setError(null);
    try {
      await api.startSimulation(experimentId, expectedTickCount);
      if (onSimulationStarted) onSimulationStarted();
      _startPolling(experimentId);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '启动模拟失败';
      setError(errorMessage);
      setRunning(false);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [onSimulationStarted, _startPolling]);

  // 获取最新的实验数据（如果正在运行，则自动开始轮询）
  const getSimulationData = useCallback(async (experimentId: string) => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.getExperimentData(experimentId);
      const transformedExperiment = transformExperiment(response);

      setExperiment(prevExperiment => {
        if (!isEqual(prevExperiment, transformedExperiment)) {
          return transformedExperiment;
        }
        return prevExperiment;
      });

      // 只有在 tick 数量变化时才更新
      setCurrentTick(prev => transformedExperiment.completedTicks);
      // setCompletedTicks(transformedExperiment.completedTicks);
      setCompletedTicks(transformedExperiment.ticks.length);

      const { status, creatingStatus } = transformedExperiment;
      if (status === 'running' || creatingStatus === 'simulation_running') {
        _startPolling(experimentId);
      } else {
        setRunning(false);
      }

      return transformedExperiment;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '获取模拟数据失败';
      setError(errorMessage);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [_startPolling]);

  // 更新显示的tick
  const updateDisplayTick = useCallback(async (tick: number) => {
    // 这个函数不再需要experimentId，因为它只更新本地状态
    setLoading(true);
    try {
      // await api.updateDisplayTick(experimentId, tick);
      setDisplayTick(tick);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : '更新显示tick失败';
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  }, []);

  // 获取特定tick的数据
  const getTickData = useCallback((tickNumber: number): FrontendTick | null => {
    if (!experiment) return null;

    const tick = experiment.ticks.find(t => t.number === tickNumber);
    return tick || null;
  }, [experiment?.ticks]);

  // 组件卸载时自动停止轮询
  const cleanup = useCallback(() => {
    stopPolling();
  }, [stopPolling]);

  // 根据display tick获取当前应该显示的tick数据
  const currentDisplayTick = experiment?.ticks.find(t => t.number === displayTick) || null;

  return {
    loading,
    running,
    error,
    experiment,
    currentTick,
    displayTick,
    currentDisplayTick,
    completedTicks,
    startSimulation,
    getSimulationData,
    updateDisplayTick,
    getTickData,
    stopPolling,
    cleanup
  };
}

export default useSimulationManager;