import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import { FrontendExperiment } from "@/app/dashboard/basic/experiment/running/lib/adapters/types"
import { Activity } from "lucide-react"

interface MetricsPanelProps {
  experiment: FrontendExperiment | undefined | null
}

function EmptyMetricsPanel() {
  return (
    <Card className="shadow-sm hover:shadow-md transition-shadow">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Activity className="h-4 w-4" />
          统计指标
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-center text-muted-foreground py-4">
          当前实验没有统计指标。
        </div>
      </CardContent>
    </Card>
  )
}

export function MetricsPanel({ experiment }: MetricsPanelProps) {

  console.log("experiment", experiment)
  if (!experiment || !experiment.ticks || experiment.ticks.length === 0) {
    return (
      <EmptyMetricsPanel />
    )
  }

  const allMetrics: { [key: string]: { tick: number; value: number | null }[] } =
    {}

  experiment.ticks.forEach(tick => {
    if (tick.statistics) {
      Object.entries(tick.statistics).forEach(([metricName, value]) => {
        if (!allMetrics[metricName]) {
          allMetrics[metricName] = []
        }
        const numericValue = typeof value === "number" ? value : null
        allMetrics[metricName].push({ tick: tick.number, value: numericValue })
      })
    }
  })

  for (const metric in allMetrics) {
    allMetrics[metric].sort((a, b) => a.tick - b.tick)
  }

  const metricNames = Object.keys(allMetrics)

  if (metricNames.length === 0) {
    return (
      <EmptyMetricsPanel />
    )
  }

  return (
    <div className="space-y-4">
      {metricNames.map(metricName => {
        const data = allMetrics[metricName]
        const chartConfig = {
          value: {
            label: metricName,
            color: "hsl(var(--chart-1))",
          },
        }

        return (
          <Card
            key={metricName}
            className="shadow-sm hover:shadow-md transition-shadow"
          >
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2">
                <Activity className="h-4 w-4" />
                {metricName}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ChartContainer config={chartConfig} className="h-[200px]">
                  <LineChart
                    data={data}
                    margin={{ top: 2, right: 10, left: -30, bottom: 2 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      dataKey="tick"
                      tickLine={false}
                      axisLine={false}
                      stroke="#888"
                      fontSize={12}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      stroke="#888"
                      fontSize={12}
                      tickFormatter={value => value.toLocaleString()}
                    />
                    <ChartTooltip
                      cursor={false}
                      content={<ChartTooltipContent indicator="dot" />}
                    />
                    <Line
                      dataKey="value"
                      type="monotone"
                      stroke="var(--color-primary, hsl(var(--primary)))"
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4 }}
                      connectNulls={false}
                      name={metricName}
                    />
                  </LineChart>
                {/* <ResponsiveContainer width="100%" height="100%">
                </ResponsiveContainer> */}
              </ChartContainer>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}

