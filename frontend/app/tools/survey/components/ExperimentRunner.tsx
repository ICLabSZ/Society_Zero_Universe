'use client';

import React, { useState, useCallback } from 'react';
import { Play, Cog, Rocket } from 'lucide-react';
import { ExperimentConfig, ModelAPIConfig, ExperimentResult, Agent } from '@/app/tools/survey/types';
import { SURVEY_FORMS, EXPERIMENT_TYPES, API_PROVIDERS, AGENT_TEMPLATES } from '@/app/tools/survey/lib/constants';
import { MultiExperimentManager } from '@/app/tools/survey/lib/experiment';
import { AgentManager } from './AgentManager';

interface Props {
  onExperimentComplete?: (result: ExperimentResult) => void;
}

// 默认配置
const DEFAULT_CONFIG: ExperimentConfig = {
  name: `默认实验 - ${new Date().toLocaleString('zh-CN')}`,
  models: ['qwen3-32b'],
  agents: ['young_professional', 'middle_aged_teacher'], // 使用预设智能体
  surveyType: 'acs2019',
  experimentType: 'naive',
  batchSize: 10,
  maxPermutations: 50,
  apiKeys: {},
  sleepTime: 0.1
};

const DEFAULT_API_CONFIG: ModelAPIConfig = {
  name: 'qwen3-32b',
  provider: 'openai',
  apiKey: "123", // 演示用的key
  modelId: 'qwen3-32b',
  baseUrl: "http://172.31.198.66:30000/v1",
  temperature: 1
};

