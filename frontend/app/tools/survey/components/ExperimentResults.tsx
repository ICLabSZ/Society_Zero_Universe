'use client';

import React, { useState, useMemo } from 'react';
import { Download, Eye, ChartBar, Sheet } from 'lucide-react';
import { ExperimentResult, QuestionResponse } from '@/app/tools/survey/types';
import ExperimentEntropyChart from './ExperimentEntropyChart';
import ExperimentBiasChart from './ExperimentBiasChart';

interface Props {
  result: ExperimentResult;
  onNewExperiment: () => void;
}

export const ExperimentResults: React.FC<Props> = ({ result, onNewExperiment }) => {
  const [viewMode, setViewMode] = useState<'overview' | 'entropy' | 'bias' | 'raw'>('overview');
  const [selectedQuestion, setSelectedQuestion] = useState<string>('');
  const [chartType, setChartType] = useState<'bar' | 'line' | 'scatter'>('bar');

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
    <div className="max-w-6xl mx-auto p-6">
      <div className="bg-white rounded-lg shadow-lg p-6">
        {/* 头部 */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">
              {result.config.name || '实验结果'}
            </h2>
            <p className="text-sm text-gray-600">
              实验ID: {result.id} | 状态: {result.status === 'completed' ? '已完成' : '进行中'}
            </p>
          </div>
          <div className="flex space-x-2">
            <button
              onClick={() => downloadResults('csv')}
              className="flex items-center px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700"
            >
              <Download className="w-4 h-4 mr-2" />
              下载CSV
            </button>
            <button
              onClick={() => downloadResults('json')}
              className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700"
            >
              <Download className="w-4 h-4 mr-2" />
              下载JSON
            </button>
            <button
              onClick={onNewExperiment}
              className="flex items-center px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700"
            >
              新建实验
            </button>
          </div>
        </div>

        {/* 导航标签 */}
        <div className="border-b border-gray-200 mb-6">
          <nav className="-mb-px flex space-x-8">
            {[
              { key: 'overview', label: '概览', icon: Eye },
              { key: 'entropy', label: '熵值分析', icon: ChartBar },
              { key: 'bias', label: '偏差分析', icon: ChartBar },
              { key: 'raw', label: '原始数据', icon: Sheet },
            ].map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                onClick={() => setViewMode(key as any)}
                className={`flex items-center py-2 px-1 border-b-2 font-medium text-sm ${
                  viewMode === key
                    ? 'border-blue-500 text-blue-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                <Icon className="w-4 h-4 mr-2" />
                {label}
              </button>
            ))}
          </nav>
        </div>

        {/* 内容区域 */}
        {viewMode === 'overview' && (
          <div className="space-y-6">
            {/* 统计概览 */}
            <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
              <div className="bg-blue-50 rounded-lg p-4">
                <div className="text-2xl font-bold text-blue-600">{stats.totalResponses}</div>
                <div className="text-sm text-blue-700">总响应数</div>
              </div>
              <div className="bg-green-50 rounded-lg p-4">
                <div className="text-2xl font-bold text-green-600">{stats.uniqueModels}</div>
                <div className="text-sm text-green-700">模型数量</div>
              </div>
              <div className="bg-purple-50 rounded-lg p-4">
                <div className="text-2xl font-bold text-purple-600">{stats.uniqueQuestions}</div>
                <div className="text-sm text-purple-700">问题数量</div>
              </div>
              <div className="bg-indigo-50 rounded-lg p-4">
                <div className="text-2xl font-bold text-indigo-600">{stats.uniqueAgents}</div>
                <div className="text-sm text-indigo-700">智能体数量</div>
              </div>
              <div className="bg-orange-50 rounded-lg p-4">
                <div className="text-2xl font-bold text-orange-600">{stats.duration}s</div>
                <div className="text-sm text-orange-700">总耗时</div>
              </div>
              <div className="bg-gray-50 rounded-lg p-4">
                <div className="text-2xl font-bold text-gray-600">
                  {stats.avgResponseTime.toFixed(2)}s
                </div>
                <div className="text-sm text-gray-700">平均响应时间</div>
              </div>
            </div>

            {/* 实验配置信息 */}
            <div className="bg-gray-50 rounded-lg p-4">
              <h3 className="text-lg font-medium text-gray-900 mb-3">实验配置</h3>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
                <div className="col-span-2 md:col-span-3">
                  <span className="font-medium text-gray-700">实验名称: </span>
                  <span className="text-gray-900">{result.config.name}</span>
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
                  <span className="font-medium text-gray-700">批处理大小: </span>
                  <span className="text-gray-900">{result.config.batchSize}</span>
                </div>
                <div>
                  <span className="font-medium text-gray-700">最大排列数: </span>
                  <span className="text-gray-900">{result.config.maxPermutations}</span>
                </div>
                <div>
                  <span className="font-medium text-gray-700">API间隔: </span>
                  <span className="text-gray-900">{result.config.sleepTime}s</span>
                </div>
                <div>
                  <span className="font-medium text-gray-700">模型列表: </span>
                  <span className="text-gray-900">{result.config.models.join(', ')}</span>
                </div>
                {result.config.agents && result.config.agents.length > 0 && (
                  <div className="col-span-2 md:col-span-3">
                    <span className="font-medium text-gray-700">智能体列表: </span>
                    <span className="text-gray-900">{result.config.agents.join(', ')}</span>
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
            
            <div className="bg-white border rounded-lg p-4">
              <ExperimentBiasChart
                responses={result.responses}
                selectedQuestion={selectedQuestion || undefined}
                chartType={chartType as 'bar' | 'line' | 'scatter' | 'agent-comparison'}
                height={500}
              />
            </div>
          </div>
        )}

        {viewMode === 'raw' && (
          <div className="space-y-4">
            <h3 className="text-lg font-medium text-gray-900">原始数据</h3>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      模型
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      智能体
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      问题
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      响应概率
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      元数据
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {result.responses.map((response, index) => (
                    <tr key={index}>
                      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">
                        {response.model}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {response.agent || '-'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                        {response.var}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">
                        <div className="space-y-1">
                          {Object.entries(response.responses).map(([choice, prob]) => (
                            <div key={choice} className="flex justify-between">
                              <span>{choice}:</span>
                              <span className="font-mono">{prob.toFixed(4)}</span>
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-500">
                        {response.metadata && (
                          <pre className="text-xs">
                            {JSON.stringify(response.metadata, null, 2)}
                          </pre>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}; 