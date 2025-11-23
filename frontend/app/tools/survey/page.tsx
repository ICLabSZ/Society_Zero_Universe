'use client';

import React, { useState, useEffect } from 'react';
import { ExperimentRunner } from '@/app/tools/survey/components/ExperimentRunner';
import { ExperimentResults } from '@/app/tools/survey/components/ExperimentResults';
import { MultiExperimentManager as MultiExperimentManagerComponent } from '@/app/tools/survey/components/MultiExperimentManager';
import { ExperimentResult, RunningExperiment } from '@/app/tools/survey/types';
import { CircleStop } from 'lucide-react';
import { MultiExperimentManager } from '@/app/tools/survey/lib/experiment';
import { useAuth } from '@/app/login/context';

export default function HomePage() {
  const [currentView, setCurrentView] = useState<'analysis' | 'experiment' | 'multi-experiment'>('experiment');
  const [experimentResult, setExperimentResult] = useState<ExperimentResult | null>(null);
  const [runningExperiments, setRunningExperiments] = useState<RunningExperiment[]>([]);
  const { user } = useAuth();

  const multiManager = MultiExperimentManager.getInstance();

  // 监听用户变化，设置多实验管理器的当前用户
  useEffect(() => {
    const setCurrentUser = async () => {
      await multiManager.setCurrentUser(user?.id || null);
    };
    setCurrentUser();
  }, [user, multiManager]);

  // 监听多实验状态变化
  useEffect(() => {
    const handleMultiExperimentUpdate = (experiments: RunningExperiment[]) => {
      setRunningExperiments(experiments);
    };

    multiManager.addProgressCallback(handleMultiExperimentUpdate);
    setRunningExperiments(multiManager.getRunningExperiments());

    return () => {
      multiManager.removeProgressCallback(handleMultiExperimentUpdate);
    };
  }, [multiManager]);

  const handleExperimentComplete = (result: ExperimentResult) => {
    setExperimentResult(result);
    setCurrentView('analysis'); // 实验完成后切换到结果分析视图
  };

  const handleExperimentSelect = (result: ExperimentResult) => {
    setExperimentResult(result);
    setCurrentView('analysis');
  };

  return (
    <main className="flex flex-col flex-grow px-2 sm:px-4 lg:px-[5%] overflow-y-auto">
      <div className="pt-2 sm:pt-4 lg:pt-[3%] flex-1">
        {/* 全局多实验进度条 - 只在有运行中的实验时显示 */}
        {runningExperiments.length > 0 && (
          <>
            {/* 手机端进度条 */}
            <div className="block sm:hidden mb-4">
              <div className="bg-red-500 text-white rounded-lg p-4 shadow-lg">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center">
                    <div className="w-3 h-3 bg-white rounded-full animate-pulse mr-2"></div>
                    <span className="font-semibold text-sm">
                      {runningExperiments.length} 个实验运行中
                    </span>
                  </div>
                  <div className="flex space-x-2">
                    {currentView !== 'multi-experiment' && (
                      <button
                        onClick={() => setCurrentView('multi-experiment')}
                        className="px-3 py-1 bg-white text-red-500 text-xs rounded font-medium"
                      >
                        查看
                      </button>
                    )}
                    <button
                      onClick={() => multiManager.stopAllExperiments()}
                      className="px-3 py-1 bg-white/20 text-white text-xs rounded font-medium"
                    >
                      停止
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {runningExperiments.slice(0, 4).map((experiment) => (
                    <div key={experiment.id} className="bg-white/20 rounded p-2">
                      <div className="text-xs font-medium text-white truncate mb-1">
                        {experiment.config.name.slice(0, 8)}...
                      </div>
                      <div className="w-full bg-white/30 rounded-full h-1.5 mb-1">
                        <div
                          className="bg-white h-1.5 rounded-full transition-all duration-300"
                          style={{
                            width: experiment.progress.total > 0
                              ? `${(experiment.progress.completed / experiment.progress.total) * 100}%`
                              : '0%'
                          }}
                        />
                      </div>
                    </div>
                  ))}
                  {runningExperiments.length > 4 && (
                    <div className="bg-white/20 rounded p-2 flex items-center justify-center">
                      <span className="text-xs text-white">
                        +{runningExperiments.length - 4}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 桌面端进度条 */}
            <div className="hidden sm:block mb-4 sm:mb-6 bg-gradient-to-r from-blue-50 to-purple-50 border border-blue-200 rounded-lg p-3 sm:p-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-3">
                <div className="flex items-center">
                  <div className="animate-pulse rounded-full h-4 w-4 sm:h-5 sm:w-5 bg-blue-600 mr-2 sm:mr-3"></div>
                  <div>
                    <h3 className="text-base sm:text-lg font-medium text-blue-800">
                      {runningExperiments.length}个实验正在并发运行
                    </h3>
                    <p className="text-xs sm:text-sm text-blue-600">
                      多实验模式已激活，您可以同时运行多个不同配置的实验
                    </p>
                  </div>
                </div>
                <div className="flex items-center space-x-2 sm:space-x-3">
                  {currentView !== 'multi-experiment' && (
                    <button
                      onClick={() => setCurrentView('multi-experiment')}
                      className="px-2 sm:px-3 py-1 bg-blue-600 text-white text-xs sm:text-sm rounded-md hover:bg-blue-700"
                    >
                      查看详情
                    </button>
                  )}
                  <button
                    onClick={() => multiManager.stopAllExperiments()}
                    className="flex items-center px-2 sm:px-3 py-1 bg-red-600 text-white text-xs sm:text-sm rounded-md hover:bg-red-700"
                  >
                    <CircleStop className="w-3 h-3 sm:w-4 sm:h-4 mr-1" />
                    <span className="hidden sm:inline">停止全部</span>
                    <span className="sm:hidden">停止</span>
                  </button>
                </div>
              </div>

              {/* 简化的多实验进度 */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {runningExperiments.slice(0, 3).map((experiment) => (
                  <div key={experiment.id} className="bg-white/60 rounded-md p-3">
                    <div className="text-sm font-medium text-gray-700 truncate">
                      {experiment.config.name}
                    </div>
                    <div className="text-xs text-gray-500 mb-1">
                      {experiment.progress.currentModel}
                    </div>
                    <div className="w-full bg-blue-100 rounded-full h-1.5">
                      <div
                        className="bg-blue-600 h-1.5 rounded-full transition-all duration-300"
                        style={{
                          width: experiment.progress.total > 0
                            ? `${(experiment.progress.completed / experiment.progress.total) * 100}%`
                            : '0%'
                        }}
                      />
                    </div>
                    <div className="text-xs text-blue-600 mt-1">
                      {experiment.progress.total > 0
                        ? `${((experiment.progress.completed / experiment.progress.total) * 100).toFixed(1)}%`
                        : '0%'}
                    </div>
                  </div>
                ))}
                {runningExperiments.length > 3 && (
                  <div className="bg-white/60 rounded-md p-3 flex items-center justify-center">
                    <span className="text-sm text-gray-600">
                      还有 {runningExperiments.length - 3} 个实验...
                    </span>
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {/* 页面标题 */}
        <div className="mb-6 sm:mb-8">
          <h1 className="text-2xl sm:text-3xl font-semibold mb-2 sm:mb-3">
            问卷调查
          </h1>
          <div className="block sm:hidden">
            <p className="text-gray-600 text-sm mb-3 leading-relaxed">
              探索不同语言模型在人口统计学调查中的表现
            </p>
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
              <div className="flex items-center mb-2">
                <div className="w-2 h-2 bg-blue-600 rounded-full mr-2"></div>
                <span className="text-blue-800 font-medium text-sm">多实验模式</span>
              </div>
              {runningExperiments.length > 0 && (
                <div className="text-blue-700 text-xs mb-1">
                  🔴 {runningExperiments.length}个实验正在运行
                </div>
              )}
              {user && (
                <div className="text-green-700 text-xs">
                  ✅ 数据已为用户 {user.name} 保存
                </div>
              )}
            </div>
          </div>
          <div className="hidden sm:block">
            <p className="text-gray-500 mb-3">
              探索不同语言模型在人口统计学调查中的表现，分析模型响应的熵值、偏差和对齐性。
              <span className="text-blue-600 font-medium">支持多实验并发运行</span>
              {runningExperiments.length > 0 && (
                <span className="text-blue-600 font-medium ml-2">
                  · {runningExperiments.length}个实验正在后台运行
                </span>
              )}
              {user && (
                <span className="text-green-600 font-medium ml-2">
                  · 实验数据已为用户 "{user.name}" 自动保存
                </span>
              )}
            </p>
          </div>
        </div>

        {/* 视图切换 */}
        <div className="mb-6 sm:mb-8">
          {/* 手机端导航 */}
          <div className="block sm:hidden">
            <div className="grid grid-cols-3 gap-2">
              <button
                onClick={() => setCurrentView('experiment')}
                className={`py-3 px-2 rounded-lg font-medium text-xs transition-all ${
                  currentView === 'experiment'
                    ? 'bg-blue-600 text-white shadow-lg transform scale-105'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                <div className="mb-1">⚙️</div>
                <div>配置</div>
                {runningExperiments.length > 0 && currentView !== 'experiment' && (
                  <div className="w-1.5 h-1.5 bg-orange-500 rounded-full mx-auto mt-1"></div>
                )}
              </button>
              <button
                onClick={() => setCurrentView('analysis')}
                className={`py-3 px-2 rounded-lg font-medium text-xs transition-all ${
                  currentView === 'analysis'
                    ? 'bg-blue-600 text-white shadow-lg transform scale-105'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                <div className="mb-1">📊</div>
                <div>分析</div>
                {runningExperiments.length > 0 && currentView !== 'analysis' && (
                  <div className="w-1.5 h-1.5 bg-orange-500 rounded-full mx-auto mt-1"></div>
                )}
              </button>
              <button
                onClick={() => setCurrentView('multi-experiment')}
                className={`py-3 px-2 rounded-lg font-medium text-xs transition-all relative ${
                  currentView === 'multi-experiment'
                    ? 'bg-blue-600 text-white shadow-lg transform scale-105'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                <div className="mb-1">🔄</div>
                <div>进程</div>
                {runningExperiments.length > 0 && (
                  <div className="absolute -top-1 -right-1 bg-red-500 text-white text-xs w-4 h-4 rounded-full flex items-center justify-center font-bold">
                    {runningExperiments.length}
                  </div>
                )}
              </button>
            </div>
          </div>

          {/* 桌面端导航 */}
          <div className="hidden sm:block">
            <div className="flex justify-start">
              <div className="flex bg-gray-100 rounded-lg p-1 relative">
                <button
                  onClick={() => setCurrentView('experiment')}
                  className={`px-6 py-2 rounded-md font-medium transition-colors relative ${
                    currentView === 'experiment'
                      ? 'bg-white text-blue-600 shadow-sm'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  实验配置
                  {runningExperiments.length > 0 && currentView !== 'experiment' && (
                    <span className="absolute -top-1 -right-1 h-3 w-3 bg-blue-500 rounded-full animate-pulse"></span>
                  )}
                </button>
                <button
                  onClick={() => setCurrentView('analysis')}
                  className={`px-6 py-2 rounded-md font-medium transition-colors relative ${
                    currentView === 'analysis'
                      ? 'bg-white text-blue-600 shadow-sm'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  结果分析
                  {runningExperiments.length > 0 && currentView !== 'analysis' && (
                    <span className="absolute -top-1 -right-1 h-3 w-3 bg-blue-500 rounded-full animate-pulse"></span>
                  )}
                </button>
                <button
                  onClick={() => setCurrentView('multi-experiment')}
                  className={`px-6 py-2 rounded-md font-medium transition-colors relative ${
                    currentView === 'multi-experiment'
                      ? 'bg-white text-blue-600 shadow-sm'
                      : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  进程管理
                  {runningExperiments.length > 0 && (
                    <span className="absolute -top-1 -right-1 flex items-center justify-center h-5 w-5 bg-blue-500 text-white text-xs rounded-full">
                      {runningExperiments.length}
                    </span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* 单个实验视图 */}
        {currentView === 'experiment' && (
          <ExperimentRunner 
            onExperimentComplete={handleExperimentComplete}
          />
        )}

        {/* 多实验管理视图 */}
        {currentView === 'multi-experiment' && (
          <MultiExperimentManagerComponent 
            onExperimentSelect={handleExperimentSelect}
          />
        )}

        {/* 分析视图 */}
        {currentView === 'analysis' && (
          <>
            {experimentResult ? (
              <ExperimentResults
                result={experimentResult}
                onNewExperiment={() => setCurrentView('experiment')}
              />
            ) : (
              <>
                {/* 手机端空状态 */}
                <div className="block sm:hidden">
                  <div className="text-center py-8">
                    <div className="mb-6">
                      <div className="mx-auto w-20 h-20 bg-gray-100 rounded-full flex items-center justify-center mb-4">
                        <span className="text-3xl">📋</span>
                      </div>
                    </div>
                    <h3 className="text-lg font-semibold text-gray-900 mb-3">
                      开始您的实验
                    </h3>
                    <p className="text-gray-600 text-sm mb-6 px-4">
                      配置并运行实验来探索语言模型在人口统计调查中的表现
                    </p>
                    <div className="space-y-3 px-4">
                      <button
                        onClick={() => setCurrentView('experiment')}
                        className="w-full bg-blue-600 text-white py-3 rounded-xl font-medium shadow-lg hover:bg-blue-700 transition-colors"
                      >
                        ⚡ 快速开始
                      </button>
                      <button
                        onClick={() => setCurrentView('multi-experiment')}
                        className="w-full bg-gray-100 text-gray-700 py-3 rounded-xl font-medium hover:bg-gray-200 transition-colors"
                      >
                        🔄 批量实验
                      </button>
                    </div>
                  </div>
                </div>

                {/* 桌面端空状态 */}
                <div className="hidden sm:block text-center py-16">
                  <div className="max-w-md mx-auto">
                    <div className="mb-6">
                      <svg className="mx-auto h-24 w-24 text-gray-300" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M3 3a1 1 0 000 2v8a2 2 0 002 2h2.586l-1.293 1.293a1 1 0 101.414 1.414L10 15.414l2.293 2.293a1 1 0 001.414-1.414L12.414 15H15a2 2 0 002-2V5a1 1 0 100-2H3zm11.707 4.707a1 1 0 00-1.414-1.414L10 9.586 8.707 8.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                      </svg>
                    </div>
                    <h3 className="text-xl font-semibold text-gray-900 mb-4">
                      暂无实验数据
                    </h3>
                    <p className="text-gray-600 mb-6">
                      您需要先运行实验以生成结果数据。可以运行单个实验或同时运行多个实验进行对比研究。
                    </p>
                    <div className="flex flex-col sm:flex-row gap-3 justify-center">
                      <button
                        onClick={() => setCurrentView('experiment')}
                        className="inline-flex items-center px-6 py-3 border border-transparent text-base font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                      >
                        启动实验
                      </button>
                      <button
                        onClick={() => setCurrentView('multi-experiment')}
                        className="inline-flex items-center px-6 py-3 border border-blue-600 text-base font-medium rounded-md text-blue-600 bg-white hover:bg-blue-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                      >
                        进程管理
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
} 