export const ExperimentRunner: React.FC<Props> = ({ onExperimentComplete }) => {
  const [config, setConfig] = useState<ExperimentConfig>({
    name: '',
    models: [],
    agents: [],
    surveyType: 'acs2019',
    experimentType: 'naive',
    batchSize: 10,
    maxPermutations: 50,
    apiKeys: {},
    sleepTime: 0.1
  });

  const [apiConfigs, setApiConfigs] = useState<ModelAPIConfig[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [showConfig, setShowConfig] = useState(true);
  const [selectedProvider, setSelectedProvider] = useState('openai');
  const [tempApiKey, setTempApiKey] = useState('');
  const [tempModelId, setTempModelId] = useState('');
  const [tempBaseUrl, setTempBaseUrl] = useState('');
  const [isStarting, setIsStarting] = useState(false);

  const manager = MultiExperimentManager.getInstance();

  // 一键启动默认实验
  const startDefaultExperiment = useCallback(async () => {
    if (!manager.canStartNewExperiment()) {
      const stats = manager.getStats();
      alert(`无法启动新实验：已达到最大并发数 ${stats.maxConcurrent}。请等待其他实验完成或在多实验管理器中调整设置。`);
      return;
    }

    setIsStarting(true);

    try {
      // 使用预设的智能体
      const defaultAgents = AGENT_TEMPLATES
        .filter(template => DEFAULT_CONFIG.agents.includes(template.id))
        .map(template => ({
          id: template.id,
          name: template.name,
          description: template.description,
          systemPrompt: template.systemPrompt,
          isCustom: false,
          isEnabled: true,
          attributes: template.attributes
        }));

      // 使用演示配置启动实验
      const experimentId = await manager.startExperiment(
        DEFAULT_CONFIG,
        [DEFAULT_API_CONFIG],
        defaultAgents
      );

      alert(`默认实验已成功启动！\n\n实验配置：\n• 模型：Qwen3-32B (演示)\n• 智能体：年轻专业人士、中年教师\n• 调查类型：美国社区调查2019\n• 实验类型：朴素填充\n\n您可以切换到"多实验管理"查看运行进度，或配置更多自定义实验。`);

    } catch (error) {
      console.error('默认实验启动失败:', error);
      alert(`默认实验启动失败: ${error instanceof Error ? error.message : '未知错误'}`);
    } finally {
      setIsStarting(false);
    }
  }, [manager]);

  // 添加API配置
  const addApiConfig = useCallback(() => {
    if (!tempApiKey || !tempModelId) return;

    const newConfig: ModelAPIConfig = {
      name: `${selectedProvider}-${tempModelId}`,
      provider: selectedProvider as 'openai' | 'anthropic',
      apiKey: tempApiKey,
      modelId: tempModelId,
      baseUrl: tempBaseUrl || undefined,
      temperature: 1
    };

    setApiConfigs(prev => [...prev, newConfig]);
    setConfig(prev => ({
      ...prev,
      models: [...prev.models, newConfig.name],
      apiKeys: { ...prev.apiKeys, [newConfig.name]: tempApiKey }
    }));

    setTempApiKey('');
    setTempModelId('');
    setTempBaseUrl('');
  }, [selectedProvider, tempApiKey, tempModelId, tempBaseUrl]);

  // 移除API配置
  const removeApiConfig = useCallback((name: string) => {
    setApiConfigs(prev => prev.filter(config => config.name !== name));
    setConfig(prev => ({
      ...prev,
      models: prev.models.filter(model => model !== name),
      apiKeys: Object.fromEntries(
        Object.entries(prev.apiKeys).filter(([key]) => key !== name)
      )
    }));
  }, []);

  // 开始实验
  const startExperiment = useCallback(async () => {
    if (!config.name.trim()) {
      alert('请输入实验名称');
      return;
    }

    if (apiConfigs.length === 0) {
      alert('请至少添加一个模型配置');
      return;
    }

    if (config.agents.length === 0) {
      alert('请至少选择一个智能体');
      return;
    }

    // 检查是否可以启动新实验
    if (!manager.canStartNewExperiment()) {
      const stats = manager.getStats();
      alert(`无法启动新实验：已达到最大并发数 ${stats.maxConcurrent}。请等待其他实验完成或在多实验管理器中调整设置。`);
      return;
    }

    setIsStarting(true);

    try {
      // 获取自定义智能体
      const customAgents = agents.filter(agent => agent.isCustom && config.agents.includes(agent.id));

      // 使用多实验管理器启动实验
      const experimentId = await manager.startExperiment(config, apiConfigs, customAgents);

      // 实验成功启动提示
      alert(`实验"${config.name}"已成功启动！\n\n您可以：\n• 继续配置并启动更多实验\n• 切换到"多实验管理"查看所有运行中的实验\n• 切换到"数据分析"等待实验完成`);

      // 重置配置以便启动下一个实验
      setConfig(prev => ({ ...prev, name: '', agents: [] }));
      setShowConfig(true);

    } catch (error) {
      console.error('实验启动失败:', error);
      alert(`实验启动失败: ${error instanceof Error ? error.message : '未知错误'}`);
    } finally {
      setIsStarting(false);
    }
  }, [config, apiConfigs, agents, manager]);

  const stats = manager.getStats();

  return (
    <div className="space-y-6">
      {/* 一键启动区域 */}
      <div className="bg-gradient-to-r from-blue-50 to-purple-50 border border-blue-200 rounded-lg p-6">
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <h3 className="text-lg font-semibold text-blue-800 mb-2">
              🚀 一键启动默认实验
            </h3>
            <p className="text-blue-700 text-sm mb-4">
              使用预设配置快速启动实验，无需复杂设置。包含常用智能体和调查问题，适合新手用户体验。
            </p>
            <div className="bg-white/60 rounded-md p-3 text-xs text-gray-600">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                <div><strong>模型:</strong> Qwen3-32B (演示)</div>
                <div><strong>智能体:</strong> 年轻专业人士、中年教师</div>
                <div><strong>调查:</strong> 美国社区调查2019</div>
                <div><strong>类型:</strong> 朴素填充</div>
              </div>
            </div>
          </div>
          <div className="ml-6">
            <button
              onClick={startDefaultExperiment}
              disabled={isStarting || !manager.canStartNewExperiment()}
              className="flex items-center px-6 py-3 bg-gradient-to-r from-blue-600 to-purple-600 text-white font-medium rounded-lg hover:from-blue-700 hover:to-purple-700 disabled:from-gray-400 disabled:to-gray-500 shadow-lg transform transition-all duration-200 hover:scale-105"
            >
              <Rocket className="w-5 h-5 mr-2" />
              {isStarting ? '启动中...' : '一键启动'}
            </button>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-semibold text-gray-900">自定义实验配置</h2>
          <p className="text-sm text-gray-500 mt-1">
            高级用户可以自定义实验参数 ({stats.running}/{stats.maxConcurrent} 运行中)
          </p>
        </div>
          <div className="flex space-x-2">
            <button
              onClick={() => setShowConfig(!showConfig)}
              className="flex items-center px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700"
            >
              <Cog className="w-4 h-4 mr-2" />
              {showConfig ? '隐藏配置' : '显示配置'}
            </button>
            <button
              onClick={startExperiment}
              disabled={!config.name.trim() || apiConfigs.length === 0 || config.agents.length === 0 || isStarting || !manager.canStartNewExperiment()}
              className="flex items-center px-6 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:bg-gray-400"
            >
              <Play className="w-4 h-4 mr-2" />
              {isStarting ? '启动中...' : '启动自定义实验'}
            </button>
          </div>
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

        {showConfig && (
          <div className="bg-white rounded-lg border border-gray-200 p-6 space-y-6">
            {/* 基础配置 */}
            <div className="space-y-4">
              {/* 实验名称 */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  实验名称 <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={config.name}
                  onChange={(e) => setConfig(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="输入实验名称，例如：GPT-4 vs Claude 调查实验"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="text-xs text-gray-500 mt-1">
                  实验名称将用于标识实验结果和导出文件。支持运行多个同名实验。
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    调查类型
                  </label>
                  <select
                    value={config.surveyType}
                    onChange={(e) => setConfig(prev => ({ ...prev, surveyType: e.target.value as any }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {Object.entries(SURVEY_FORMS).map(([key, form]) => (
                      <option key={key} value={key}>{form.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    实验类型
                  </label>
                  <select
                    value={config.experimentType}
                    onChange={(e) => setConfig(prev => ({ ...prev, experimentType: e.target.value as any }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {EXPERIMENT_TYPES.map(type => (
                      <option key={type.value} value={type.value}>
                        {type.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-gray-500 mt-1">
                    {EXPERIMENT_TYPES.find(t => t.value === config.experimentType)?.description}
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    批处理大小
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={config.batchSize}
                    onChange={(e) => setConfig(prev => ({ ...prev, batchSize: parseInt(e.target.value) }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    API调用间隔 (秒)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={config.sleepTime}
                    onChange={(e) => setConfig(prev => ({ ...prev, sleepTime: parseFloat(e.target.value) }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>

            {/* 模型配置 */}
            <div>
              <h3 className="text-lg font-medium text-gray-900 mb-4">模型配置</h3>

              <div className="grid grid-cols-1 gap-4 mb-4">
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      API提供商
                    </label>
                    <select
                      value={selectedProvider}
                      onChange={(e) => setSelectedProvider(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {API_PROVIDERS.map(provider => (
                        <option key={provider.value} value={provider.value}>
                          {provider.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      模型ID
                    </label>
                    <input
                      type="text"
                      value={tempModelId}
                      onChange={(e) => setTempModelId(e.target.value)}
                      placeholder="例如: gpt-4"
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Base URL <span className="text-gray-500">(可选)</span>
                    </label>
                    <input
                      type="url"
                      value={tempBaseUrl}
                      onChange={(e) => setTempBaseUrl(e.target.value)}
                      placeholder="例如: https://api.example.com/v1"
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      API密钥
                    </label>
                    <input
                      type="password"
                      value={tempApiKey}
                      onChange={(e) => setTempApiKey(e.target.value)}
                      placeholder="输入API密钥"
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div className="flex items-end">
                    <button
                      onClick={addApiConfig}
                      disabled={!tempApiKey || !tempModelId}
                      className="w-full px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:bg-gray-400"
                    >
                      添加模型
                    </button>
                  </div>
                </div>

                {/* 说明文字 */}
                <div className="text-xs text-gray-500 space-y-1">
                  <p>• <strong>Base URL</strong>: 可选，用于自定义API端点或使用代理服务</p>
                  <p>• <strong>OpenAI默认</strong>: https://api.openai.com/v1</p>
                  <p>• <strong>Anthropic默认</strong>: https://api.anthropic.com</p>
                </div>
              </div>

              {/* 已配置的模型列表 */}
              {apiConfigs.length > 0 && (
                <div className="bg-gray-50 rounded-lg p-4">
                  <h4 className="text-sm font-medium text-gray-700 mb-2">已配置的模型:</h4>
                  <div className="space-y-2">
                    {apiConfigs.map((apiConfig) => (
                      <div key={apiConfig.name} className="flex items-center justify-between bg-white rounded p-3">
                        <div className="flex-1">
                          <div>
                            <span className="font-medium text-gray-900">{apiConfig.name}</span>
                            <span className="text-sm text-gray-500 ml-2">
                              ({apiConfig.provider} - {apiConfig.modelId})
                            </span>
                          </div>
                          {apiConfig.baseUrl && (
                            <div className="text-xs text-gray-500 mt-1">
                              Base URL: {apiConfig.baseUrl}
                            </div>
                          )}
                        </div>
                        <button
                          onClick={() => removeApiConfig(apiConfig.name)}
                          className="text-red-600 hover:text-red-700 text-sm ml-4"
                        >
                          移除
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 智能体配置 */}
            <div>
              <AgentManager
                selectedAgents={config.agents}
                onAgentsChange={(selectedAgentIds, allAgents) => {
                  setConfig(prev => ({ ...prev, agents: selectedAgentIds }));
                  setAgents(allAgents);
                }}
              />
            </div>

            {/* 问题预览 */}
            <div>
              <h3 className="text-lg font-medium text-gray-900 mb-4">问题预览</h3>
              <div className="bg-gray-50 rounded-lg p-4">
                <p className="text-sm text-gray-600 mb-2">
                  当前调查包含 {SURVEY_FORMS[config.surveyType].questions.length} 个问题
                </p>
                <div className="text-xs text-gray-500">
                  {SURVEY_FORMS[config.surveyType].questions.slice(0, 3).map((q: any) => (
                    <div key={q.key} className="mb-1">
                      <strong>{q.key}:</strong> {q.text}
                    </div>
                  ))}
                  {SURVEY_FORMS[config.surveyType].questions.length > 3 && (
                    <div>... 还有 {SURVEY_FORMS[config.surveyType].questions.length - 3} 个问题</div>
                  )}
                </div>
              </div>
            </div>

            {/* 多实验提示 */}
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
              <div className="flex">
                <div className="ml-3">
                  <h3 className="text-sm font-medium text-blue-800">多实验并发运行</h3>
                  <div className="text-sm text-blue-700 mt-1 space-y-1">
                    <p>• 您可以同时运行多个不同配置的实验</p>
                    <p>• 实验启动后将在后台运行，您可以继续配置新实验</p>
                    <p>• 在"多实验管理"页面查看所有运行中的实验</p>
                    <p>• 当前并发限制: {stats.maxConcurrent} 个实验</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
    </div>
  );
};