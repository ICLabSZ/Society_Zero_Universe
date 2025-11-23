'use client';

import React, { useState, useCallback } from 'react';
import { CheckCircle, Circle, Play, Upload, ChevronDown, ChevronRight } from 'lucide-react';
import {
  ExperimentConfig,
  ModelAPIConfig,
  Agent,
  CustomSurveyData
} from '@/app/tools/survey/types';
import { SURVEY_FORMS, EXPERIMENT_TYPES, API_PROVIDERS } from '@/app/tools/survey/lib/constants';
import { MultiExperimentManager } from '@/app/tools/survey/lib/experiment';
import { AgentManager } from './AgentManager';
import { CustomSurveyUploader } from './CustomSurveyUploader';

interface Props {
  onExperimentComplete?: (result: any) => void;
  onConfigChange?: (config: ExperimentConfig, apiConfigs: ModelAPIConfig[], agents: Agent[]) => void;
  canStartNewExperiment?: boolean;
  isStarting?: boolean;
}

interface Step {
  id: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  isCompleted: boolean;
  isCurrent: boolean;
}

export const StepExperimentConfig: React.FC<Props> = ({
  onExperimentComplete,
  onConfigChange,
  canStartNewExperiment = true,
  isStarting = false
}) => {
  const [currentStep, setCurrentStep] = useState(0);
  const [config, setConfig] = useState<ExperimentConfig>({
    name: '',
    models: [],
    agents: [],
    surveyType: '',
    experimentType: 'naive',
    batchSize: 10,
    maxPermutations: 50,
    apiKeys: {},
    sleepTime: 0.1
  });

  const [apiConfigs, setApiConfigs] = useState<ModelAPIConfig[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [selectedProvider, setSelectedProvider] = useState('openai');
  const [tempApiKey, setTempApiKey] = useState('');
  const [tempModelId, setTempModelId] = useState('');
  const [tempBaseUrl, setTempBaseUrl] = useState('');
  const [showCustomUpload, setShowCustomUpload] = useState(false);
  const [customSurvey, setCustomSurvey] = useState<CustomSurveyData | null>(null);
  const [expandedSteps, setExpandedSteps] = useState<number[]>([0]); // 默认展开第一步
  const [experimentNameError, setExperimentNameError] = useState<string>(''); // 实验名错误提示
  const [editingApiConfig, setEditingApiConfig] = useState<ModelAPIConfig | null>(null); // 正在编辑的API配置

  const manager = MultiExperimentManager.getInstance();

  // 验证实验名是否重复
  const validateExperimentName = useCallback((name: string): string => {
    const trimmedName = name.trim();

    if (!trimmedName) {
      return '';
    }

    if (manager.isExperimentNameExists(trimmedName)) {
      return '实验名已存在，请使用不同的名称';
    }

    return '';
  }, [manager]);

  // 处理实验名变化
  const handleExperimentNameChange = useCallback((value: string) => {
    setConfig(prev => ({ ...prev, name: value }));
    setExperimentNameError(validateExperimentName(value));
  }, [validateExperimentName]);

  // 加载用户保存的API配置
  React.useEffect(() => {
    const savedConfigs = manager.getSavedApiConfigs();
    if (savedConfigs.length > 0) {
      setApiConfigs(savedConfigs);
      setConfig(prev => ({
        ...prev,
        models: [],
        apiKeys: Object.fromEntries(savedConfigs.map(config => [config.name, config.apiKey]))
      }));
    }
  }, [manager]);

  // 监听配置变化并通知父组件
  React.useEffect(() => {
    onConfigChange?.(config, apiConfigs, agents);
  }, [config, apiConfigs, agents, onConfigChange]);

  // 处理自定义问卷上传
  const handleCustomSurveyUpload = useCallback((surveyData: CustomSurveyData) => {
    setCustomSurvey(surveyData);
    setConfig(prev => ({ ...prev, surveyType: 'custom', customSurveyData: surveyData }));
    setShowCustomUpload(false);
  }, []);

  // 重置自定义问卷
  const handleResetCustomSurvey = useCallback(() => {
    setCustomSurvey(null);
    setConfig(prev => ({ ...prev, surveyType: '', customSurveyData: undefined }));
  }, []);

  // 切换步骤展开状态
  const toggleStepExpansion = useCallback((stepIndex: number) => {
    setExpandedSteps(prev =>
      prev.includes(stepIndex)
        ? prev.filter(i => i !== stepIndex)
        : [...prev, stepIndex]
    );
  }, []);

  // 添加或更新API配置
  const saveApiConfig = useCallback(async () => {
    if (!tempApiKey || !tempModelId || !tempBaseUrl) return;

    const configData: ModelAPIConfig = {
      name: editingApiConfig ? editingApiConfig.name : `${selectedProvider}-${tempModelId}`,
      provider: selectedProvider as 'openai' | 'anthropic',
      apiKey: tempApiKey,
      modelId: tempModelId,
      baseUrl: tempBaseUrl,
      temperature: 1
    };

    let updatedConfigs: ModelAPIConfig[];
    if (editingApiConfig) {
      // 更新现有配置
      updatedConfigs = apiConfigs.map(config =>
        config.name === editingApiConfig.name ? configData : config
      );
    } else {
      // 添加新配置
      updatedConfigs = [...apiConfigs, configData];
    }

    setApiConfigs(updatedConfigs);
    setConfig(prev => ({
      ...prev,
      models: prev.models,
      apiKeys: { ...prev.apiKeys, [configData.name]: tempApiKey }
    }));

    await manager.saveApiConfigs(updatedConfigs);

    // 清空表单
    setTempApiKey('');
    setTempModelId('');
    setTempBaseUrl('');
    setEditingApiConfig(null);
  }, [editingApiConfig, selectedProvider, tempApiKey, tempModelId, tempBaseUrl, apiConfigs, manager]);

  // 开始编辑API配置
  const startEditApiConfig = useCallback((config: ModelAPIConfig) => {
    setEditingApiConfig(config);
    setSelectedProvider(config.provider);
    setTempApiKey(config.apiKey);
    setTempModelId(config.modelId);
    setTempBaseUrl(config.baseUrl || '');
  }, []);

  // 取消编辑
  const cancelEditApiConfig = useCallback(() => {
    setEditingApiConfig(null);
    setTempApiKey('');
    setTempModelId('');
    setTempBaseUrl('');
    setSelectedProvider('openai');
  }, []);

  // 移除API配置
  const removeApiConfig = useCallback(async (name: string) => {
    const updatedConfigs = apiConfigs.filter(config => config.name !== name);
    setApiConfigs(updatedConfigs);
    setConfig(prev => ({
      ...prev,
      models: prev.models.filter(model => model !== name),
      apiKeys: Object.fromEntries(
        Object.entries(prev.apiKeys).filter(([key]) => key !== name)
      )
    }));
    await manager.saveApiConfigs(updatedConfigs);
  }, [apiConfigs, manager]);

  // 检查步骤完成状态
  const isStepCompleted = useCallback((stepIndex: number) => {
    switch (stepIndex) {
      case 0: // 基本信息
        return config.name.trim() && config.surveyType && config.experimentType && !experimentNameError;
      case 1: // 模型配置
        return config.models.length > 0;
      case 2: // 智能体配置
        return config.agents.length > 0;
      case 3: // 配置确认
        return true; // 总是完成的
      default:
        return false;
    }
  }, [config, experimentNameError]);

  // 计算步骤列表
  const steps: Step[] = [
    {
      id: 'basic',
      title: '基本信息',
      description: '设置实验名称和基本参数',
      icon: <Circle className="w-5 h-5" />,
      isCompleted: isStepCompleted(0),
      isCurrent: currentStep === 0
    },
    {
      id: 'models',
      title: '模型配置',
      description: '添加并选择要使用的AI模型',
      icon: <Circle className="w-5 h-5" />,
      isCompleted: isStepCompleted(1),
      isCurrent: currentStep === 1
    },
    {
      id: 'agents',
      title: '智能体配置',
      description: '选择或创建实验智能体',
      icon: <Circle className="w-5 h-5" />,
      isCompleted: isStepCompleted(2),
      isCurrent: currentStep === 2
    },
    {
      id: 'confirm',
      title: '配置确认',
      description: '预览并启动实验',
      icon: <Circle className="w-5 h-5" />,
      isCompleted: isStepCompleted(3),
      isCurrent: currentStep === 3
    }
  ];

  // 手机端的步骤数量（不包含配置确认）
  const mobileStepsCount = 3;
  const mobileCompletedCount = steps.slice(0, 3).filter(s => s.isCompleted).length;

  // 渲染当前步骤的内容
  const renderStepContent = () => {
    switch (currentStep) {
      case 0: // 基本信息
        return (
          <div className="space-y-6">
            <div>
              <h3 className="text-lg font-medium text-gray-900 mb-4">实验基本信息</h3>

              <div className="space-y-4">
                {/* 实验名称 */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    实验名称 <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={config.name}
                    onChange={(e) => handleExperimentNameChange(e.target.value)}
                    placeholder="输入实验名称，例如：GPT-4 vs Claude 调查实验"
                    className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 ${
                      experimentNameError ? 'border-red-500' : 'border-gray-300'
                    }`}
                  />
                  {experimentNameError && (
                    <p className="text-xs text-red-600 mt-1">
                      {experimentNameError}
                    </p>
                  )}
                  {!experimentNameError && (
                    <p className="text-xs text-gray-500 mt-1">
                      实验名称将用于标识实验结果和导出文件
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* 调查类型 */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      调查类型 <span className="text-red-500">*</span>
                    </label>
                    <div className="space-y-2">
                      <select
                        value={config.surveyType}
                        onChange={(e) => {
                          const newSurveyType = e.target.value as any;
                          if (newSurveyType === 'custom') {
                            setShowCustomUpload(true);
                          } else {
                            setConfig(prev => ({ ...prev, surveyType: newSurveyType, customSurveyData: undefined }));
                            setCustomSurvey(null);
                          }
                        }}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">请选择调查类型</option>
                        {Object.entries(SURVEY_FORMS).map(([key, form]) => (
                          <option key={key} value={key}>{form.name}</option>
                        ))}
                        <option value="custom">自定义问卷</option>
                      </select>

                      {config.surveyType === 'custom' && (
                        <div className="flex items-center justify-between bg-blue-50 border border-blue-200 rounded-md p-3">
                          <div className="flex-1">
                            <p className="text-sm text-blue-800 font-medium">
                              {customSurvey ? customSurvey.name : '请上传自定义问卷'}
                            </p>
                            {customSurvey && (
                              <p className="text-xs text-blue-600">
                                {customSurvey.questions.length} 个问题
                              </p>
                            )}
                          </div>
                          <div className="flex items-center space-x-2">
                            {customSurvey && (
                              <button
                                onClick={handleResetCustomSurvey}
                                className="text-xs text-red-600 hover:text-red-700"
                              >
                                重置
                              </button>
                            )}
                            <button
                              onClick={() => setShowCustomUpload(true)}
                              className="flex items-center text-xs px-2 py-1 bg-blue-600 text-white rounded hover:bg-blue-700"
                            >
                              <Upload className="w-3 h-3 mr-1" />
                              {customSurvey ? '更换' : '上传'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 实验类型 */}
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      实验类型 <span className="text-red-500">*</span>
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

                  {/* 批处理大小 */}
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

                  {/* API调用间隔 */}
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
            </div>
          </div>
        );

      case 1: // 模型配置
        return (
          <div className="space-y-6">
            <div>
              <h3 className="text-lg font-medium text-gray-900 mb-4">模型配置</h3>

              <div className="space-y-4">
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
                      Base URL
                    </label>
                    <input
                      type="url"
                      value={tempBaseUrl}
                      onChange={(e) => setTempBaseUrl(e.target.value)}
                      placeholder="必填，例如: https://api.example.com/v1"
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

                  <div className="flex items-end space-x-2">
                    <button
                      onClick={saveApiConfig}
                      disabled={!tempApiKey || !tempModelId || !tempBaseUrl}
                      className="flex-1 px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:bg-gray-400"
                    >
                      {editingApiConfig ? '更新模型' : '添加模型'}
                    </button>
                    {editingApiConfig && (
                      <button
                        onClick={cancelEditApiConfig}
                        className="px-4 py-2 bg-gray-500 text-white rounded-md hover:bg-gray-600"
                      >
                        取消
                      </button>
                    )}
                  </div>
                </div>

                {apiConfigs.length === 0 ? (
                  <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                    <div className="flex items-center">
                      <div className="flex-shrink-0">
                        <svg className="h-5 w-5 text-yellow-400" viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                        </svg>
                      </div>
                      <div className="ml-3">
                        <h3 className="text-sm font-medium text-yellow-800">还没有配置任何模型</h3>
                        <div className="mt-1 text-sm text-yellow-700">
                          <p>请使用上方的表单添加您的API模型配置</p>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {apiConfigs.map((apiConfig) => (
                      <div key={apiConfig.name} className="flex items-center justify-between bg-white rounded p-3 border border-gray-200 hover:bg-gray-50">
                        <div className="flex items-center flex-1 cursor-pointer" onClick={() => startEditApiConfig(apiConfig)}>
                          <input
                            type="checkbox"
                            id={`model-${apiConfig.name}`}
                            checked={config.models.includes(apiConfig.name)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setConfig(prev => ({
                                  ...prev,
                                  models: [...prev.models, apiConfig.name]
                                }));
                              } else {
                                setConfig(prev => ({
                                  ...prev,
                                  models: prev.models.filter(model => model !== apiConfig.name)
                                }));
                              }
                            }}
                            className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded mr-3"
                            onClick={(e) => e.stopPropagation()}
                          />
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
                        </div>
                        <div className="flex items-center space-x-2">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              startEditApiConfig(apiConfig);
                            }}
                            className="text-blue-600 hover:text-blue-700 text-sm"
                          >
                            编辑
                          </button>
                          <button
                            onClick={async (e) => {
                              e.stopPropagation();
                              setConfig(prev => ({
                                ...prev,
                                models: prev.models.filter(model => model !== apiConfig.name)
                              }));
                              await removeApiConfig(apiConfig.name);
                            }}
                            className="text-red-600 hover:text-red-700 text-sm"
                          >
                            移除
                          </button>
                        </div>
                      </div>
                    ))}
                    {config.models.length === 0 && (
                      <p className="text-sm text-yellow-600 mt-2">
                        ⚠️ 请至少选择一个模型来启动实验
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        );

      case 2: // 智能体配置
        return (
          <div className="space-y-6">
            <div>
              <h3 className="text-lg font-medium text-gray-900 mb-4">智能体配置</h3>
              <AgentManager
                selectedAgents={config.agents}
                onAgentsChange={(selectedAgentIds, allAgents) => {
                  setConfig(prev => ({ ...prev, agents: selectedAgentIds }));
                  setAgents(allAgents);
                }}
              />
            </div>
          </div>
        );

      case 3: // 配置确认
        return (
          <div className="space-y-6">
            <div>
              <h3 className="text-lg font-medium text-gray-900 mb-4">配置确认</h3>

              <div className="bg-gray-50 rounded-lg p-6 space-y-4">
                <div>
                  <h4 className="font-medium text-gray-900 mb-2">实验配置摘要</h4>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <span className="font-medium">实验名称:</span> {config.name || '未命名'}
                    </div>
                    <div>
                      <span className="font-medium">调查类型:</span> {SURVEY_FORMS[config.surveyType]?.name || '自定义问卷'}
                    </div>
                    <div>
                      <span className="font-medium">实验类型:</span> {EXPERIMENT_TYPES.find(t => t.value === config.experimentType)?.label}
                    </div>
                    <div>
                      <span className="font-medium">批处理大小:</span> {config.batchSize}
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="font-medium text-gray-900 mb-2">选择的模型 ({config.models.length})</h4>
                  <div className="space-y-1 text-sm">
                    {config.models.map(modelName => {
                      const apiConfig = apiConfigs.find(c => c.name === modelName);
                      return (
                        <div key={modelName} className="flex items-center">
                          <div className="w-2 h-2 bg-green-500 rounded-full mr-2"></div>
                          {modelName} ({apiConfig?.provider} - {apiConfig?.modelId})
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h4 className="font-medium text-gray-900 mb-2">选择的智能体 ({config.agents.length})</h4>
                  <div className="space-y-1 text-sm">
                    {config.agents.map(agentId => {
                      const agent = agents.find(a => a.id === agentId);
                      return (
                        <div key={agentId} className="flex items-center">
                          <div className="w-2 h-2 bg-blue-500 rounded-full mr-2"></div>
                          {agent?.name || agentId}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="mt-6 flex justify-center">
                <button
                  onClick={() => {
                    // 启动实验的逻辑将在父组件中处理
                    onExperimentComplete?.(config);
                  }}
                  disabled={!config.name.trim() || config.models.length === 0 || config.agents.length === 0 || isStarting || !canStartNewExperiment || !!experimentNameError}
                  className="flex items-center px-8 py-3 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 disabled:bg-gray-400 shadow-lg"
                >
                  <Play className="w-5 h-5 mr-2" />
                  {isStarting ? '启动中...' : '启动实验'}
                </button>
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  // 为移动端渲染特定步骤的内容（不包含标题）
  const renderSpecificStepContent = (stepIndex: number) => {
    switch (stepIndex) {
      case 0: // 基本信息 - 简化版本
        return (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                实验名称 <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={config.name}
                onChange={(e) => handleExperimentNameChange(e.target.value)}
                placeholder="输入实验名称"
                className={`w-full px-3 py-2 border rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm ${
                  experimentNameError ? 'border-red-500' : 'border-gray-300'
                }`}
              />
              {experimentNameError && (
                <p className="text-xs text-red-600 mt-1">
                  {experimentNameError}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  调查类型
                </label>
                <select
                  value={config.surveyType}
                  onChange={(e) => {
                    const newSurveyType = e.target.value as any;
                    if (newSurveyType === 'custom') {
                      setShowCustomUpload(true);
                    } else {
                      setConfig(prev => ({ ...prev, surveyType: newSurveyType, customSurveyData: undefined }));
                      setCustomSurvey(null);
                    }
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                >
                  <option value="">请选择调查类型</option>
                  {Object.entries(SURVEY_FORMS).map(([key, form]) => (
                    <option key={key} value={key}>{form.name}</option>
                  ))}
                  <option value="custom">自定义问卷</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  实验类型
                </label>
                <select
                  value={config.experimentType}
                  onChange={(e) => setConfig(prev => ({ ...prev, experimentType: e.target.value as any }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                >
                  {EXPERIMENT_TYPES.map(type => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {config.surveyType === 'custom' && (
              <div className="flex items-center justify-between bg-blue-50 border border-blue-200 rounded-md p-3">
                <div className="flex-1">
                  <p className="text-sm text-blue-800 font-medium">
                    {customSurvey ? customSurvey.name : '请上传自定义问卷'}
                  </p>
                  {customSurvey && (
                    <p className="text-xs text-blue-600">
                      {customSurvey.questions.length} 个问题
                    </p>
                  )}
                </div>
                <button
                  onClick={() => setShowCustomUpload(true)}
                  className="flex items-center text-xs px-2 py-1 bg-blue-600 text-white rounded hover:bg-blue-700"
                >
                  <Upload className="w-3 h-3 mr-1" />
                  {customSurvey ? '更换' : '上传'}
                </button>
              </div>
            )}
          </div>
        );

      case 1: // 模型配置 - 简化版本
        return (
          <div className="space-y-4">
            <div className="max-h-64 overflow-y-auto pr-2 space-y-3">
              {apiConfigs.length === 0 ? (
                <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                  <p className="text-sm text-yellow-800">
                    还没有配置任何模型，请在下方添加您的API模型配置
                  </p>
                </div>
              ) : (
                apiConfigs.map((apiConfig) => (
                  <div key={apiConfig.name} className="border border-gray-200 rounded-lg p-3">
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center">
                        <input
                          type="checkbox"
                          id={`mobile-model-${apiConfig.name}`}
                          checked={config.models.includes(apiConfig.name)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setConfig(prev => ({
                                ...prev,
                                models: [...prev.models, apiConfig.name]
                              }));
                            } else {
                              setConfig(prev => ({
                                ...prev,
                                models: prev.models.filter(model => model !== apiConfig.name)
                              }));
                            }
                          }}
                          className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded mr-3"
                        />
                        <div>
                          <div className="font-medium text-sm text-gray-900">{apiConfig.name}</div>
                          <div className="text-xs text-gray-500">
                            {apiConfig.provider} - {apiConfig.modelId}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {config.models.length === 0 && apiConfigs.length > 0 && (
              <p className="text-sm text-yellow-600">
                ⚠️ 请至少选择一个模型
              </p>
            )}

            {/* 简化的添加模型表单 */}
            <div className="border-t pt-3">
              <p className="text-sm font-medium text-gray-700 mb-2">快速添加模型</p>
              <div className="space-y-2">
                <input
                  type="text"
                  value={tempModelId}
                  onChange={(e) => setTempModelId(e.target.value)}
                  placeholder="模型ID (如: gpt-4)"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                />
                <input
                  type="password"
                  value={tempApiKey}
                  onChange={(e) => setTempApiKey(e.target.value)}
                  placeholder="API密钥"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                />
                <input
                  type="text"
                  value={tempBaseUrl}
                  onChange={(e) => setTempBaseUrl(e.target.value)}
                  placeholder="Base URL (必填，API地址)"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                />
                <button
                  onClick={saveApiConfig}
                  disabled={!tempApiKey || !tempModelId || !tempBaseUrl}
                  className="w-full px-3 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:bg-gray-400 text-sm"
                >
                  {editingApiConfig ? '更新模型' : '添加模型'}
                </button>
                {editingApiConfig && (
                  <button
                    onClick={cancelEditApiConfig}
                    className="w-full px-3 py-2 bg-gray-500 text-white rounded-md hover:bg-gray-600 text-sm"
                  >
                    取消
                  </button>
                )}
              </div>
            </div>
          </div>
        );

      case 2: // 智能体配置 - 简化版本
        return (
          <div className="space-y-4">
            <div className="max-h-96 overflow-y-auto pr-2">
              <AgentManager
                selectedAgents={config.agents}
                onAgentsChange={(selectedAgentIds, allAgents) => {
                  setConfig(prev => ({ ...prev, agents: selectedAgentIds }));
                  setAgents(allAgents);
                }}
              />
            </div>
            {config.agents.length === 0 && (
              <p className="text-sm text-yellow-600 sticky bottom-0 bg-white py-2 border-t">
                ⚠️ 请至少选择一个智能体
              </p>
            )}
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <>
      {/* 桌面端：左右分栏布局 */}
      <div className="hidden sm:block bg-white rounded-lg border border-gray-200 overflow-hidden">
        <div className="flex">
          {/* 左侧步骤导航 */}
          <div className="w-80 bg-gray-50 border-r border-gray-200 p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-6">配置步骤</h3>

            <div className="space-y-4">
              {steps.map((step, index) => (
                <div key={step.id} className="flex items-start">
                  <button
                    onClick={() => setCurrentStep(index)}
                    className={`flex items-start text-left group transition-colors ${
                      step.isCurrent ? 'text-blue-600' : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    <div className="mr-3 mt-0.5">
                      {step.isCompleted ? (
                        <CheckCircle className="w-5 h-5 text-green-500" />
                      ) : step.isCurrent ? (
                        <div className="w-5 h-5 bg-blue-600 rounded-full flex items-center justify-center">
                          <div className="w-2 h-2 bg-white rounded-full"></div>
                        </div>
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                    </div>
                    <div className="flex-1">
                      <div className="font-medium">{step.title}</div>
                      <div className="text-sm text-gray-500 mt-0.5">{step.description}</div>
                    </div>
                  </button>
                </div>
              ))}
            </div>

            {/* 进度指示器 */}
            <div className="mt-8">
              <div className="flex items-center justify-between text-sm text-gray-600 mb-2">
                <span>进度</span>
                <span>{steps.filter(s => s.isCompleted).length}/{steps.length}</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                  style={{ width: `${(steps.filter(s => s.isCompleted).length / steps.length) * 100}%` }}
                />
              </div>
            </div>
          </div>

          {/* 右侧步骤内容 */}
          <div className="flex-1 p-6">
            {renderStepContent()}
          </div>
        </div>
      </div>

      {/* 手机端：可折叠步骤 */}
      <div className="block sm:hidden space-y-3">
        {/* 进度条 */}
        <div className="bg-white rounded-lg border border-gray-200 p-4">
          <div className="flex items-center justify-between text-sm text-gray-600 mb-2">
            <span>配置进度</span>
            <span>{mobileCompletedCount}/{mobileStepsCount}</span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-2">
            <div
              className="bg-blue-600 h-2 rounded-full transition-all duration-300"
              style={{ width: `${(mobileCompletedCount / mobileStepsCount) * 100}%` }}
            />
          </div>
        </div>

        {/* 只显示前3个步骤为可折叠卡片 */}
        {steps.slice(0, 3).map((step, index) => {
          const isExpanded = expandedSteps.includes(index);
          const stepContent = renderSpecificStepContent(index);

          return (
            <div key={step.id} className="bg-white rounded-lg border border-gray-200 overflow-hidden">
              <button
                onClick={() => toggleStepExpansion(index)}
                className="w-full p-4 flex items-center justify-between hover:bg-gray-50 transition-colors"
              >
                <div className="flex items-center">
                  <div className="mr-3">
                    {step.isCompleted ? (
                      <CheckCircle className="w-5 h-5 text-green-500" />
                    ) : (
                      <Circle className="w-5 h-5 text-gray-400" />
                    )}
                  </div>
                  <div className="text-left">
                    <div className="font-medium text-gray-900">{step.title}</div>
                    <div className="text-sm text-gray-500">{step.description}</div>
                  </div>
                </div>
                <div className={`transform transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}>
                  <ChevronDown className="w-5 h-5 text-gray-400" />
                </div>
              </button>

              {/* 可展开的内容 */}
              <div className={`transition-all duration-300 ${isExpanded ? 'max-h-screen opacity-100' : 'max-h-0 opacity-0'} overflow-hidden`}>
                <div className="px-4 pb-4 border-t border-gray-100">
                  {stepContent}
                </div>
              </div>
            </div>
          );
        })}

        {/* 启动按钮 - 单独放在最后 */}
        <div className="bg-white rounded-lg border border-gray-200 p-4">
          <button
            onClick={() => {
              // 启动实验的逻辑
              onExperimentComplete?.(config);
            }}
            disabled={!config.name.trim() || config.models.length === 0 || config.agents.length === 0 || isStarting || !canStartNewExperiment || !!experimentNameError}
            className="w-full flex items-center justify-center px-4 py-3 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 disabled:bg-gray-400 shadow-lg transition-colors"
          >
            <Play className="w-4 h-4 mr-2" />
            {isStarting ? '启动中...' : '启动实验'}
          </button>
          {!config.name.trim() && (
            <p className="text-xs text-red-600 mt-2">请输入实验名称</p>
          )}
          {experimentNameError && config.name.trim() && (
            <p className="text-xs text-red-600 mt-2">{experimentNameError}</p>
          )}
          {config.models.length === 0 && config.name.trim() && !experimentNameError && (
            <p className="text-xs text-yellow-600 mt-2">请至少选择一个模型</p>
          )}
          {config.agents.length === 0 && config.models.length > 0 && config.name.trim() && !experimentNameError && (
            <p className="text-xs text-yellow-600 mt-2">请至少选择一个智能体</p>
          )}
        </div>
      </div>

      {/* 自定义问卷上传对话框 */}
      {showCustomUpload && (
        <div className="fixed inset-0 bg-black bg-opacity-30 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-semibold text-gray-900">
                  上传自定义问卷
                </h2>
                <button
                  onClick={() => setShowCustomUpload(false)}
                  className="text-gray-400 hover:text-gray-600 text-xl font-bold w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100"
                >
                  ✕
                </button>
              </div>

              <CustomSurveyUploader
                onSurveyUpload={handleCustomSurveyUpload}
                disabled={isStarting}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};