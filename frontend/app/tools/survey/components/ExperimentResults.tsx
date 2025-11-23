'use client';

import React, { useState, useMemo } from 'react';
import { Download, Eye, ChartBar, Sheet } from 'lucide-react';
import { ExperimentResult, QuestionResponse } from '@/app/tools/survey/types';
import ExperimentEntropyChart from './ExperimentEntropyChart';
import ExperimentBiasChart from './ExperimentBiasChart';
import { SURVEY_FORMS, AGENT_TEMPLATES } from '@/app/tools/survey/lib/constants';

interface Props {
  result: ExperimentResult;
  onNewExperiment: () => void;
}

// 获取问题文本
const getQuestionText = (varKey: string, surveyType: string): string => {
  const surveyForm = SURVEY_FORMS[surveyType as keyof typeof SURVEY_FORMS];
  if (!surveyForm) return varKey;

  const question = surveyForm.questions.find(q => q.key === varKey);
  return question ? question.text : varKey;
};

// 获取选项文本
const getChoiceText = (varKey: string, choiceCode: string, surveyType: string): string => {
  const surveyForm = SURVEY_FORMS[surveyType as keyof typeof SURVEY_FORMS];
  if (!surveyForm) return choiceCode;

  const question = surveyForm.questions.find(q => q.key === varKey);
  if (!question) return choiceCode;

  const choice = question.choices.find(c => c.code.toString() === choiceCode);
  return choice ? choice.text : choiceCode;
};

// 获取模型显示名称
const getModelDisplayName = (modelKey: string): string => {
  // 如果模型key包含provider信息，提取modelId
  if (modelKey.includes('-')) {
    return modelKey.split('-')[1];
  }
  return modelKey;
};

// 获取智能体显示名称
const getAgentDisplayName = (agentKey: string): string => {
  const agent = AGENT_TEMPLATES.find(template => template.id === agentKey);
  return agent ? agent.name : agentKey;
};

