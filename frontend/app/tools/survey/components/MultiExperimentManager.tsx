'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Play, Square, Trash, Clock, CheckCircle, XCircle, TriangleAlert } from 'lucide-react';
import { RunningExperiment, ExperimentResult } from '@/app/tools/survey/types';
import { MultiExperimentManager as ExperimentManager } from '@/app/tools/survey/lib/experiment';

interface Props {
  onExperimentSelect?: (result: ExperimentResult) => void;
}

export const MultiExperimentManager: React.FC<Props> = ({ onExperimentSelect }) => {
  const [runningExperiments, setRunningExperiments] = useState<RunningExperiment[]>([]);
  const [completedExperiments, setCompletedExperiments] = useState<ExperimentResult[]>([]);
  const [maxConcurrent, setMaxConcurrent] = useState(3);
  const [showSettings, setShowSettings] = useState(false);

  const manager = ExperimentManager.getInstance();

  // 进度更新回调
  const handleProgressUpdate = useCallback((experiments: RunningExperiment[]) => {
    setRunningExperiments([...experiments]);
  }, []);

  // 初始化和清理
  useEffect(() => {
    // 添加进度回调
    manager.addProgressCallback(handleProgressUpdate);
    
    // 初始加载数据
    setRunningExperiments(manager.getRunningExperiments());
    setCompletedExperiments(manager.getCompletedExperiments());
    
    return () => {
      manager.removeProgressCallback(handleProgressUpdate);
    };
  }, [handleProgressUpdate, manager]);

  // 定期刷新完成的实验列表
  useEffect(() => {
    const interval = setInterval(() => {
      setCompletedExperiments(manager.getCompletedExperiments());
    }, 1000);
    return () => clearInterval(interval);
  }, [manager]);

  const stopExperiment = (experimentId: string) => {
    manager.stopExperiment(experimentId);
  };

  const stopAllExperiments = () => {
    if (confirm('确定要停止所有正在运行的实验吗？')) {
      manager.stopAllExperiments();
    }
  };

  const clearCompletedExperiments = async () => {
    if (confirm('确定要清除所有已完成的实验记录吗？')) {
      await manager.clearCompletedExperiments();
      setCompletedExperiments([]);
    }
  };

  const deleteExperiment = async (experimentId: string) => {
    if (confirm('确定要删除这个实验记录吗？')) {
      try {
        await manager.deleteExperiment(experimentId);
        // 强制更新状态
        const updatedExperiments = manager.getCompletedExperiments();
        setCompletedExperiments([...updatedExperiments]);
      } catch (error) {
        console.error('删除实验失败:', error);
        alert('删除实验失败，请重试');
        // 即使失败也要重新加载状态以确保同步
        const updatedExperiments = manager.getCompletedExperiments();
        setCompletedExperiments([...updatedExperiments]);
      }
    }
  };

  const updateMaxConcurrent = (newMax: number) => {
    setMaxConcurrent(newMax);
    manager.setMaxConcurrent(newMax);
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'running':
        return <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600" />;
      case 'completed':
        return <CheckCircle className="h-4 w-4 text-green-600" />;
      case 'error':
        return <XCircle className="h-4 w-4 text-red-600" />;
      case 'stopped':
        return <Square className="h-4 w-4 text-gray-600" />;
      case 'pending':
        return <Clock className="h-4 w-4 text-yellow-600" />;
      default:
        return <Clock className="h-4 w-4 text-gray-600" />;
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'running': return '运行中';
      case 'completed': return '已完成';
      case 'error': return '错误';
      case 'stopped': return '已停止';
      case 'pending': return '等待中';
      default: return '未知';
    }
  };

  const formatDuration = (startTime: string) => {
    const start = new Date(startTime);
    const now = new Date();
    const diff = now.getTime() - start.getTime();
    const minutes = Math.floor(diff / 60000);
    const seconds = Math.floor((diff % 60000) / 1000);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  const stats = manager.getStats();

  return (
    <div className="space-y-6">
      {/* 统计信息和设置 */}
      <div className="bg-white rounded-lg shadow-sm border p-4">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-medium text-gray-900">多实验管理器</h3>
          <button
            onClick={() => setShowSettings(!showSettings)}
            className="text-sm text-gray-600 hover:text-gray-900"
          >
            {showSettings ? '隐藏设置' : '显示设置'}
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
          <div className="text-center">
            <div className="text-2xl font-bold text-blue-600">{stats.running}</div>
            <div className="text-sm text-gray-500">运行中</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-green-600">{stats.completed}</div>
            <div className="text-sm text-gray-500">已完成</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-gray-600">{stats.maxConcurrent}</div>
            <div className="text-sm text-gray-500">最大并发</div>
          </div>
          <div className="text-center">
            <div className={`text-2xl font-bold ${stats.canStartNew ? 'text-green-600' : 'text-red-600'}`}>
              {stats.canStartNew ? '✓' : '✗'}
            </div>
            <div className="text-sm text-gray-500">可启动新实验</div>
          </div>
        </div>

        {showSettings && (
          <div className="border-t pt-4 space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                最大并发实验数
              </label>
              <div className="flex items-center space-x-2">
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={maxConcurrent}
                  onChange={(e) => updateMaxConcurrent(parseInt(e.target.value))}
                  className="w-20 px-3 py-1 border border-gray-300 rounded-md text-sm"
                />
                <span className="text-sm text-gray-500">
                  建议不超过5个，以避免API限制和系统负载过高
                </span>
              </div>
            </div>

            <div className="flex space-x-2">
              {runningExperiments.length > 0 && (
                <button
                  onClick={stopAllExperiments}
                  className="px-3 py-1 bg-red-600 text-white text-sm rounded-md hover:bg-red-700"
                >
                  停止所有实验
                </button>
              )}
              {completedExperiments.length > 0 && (
                <button
                  onClick={clearCompletedExperiments}
                  className="px-3 py-1 bg-gray-600 text-white text-sm rounded-md hover:bg-gray-700"
                >
                  清除历史记录
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 运行中的实验 */}
      {runningExperiments.length > 0 && (
        <div className="bg-white rounded-lg shadow-sm border">
          <div className="px-4 py-3 border-b">
            <h4 className="text-md font-medium text-gray-900">运行中的实验</h4>
          </div>
          <div className="divide-y">
            {runningExperiments.map((experiment) => (
              <div key={experiment.id} className="p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center space-x-3">
                    {getStatusIcon(experiment.progress.status)}
                    <div>
                      <h5 className="font-medium text-gray-900">{experiment.config.name}</h5>
                      <p className="text-sm text-gray-500">
                        开始时间: {new Date(experiment.startTime).toLocaleString()} 
                        ({formatDuration(experiment.startTime)})
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center space-x-2">
                    <span className="text-sm font-medium text-gray-700">
                      {getStatusText(experiment.progress.status)}
                    </span>
                    <button
                      onClick={() => stopExperiment(experiment.id)}
                      className="p-1 text-red-600 hover:text-red-700"
                      title="停止实验"
                    >
                      <Square className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* 进度条 */}
                <div className="mb-2">
                  <div className="flex justify-between text-sm text-gray-600 mb-1">
                    <span>进度: {experiment.progress.completed} / {experiment.progress.total}</span>
                    <span>
                      {experiment.progress.total > 0 
                        ? `${((experiment.progress.completed / experiment.progress.total) * 100).toFixed(1)}%`
                        : '0%'}
                    </span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div
                      className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                      style={{
                        width: experiment.progress.total > 0 
                          ? `${(experiment.progress.completed / experiment.progress.total) * 100}%`
                          : '0%'
                      }}
                    />
                  </div>
                </div>

                {/* 当前状态 */}
                <div className="text-sm text-gray-600">
                  <div>当前模型: {experiment.progress.currentModel}</div>
                  <div>当前问题: {experiment.progress.currentQuestion}</div>
                </div>

                {/* 错误信息 */}
                {experiment.progress.errorMessage && (
                  <div className="mt-2 p-2 bg-red-50 border border-red-200 rounded text-sm text-red-700">
                    <div className="flex items-center">
                      <TriangleAlert className="h-4 w-4 mr-2" />
                      {experiment.progress.errorMessage}
                    </div>
                  </div>
                )}

                {/* 实验配置信息 */}
                <div className="mt-2 text-xs text-gray-500 space-y-1">
                  <div>模型: {experiment.config.models.join(', ')}</div>
                  <div>智能体数量: {experiment.config.agents.length}</div>
                  <div>实验类型: {experiment.config.experimentType}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 已完成的实验 */}
      {completedExperiments.length > 0 && (
        <div className="bg-white rounded-lg shadow-sm border">
          <div className="px-4 py-3 border-b">
            <h4 className="text-md font-medium text-gray-900">最近完成的实验</h4>
          </div>

          {/* 桌面端表格视图 */}
          <div className="hidden md:block">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      实验名称
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      完成时间
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      响应数量
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      模型数量
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      状态
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      操作
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {completedExperiments.slice(-10).reverse().map((result) => {
                    const modelCount = [...new Set(result.responses.map(r => r.model))].length;
                    return (
                      <tr
                        key={result.id}
                        className={`${onExperimentSelect ? 'cursor-pointer hover:bg-gray-50' : ''}`}
                        onClick={() => onExperimentSelect && onExperimentSelect(result)}
                      >
                        <td className="px-6 py-4 whitespace-nowrap">
                          <div className="flex items-center">
                            <CheckCircle className="h-4 w-4 text-green-600 mr-2 flex-shrink-0" />
                            <div className="text-sm font-medium text-gray-900 truncate max-w-xs">
                              {result.config.name}
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {result.endTime ? new Date(result.endTime).toLocaleString() : '未知'}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {result.responses.length}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                          {modelCount}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                            result.status === 'completed'
                              ? 'bg-green-100 text-green-800'
                              : result.status === 'error'
                              ? 'bg-red-100 text-red-800'
                              : 'bg-gray-100 text-gray-800'
                          }`}>
                            {getStatusText(result.status)}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteExperiment(result.config.name);
                            }}
                            className="text-red-600 hover:text-red-900 p-1"
                            title="删除实验"
                          >
                            <Trash className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* 手机端卡片视图 */}
          <div className="block md:hidden divide-y">
            {completedExperiments.slice(-10).reverse().map((result) => (
              <div
                key={result.id}
                className={`p-4 ${onExperimentSelect ? 'cursor-pointer hover:bg-gray-50 transition-colors' : ''}`}
                onClick={() => onExperimentSelect && onExperimentSelect(result)}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3 flex-1">
                    <CheckCircle className="h-4 w-4 text-green-600 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <h5 className="font-medium text-gray-900 truncate">{result.config.name}</h5>
                      <p className="text-sm text-gray-500">
                        完成时间: {result.endTime ? new Date(result.endTime).toLocaleString() : '未知'}
                      </p>
                      <p className="text-xs text-gray-400">
                        响应数量: {result.responses.length} | 状态: {result.status}
                      </p>
                    </div>
                  </div>
                  <div className="flex space-x-2">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteExperiment(result.config.name);
                      }}
                      className="p-1 text-red-600 hover:text-red-700"
                      title="删除实验"
                    >
                      <Trash className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 空状态 */}
      {runningExperiments.length === 0 && completedExperiments.length === 0 && (
        <div className="text-center py-12">
          <div className="text-gray-400 mb-4">
            <Play className="h-12 w-12 mx-auto" />
          </div>
          <h3 className="text-lg font-medium text-gray-900 mb-2">暂无实验</h3>
          <p className="text-gray-500">
            开始您的第一个实验，或者同时运行多个实验进行对比研究
          </p>
        </div>
      )}
    </div>
  );
}; 