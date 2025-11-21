'use client';

import React, { useState, useCallback } from 'react';
import {
  ExperimentConfig,
  ModelAPIConfig,
  ExperimentResult,
  Agent
} from '@/app/tools/survey/types';
import { MultiExperimentManager } from '@/app/tools/survey/lib/experiment';
import { StepExperimentConfig } from './StepExperimentConfig';

interface Props {
  onExperimentComplete?: (result: ExperimentResult) => void;
}


export const ExperimentRunner: React.FC<Props> = ({ onExperimentComplete }) => {
  const [isStarting, setIsStarting] = useState(false);
  const [stepConfig, setStepConfig] = useState<ExperimentConfig | null>(null);
  const [stepApiConfigs, setStepApiConfigs] = useState<ModelAPIConfig[]>([]);
  const [stepAgents, setStepAgents] = useState<Agent[]>([]);

  const manager = MultiExperimentManager.getInstance();

  // 处理步骤配置变化
  const handleStepConfigChange = useCallback((newConfig: ExperimentConfig, newApiConfigs: ModelAPIConfig[], newAgents: Agent[]) => {
    setStepConfig(newConfig);
    setStepApiConfigs(newApiConfigs);
    setStepAgents(newAgents);
  }, []);

  // 处理步骤启动实验
  const handleStepExperimentStart = useCallback(async (experimentConfig: ExperimentConfig) => {
    if (!experimentConfig.name.trim()) {
      alert('请输入实验名称');
      return;
    }

    if (stepApiConfigs.length === 0) {
      alert('请至少添加一个模型配置');
      return;
    }

    if (experimentConfig.models.length === 0) {
      alert('请至少选择一个模型来启动实验');
      return;
    }

    if (experimentConfig.agents.length === 0) {
      alert('请至少选择一个智能体');
      return;
    }

    if (!manager.canStartNewExperiment()) {
      const stats = manager.getStats();
      alert(`无法启动新实验：已达到最大并发数 ${stats.maxConcurrent}。请等待其他实验完成或在多实验管理器中调整设置。`);
      return;
    }

    setIsStarting(true);

    try {
      const customAgents = stepAgents.filter(agent => agent.isCustom && experimentConfig.agents.includes(agent.id));
      const selectedApiConfigs = stepApiConfigs.filter(apiConfig => experimentConfig.models.includes(apiConfig.name));

      const experimentId = await manager.startExperiment(experimentConfig, selectedApiConfigs, customAgents);

      alert(`实验"${experimentConfig.name}"已成功启动！\n\n您可以：\n• 继续配置并启动更多实验\n• 切换到"多实验管理"查看所有运行中的实验\n• 切换到"数据分析"等待实验完成`);

    } catch (error) {
      console.error('实验启动失败:', error);
      alert(`实验启动失败: ${error instanceof Error ? error.message : '未知错误'}`);
    } finally {
      setIsStarting(false);
    }
  }, [stepApiConfigs, stepAgents, manager]);

  const stats = manager.getStats();

  return (
    <div className="space-y-6">
      {/* 简化的标题 */}
      <div className="mb-6">
        <h2 className="text-xl font-semibold text-gray-900">实验配置</h2>
        <p className="text-sm text-gray-500 mt-1">
          配置您的实验参数 ({stats.running}/{stats.maxConcurrent} 运行中)
        </p>
      </div>

      {/* 并发状态提示 */}
      {!manager.canStartNewExperiment() && (
        <div className="mb-6 bg-yellow-50 border border-yellow-200 rounded-lg p-4">
          <div className="flex items-center">
            <div className="flex-shrink-0">
              <svg className="h-5 w-5 text-yellow-400" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
            </div>
            <div className="ml-3">
              <h3 className="text-sm font-medium text-yellow-800">已达到最大并发数</h3>
              <p className="text-sm text-yellow-700 mt-1">
                当前正在运行 {stats.running} 个实验，已达到最大并发数 {stats.maxConcurrent}。
                请等待其他实验完成或在多实验管理器中调整并发数设置。
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 分步配置视图 */}
      <StepExperimentConfig
        onExperimentComplete={handleStepExperimentStart}
        onConfigChange={handleStepConfigChange}
        canStartNewExperiment={manager.canStartNewExperiment()}
        isStarting={isStarting}
      />
    </div>
  );
};