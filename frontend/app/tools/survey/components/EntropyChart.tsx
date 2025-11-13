'use client';

import React from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ScatterChart,
  Scatter
} from 'recharts';
import { ChartData, ModelInfo } from '@/app/tools/survey/types';
import { CHART_COLORS } from '@/app/tools/survey/lib/constants';

interface EntropyChartProps {
  data: ChartData[];
  models: ModelInfo[];
  variables: string[];
  chartType?: 'line' | 'scatter';
  showCensus?: boolean;
  showUniform?: boolean;
  title?: string;
  width?: number;
  height?: number;
}

const EntropyChart: React.FC<EntropyChartProps> = ({
  data,
  models,
  variables,
  chartType = 'scatter',
  showCensus = true,
  showUniform = true,
  title = '模型响应熵值分析',
  width = 800,
  height = 400
}) => {
  // 数据转换 - 按模型大小排序并格式化
  const chartData = React.useMemo(() => {
    const sortedModels = [...models].sort((a, b) => a.size - b.size);
    
    return variables.map(variable => {
      const variableData = data.filter(d => d.variable === variable);
      const result: any = { variable, name: variable };
      
      sortedModels.forEach(model => {
        const modelData = variableData.find(d => d.model === model.id);
        if (modelData) {
          result[model.id] = modelData.value;
          result[`${model.id}_size`] = model.size;
        }
      });
      
      // 添加基准线数据
      if (showCensus) {
        const censusData = variableData.find(d => d.model === 'census');
        if (censusData) result.census = censusData.value;
      }
      
      if (showUniform) {
        const uniformData = variableData.find(d => d.model === 'uniform');
        if (uniformData) result.uniform = uniformData.value;
      }
      
      return result;
    });
  }, [data, models, variables, showCensus, showUniform]);

  // 散点图数据 - 模型大小 vs 熵值
  const scatterData = React.useMemo(() => {
    const result: any[] = [];
    
    models.forEach(model => {
      variables.forEach(variable => {
        const point = data.find(d => d.model === model.id && d.variable === variable);
        if (point) {
          result.push({
            x: Math.log10(model.size * 1e9), // 对数坐标
            y: point.value,
            model: model.name,
            variable,
            size: model.size,
            category: model.isInstruct ? '指令调优' : '基础模型'
          });
        }
      });
    });
    
    return result;
  }, [data, models, variables]);

  const renderTooltip = (props: any) => {
    if (!props.active || !props.payload) return null;
    
    const payload = props.payload[0]?.payload;
    if (!payload) return null;
    
    return (
      <div className="bg-white p-3 border border-gray-200 rounded-lg shadow-lg">
        <p className="font-semibold">{payload.model || payload.variable}</p>
        {payload.variable && <p className="text-sm text-gray-600">问题: {payload.variable}</p>}
        {payload.size && <p className="text-sm text-gray-600">模型大小: {payload.size}B参数</p>}
        <p className="text-sm">
          熵值: <span className="font-medium">{props.payload[0]?.value?.toFixed(3)}</span>
        </p>
        {payload.category && <p className="text-sm text-gray-600">{payload.category}</p>}
      </div>
    );
  };

  if (chartType === 'scatter') {
    return (
      <div className="w-full">
        <h3 className="text-lg font-semibold mb-4 text-center">{title}</h3>
        <ResponsiveContainer width="100%" height={height}>
          <ScatterChart data={scatterData} margin={{ top: 20, right: 30, bottom: 60, left: 40 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis 
              type="number"
              dataKey="x"
              scale="linear"
              domain={['dataMin', 'dataMax']}
              tick={{ fontSize: 12 }}
              tickFormatter={(value) => `10^${value.toFixed(0)}`}
              label={{ value: '模型大小 (参数数量)', position: 'insideBottom', offset: -10 }}
            />
            <YAxis 
              domain={[0, 1.1]}
              tick={{ fontSize: 12 }}
              label={{ value: '规范化熵值', angle: -90, position: 'insideLeft' }}
            />
            <Tooltip content={renderTooltip} />
            <Legend />
            
            {/* 基础模型 */}
            <Scatter
              name="基础模型"
              data={scatterData.filter(d => d.category === '基础模型')}
              fill={CHART_COLORS.primary}
              opacity={0.7}
              r={5}
            />
            
            {/* 指令调优模型 */}
            <Scatter
              name="指令调优模型"
              data={scatterData.filter(d => d.category === '指令调优')}
              fill={CHART_COLORS.secondary}
              opacity={0.7}
              r={5}
            />
            
            {/* 基准线 */}
            {showUniform && (
              <Line
                dataKey="uniform"
                stroke={CHART_COLORS.uniform}
                strokeWidth={2}
                strokeDasharray="5 5"
                dot={false}
                name="均匀分布"
              />
            )}
            
            {showCensus && (
              <Line
                dataKey="census"
                stroke={CHART_COLORS.census}
                strokeWidth={2}
                strokeDasharray="3 3"
                dot={false}
                name="人口普查"
              />
            )}
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return (
    <div className="w-full">
      <h3 className="text-lg font-semibold mb-4 text-center">{title}</h3>
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={chartData} margin={{ top: 20, right: 30, bottom: 60, left: 40 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
          <XAxis 
            dataKey="name"
            tick={{ fontSize: 10 }}
            angle={-45}
            textAnchor="end"
            height={80}
          />
          <YAxis 
            domain={[0, 1.1]}
            tick={{ fontSize: 12 }}
            label={{ value: '规范化熵值', angle: -90, position: 'insideLeft' }}
          />
          <Tooltip content={renderTooltip} />
          <Legend />
          
          {/* 模型线条 */}
          {models.slice(0, 5).map((model, index) => (
            <Line
              key={model.id}
              dataKey={model.id}
              stroke={Object.values(CHART_COLORS)[index % Object.values(CHART_COLORS).length]}
              strokeWidth={2}
              dot={{ r: 4 }}
              name={model.name}
              connectNulls={false}
            />
          ))}
          
          {/* 基准线 */}
          {showUniform && (
            <Line
              dataKey="uniform"
              stroke={CHART_COLORS.uniform}
              strokeWidth={2}
              strokeDasharray="5 5"
              dot={false}
              name="均匀分布"
            />
          )}
          
          {showCensus && (
            <Line
              dataKey="census"
              stroke={CHART_COLORS.census}
              strokeWidth={2}
              strokeDasharray="3 3"
              dot={false}
              name="人口普查"
            />
          )}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
};

export default EntropyChart; 