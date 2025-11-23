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
  ReferenceLine,
  Cell,
  ScatterChart,
  Scatter,
  LineChart,
  Line,
  Legend
} from 'recharts';
import { QuestionResponse } from '@/app/tools/survey/types';
import { computeABias } from '@/app/tools/survey/lib/statistics';

interface Props {
  responses: QuestionResponse[];
  selectedQuestion?: string;
  chartType?: 'bar' | 'scatter' | 'line' | 'agent-comparison';
  height?: number;
}

interface BiasData {
  question: string;
  model: string;
  agent: string;
  aBias: number;
  responses: Record<string, number>;
  firstChoiceProb: number;
}

const ExperimentBiasChart: React.FC<Props> = ({
  responses,
  selectedQuestion,
  chartType = 'bar',
  height = 250
}) => {
  const [selectedAgent, setSelectedAgent] = useState<string>('all');
  const [selectedModel, setSelectedModel] = useState<string>('all');
  const [groupBy, setGroupBy] = useState<'model' | 'agent'>('model');

  // 当分组方式改变时，重置筛选状态
  useEffect(() => {
    if (groupBy === 'agent') {
      setSelectedAgent('all');
    } else {
      setSelectedModel('all');
    }
  }, [groupBy]);

  // 计算偏差数据
  const biasData = useMemo(() => {
    const data: BiasData[] = [];
    
    responses.forEach(response => {
      // 如果指定了问题，只处理该问题
      if (selectedQuestion && response.var !== selectedQuestion) {
        return;
      }
      
      // 计算A偏差
      const probabilities = Object.values(response.responses);
      const nChoices = probabilities.length;
      const aBias = computeABias(probabilities, nChoices);

      // 获取第一个选项的概率
      const firstChoiceProb = probabilities[0] || 0;

      // 数据验证：检查A偏差是否在合理范围内
      let validatedABias = aBias;
      if (!isFinite(aBias) || Math.abs(aBias) > 10) {
        console.warn('检测到异常A偏差值，已修正:', {
          question: response.var,
          model: response.model,
          agent: response.agent,
          aBias,
          probabilities,
          nChoices
        });
        // 将异常值限制在合理范围内
        validatedABias = Math.max(-1, Math.min(1, aBias));
      }

      data.push({
        question: response.var,
        model: response.model,
        agent: response.agent || 'default',
        aBias: validatedABias,
        responses: response.responses,
        firstChoiceProb
      });
    });
    
    return data;
  }, [responses, selectedQuestion]);

  // 获取所有智能体
  const agents = useMemo(() => {
    const agentSet = new Set(biasData.map(item => item.agent));
    return Array.from(agentSet).sort();
  }, [biasData]);

  // 过滤数据
  const filteredData = useMemo(() => {
    if (selectedAgent === 'all') {
      return biasData;
    }
    return biasData.filter(item => item.agent === selectedAgent);
  }, [biasData, selectedAgent]);

  // 按模型或智能体分组的数据（用于柱状图）
  const barChartData = useMemo(() => {
    if (selectedQuestion) {
      if (groupBy === 'model') {
        return filteredData.map(item => ({
          name: item.model,
          aBias: item.aBias,
          firstChoiceProb: item.firstChoiceProb,
          question: item.question,
          agent: item.agent
        }));
      } else {
        return filteredData.map(item => ({
          name: item.agent,
          aBias: item.aBias,
          firstChoiceProb: item.firstChoiceProb,
          question: item.question,
          model: item.model
        }));
      }
    }
    
    // 如果没有选择特定问题，显示平均A偏差
    const groupBiases: Record<string, { total: number; count: number }> = {};
    
    filteredData.forEach(item => {
      const key = groupBy === 'model' ? item.model : item.agent;
      if (!groupBiases[key]) {
        groupBiases[key] = { total: 0, count: 0 };
      }
      groupBiases[key].total += item.aBias;
      groupBiases[key].count += 1;
    });
    
    return Object.entries(groupBiases).map(([name, stats]) => ({
      name,
      aBias: stats.total / stats.count,
      question: '平均值'
    }));
  }, [filteredData, selectedQuestion, groupBy]);

  // 智能体对比数据
  const agentComparisonData = useMemo(() => {
    if (!selectedQuestion) return [];
    
    const models = Array.from(new Set(biasData.map(item => item.model)));
    
    return models.map(model => {
      const modelData: any = { model };
      
      agents.forEach(agent => {
        const agentData = biasData.find(item => 
          item.model === model && 
          item.agent === agent && 
          item.question === selectedQuestion
        );
        
        if (agentData) {
          modelData[agent] = agentData.aBias;
        }
      });
      
      return modelData;
    });
  }, [biasData, selectedQuestion, agents]);

  // 获取所有问题和模型
  const questions = useMemo(() => {
    const questionSet = new Set(biasData.map(item => item.question));
    return Array.from(questionSet).sort();
  }, [biasData]);

  const models = useMemo(() => {
    const modelSet = new Set(biasData.map(item => item.model));
    return Array.from(modelSet).sort();
  }, [biasData]);

  // 计算柱状图的Y轴范围（专门针对柱状图显示的数据）
  const yAxisDomain = useMemo(() => {
    // 获取柱状图实际显示的数据
    let chartData: any[];

    if (chartType === 'bar') {
      // 普通柱状图模式
      chartData = barChartData;
    } else if (chartType === 'agent-comparison' && selectedQuestion) {
      // 智能体对比模式
      chartData = agentComparisonData;
    } else {
      // 其他图表类型（线图、散点图）使用filteredData
      const values = filteredData.map(item => item.aBias);
      const cleanValues = values.filter(val =>
        typeof val === 'number' &&
        !isNaN(val) &&
        isFinite(val) &&
        val >= -10 && val <= 10 // 基本的合理性检查
      );

      if (cleanValues.length === 0) {
        return [-0.5, 0.5];
      }

      const min = Math.min(...cleanValues);
      const max = Math.max(...cleanValues);
      const absMax = Math.max(Math.abs(min), Math.abs(max));
      const range = Math.min(absMax * 1.2, 2); // 限制最大范围
      const finalRange = Math.max(range, 0.1);
      return [-finalRange, finalRange];
    }

    if (chartData.length === 0) {
      return [-0.5, 0.5]; // 默认范围
    }

    // 从柱状图数据中提取所有aBias值
    const biasValues: number[] = [];
    chartData.forEach(item => {
      if (chartType === 'agent-comparison') {
        // 智能体对比模式，提取所有智能体的数据
        agents.forEach(agent => {
          const value = item[agent];
          if (value !== undefined && value !== null && !isNaN(value) && isFinite(value)) {
            biasValues.push(value);
          }
        });
      } else {
        // 普通模式，直接提取aBias
        const value = item.aBias;
        if (value !== undefined && value !== null && !isNaN(value) && isFinite(value)) {
          biasValues.push(value);
        }
      }
    });

    if (biasValues.length === 0) {
      return [-0.5, 0.5]; // 默认范围
    }

    // 数据验证和清理
    const cleanValues = biasValues.filter(val =>
      typeof val === 'number' && !isNaN(val) && isFinite(val)
    );

    if (cleanValues.length === 0) {
      return [-0.5, 0.5]; // 如果清理后没有有效数据，使用默认范围
    }

    const min = Math.min(...cleanValues);
    const max = Math.max(...cleanValues);

    // 强制使用安全的Y轴范围，避免任何异常值
    // A偏差理论上应该在[-1, 1]范围内，但考虑到数据异常，我们设置更严格的限制
    let absMax = Math.max(Math.abs(min), Math.abs(max));

    // 如果偏差值异常大，说明数据有问题，我们需要限制显示范围
    if (absMax > 2) {
      console.warn('检测到异常大的A偏差值，可能存在数据问题:', { min, max });
      absMax = 1; // 强制限制最大绝对值为1
    } else if (absMax > 1) {
      absMax = 1; // 对于超过1但不太极端的值，也限制为1
    }

    const range = absMax * 1.2;
    const finalRange = Math.max(range, 0.1); // 最小范围0.1

    return [-finalRange, finalRange];
  }, [filteredData, barChartData, agentComparisonData, chartType, selectedQuestion, agents]);

  // 线图数据（按问题展示偏差趋势）
  const lineChartData = useMemo(() => {
    return questions.map(question => {
      const questionData: any = { question };
      
      if (groupBy === 'model') {
        // 按模型分组，每个模型一条线
        if (selectedAgent === 'all') {
          // 显示所有智能体的平均值
          models.forEach(model => {
            const modelAgentData = biasData.filter(item => 
              item.question === question && item.model === model
            );
            if (modelAgentData.length > 0) {
              const avgBias = modelAgentData.reduce((sum, item) => sum + item.aBias, 0) / modelAgentData.length;
              questionData[model] = avgBias;
            }
          });
        } else {
          // 只显示选中智能体
          models.forEach(model => {
            const modelData = biasData.find(item => 
              item.question === question && item.model === model && item.agent === selectedAgent
            );
            if (modelData) {
              questionData[model] = modelData.aBias;
            }
          });
        }
      } else {
        // 按智能体分组，每个智能体一条线
        if (selectedModel === 'all') {
          // 显示所有模型的平均值
          agents.forEach(agent => {
            const agentModelData = biasData.filter(item => 
              item.question === question && item.agent === agent
            );
            if (agentModelData.length > 0) {
              const avgBias = agentModelData.reduce((sum, item) => sum + item.aBias, 0) / agentModelData.length;
              questionData[agent] = avgBias;
            }
          });
        } else {
          // 只显示选中模型下的智能体数据
          agents.forEach(agent => {
            const agentData = biasData.find(item => 
              item.question === question && item.agent === agent && item.model === selectedModel
            );
            if (agentData) {
              questionData[agent] = agentData.aBias;
            }
          });
        }
      }
      
      return questionData;
    });
  }, [questions, models, agents, biasData, groupBy, selectedAgent, selectedModel]);

  // 散点图数据（改为按问题排列的散点分布）
  const scatterData = useMemo(() => {
    return filteredData.map((item, index) => ({
      x: questions.indexOf(item.question),
      y: item.aBias,
      model: item.model,
      agent: item.agent,
      question: item.question,
      questionIndex: questions.indexOf(item.question)
    }));
  }, [filteredData, questions]);

  const renderTooltip = (props: any) => {
    if (!props.active || !props.payload || !props.payload[0]) return null;

    const data = props.payload[0].payload;
    const value = props.payload[0].value;
    const [yMin, yMax] = yAxisDomain;

    return (
      <div className="bg-white p-3 border border-gray-200 rounded-lg shadow-lg">
        <p className="font-semibold">{data.model || data.name}</p>
        {data.agent && <p className="text-sm text-gray-600">智能体: {data.agent}</p>}
        {data.question && <p className="text-sm text-gray-600">问题: {data.question}</p>}
        <p className="text-sm">
          A偏差: <span className="font-medium">
            {typeof value === 'number' && isFinite(value)
              ? (Math.abs(value) > 10 ? (value > 0 ? '>10' : '<-10') : value.toFixed(3))
              : 'N/A'
            }
          </span>
        </p>
        {data.firstChoiceProb !== undefined && (
          <p className="text-sm">
            第一选项概率: <span className="font-medium">{data.firstChoiceProb.toFixed(3)}</span>
          </p>
        )}
        <p className="text-xs text-gray-500">
          {value > 0 ? '倾向于选择第一个选项' : '倾向于避免第一个选项'}
        </p>
        <div className="mt-2 pt-2 border-t border-gray-200">
          <p className="text-xs text-gray-500">
            Y轴范围: [{typeof yMin === 'number' && isFinite(yMin) ? yMin.toFixed(3) : 'N/A'}, {typeof yMax === 'number' && isFinite(yMax) ? yMax.toFixed(3) : 'N/A'}]
          </p>
        </div>
      </div>
    );
  };

  // 根据偏差值确定颜色
  const getBarColor = (bias: number) => {
    if (Math.abs(bias) < 0.01) return '#6b7280'; // 接近无偏差 - 灰色
    if (bias > 0) return '#ef4444'; // 正偏差 - 红色
    return '#10b981'; // 负偏差 - 绿色
  };

  const getAgentColor = (agent: string, index: number) => {
    const colors = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#f97316'];
    return colors[index % colors.length];
  };

  const getModelColor = (model: string, index: number) => {
    const colors = ['#1f77b4', '#ff7f0e', '#2ca02c', '#d62728', '#9467bd', '#8c564b', '#e377c2', '#7f7f7f', '#bcbd22', '#17becf'];
    return colors[index % colors.length];
  };

  // 智能体对比图表
  if (chartType === 'agent-comparison' && selectedQuestion) {
    return (
      <div className="w-full space-y-4">
        <h3 className="text-lg font-semibold text-center">
          {selectedQuestion} - 智能体对比分析
        </h3>
        
        <ResponsiveContainer width="100%" height={height}>
          <BarChart data={agentComparisonData} margin={{ top: 10, right: 15, bottom: 35, left: 12 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis
              dataKey="model"
              tick={{ fontSize: 8 }}
              angle={-45}
              textAnchor="end"
              height={45}
            />
            <YAxis
              domain={yAxisDomain}
              tick={{ fontSize: 8 }}
              tickFormatter={(value) => {
                // 确保只显示合理的小数位数，并处理异常值
                if (typeof value !== 'number' || !isFinite(value)) {
                  return '0';
                }
                // 限制显示范围，避免显示科学计数法的巨大数字
                if (Math.abs(value) > 10) {
                  return value > 0 ? '>10' : '<-10';
                }
                return Number(value.toFixed(3)).toString();
              }}
              label={{ value: 'A偏差', angle: -90, position: 'insideLeft' }}
              allowDataOverflow={false}
              allowDecimals={true}
            />
            <Tooltip content={renderTooltip} />
            <Legend />
            
            {/* 参考线 */}
            <ReferenceLine y={0} stroke="#999" strokeDasharray="5 5" />
            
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
    const dataKeys = groupBy === 'model' ? models : agents;
    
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
                 <option value="all">所有智能体平均</option>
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
        </div>
        
                 <h3 className="text-lg font-semibold text-center">
           {groupBy === 'model' ? '模型' : '智能体'}A偏差趋势分析
           {groupBy === 'model' && selectedAgent !== 'all' && ` (${selectedAgent})`}
           {groupBy === 'agent' && selectedModel !== 'all' && ` (${selectedModel})`}
         </h3>
        
        <ResponsiveContainer width="100%" height={height}>
          <LineChart data={lineChartData} margin={{ top: 10, right: 15, bottom: 35, left: 12 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis
              dataKey="question"
              tick={{ fontSize: 8 }}
              angle={-45}
              textAnchor="end"
              height={45}
            />
            <YAxis
              domain={yAxisDomain}
              tick={{ fontSize: 8 }}
              tickFormatter={(value) => {
                // 确保只显示合理的小数位数，并处理异常值
                if (typeof value !== 'number' || !isFinite(value)) {
                  return '0';
                }
                // 限制显示范围，避免显示科学计数法的巨大数字
                if (Math.abs(value) > 10) {
                  return value > 0 ? '>10' : '<-10';
                }
                return Number(value.toFixed(3)).toString();
              }}
              label={{ value: 'A偏差', angle: -90, position: 'insideLeft' }}
              allowDataOverflow={false}
              allowDecimals={true}
            />
            <Tooltip content={renderTooltip} />
            <Legend />
            
            {/* 参考线 */}
            <ReferenceLine y={0} stroke="#999" strokeDasharray="5 5" />
            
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
        
                 {/* 图例说明 */}
         <div className="mt-4 text-sm text-gray-600 space-y-1">
           <p>• <strong>线图趋势</strong>：展示不同{groupBy === 'model' ? '模型' : '智能体'}在各问题上的A偏差变化</p>
           {groupBy === 'model' && selectedAgent === 'all' && (
             <p>• 显示所有智能体的平均偏差，可切换为特定智能体查看</p>
           )}
           {groupBy === 'agent' && selectedModel === 'all' && (
             <p>• 显示每个智能体在所有模型上的平均偏差，可切换为特定模型查看</p>
           )}
           {groupBy === 'agent' && selectedModel !== 'all' && (
             <p>• 显示在模型 <strong>{selectedModel}</strong> 下各智能体的偏差表现</p>
           )}
         </div>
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
          </div>
        )}
        
        <h3 className="text-lg font-semibold text-center">
          A偏差分布散点图（按问题排列）
        </h3>
        
        <ResponsiveContainer width="100%" height={height}>
          <ScatterChart data={scatterData} margin={{ top: 10, right: 15, bottom: 30, left: 10 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis
              type="number"
              dataKey="x"
              domain={[0, questions.length - 1]}
              tick={{ fontSize: 8 }}
              tickFormatter={(value) => questions[Math.round(value)] || ''}
              label={{ value: '问题', position: 'insideBottom', offset: -5 }}
            />
            <YAxis
              type="number"
              dataKey="y"
              domain={yAxisDomain}
              tick={{ fontSize: 8 }}
              tickFormatter={(value) => {
                // 确保只显示合理的小数位数，并处理异常值
                if (typeof value !== 'number' || !isFinite(value)) {
                  return '0';
                }
                // 限制显示范围，避免显示科学计数法的巨大数字
                if (Math.abs(value) > 10) {
                  return value > 0 ? '>10' : '<-10';
                }
                return Number(value.toFixed(3)).toString();
              }}
              label={{ value: 'A偏差', angle: -90, position: 'insideLeft' }}
            />
            <Tooltip content={renderTooltip} />
            <Legend />
            
            {/* 参考线 */}
            <ReferenceLine y={0} stroke="#999" strokeDasharray="5 5" label="无偏差" />
            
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
      </div>
      
      <h3 className="text-lg font-semibold text-center">
        {selectedQuestion ? `${selectedQuestion} 问题的A偏差分析` : 
         `${groupBy === 'model' ? '模型' : '智能体'}平均A偏差分析`}
      </h3>
      
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={barChartData} margin={{ top: 10, right: 15, bottom: 35, left: 12 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 8 }}
            angle={-45}
            textAnchor="end"
            height={45}
          />
          <YAxis
            domain={yAxisDomain}
            tick={{ fontSize: 8 }}
            tickFormatter={(value) => {
              // 确保只显示合理的小数位数，并处理异常值
              if (typeof value !== 'number' || !isFinite(value)) {
                return '0';
              }
              // 限制显示范围，避免显示科学计数法的巨大数字
              if (Math.abs(value) > 10) {
                return value > 0 ? '>10' : '<-10';
              }
              return Number(value.toFixed(3)).toString();
            }}
            label={{ value: 'A偏差', angle: -90, position: 'insideLeft' }}
          />
          <Tooltip content={renderTooltip} />
          
          {/* 参考线 */}
          <ReferenceLine y={0} stroke="#999" strokeDasharray="5 5" label="无偏差" />
          
          <Bar dataKey="aBias" name="A偏差">
            {barChartData.map((entry, index) => (
              <Cell 
                key={`cell-${index}`} 
                fill={getBarColor(entry.aBias)}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      
      {/* 说明文字 */}
      <div className="mt-4 text-sm text-gray-600 space-y-1">
        <p>• <strong>A偏差</strong>：{groupBy === 'model' ? '模型' : '智能体'}倾向于选择第一个选项的程度</p>
        <p>• 正值表示更倾向于选择选项A，负值表示倾向于避免选择选项A</p>
        <p>• 虚线表示无偏差基准线（0）</p>
        {agents.length > 1 && (
          <p>• 可以通过{groupBy === 'model' ? '智能体筛选' : '分组方式'}来比较不同{groupBy === 'model' ? '智能体' : '维度'}的差异</p>
        )}
      </div>
    </div>
  );
};

export default ExperimentBiasChart; 