// 移动端数据行组件
const MobileDataRow: React.FC<{ response: any; result: ExperimentResult }> = ({ response, result }) => {
  const responses = Object.entries(response.responses);
  const topChoice = responses.reduce((max, curr) =>
    curr[1] > max[1] ? curr : max, responses[0]);
  const confidence = topChoice[1];
  const choiceLetter = topChoice[0];
  const questionText = getQuestionText(response.var, result.config.surveyType);

  return (
    <div className="border border-gray-200 rounded-lg p-3 mb-3 bg-white">
      {/* 头部信息 */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center space-x-2">
          <span className="inline-flex items-center justify-center w-6 h-6 bg-green-100 text-green-800 rounded-full text-xs font-bold">
            {choiceLetter}
          </span>
          <span className="text-sm font-medium text-gray-900">{getChoiceText(response.var, choiceLetter, result.config.surveyType)}</span>
        </div>
        <span className="text-xs font-medium text-blue-600">{(confidence * 100).toFixed(1)}%</span>
      </div>

      {/* 模型和智能体信息 */}
      <div className="flex flex-wrap gap-1 mb-2">
        <span className="px-2 py-1 bg-gray-100 text-gray-700 rounded text-xs">
          📱 {getModelDisplayName(response.model)}
        </span>
        {response.agent && (
          <span className="px-2 py-1 bg-blue-100 text-blue-800 rounded text-xs">
            👤 {getAgentDisplayName(response.agent)}
          </span>
        )}
      </div>

      {/* 问题信息 */}
      <div className="text-xs text-gray-600 mb-2">
        <span className="font-medium">问题: </span>{response.var}
      </div>

      {/* 置信度条 */}
      <div className="mb-2">
        <div className="w-full bg-gray-200 rounded-full h-2">
          <div
            className="bg-blue-600 h-2 rounded-full"
            style={{ width: `${confidence * 100}%` }}
          ></div>
        </div>
      </div>

      {/* 最高概率回答详情 */}
      <div className="text-xs space-y-1">
        <div className="font-medium text-gray-700">最高概率回答:</div>
        <div className="bg-blue-50 rounded p-2">
          <div className="text-blue-800 font-medium">
            {choiceLetter}: {getChoiceText(response.var, choiceLetter, result.config.surveyType)}
          </div>
          <div className="text-blue-600 text-xs mt-1">
            置信度: {(confidence * 100).toFixed(1)}%
          </div>
        </div>
      </div>
    </div>
  );
};

// 桌面端数据行组件
const DataRow: React.FC<{ response: any; result: ExperimentResult; groupBy: string }> = ({ response, result, groupBy }) => {
  const responses = Object.entries(response.responses);
  const topChoice = responses.reduce((max, curr) =>
    curr[1] > max[1] ? curr : max, responses[0]);
  const confidence = topChoice[1];
  const choiceLetter = topChoice[0];
  const questionText = getQuestionText(response.var, result.config.surveyType);

  return (
    <tr className="hidden sm:table-row">
      {groupBy !== 'model' && (
        <td className="px-4 sm:px-6 py-3 sm:py-4 whitespace-nowrap text-xs sm:text-sm font-medium text-gray-900">
          <div>
            <div className="font-medium text-sm sm:text-base">{getModelDisplayName(response.model)}</div>
            <div className="text-xs text-gray-500 hidden sm:block">{response.model}</div>
          </div>
        </td>
      )}
      {groupBy !== 'agent' && (
        <td className="px-4 sm:px-6 py-3 sm:py-4 whitespace-nowrap text-xs sm:text-sm text-gray-500">
          {response.agent ? <span className="px-2 py-1 bg-blue-100 text-blue-800 rounded-full text-xs">{getAgentDisplayName(response.agent)}</span> : '-'}
        </td>
      )}
      {groupBy !== 'question' && (
        <td className="px-4 sm:px-6 py-3 sm:py-4 text-xs sm:text-sm text-gray-500">
          <div>
            <div className="font-medium text-gray-900">{response.var}</div>
            <div className="text-xs text-gray-500 max-w-xs truncate hidden sm:block">{questionText}</div>
          </div>
        </td>
      )}
      <td className="px-4 sm:px-6 py-3 sm:py-4 whitespace-nowrap text-xs sm:text-sm">
        <div className="flex items-center">
          <span className="inline-flex items-center justify-center w-6 h-6 sm:w-8 sm:h-8 bg-green-100 text-green-800 rounded-full font-medium text-xs sm:text-sm">
            {choiceLetter}
          </span>
          <span className="ml-1 sm:ml-2 text-gray-700 text-xs sm:text-sm">{getChoiceText(response.var, choiceLetter, result.config.surveyType)}</span>
        </div>
      </td>
      <td className="px-4 sm:px-6 py-3 sm:py-4 whitespace-nowrap text-xs sm:text-sm">
        <div className="flex items-center">
          <div className="flex-1 mr-2">
            <div className="w-full bg-gray-200 rounded-full h-1.5 sm:h-2">
              <div
                className="bg-blue-600 h-1.5 sm:h-2 rounded-full"
                style={{ width: `${confidence * 100}%` }}
              ></div>
            </div>
          </div>
          <span className="text-gray-700 font-medium text-xs sm:text-sm">{(confidence * 100).toFixed(1)}%</span>
        </div>
      </td>
      <td className="px-4 sm:px-6 py-3 sm:py-4 text-xs sm:text-sm text-gray-500">
        <div className="space-y-1">
          {responses
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([choice, prob]) => (
              <div key={choice} className="flex justify-between items-center">
                <span className="text-gray-700 text-xs sm:text-sm">{choice}: {getChoiceText(response.var, choice, result.config.surveyType)}</span>
                <span className="font-mono text-gray-600 text-xs sm:text-sm">{(prob * 100).toFixed(1)}%</span>
              </div>
            ))}
          {responses.length > 3 && (
            <div className="text-xs text-gray-400 hidden sm:block">还有 {responses.length - 3} 个选项...</div>
          )}
        </div>
      </td>
    </tr>
  );
};

