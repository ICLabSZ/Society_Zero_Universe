"use client"

import { useMemo } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { BarChart3, Users, Bot, Component, Clock, LineChart as LineChartIcon, PieChart as PieChartIcon, GitMerge, PlayCircle, Globe } from "lucide-react"
import { FrontendExperiment } from "@/app/dashboard/basic/experiment/running/lib/adapters/types"
import { ResponsiveContainer, BarChart, XAxis, YAxis, Tooltip, Legend, Bar, PieChart, Pie, Cell, Line, LineChart } from "recharts"

interface StatsModalProps {
  isOpen: boolean
  onClose: () => void
  experiment: FrontendExperiment | null
}

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884d8', '#82ca9d'];

const countFrequencies = (arr: any[], key: string) => {
  const counts = arr.reduce((acc, item) => {
    const value = item[key] || "N/A";
    acc[value] = (acc[value] || 0) + 1;
    return acc;
  }, {});
  return Object.entries(counts).map(([name, value]) => ({ name, value }));
};

const SectionTitle = ({ icon, title }: { icon: React.ReactNode, title: string }) => (
  <h2 className="text-lg font-semibold tracking-tight flex items-center gap-2 my-4 text-slate-700">
    {icon}
    {title}
  </h2>
);

export function StatsModal({ isOpen, onClose, experiment }: StatsModalProps) {
  // Actor Type Distribution
  const actorTypeDistribution = useMemo(() => {
    if (!experiment?.actors) return [];
    return countFrequencies(experiment.actors, 'type');
  }, [experiment?.actors]);

  // Dynamic Actor Attribute Charts
  const dynamicActorAttrCharts = useMemo(() => {
    if (!experiment?.actors || experiment.actors.length === 0) return [];
    const attrsToAnalyze: Record<string, any[]> = {};
    const firstActorAttrs = experiment.actors[0].attrs;
    for (const key in firstActorAttrs) {
      if (typeof firstActorAttrs[key] === 'string') attrsToAnalyze[key] = [];
    }
    experiment.actors.forEach(actor => {
      for (const key in attrsToAnalyze) {
        if (actor.attrs && typeof actor.attrs[key] === 'string') {
          attrsToAnalyze[key].push(actor.attrs[key]);
        }
      }
    });
    return Object.entries(attrsToAnalyze).map(([key, values]) => {
      const counts = values.reduce((acc: Record<string, number>, value: string) => {
        acc[value] = (acc[value] || 0) + 1;
        return acc;
      }, {});
      return { attr: key, data: Object.entries(counts).map(([name, value]) => ({ name, value })) };
    }).filter(chart => chart.data.length > 1 && chart.data.length < 20);
  }, [experiment?.actors]);

  // Metrics History (for Line Charts)
  const metricsHistory = useMemo(() => {
    if (!experiment || !experiment.ticks) return {};
    const history: Record<string, { tick: number; value: number }[]> = {};
    experiment.ticks.forEach((tick, index) => {
      if (tick.statistics) {
        Object.entries(tick.statistics).forEach(([key, value]) => {
          if (typeof value === 'number') {
            if (!history[key]) history[key] = [];
            history[key].push({ tick: index, value });
          }
        });
      }
    });
    return history;
  }, [experiment?.ticks]);

  // World Params History
  const worldParamsHistory = useMemo(() => {
    if (!experiment || !experiment.ticks) return { numeric: {}, string: {} };

    const rawHistory: Record<string, { type: 'number' | 'boolean' | 'string', values: { tick: number, value: any }[] }> = {};

    experiment.ticks.forEach((tick, index) => {
      if (tick.worldParams) {
        Object.entries(tick.worldParams).forEach(([key, value]) => {
          const type = typeof value;
          if (type === 'number' || type === 'boolean' || type === 'string') {
            if (!rawHistory[key]) {
              rawHistory[key] = { type: type as any, values: [] };
            }
            rawHistory[key].values.push({ tick: index, value });
          }
        });
      }
    });

    const numericHistory: Record<string, { tick: number; value: number }[]> = {};
    const stringFrequency: Record<string, { name: string, value: number }[]> = {};

    Object.entries(rawHistory).forEach(([key, data]) => {
      // Filter out params that didn't change
      const firstValue = data.values[0]?.value;
      const didChange = data.values.some(v => v.value !== firstValue);
      if (!didChange && data.values.length > 1) return;

      if (data.type === 'number' || data.type === 'boolean') {
        numericHistory[key] = data.values.map(v => ({
          tick: v.tick,
          value: data.type === 'boolean' ? (v.value ? 1 : 0) : v.value,
        }));
      } else if (data.type === 'string') {
        const counts = data.values.reduce((acc, v) => {
          acc[v.value] = (acc[v.value] || 0) + 1;
          return acc;
        }, {} as Record<string, number>);
        stringFrequency[key] = Object.entries(counts).map(([name, value]) => ({ name, value }));
      }
    });

    return { numeric: numericHistory, string: stringFrequency };
  }, [experiment?.ticks]);

  // Action Frequency
  const actionFrequency = useMemo(() => {
    if (!experiment?.ticks) return [];
    const actions: string[] = [];
    experiment.ticks.forEach(tick => {
      Object.values(tick.actorStates).forEach(state => {
        if (state.action_reasoning && Array.isArray(state.action_reasoning)) {
          state.action_reasoning.forEach(step => {
            if (step.action) {
              actions.push(step.action);
            }
          });
        }
      });
    });
    const counts = actions.reduce((acc, value) => {
      acc[value] = (acc[value] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [experiment?.ticks]);

  if (!experiment) return null;

  const statusBadgeVariant = ({
    running: "default",
    completed: "secondary",
    failed: "destructive",
  }[experiment.status] || "outline") as "default" | "secondary" | "destructive" | "outline";

  return (
    <Dialog open={isOpen} onOpenChange={onClose} modal={true}>
      <DialogContent className="w-[95vw] max-w-[95vw] h-[95vh] max-h-[95vh] lg:w-[60vw] lg:max-w-[60vw] lg:h-[90vh] lg:max-h-[90vh] xl:w-[60vw] xl:max-w-[60vw] xl:h-[92vh] xl:max-h-[92vh] 2xl:w-[60vw] 2xl:max-w-[60vw] 2xl:h-[94vh] 2xl:max-h-[94vh] flex flex-col">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5" />
            实验数据看板:
            <Badge variant="outline">{experiment.name}</Badge>
          </DialogTitle>
        </DialogHeader>

        <ScrollArea className="flex-1 mt-4 pr-6">
          <div className="space-y-4">

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 items-start">
              <section>
                <SectionTitle icon={<GitMerge className="h-5 w-5" />} title="概览" />
                <Card>
                  <CardHeader className="p-3"><CardTitle className="text-xs font-medium">Actor 类型分布</CardTitle></CardHeader>
                  <CardContent className="p-1">
                    <ResponsiveContainer width="100%" height={220}>
                      <BarChart data={actorTypeDistribution} margin={{ top: 10, right: 20, left: -10, bottom: 0 }}>
                        <XAxis dataKey="name" fontSize={10} tickLine={false} />
                        <YAxis allowDecimals={false} fontSize={10} tickLine={false} />
                        <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', fontSize: '10px', padding: '2px' }} />
                        <Bar dataKey="value" fill="#8884d8" name="数量" />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </section>

              <section>
                <SectionTitle icon={<PieChartIcon className="h-5 w-5" />} title="Actor 属性分析" />
                {dynamicActorAttrCharts.length > 0 ?
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {dynamicActorAttrCharts.map(chart => (
                      <Card key={chart.attr}>
                        <CardHeader className="p-3"><CardTitle className="text-xs font-medium">按 "{chart.attr}" 分布</CardTitle></CardHeader>
                        <CardContent className="p-0">
                          <ResponsiveContainer width="100%" height={220}>
                            <PieChart>
                              <Pie data={chart.data} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={60} labelLine={false} label={({ cx, cy, midAngle, innerRadius, outerRadius, percent, index }) => {
                                  const RADIAN = Math.PI / 180;
                                  const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
                                  const x = cx + radius * Math.cos(-midAngle * RADIAN);
                                  const y = cy + radius * Math.sin(-midAngle * RADIAN);
                                  return (percent > 0.05) ? <text x={x} y={y} fontSize="10px" fill="white" textAnchor={x > cx ? 'start' : 'end'} dominantBaseline="central"> {`${(percent * 100).toFixed(0)}%`} </text> : null;
                                }}>
                                {chart.data.map((entry, index) => <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />)}
                              </Pie>
                              <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', fontSize: '10px', padding: '2px' }}/>
                              <Legend wrapperStyle={{fontSize: "10px"}} iconSize={10} />
                            </PieChart>
                          </ResponsiveContainer>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                  : <Card><CardContent className="p-6 text-center text-muted-foreground">没有可供分析的 Actor 属性数据。</CardContent></Card>
                }
              </section>
            </div>

            <section>
              <SectionTitle icon={<LineChartIcon className="h-5 w-5" />} title="指标趋势" />
              {Object.keys(metricsHistory).length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                  {Object.entries(metricsHistory).map(([key, data]) => (
                    <Card key={key}>
                      <CardHeader className="p-3"><CardTitle className="text-xs font-medium">{key}</CardTitle></CardHeader>
                      <CardContent className="p-1">
                        <ResponsiveContainer width="100%" height={200}>
                          <LineChart data={data} margin={{ top: 5, right: 20, left: -10, bottom: 0 }}>
                            <XAxis dataKey="tick" fontSize={10} tickLine={false} />
                            <YAxis fontSize={10} tickLine={false} />
                            <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', fontSize: '10px', padding: '2px' }} />
                            <Legend wrapperStyle={{fontSize: "10px"}} iconSize={10} />
                            <Line type="monotone" dataKey="value" name={key} stroke="#8884d8" strokeWidth={2} dot={false} />
                          </LineChart>
                        </ResponsiveContainer>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : <Card><CardContent className="p-6 text-center text-muted-foreground">没有可供分析的指标历史数据。</CardContent></Card>}
            </section>

            <section>
                <SectionTitle icon={<PlayCircle className="h-5 w-5" />} title="智能体行动频率分析" />
                {actionFrequency.length > 0 ? (
                    <Card>
                        <CardHeader className="p-3"><CardTitle className="text-xs font-medium">智能体行动分布</CardTitle></CardHeader>
                        <CardContent className="p-1">
                            <ResponsiveContainer width="100%" height={300}>
                                <BarChart data={actionFrequency} layout="vertical" margin={{ top: 5, right: 30, left: 10, bottom: 0 }}>
                                    <XAxis type="number" fontSize={10} tickLine={false} />
                                    <YAxis type="category" dataKey="name" width={120} fontSize={10} tickLine={false} />
                                    <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', fontSize: '10px', padding: '2px' }} />
                                    <Legend wrapperStyle={{fontSize: "10px"}} iconSize={10} />
                                    <Bar dataKey="value" name="执行次数" fill="#FF8042" />
                                </BarChart>
                            </ResponsiveContainer>
                        </CardContent>
                    </Card>
                ) : <Card><CardContent className="p-6 text-center text-muted-foreground">没有智能体行动数据可供分析。</CardContent></Card>}
              </section>

            <section>
              <SectionTitle icon={<Globe className="h-5 w-5" />} title="全局参数演化" />
              {Object.keys(worldParamsHistory.numeric).length > 0 || Object.keys(worldParamsHistory.string).length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                  {Object.entries(worldParamsHistory.numeric).map(([key, data]) => (
                    <Card key={key}>
                      <CardHeader className="p-3"><CardTitle className="text-xs font-medium">{key}</CardTitle></CardHeader>
                      <CardContent className="p-1">
                        <ResponsiveContainer width="100%" height={200}>
                          <LineChart data={data} margin={{ top: 5, right: 20, left: -10, bottom: 0 }}>
                            <XAxis dataKey="tick" fontSize={10} tickLine={false} />
                            <YAxis fontSize={10} tickLine={false} />
                            <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', fontSize: '10px', padding: '2px' }} />
                            <Legend wrapperStyle={{fontSize: "10px"}} iconSize={10} />
                            <Line type="monotone" dataKey="value" name={key} stroke="#00C49F" strokeWidth={2} dot={false} />
                          </LineChart>
                        </ResponsiveContainer>
                      </CardContent>
                    </Card>
                  ))}
                  {Object.entries(worldParamsHistory.string).map(([key, data]) => (
                     <Card key={key}>
                        <CardHeader className="p-3"><CardTitle className="text-xs font-medium">{key} 分布</CardTitle></CardHeader>
                        <CardContent className="p-1">
                            <ResponsiveContainer width="100%" height={200}>
                                <BarChart data={data} layout="vertical" margin={{ top: 5, right: 30, left: 10, bottom: 0 }}>
                                    <XAxis type="number" fontSize={10} tickLine={false} />
                                    <YAxis type="category" dataKey="name" width={80} fontSize={10} tickLine={false} />
                                    <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', fontSize: '10px', padding: '2px' }} />
                                    <Bar dataKey="value" name="出现次数" fill="#FFBB28" />
                                </BarChart>
                            </ResponsiveContainer>
                        </CardContent>
                    </Card>
                  ))}
                </div>
              ) : (
                <Card><CardContent className="p-6 text-center text-muted-foreground">没有动态变化的全局参数可供分析。</CardContent></Card>
              )}
            </section>

          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}
