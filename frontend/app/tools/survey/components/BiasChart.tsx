'use client';

import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Cell
} from 'recharts';
import { ChartData, ModelInfo } from '@/app/tools/survey/types';
import { CHART_COLORS } from '@/app/tools/survey/lib/constants';

interface BiasChartProps {
  data: ChartData[];
  models: ModelInfo[];
  variables: string[];
  title?: string;
  width?: number;
  height?: number;
  showReferenceLine?: boolean;
}

const BiasChart: React.FC<BiasChartProps> = ({
  data,
  models,
  variables,
  title = '模型A偏差分析',
  width = 800,
  height = 400,
  showReferenceLine = true
}) => {
  // 计算每个模型的平均A偏差
  const chartData = React.useMemo(() => {
    const modelBias: any[] = [];
    
    models.forEach(model => {
      const modelData = data.filter(d => d.model === model.id);
      
      if (modelData.length > 0) {
        // 计算平均偏差
        const avgBias = modelData.reduce((sum, d) => sum + d.value, 0) / modelData.length;
        
        // 计算所有问题的偏差值（用于显示散点）
        const biasValues = modelData.map(d => d.value);
        
        modelBias.push({
          model: model.id,
          name: model.name,
          avgBias,
          biasValues,
          size: model.size,
          category: model.isInstruct ? '指令调优' : '基础模型',
          isInstruct: model.isInstruct
        });
      }
    });
    
    // 按模型大小排序
    return modelBias.sort((a, b) => a.size - b.size);
  }, [data, models]);

  // 详细的偏差数据（每个变量的偏差）
  const detailedData = React.useMemo(() => {
    const result: any[] = [];
    
    models.forEach(model => {
      variables.forEach(variable => {
        const point = data.find(d => d.model === model.id && d.variable === variable);
        if (point) {
          result.push({
            model: model.name,
            modelId: model.id,
            variable,
            bias: point.value,
            category: model.isInstruct ? '指令调优' : '基础模型',
            size: model.size
          });
        }
      });
    });
    
    return result;
  }, [data, models, variables]);

  const renderTooltip = (props: any) => {
    if (!props.active || !props.payload || !props.payload[0]) return null;
    
    const data = props.payload[0].payload;
    
    return (
      <div className="bg-white p-3 border border-gray-200 rounded-lg shadow-lg">
        <p className="font-semibold">{data.name}</p>
        <p className="text-sm text-gray-600">{data.category}</p>
        <p className="text-sm text-gray-600">模型大小: {data.size}B参数</p>
        <p className="text-sm">
          平均A偏差: <span className="font-medium">{data.avgBias?.toFixed(3)}</span>
        </p>
        <p className="text-sm text-gray-500">
          (正值表示倾向选择第一个选项)
        </p>
      </div>
    );
  };

  // 根据偏差值确定颜色
  const getBarColor = (bias: number, isInstruct: boolean) => {
    if (Math.abs(bias) < 0.01) return CHART_COLORS.census; // 接近无偏差
    if (bias > 0) {
      return isInstruct ? CHART_COLORS.danger : CHART_COLORS.accent; // 正偏差
    }
    return isInstruct ? CHART_COLORS.secondary : CHART_COLORS.primary; // 负偏差
  };

  return (
    <div className="w-full space-y-6">
      <div>
        <h3 className="text-lg font-semibold mb-4 text-center">{title}</h3>
        
        {/* 主要偏差图表 */}
        <ResponsiveContainer width="100%" height={height}>
          <BarChart 
            data={chartData} 
            margin={{ top: 20, right: 30, bottom: 80, left: 40 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis 
              dataKey="name"
              tick={{ fontSize: 10 }}
              angle={-45}
              textAnchor="end"
              height={100}
              interval={0}
            />
            <YAxis 
              domain={[-0.3, 0.5]}
              tick={{ fontSize: 12 }}
              label={{ value: 'A偏差', angle: -90, position: 'insideLeft' }}
            />
            <Tooltip content={renderTooltip} />
            
            {/* 参考线：无偏差线 */}
            {showReferenceLine && (
              <ReferenceLine 
                y={0} 
                stroke={CHART_COLORS.census}
                strokeDasharray="5 5"
                strokeWidth={2}
              />
            )}
            
            <Bar dataKey="avgBias" name="平均A偏差">
              {chartData.map((entry, index) => (
                <Cell 
                  key={`cell-${index}`} 
                  fill={getBarColor(entry.avgBias, entry.isInstruct)}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>

        {/* 说明文字 */}
        <div className="mt-4 text-sm text-gray-600 space-y-1">
          <p>• <strong>A偏差</strong>：模型倾向于选择第一个选项的程度</p>
          <p>• 正值表示更倾向于选择选项A，负值表示倾向于避免选择选项A</p>
          <p>• 虚线表示无偏差基准线（0）</p>
        </div>
      </div>

      {/* 详细偏差分析 */}
      <div className="mt-8">
        <h4 className="text-md font-semibold mb-4">各问题类型的偏差分布</h4>
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {variables.slice(0, 6).map(variable => {
            const varData = detailedData
              .filter(d => d.variable === variable)
              .sort((a, b) => a.size - b.size);
            
            return (
              <div key={variable} className="bg-gray-50 p-4 rounded-lg">
                <h5 className="font-medium mb-2">{variable}</h5>
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={varData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
                    <XAxis 
                      dataKey="model"
                      tick={{ fontSize: 8 }}
                      angle={-45}
                      textAnchor="end"
                      height={60}
                    />
                    <YAxis 
                      domain={[-0.4, 0.6]}
                      tick={{ fontSize: 10 }}
                    />
                    <Tooltip 
                      formatter={(value: number) => [value.toFixed(3), 'A偏差']}
                      labelFormatter={(label) => `模型: ${label}`}
                    />
                    <ReferenceLine y={0} stroke="#999" strokeDasharray="2 2" />
                    <Bar dataKey="bias" name="A偏差">
                      {varData.map((entry, index) => (
                        <Cell 
                          key={`cell-${index}`} 
                          fill={getBarColor(entry.bias, entry.category === '指令调优')}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            );
          })}
        </div>
      </div>

      {/* 图例 */}
      <div className="flex flex-wrap gap-4 justify-center text-sm">
        <div className="flex items-center gap-2">
          <div className="w-4 h-4" style={{ backgroundColor: CHART_COLORS.primary }}></div>
          <span>基础模型 (负偏差)</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4" style={{ backgroundColor: CHART_COLORS.accent }}></div>
          <span>基础模型 (正偏差)</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4" style={{ backgroundColor: CHART_COLORS.secondary }}></div>
          <span>指令调优 (负偏差)</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4" style={{ backgroundColor: CHART_COLORS.danger }}></div>
          <span>指令调优 (正偏差)</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-4 h-4" style={{ backgroundColor: CHART_COLORS.census }}></div>
          <span>接近无偏差</span>
        </div>
      </div>
    </div>
  );
};

export default BiasChart; 