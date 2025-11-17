"use client"

import { useMemo } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { FrontendExperiment, FrontendActor } from "@/app/dashboard/basic/experiment/running/lib/adapters/types"
import { ResponsiveContainer, LineChart, XAxis, YAxis, Tooltip, Legend, Line } from "recharts"
import { AlertCircle, LineChart as LineChartIcon } from "lucide-react"

interface ParamsPanelProps {
  experiment: FrontendExperiment | null
  selectedActor: FrontendActor | null
  currentTick: number
}

// 检查一个值是否可以被视为数字
const isNumeric = (value: any): value is number => {
  return value !== null && !isNaN(parseFloat(value)) && isFinite(value);
};

export function ParamsPanel({ experiment, selectedActor, currentTick }: ParamsPanelProps) {
  const chartData = useMemo(() => {
    if (!selectedActor || !experiment?.ticks) {
      return []
    }

    const allKeys = [
      ...Object.keys(selectedActor.attrs || {}),
      ...Object.keys(selectedActor.params || {}),
    ]
    const uniqueKeys = [...new Set(allKeys)]

    const plottableCharts: { key: string; data: { tick: number; value: number }[] }[] = []

    uniqueKeys.forEach(key => {
      const history: { tick: number; value: number }[] = []
      let isPlottable = false

      for (let i = 0; i <= currentTick; i++) {
        const tickData = experiment.ticks.find(t => t.number === i)
        if (!tickData) continue

        const actorState = tickData.actorStates?.[selectedActor.id]

        // 合并属性和参数
        const currentAttrs = { ...(selectedActor.attrs || {}), ...(actorState?.attrs || {}) }
        const currentParams = { ...(selectedActor.params || {}), ...(actorState?.params || {}) }

        const value = (currentAttrs as any)[key] ?? (currentParams as any)[key]

        if (isNumeric(value)) {
          isPlottable = true // 只要历史中出现一次数字，就认为可以绘制
          history.push({ tick: i, value: Number(value) })
        } else if (isPlottable) {
          // 如果之前是可绘制的，但当前值不是，则中断或使用前一个值
          const lastValue = history[history.length - 1]?.value ?? 0;
          history.push({ tick: i, value: lastValue });
        }
      }

      // 仅当该属性/参数有过数值且值有变化时才添加图表
      if (isPlottable && history.length > 1) {
        const firstValue = history[0].value;
        const hasChanged = history.some(d => d.value !== firstValue);
        if (hasChanged) {
          plottableCharts.push({ key, data: history })
        }
      }
    })

    return plottableCharts
  }, [selectedActor, experiment?.ticks, currentTick])

  if (!selectedActor) {
    return (
      <Card className="shadow-sm">
        <CardContent className="pt-6 text-center text-muted-foreground">
          <AlertCircle className="mx-auto h-8 w-8 text-gray-400" />
          <p className="mt-2">请先选择一个Actor以分析其参数。</p>
        </CardContent>
      </Card>
    )
  }

  if (chartData.length === 0) {
    return (
      <Card className="shadow-sm">
        <CardContent className="pt-6 text-center text-muted-foreground">
          <LineChartIcon className="mx-auto h-8 w-8 text-gray-400" />
          <p className="mt-2">此Actor没有可供分析的动态数值型参数或属性。</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      {chartData.map(chart => (
        <Card key={chart.key} className="shadow-sm hover:shadow-md transition-shadow">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">{chart.key}</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={150}>
              <LineChart data={chart.data} margin={{ top: 5, right: 20, left: -10, bottom: 0 }}>
                <XAxis dataKey="tick" fontSize={10} tickLine={false} />
                <YAxis fontSize={10} tickLine={false} domain={['auto', 'auto']} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "hsl(var(--background))",
                    border: "1px solid hsl(var(--border))",
                    fontSize: "12px",
                    padding: "4px 8px",
                  }}
                  labelStyle={{ fontWeight: "bold" }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Line type="monotone" dataKey="value" name={chart.key} stroke="#8884d8" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}