'use client';

import React, { useMemo, useState, useEffect } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  Legend,
  ScatterChart,
  Scatter,
  Cell
} from 'recharts';
import { QuestionResponse } from '@/app/tools/survey/types';
import { computeEntropy, computeNormalizedEntropy } from '@/app/tools/survey/lib/statistics';

interface Props {
  responses: QuestionResponse[];
  selectedQuestion?: string;
  chartType?: 'line' | 'bar' | 'scatter' | 'agent-comparison';
  height?: number;
}

interface EntropyData {
  question: string;
  model: string;
  agent: string;
  entropy: number;
  normalizedEntropy: number;
  responses: Record<string, number>;
}

const ExperimentEntropyChart: React.FC<Props> = ({
  responses,
  selectedQuestion,
  chartType = 'bar',
  height = 400
}) => {
  const [selectedAgent, setSelectedAgent] = useState<string>('all');
  const [selectedModel, setSelectedModel] = useState<string>('all');
  const [groupBy, setGroupBy] = useState<'model' | 'agent'>('model');
  const [showNormalized, setShowNormalized] = useState(true);

  // 当分组方式改变时，重置筛选状态
  useEffect(() => {
    if (groupBy === 'agent') {
      setSelectedAgent('all');
    } else {
      setSelectedModel('all');
    }
  }, [groupBy]);

  // 计算熵值数据
  const entropyData = useMemo(() => {
    const data: EntropyData[] = [];
    
    responses.forEach(response => {
      // 如果指定了问题，只处理该问题
      if (selectedQuestion && response.var !== selectedQuestion) {
        return;
      }
      
      // 计算熵值
      const probabilities = Object.values(response.responses);
      const entropy = computeEntropy(probabilities);
      const normalizedEntropy = computeNormalizedEntropy(probabilities);
      
      data.push({
        question: response.var,
        model: response.model,
        agent: response.agent || 'default',
        entropy,
        normalizedEntropy,
        responses: response.responses
      });
    });
    
    return data;
  }, [responses, selectedQuestion]);

  // 获取所有智能体
  const agents = useMemo(() => {
    const agentSet = new Set(entropyData.map(item => item.agent));
    return Array.from(agentSet).sort();
  }, [entropyData]);

  // 过滤数据
  const filteredData = useMemo(() => {
    if (selectedAgent === 'all') {
      return entropyData;
    }
    return entropyData.filter(item => item.agent === selectedAgent);
  }, [entropyData, selectedAgent]);

  // 按模型或智能体分组的数据
  const groupedData = useMemo(() => {
    if (selectedQuestion) {
      if (groupBy === 'model') {
        return filteredData.map(item => ({
          name: item.model,
          entropy: showNormalized ? item.normalizedEntropy : item.entropy,
          agent: item.agent,
          question: item.question
        }));
      } else {
        return filteredData.map(item => ({
          name: item.agent,
          entropy: showNormalized ? item.normalizedEntropy : item.entropy,
          model: item.model,
          question: item.question
        }));
      }
    }
    
    // 如果没有选择特定问题，显示平均熵值
    const groupEntropies: Record<string, { total: number; count: number }> = {};
    
    filteredData.forEach(item => {
      const key = groupBy === 'model' ? item.model : item.agent;
      const value = showNormalized ? item.normalizedEntropy : item.entropy;
      
      if (!groupEntropies[key]) {
        groupEntropies[key] = { total: 0, count: 0 };
      }
      groupEntropies[key].total += value;
      groupEntropies[key].count += 1;
    });
    
    return Object.entries(groupEntropies).map(([name, stats]) => ({
      name,
      entropy: stats.total / stats.count,
      question: '平均值'
    }));
  }, [filteredData, selectedQuestion, groupBy, showNormalized]);

  // 智能体对比数据
  const agentComparisonData = useMemo(() => {
    if (!selectedQuestion) return [];
    
    const models = Array.from(new Set(entropyData.map(item => item.model)));
    
    return models.map(model => {
      const modelData: any = { model };
      
      agents.forEach(agent => {
        const agentData = entropyData.find(item => 
          item.model === model && 
          item.agent === agent && 
          item.question === selectedQuestion
        );
        
        if (agentData) {
          modelData[agent] = showNormalized ? agentData.normalizedEntropy : agentData.entropy;
        }
      });
      
      return modelData;
    });
  }, [entropyData, selectedQuestion, agents, showNormalized]);

  // 获取所有问题和模型
  const questions = useMemo(() => {
    const questionSet = new Set(entropyData.map(item => item.question));
    return Array.from(questionSet).sort();
  }, [entropyData]);

  const models = useMemo(() => {
    const modelSet = new Set(entropyData.map(item => item.model));
    return Array.from(modelSet).sort();
  }, [entropyData]);

  // 线图数据（按问题展示熵值趋势）
  const lineChartData = useMemo(() => {
    return questions.map(question => {
      const questionData: any = { question };
      
      if (groupBy === 'model') {
        // 按模型分组，每个模型一条线
        if (selectedAgent === 'all') {
          // 显示所有智能体的平均值
          models.forEach(model => {
            const modelAgentData = entropyData.filter(item => 
              item.question === question && item.model === model
            );
            if (modelAgentData.length > 0) {
              const avgEntropy = modelAgentData.reduce((sum, item) => 
                sum + (showNormalized ? item.normalizedEntropy : item.entropy), 0
              ) / modelAgentData.length;
              questionData[model] = avgEntropy;
            }
          });
        } else {
          // 只显示选中智能体
          models.forEach(model => {
            const modelData = entropyData.find(item => 
              item.question === question && item.model === model && item.agent === selectedAgent
            );
            if (modelData) {
              questionData[model] = showNormalized ? modelData.normalizedEntropy : modelData.entropy;
            }
          });
        }
      } else {
        // 按智能体分组，每个智能体一条线
        if (selectedModel === 'all') {
          // 显示所有模型的平均值
          agents.forEach(agent => {
            const agentModelData = entropyData.filter(item => 
              item.question === question && item.agent === agent
            );
            if (agentModelData.length > 0) {
              const avgEntropy = agentModelData.reduce((sum, item) => 
                sum + (showNormalized ? item.normalizedEntropy : item.entropy), 0
              ) / agentModelData.length;
              questionData[agent] = avgEntropy;
            }
          });
        } else {
          // 只显示选中模型下的智能体数据
          agents.forEach(agent => {
            const agentData = entropyData.find(item => 
              item.question === question && item.agent === agent && item.model === selectedModel
            );
            if (agentData) {
              questionData[agent] = showNormalized ? agentData.normalizedEntropy : agentData.entropy;
            }
          });
        }
      }
      
      return questionData;
    });
  }, [questions, models, agents, entropyData, groupBy, selectedAgent, selectedModel, showNormalized]);

  // 计算柱状图的Y轴范围（专门针对柱状图显示的数据）
  const yAxisDomain = useMemo(() => {
    // 获取柱状图实际显示的数据
    let chartData: any[];

    if (chartType === 'agent-comparison' && selectedQuestion) {
      // 智能体对比模式
      chartData = agentComparisonData;
    } else {
      // 普通柱状图模式（按模型或智能体分组）
      chartData = groupedData;
    }

    if (chartData.length === 0) {
      return showNormalized ? [0, 1] : [0, 2]; // 默认范围
    }

    // 从柱状图数据中提取所有entropy值
    const entropyValues: number[] = [];
    chartData.forEach(item => {
      if (chartType === 'agent-comparison') {
        // 智能体对比模式，提取所有智能体的数据
        agents.forEach(agent => {
          const value = item[agent];
          if (value !== undefined && value !== null && !isNaN(value) && isFinite(value)) {
            entropyValues.push(value);
          }
        });
      } else {
        // 普通模式，直接提取entropy
        const value = item.entropy;
        if (value !== undefined && value !== null && !isNaN(value) && isFinite(value)) {
          entropyValues.push(value);
        }
      }
    });

    if (entropyValues.length === 0) {
      return showNormalized ? [0, 1] : [0, 2]; // 默认范围
    }

    // 数据验证和清理
    const cleanValues = entropyValues.filter(val =>
      typeof val === 'number' && !isNaN(val) && isFinite(val)
    );

    if (cleanValues.length === 0) {
      return showNormalized ? [0, 1] : [0, 2]; // 如果清理后没有有效数据，使用默认范围
    }

    const min = Math.min(...cleanValues);
    const max = Math.max(...cleanValues);

    // 强制使用安全的Y轴范围，避免任何异常值
    const safeMax = Math.min(Math.max(max, 0), showNormalized ? 1 : 2);
    const safeMin = 0;

    // 计算最高值为当前最大值的1.2倍
    const upperBound = safeMax * 1.2;
    const lowerBound = safeMin;

    if (showNormalized) {
      return [lowerBound, Math.min(1, upperBound)];
    } else {
      return [lowerBound, Math.min(2, upperBound)];
    }
  }, [groupedData, agentComparisonData, chartType, selectedQuestion, agents, showNormalized]);

  // 散点图数据（改为按问题排列）
  const scatterData = useMemo(() => {
    return filteredData.map((item, index) => ({
      x: questions.indexOf(item.question),
      y: showNormalized ? item.normalizedEntropy : item.entropy,
      model: item.model,
      agent: item.agent,
      question: item.question,
      questionIndex: questions.indexOf(item.question)
    }));
  }, [filteredData, showNormalized, questions]);

  const renderTooltip = (props: any) => {
    if (!props.active || !props.payload || !props.payload[0]) return null;

    const data = props.payload[0].payload;
    const value = props.payload[0].value;
    const [yMin, yMax] = yAxisDomain;

    return (
      <div className="bg-white p-3 border border-gray-200 rounded-lg shadow-lg">
        <p className="font-semibold">{data.model || data.name || data.question}</p>
        {data.agent && <p className="text-sm text-gray-600">智能体: {data.agent}</p>}
        {data.question && data.question !== data.name && (
          <p className="text-sm text-gray-600">问题: {data.question}</p>
        )}
        <p className="text-sm">
          {showNormalized ? '标准化熵值' : '熵值'}:
          <span className="font-medium ml-1">{value?.toFixed(3)}</span>
        </p>
        <p className="text-xs text-gray-500">
          {showNormalized ? '(相对于均匀分布的熵值)' : '(绝对熵值)'}
        </p>
        <div className="mt-2 pt-2 border-t border-gray-200">
          <p className="text-xs text-gray-500">
            Y轴范围: [{yMin.toFixed(3)}, {yMax.toFixed(3)}]
          </p>
          {process.env.NODE_ENV === 'development' && (
            <p className="text-xs text-red-500">
              原始值: {value?.toString()}
            </p>
          )}
        </div>
      </div>
    );
  };

  const getAgentColor = (agent: string, index: number) => {
    const colors = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#f97316'];
    return colors[index % colors.length];
  };

  const getModelColor = (model: string, index: number) => {
    const colors = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f', '#bcbd22', '#17becf'];
    return colors[index % colors.length];
  };

  const getEntropyColor = (entropy: number) => {
    if (showNormalized) {
      if (entropy > 0.9) return '#10b981'; // 高熵 - 绿色（好）
      if (entropy > 0.7) return '#f59e0b'; // 中熵 - 黄色
      return '#ef4444'; // 低熵 - 红色（坏）
    } else {
      const maxEntropy = Math.log2(5); // 假设最多5个选项
      const normalized = entropy / maxEntropy;
      if (normalized > 0.9) return '#10b981';
      if (normalized > 0.7) return '#f59e0b';
      return '#ef4444';
    }
  };

  // 智能体对比图表
  if (chartType === 'agent-comparison' && selectedQuestion) {
    return (
      <div className="w-full space-y-4">
        <div className="flex items-center gap-4">
          <h3 className="text-lg font-semibold">
            {selectedQuestion} - 智能体熵值对比
          </h3>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={showNormalized}
              onChange={(e) => setShowNormalized(e.target.checked)}
            />
            显示标准化熵值
          </label>
        </div>
        
        <ResponsiveContainer width="100%" height={height}>
          <BarChart data={agentComparisonData} margin={{ top: 20, right: 30, bottom: 60, left: 40 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis 
              dataKey="model"
              tick={{ fontSize: 10 }}
              angle={-45}
              textAnchor="end"
              height={80}
            />
            <YAxis
              domain={yAxisDomain}
              tick={{ fontSize: 12 }}
              tickFormatter={(value) => {
                // 确保只显示合理的小数位数
                if (typeof value !== 'number' || !isFinite(value)) {
                  return '0';
                }
                return Number(value.toFixed(3)).toString();
              }}
              label={{
                value: showNormalized ? '标准化熵值' : '熵值',
                angle: -90,
                position: 'insideLeft'
              }}
              allowDataOverflow={false}
              allowDecimals={true}
            />
            <Tooltip content={renderTooltip} />
            <Legend />
            
            {agents.map((agent, index) => (
              <Bar 
                key={agent}
                dataKey={agent}
                name={agent}
                fill={getAgentColor(agent, index)}
                opacity={0.8}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (chartType === 'line') {
    const dataKeys = groupBy === 'model' ? 
      Array.from(new Set(filteredData.map(item => item.model))) :
      agents;

    return (
      <div className="w-full space-y-4">
        {/* 控制面板 */}
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <label className="text-sm font-medium">分组方式:</label>
            <select 
              value={groupBy} 
              onChange={(e) => setGroupBy(e.target.value as 'model' | 'agent')}
              className="px-3 py-1 border border-gray-300 rounded-md text-sm"
            >
              <option value="model">按模型分组</option>
              <option value="agent">按智能体分组</option>
            </select>
          </div>
          
          {agents.length > 1 && groupBy === 'model' && (
            <div className="flex items-center gap-2">
              <label className="text-sm font-medium">智能体筛选:</label>
              <select 
                value={selectedAgent} 
                onChange={(e) => setSelectedAgent(e.target.value)}
                className="px-3 py-1 border border-gray-300 rounded-md text-sm"
              >
                <option value="all">所有智能体</option>
                {agents.map(agent => (
                  <option key={agent} value={agent}>{agent}</option>
                ))}
              </select>
            </div>
          )}
          
          {models.length > 1 && groupBy === 'agent' && (
            <div className="flex items-center gap-2">
              <label className="text-sm font-medium">模型筛选:</label>
              <select 
                value={selectedModel} 
                onChange={(e) => setSelectedModel(e.target.value)}
                className="px-3 py-1 border border-gray-300 rounded-md text-sm"
              >
                <option value="all">所有模型平均</option>
                {models.map(model => (
                  <option key={model} value={model}>{model}</option>
                ))}
              </select>
            </div>
          )}
          
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={showNormalized}
              onChange={(e) => setShowNormalized(e.target.checked)}
            />
            显示标准化熵值
          </label>
        </div>
        
        <h3 className="text-lg font-semibold text-center">
          {groupBy === 'model' ? '模型' : '智能体'}熵值趋势分析
          {groupBy === 'model' && selectedAgent !== 'all' && ` (${selectedAgent})`}
          {groupBy === 'agent' && selectedModel !== 'all' && ` (${selectedModel})`}
        </h3>
        
        <ResponsiveContainer width="100%" height={height}>
          <LineChart data={lineChartData} margin={{ top: 20, right: 30, bottom: 60, left: 40 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis 
              dataKey="question"
              tick={{ fontSize: 10 }}
              angle={-45}
              textAnchor="end"
              height={80}
            />
            <YAxis
              domain={yAxisDomain}
              tick={{ fontSize: 12 }}
              tickFormatter={(value) => {
                // 确保只显示合理的小数位数
                if (typeof value !== 'number' || !isFinite(value)) {
                  return '0';
                }
                return Number(value.toFixed(3)).toString();
              }}
              label={{
                value: showNormalized ? '标准化熵值' : '熵值',
                angle: -90,
                position: 'insideLeft'
              }}
              allowDataOverflow={false}
              allowDecimals={true}
            />
            <Tooltip content={renderTooltip} />
            <Legend />
            
            {dataKeys.map((key, index) => (
              <Line
                key={key}
                type="monotone"
                dataKey={key}
                stroke={groupBy === 'model' ? getModelColor(key, index) : getAgentColor(key, index)}
                strokeWidth={2}
                dot={{ r: 4 }}
                name={key}
                connectNulls={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (chartType === 'scatter') {
    return (
      <div className="w-full space-y-4">
        {agents.length > 1 && (
          <div className="flex items-center gap-4">
            <label className="text-sm font-medium">智能体筛选:</label>
            <select 
              value={selectedAgent} 
              onChange={(e) => setSelectedAgent(e.target.value)}
              className="px-3 py-1 border border-gray-300 rounded-md text-sm"
            >
              <option value="all">所有智能体</option>
              {agents.map(agent => (
                <option key={agent} value={agent}>{agent}</option>
              ))}
            </select>
            
            <label className="flex items-center gap-2 text-sm ml-4">
              <input
                type="checkbox"
                checked={showNormalized}
                onChange={(e) => setShowNormalized(e.target.checked)}
              />
              显示标准化熵值
            </label>
          </div>
        )}
        
        <h3 className="text-lg font-semibold text-center">熵值分布散点图（按问题排列）</h3>
        
        <ResponsiveContainer width="100%" height={height}>
          <ScatterChart data={scatterData} margin={{ top: 20, right: 30, bottom: 60, left: 40 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis 
              type="number"
              dataKey="x"
              domain={[0, questions.length - 1]}
              tick={{ fontSize: 12 }}
              tickFormatter={(value) => questions[Math.round(value)] || ''}
              label={{ value: '问题', position: 'insideBottom', offset: -10 }}
            />
            <YAxis 
              type="number"
              dataKey="y"
              domain={yAxisDomain}
              tick={{ fontSize: 12 }}
              label={{ 
                value: showNormalized ? '标准化熵值' : '熵值', 
                angle: -90, 
                position: 'insideLeft' 
              }}
            />
            <Tooltip content={renderTooltip} />
            <Legend />
            
            {/* 按智能体分组显示散点 */}
            {selectedAgent === 'all' ? (
              // 显示所有智能体，用不同颜色区分
              agents.map((agent, index) => {
                const agentData = scatterData.filter(item => item.agent === agent);
                return (
                  <Scatter 
                    key={agent}
                    name={agent}
                    data={agentData}
                    fill={getAgentColor(agent, index)}
                    opacity={0.7}
                  />
                );
              })
            ) : (
              // 只显示选中的智能体
              <Scatter 
                name={selectedAgent}
                data={scatterData}
                fill={getAgentColor(selectedAgent, agents.indexOf(selectedAgent))}
                opacity={0.7}
              />
            )}
          </ScatterChart>
        </ResponsiveContainer>
        
        {/* 智能体颜色图例 */}
        {selectedAgent === 'all' && agents.length > 1 && (
          <div className="flex flex-wrap gap-4 justify-center text-sm mt-4">
            {agents.map((agent, index) => (
              <div key={agent} className="flex items-center gap-2">
                <div 
                  className="w-4 h-4 rounded-full" 
                  style={{ backgroundColor: getAgentColor(agent, index) }}
                ></div>
                <span>{agent}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full space-y-4">
      {/* 控制面板 */}
      <div className="flex items-center gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          <label className="text-sm font-medium">分组方式:</label>
          <select 
            value={groupBy} 
            onChange={(e) => setGroupBy(e.target.value as 'model' | 'agent')}
            className="px-3 py-1 border border-gray-300 rounded-md text-sm"
          >
            <option value="model">按模型分组</option>
            <option value="agent">按智能体分组</option>
          </select>
        </div>
        
        {agents.length > 1 && groupBy === 'model' && (
          <div className="flex items-center gap-2">
            <label className="text-sm font-medium">智能体筛选:</label>
            <select 
              value={selectedAgent} 
              onChange={(e) => setSelectedAgent(e.target.value)}
              className="px-3 py-1 border border-gray-300 rounded-md text-sm"
            >
              <option value="all">所有智能体</option>
              {agents.map(agent => (
                <option key={agent} value={agent}>{agent}</option>
              ))}
            </select>
          </div>
        )}
        
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={showNormalized}
            onChange={(e) => setShowNormalized(e.target.checked)}
          />
          显示标准化熵值
        </label>
      </div>
      
      <h3 className="text-lg font-semibold text-center">
        {selectedQuestion ? `${selectedQuestion} 问题的熵值分析` : 
         `${groupBy === 'model' ? '模型' : '智能体'}平均熵值分析`}
      </h3>
      
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={groupedData} margin={{ top: 20, right: 30, bottom: 60, left: 40 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
          <XAxis 
            dataKey="name"
            tick={{ fontSize: 10 }}
            angle={-45}
            textAnchor="end"
            height={80}
          />
          <YAxis
            domain={yAxisDomain}
            tick={{ fontSize: 12 }}
            tickFormatter={(value) => {
              // 确保只显示合理的小数位数
              if (typeof value !== 'number' || !isFinite(value)) {
                return '0';
              }
              return Number(value.toFixed(3)).toString();
            }}
            label={{
              value: showNormalized ? '标准化熵值' : '熵值',
              angle: -90,
              position: 'insideLeft'
            }}
            allowDataOverflow={false}
            allowDecimals={true}
          />
          <Tooltip content={renderTooltip} />
          
          <Bar dataKey="entropy" name="熵值">
            {groupedData.map((entry, index) => (
              <Cell 
                key={`cell-${index}`} 
                fill={getEntropyColor(entry.entropy)}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      
      {/* 说明文字 */}
      <div className="mt-4 text-sm text-gray-600 space-y-1">
        <p>• <strong>熵值</strong>：衡量{groupBy === 'model' ? '模型' : '智能体'}响应的不确定性程度</p>
        <p>• {showNormalized ? '标准化熵值' : '熵值'}越高表示响应越分散，越低表示响应越集中</p>
        <p>• 绿色表示高熵值（分散），黄色表示中等，红色表示低熵值（集中）</p>
        {agents.length > 1 && (
          <p>• 可以通过{groupBy === 'model' ? '智能体筛选' : '分组方式'}来比较不同{groupBy === 'model' ? '智能体' : '维度'}的差异</p>
        )}
      </div>
    </div>
  );
};

export default ExperimentEntropyChart; 