export const ExperimentResults: React.FC<Props> = ({ result, onNewExperiment }) => {
  const [viewMode, setViewMode] = useState<'overview' | 'entropy' | 'bias' | 'raw'>('overview');
  const [selectedQuestion, setSelectedQuestion] = useState<string>('');

  // 原始数据表格的状态
  const [groupBy, setGroupBy] = useState<'none' | 'model' | 'agent' | 'question'>('none');
  const [filterModel, setFilterModel] = useState<string>('all');
  const [filterAgent, setFilterAgent] = useState<string>('all');
  const [filterQuestion, setFilterQuestion] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [sortBy, setSortBy] = useState<'confidence' | 'question' | 'choice'>('confidence');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [chartType, setChartType] = useState<'bar' | 'line' | 'scatter'>('bar');

  // 获取可用的筛选选项
  const filterOptions = useMemo(() => {
    const models = [...new Set(result.responses.map(r => r.model))];
    const agents = [...new Set(result.responses.map(r => r.agent).filter(Boolean))];
    const questions = [...new Set(result.responses.map(r => r.var))];

    return { models, agents, questions };
  }, [result.responses]);

  // 处理原始数据：筛选、分组、排序
  const filteredAndGroupedData = useMemo(() => {
    let filtered = result.responses.filter(response => {
      // 筛选条件
      if (filterModel !== 'all' && response.model !== filterModel) return false;
      if (filterAgent !== 'all' && response.agent !== filterAgent) return false;
      if (filterQuestion !== 'all' && response.var !== filterQuestion) return false;

      // 搜索条件
      if (searchTerm) {
        const questionText = getQuestionText(response.var, result.config.surveyType).toLowerCase();
        const modelDisplay = getModelDisplayName(response.model).toLowerCase();
        const agentDisplay = response.agent ? getAgentDisplayName(response.agent).toLowerCase() : '';
        const searchLower = searchTerm.toLowerCase();

        return questionText.includes(searchLower) ||
               modelDisplay.includes(searchLower) ||
               agentDisplay.includes(searchLower) ||
               response.var.toLowerCase().includes(searchLower);
      }

      return true;
    });

    // 为每个响应添加计算字段
    const enriched = filtered.map(response => {
      const responses = Object.entries(response.responses);
      const topChoice = responses.reduce((max, curr) =>
        curr[1] > max[1] ? curr : max, responses[0]);

      return {
        ...response,
        topChoice: topChoice[0],
        confidence: topChoice[1],
        choiceText: getChoiceText(response.var, topChoice[0], result.config.surveyType)
      };
    });

    // 排序
    enriched.sort((a, b) => {
      let aValue: number | string;
      let bValue: number | string;

      switch (sortBy) {
        case 'confidence':
          aValue = a.confidence;
          bValue = b.confidence;
          break;
        case 'question':
          aValue = a.var;
          bValue = b.var;
          break;
        case 'choice':
          aValue = a.topChoice;
          bValue = b.topChoice;
          break;
        default:
          aValue = a.confidence;
          bValue = b.confidence;
      }

      if (typeof aValue === 'string' && typeof bValue === 'string') {
        return sortOrder === 'asc'
          ? aValue.localeCompare(bValue)
          : bValue.localeCompare(aValue);
      }

      return sortOrder === 'asc'
        ? (aValue as number) - (bValue as number)
        : (bValue as number) - (aValue as number);
    });

    // 分组
    if (groupBy === 'none') {
      return { grouped: false, data: enriched };
    }

    const groups = enriched.reduce((acc, item) => {
      const key = groupBy === 'model' ? item.model :
                  groupBy === 'agent' ? (item.agent || 'unknown') :
                  item.var;

      if (!acc[key]) {
        acc[key] = {
          key,
          label: groupBy === 'model' ? getModelDisplayName(key) :
                 groupBy === 'agent' ? getAgentDisplayName(key) :
                 getQuestionText(key, result.config.surveyType),
          items: []
        };
      }

      acc[key].items.push(item);
      return acc;
    }, {} as Record<string, { key: string; label: string; items: any[] }>);

    return { grouped: true, data: Object.values(groups) };
  }, [result.responses, filterModel, filterAgent, filterQuestion, searchTerm, sortBy, sortOrder, groupBy, result.config.surveyType]);

  // 处理实验结果数据
  const processedData = useMemo(() => {
    const responsesByQuestion: Record<string, QuestionResponse[]> = {};
    const responsesByModel: Record<string, QuestionResponse[]> = {};

    result.responses.forEach(response => {
      if (!responsesByQuestion[response.var]) {
        responsesByQuestion[response.var] = [];
      }
      responsesByQuestion[response.var].push(response);

      if (!responsesByModel[response.model]) {
        responsesByModel[response.model] = [];
      }
      responsesByModel[response.model].push(response);
    });

    return { responsesByQuestion, responsesByModel };
  }, [result]);

  // 计算统计信息
  const stats = useMemo(() => {
    const totalResponses = result.responses.length;
    const uniqueModels = new Set(result.responses.map(r => r.model)).size;
    const uniqueQuestions = new Set(result.responses.map(r => r.var)).size;
    const uniqueAgents = new Set(result.responses.map(r => r.agent).filter(Boolean)).size;
    
    const startTime = new Date(result.startTime);
    const endTime = result.endTime ? new Date(result.endTime) : new Date();
    const duration = Math.round((endTime.getTime() - startTime.getTime()) / 1000);

    return {
      totalResponses,
      uniqueModels,
      uniqueQuestions,
      uniqueAgents,
      duration: duration,
      avgResponseTime: duration / totalResponses
    };
  }, [result]);

  // 下载结果
  const downloadResults = (format: 'json' | 'csv') => {
    let content: string;
    let filename: string;
    let mimeType: string;

    // 生成文件名，使用实验名称（清理特殊字符）
    const safeName = result.config.name ?
      result.config.name.replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, '_') :
      `experiment_${result.id}`;

    if (format === 'json') {
      content = JSON.stringify(result, null, 2);
      filename = `${safeName}.json`;
      mimeType = 'application/json';
    } else {
      // CSV格式
      const allKeys = result.responses.flatMap(r => Object.keys(r.responses));
      const uniqueKeys = Array.from(new Set(allKeys));
      const headers = ['model', 'agent', 'var', ...uniqueKeys];
      
      const rows = result.responses.map(response => [
        response.model,
        response.agent || '',
        response.var,
        ...headers.slice(3).map(h => response.responses[h] || '')
      ]);

      content = [headers, ...rows].map(row => row.join(',')).join('\n');
      filename = `${safeName}.csv`;
      mimeType = 'text/csv';
    }

    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto p-3 sm:p-6">
      <div className="bg-white rounded-lg shadow-lg p-4 sm:p-6">
        {/* 头部 */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-4 sm:mb-6 gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-gray-900">
              {result.config.name || '实验结果'}
            </h2>
            <p className="text-xs sm:text-sm text-gray-600">
              实验ID: {result.id} | 状态: {result.status === 'completed' ? '已完成' : '进行中'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 sm:gap-2">
            <button
              onClick={() => downloadResults('csv')}
              className="flex items-center justify-center px-3 sm:px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 text-sm sm:text-base"
            >
              <Download className="w-4 h-4 mr-1 sm:mr-2" />
              下载CSV
            </button>
            <button
              onClick={() => downloadResults('json')}
              className="flex items-center justify-center px-3 sm:px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 text-sm sm:text-base"
            >
              <Download className="w-4 h-4 mr-1 sm:mr-2" />
              下载JSON
            </button>
            <button
              onClick={onNewExperiment}
              className="flex items-center justify-center px-3 sm:px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700 text-sm sm:text-base"
            >
              新建实验
            </button>
          </div>
        </div>

        {/* 导航标签 */}
        <div className="border-b border-gray-200 mb-4 sm:mb-6">
          {/* 手机端导航 - 水平布局，每个菜单项垂直排列 */}
          <div className="block sm:hidden">
            <nav className="-mb-px flex gap-1">
              {[
                { key: 'overview', label: '概览', icon: Eye },
                { key: 'entropy', label: '熵值', icon: ChartBar },
                { key: 'bias', label: '偏差', icon: ChartBar },
                { key: 'raw', label: '原始', icon: Sheet },
              ].map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  onClick={() => setViewMode(key as any)}
                  className={`flex-1 flex flex-col items-center py-2 border-b-2 font-medium text-xs transition-colors ${
                    viewMode === key
                      ? 'border-blue-500 text-blue-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                  }`}
                >
                  <Icon className="w-5 h-5 mb-1 flex-shrink-0" />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
          </div>

          {/* 桌面端导航 - 水平布局 */}
          <div className="hidden sm:block">
            <nav className="-mb-px flex gap-8">
              {[
                { key: 'overview', label: '概览', icon: Eye },
                { key: 'entropy', label: '熵值分析', icon: ChartBar },
                { key: 'bias', label: '偏差分析', icon: ChartBar },
                { key: 'raw', label: '原始数据', icon: Sheet },
              ].map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  onClick={() => setViewMode(key as any)}
                  className={`flex items-center px-3 py-2 border-b-2 font-medium text-sm justify-center transition-colors ${
                    viewMode === key
                      ? 'border-blue-500 text-blue-600'
                      : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                  }`}
                >
                  <Icon className="w-4 h-4 mr-2 flex-shrink-0" />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
          </div>
        </div>

        {/* 内容区域 */}
        {viewMode === 'overview' && (
          <div className="space-y-4 sm:space-y-6">
            {/* 统计概览 */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
              <div className="bg-blue-50 rounded-lg p-3 sm:p-4">
                <div className="text-xl sm:text-2xl font-bold text-blue-600">{stats.totalResponses}</div>
                <div className="text-xs sm:text-sm text-blue-700">总响应数</div>
              </div>
              <div className="bg-green-50 rounded-lg p-3 sm:p-4">
                <div className="text-xl sm:text-2xl font-bold text-green-600">{stats.uniqueModels}</div>
                <div className="text-xs sm:text-sm text-green-700">模型数量</div>
              </div>
              <div className="bg-purple-50 rounded-lg p-3 sm:p-4">
                <div className="text-xl sm:text-2xl font-bold text-purple-600">{stats.uniqueQuestions}</div>
                <div className="text-xs sm:text-sm text-purple-700">问题数量</div>
              </div>
              <div className="bg-indigo-50 rounded-lg p-3 sm:p-4">
                <div className="text-xl sm:text-2xl font-bold text-indigo-600">{stats.uniqueAgents}</div>
                <div className="text-xs sm:text-sm text-indigo-700">智能体数量</div>
              </div>
              <div className="bg-orange-50 rounded-lg p-3 sm:p-4">
                <div className="text-xl sm:text-2xl font-bold text-orange-600">{stats.duration}s</div>
                <div className="text-xs sm:text-sm text-orange-700">总耗时</div>
              </div>
              <div className="bg-gray-50 rounded-lg p-3 sm:p-4">
                <div className="text-xl sm:text-2xl font-bold text-gray-600">
                  {stats.avgResponseTime.toFixed(1)}s
                </div>
                <div className="text-xs sm:text-sm text-gray-700">平均响应</div>
              </div>
            </div>

            {/* 实验配置信息 */}
            <div className="bg-gray-50 rounded-lg p-3 sm:p-4">
              <h3 className="text-base sm:text-lg font-medium text-gray-900 mb-3">实验配置</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs sm:text-sm">
                <div className="col-span-1 sm:col-span-2 lg:col-span-3">
                  <span className="font-medium text-gray-700">实验名称: </span>
                  <span className="text-gray-900 break-words">{result.config.name}</span>
                </div>
                <div>
                  <span className="font-medium text-gray-700">调查类型: </span>
                  <span className="text-gray-900">{result.config.surveyType}</span>
                </div>
                <div>
                  <span className="font-medium text-gray-700">实验类型: </span>
                  <span className="text-gray-900">{result.config.experimentType}</span>
                </div>
                <div>
                  <span className="font-medium text-gray-700">批处理: </span>
                  <span className="text-gray-900">{result.config.batchSize}</span>
                </div>
                <div>
                  <span className="font-medium text-gray-700">最大排列: </span>
                  <span className="text-gray-900">{result.config.maxPermutations}</span>
                </div>
                <div>
                  <span className="font-medium text-gray-700">API间隔: </span>
                  <span className="text-gray-900">{result.config.sleepTime}s</span>
                </div>
                <div className="col-span-1 sm:col-span-2 lg:col-span-3">
                  <span className="font-medium text-gray-700">模型: </span>
                  <span className="text-gray-900 break-words">{result.config.models.join(', ')}</span>
                </div>
                {result.config.agents && result.config.agents.length > 0 && (
                  <div className="col-span-1 sm:col-span-2 lg:col-span-3">
                    <span className="font-medium text-gray-700">智能体: </span>
                    <span className="text-gray-900 break-words">{result.config.agents.join(', ')}</span>
                  </div>
                )}
              </div>
            </div>

            {/* 问题分布 */}
            <div className="bg-gray-50 rounded-lg p-4">
              <h3 className="text-lg font-medium text-gray-900 mb-3">问题响应分布</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                {Object.entries(processedData.responsesByQuestion).map(([question, responses]) => (
                  <div key={question} className="bg-white rounded p-2">
                    <div className="font-medium text-gray-900">{question}</div>
                    <div className="text-gray-600">{responses.length} 个响应</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {viewMode === 'entropy' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between flex-wrap gap-4">
              <h3 className="text-lg font-medium text-gray-900">响应熵值分析</h3>
              <div className="flex items-center space-x-4 flex-wrap">
                <select
                  value={selectedQuestion}
                  onChange={(e) => setSelectedQuestion(e.target.value)}
                  className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">所有问题（平均值）</option>
                  {Object.keys(processedData.responsesByQuestion).map(question => (
                    <option key={question} value={question}>{question}</option>
                  ))}
                </select>
                <select
                  value={chartType}
                  onChange={(e) => setChartType(e.target.value as any)}
                  className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="bar">柱状图</option>
                  <option value="line">线图（按问题对比）</option>
                  <option value="scatter">散点图</option>
                  {selectedQuestion && (
                    <option value="agent-comparison">智能体对比</option>
                  )}
                </select>
              </div>
            </div>
            
            <div className="bg-white border rounded-lg p-4">
              <ExperimentEntropyChart
                responses={result.responses}
                selectedQuestion={selectedQuestion || undefined}
                chartType={chartType as 'bar' | 'line' | 'scatter' | 'agent-comparison'}
                height={500}
              />
            </div>
          </div>
        )}

        {viewMode === 'bias' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between flex-wrap gap-4">
              <h3 className="text-lg font-medium text-gray-900">响应偏差分析（A偏差）</h3>
              <div className="flex items-center space-x-4 flex-wrap">
                <select
                  value={selectedQuestion}
                  onChange={(e) => setSelectedQuestion(e.target.value)}
                  className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">所有问题（平均值）</option>
                  {Object.keys(processedData.responsesByQuestion).map(question => (
                    <option key={question} value={question}>{question}</option>
                  ))}
                </select>
                <select
                  value={chartType}
                  onChange={(e) => setChartType(e.target.value as any)}
                  className="px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="bar">柱状图</option>
                  <option value="line">线图（趋势分析）</option>
                  <option value="scatter">散点图</option>
                  {selectedQuestion && (
                    <option value="agent-comparison">智能体对比</option>
                  )}
                </select>
              </div>
            </div>
            
            <div className="bg-white border rounded-lg p-3">
              <ExperimentBiasChart
                responses={result.responses}
                selectedQuestion={selectedQuestion || undefined}
                chartType={chartType as 'bar' | 'line' | 'scatter' | 'agent-comparison'}
                height={240}
              />
            </div>
          </div>
        )}

        {viewMode === 'raw' && (
          <div className="space-y-3 sm:space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-base sm:text-lg font-medium text-gray-900">原始响应数据</h3>
              <div className="text-xs sm:text-sm text-gray-500">
                共 {filteredAndGroupedData.grouped
                  ? filteredAndGroupedData.data.reduce((sum, group) => sum + group.items.length, 0)
                  : filteredAndGroupedData.data.length} 条记录
              </div>
            </div>

            {/* 筛选和分组控件 */}
            <div className="bg-white border border-gray-200 rounded-lg p-3 sm:p-4 space-y-3 sm:space-y-4">
              {/* 第一行：分组和搜索 */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                {/* 搜索框 - 移到最上面 */}
                <div className="w-full sm:flex-1 sm:min-w-64">
                  <input
                    type="text"
                    placeholder="搜索问题、模型或智能体..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full text-xs sm:text-sm border border-gray-300 rounded-md px-3 py-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>
              </div>

              {/* 第二行：筛选选项 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* 分组选择 */}
                <div className="flex flex-col space-y-1">
                  <label className="text-xs sm:text-sm font-medium text-gray-700">分组</label>
                  <select
                    value={groupBy}
                    onChange={(e) => setGroupBy(e.target.value as any)}
                    className="text-xs sm:text-sm border border-gray-300 rounded-md px-3 py-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="none">不分组</option>
                    <option value="model">按模型</option>
                    <option value="agent">按智能体</option>
                    <option value="question">按问题</option>
                  </select>
                </div>

                {/* 模型筛选 */}
                <div className="flex flex-col space-y-1">
                  <label className="text-xs sm:text-sm font-medium text-gray-700">模型</label>
                  <select
                    value={filterModel}
                    onChange={(e) => setFilterModel(e.target.value)}
                    className="text-xs sm:text-sm border border-gray-300 rounded-md px-3 py-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="all">全部模型</option>
                    {filterOptions.models.map(model => (
                      <option key={model} value={model}>{getModelDisplayName(model)}</option>
                    ))}
                  </select>
                </div>

                {/* 智能体筛选 */}
                <div className="flex flex-col space-y-1">
                  <label className="text-xs sm:text-sm font-medium text-gray-700">智能体</label>
                  <select
                    value={filterAgent}
                    onChange={(e) => setFilterAgent(e.target.value)}
                    className="text-xs sm:text-sm border border-gray-300 rounded-md px-3 py-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="all">全部智能体</option>
                    {filterOptions.agents.map(agent => (
                      <option key={agent} value={agent}>{getAgentDisplayName(agent)}</option>
                    ))}
                  </select>
                </div>

                {/* 排序选择 */}
                <div className="flex flex-col space-y-1">
                  <label className="text-xs sm:text-sm font-medium text-gray-700">排序</label>
                  <div className="flex items-center space-x-2">
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as any)}
                      className="flex-1 text-xs sm:text-sm border border-gray-300 rounded-md px-3 py-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value="confidence">置信度</option>
                      <option value="question">问题</option>
                      <option value="choice">选择</option>
                    </select>
                    <button
                      onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
                      className="text-xs sm:text-sm p-2 border border-gray-300 rounded hover:bg-gray-50"
                    >
                      {sortOrder === 'asc' ? '↑' : '↓'}
                    </button>
                  </div>
                </div>
              </div>

              {/* 问题筛选 - 单独一行 */}
              <div className="flex flex-col space-y-1">
                <label className="text-xs sm:text-sm font-medium text-gray-700">问题</label>
                <select
                  value={filterQuestion}
                  onChange={(e) => setFilterQuestion(e.target.value)}
                  className="text-xs sm:text-sm border border-gray-300 rounded-md px-3 py-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="all">全部问题</option>
                  {filterOptions.questions.map(question => (
                    <option key={question} value={question}>{question}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* 数据表格 */}
            <div className="hidden sm:block overflow-x-auto">
              {filteredAndGroupedData.grouped ? (
                // 分组显示 - 桌面端
                <div className="space-y-4 sm:space-y-6">
                  {filteredAndGroupedData.data.map((group) => (
                    <div key={group.key} className="border border-gray-200 rounded-lg overflow-hidden">
                      {/* 分组标题 */}
                      <div className="bg-gray-50 px-4 sm:px-6 py-2 sm:py-3 border-b border-gray-200">
                        <div className="flex items-center justify-between">
                          <h4 className="text-xs sm:text-sm font-medium text-gray-900">
                            {groupBy === 'model' && '🤖 '}
                            {groupBy === 'agent' && '👤 '}
                            {groupBy === 'question' && '❓ '}
                            {group.label}
                          </h4>
                          <span className="text-xs sm:text-sm text-gray-500">{group.items.length} 条记录</span>
                        </div>
                      </div>

                      {/* 分组内的表格 */}
                      <table className="min-w-full">
                        <thead className="bg-gray-50">
                          <tr>
                            {groupBy !== 'model' && (
                              <th className="px-4 sm:px-6 py-2 sm:py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                模型
                              </th>
                            )}
                            {groupBy !== 'agent' && (
                              <th className="px-4 sm:px-6 py-2 sm:py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                智能体
                              </th>
                            )}
                            {groupBy !== 'question' && (
                              <th className="px-4 sm:px-6 py-2 sm:py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                                问题
                              </th>
                            )}
                            <th className="px-4 sm:px-6 py-2 sm:py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              最终选择
                            </th>
                            <th className="px-4 sm:px-6 py-2 sm:py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              置信度
                            </th>
                            <th className="px-4 sm:px-6 py-2 sm:py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                              详细分布
                            </th>
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-gray-200">
                          {group.items.map((response, index) => (
                            <DataRow key={index} response={response} result={result} groupBy={groupBy} />
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}
                </div>
              ) : (
                // 不分组显示 - 桌面端
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 sm:px-6 py-2 sm:py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        模型
                      </th>
                      <th className="px-4 sm:px-6 py-2 sm:py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        智能体
                      </th>
                      <th className="px-4 sm:px-6 py-2 sm:py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        问题
                      </th>
                      <th className="px-4 sm:px-6 py-2 sm:py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        最终选择
                      </th>
                      <th className="px-4 sm:px-6 py-2 sm:py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        置信度
                      </th>
                      <th className="px-4 sm:px-6 py-2 sm:py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        详细分布
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {filteredAndGroupedData.data.map((response, index) => (
                      <DataRow key={index} response={response} result={result} groupBy="none" />
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* 手机端卡片式显示 */}
            <div className="block sm:hidden space-y-4 max-h-96 overflow-y-auto pr-2">
              {filteredAndGroupedData.grouped ? (
                // 分组显示 - 手机端
                <div className="space-y-4">
                  {filteredAndGroupedData.data.map((group) => (
                    <div key={group.key} className="bg-white border border-gray-200 rounded-lg p-3">
                      {/* 分组标题 */}
                      <div className="flex items-center justify-between mb-3 pb-2 border-b">
                        <h4 className="text-sm font-medium text-gray-900">
                          {groupBy === 'model' && '🤖 '}
                          {groupBy === 'agent' && '👤 '}
                          {groupBy === 'question' && '❓ '}
                          {group.label}
                        </h4>
                        <span className="text-xs text-gray-500 bg-gray-100 px-2 py-1 rounded">{group.items.length} 条</span>
                      </div>

                      {/* 分组内的数据卡片 */}
                      <div className="space-y-3">
                        {group.items.map((response, index) => (
                          <MobileDataRow key={index} response={response} result={result} />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                // 不分组显示 - 手机端
                <div className="space-y-3">
                  {filteredAndGroupedData.data.map((response, index) => (
                    <MobileDataRow key={index} response={response} result={result} />
                  ))}
                </div>
              )}
            </div>

            {/* 空状态 */}
            {((filteredAndGroupedData.grouped && filteredAndGroupedData.data.length === 0) ||
              (!filteredAndGroupedData.grouped && filteredAndGroupedData.data.length === 0)) && (
              <div className="text-center py-12">
                <div className="text-gray-400 mb-2">
                  <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                </div>
                <h3 className="text-lg font-medium text-gray-900 mb-1">没有找到匹配的数据</h3>
                <p className="text-gray-500">请尝试调整筛选条件或清除所有筛选</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}; 