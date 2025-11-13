/** @format */

"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Slider } from "@/components/ui/slider"
import {
	ChartContainer,
	ChartLegend,
	ChartTooltip,
	ChartTooltipContent,
} from "@/components/ui/chart"
import type { MonitorSnapshotState } from "@/app/dashboard/pro/types/experiment-monitor"
import { useMetricsData } from "@/hooks/use-metrics-data"
import { cn } from "@/lib/utils"
import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts"

interface MetricsGraphsViewProps {
	snapshots: MonitorSnapshotState[]
	currentStep: number
	className?: string
}

const PALETTE = [
	"#2563eb",
	"#10b981",
	"#f97316",
	"#ec4899",
	"#8b5cf6",
	"#14b8a6",
	"#f59e0b",
	"#6366f1",
	"#0ea5e9",
	"#dc2626",
] as const

function getColorForKey(key: string): string {
	let hash = 0
	for (let i = 0; i < key.length; i += 1) {
		hash = (hash << 5) - hash + key.charCodeAt(i)
		hash |= 0
	}
	const index = Math.abs(hash) % PALETTE.length
	return PALETTE[index]
}

export function MetricsGraphsView({
	snapshots,
	currentStep,
	className,
}: MetricsGraphsViewProps) {
	const { defaultMetrics, allMetrics, chartData, steps } = useMetricsData({
		snapshots,
	})

	const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
	const [range, setRange] = useState<[number, number] | null>(null)

	// 初始选择默认指标
	useEffect(() => {
		if (defaultMetrics.length === 0) {
			setSelectedKeys(new Set())
			return
		}
		setSelectedKeys((prev) => {
			if (prev.size > 0) {
				return prev
			}
			return new Set(defaultMetrics.map((item) => item.key))
		})
	}, [defaultMetrics])

	// 当步数发生变化时，确保缩放范围有效
	useEffect(() => {
		if (!steps.length) {
			setRange(null)
			return
		}

		const minStep = steps[0]
		const maxStep = steps[steps.length - 1]
		setRange((prev) => {
			if (!prev) {
				return [minStep, maxStep]
			}
			const [start, end] = prev
			if (start < minStep || end > maxStep) {
				return [minStep, maxStep]
			}
			return prev
		})
	}, [steps])

	const selectedSeries = useMemo(
		() => allMetrics.filter((item) => selectedKeys.has(item.key)),
		[allMetrics, selectedKeys]
	)

	const activeRange = useMemo(() => {
		if (!range || !steps.length) {
			return null
		}
		const [start, end] = range
		return [
			Math.max(start, steps[0]),
			Math.min(end, steps[steps.length - 1]),
		] as [number, number]
	}, [range, steps])

	const visibleData = useMemo(() => {
		if (!chartData.length) {
			return []
		}
		if (!activeRange) {
			return chartData
		}
		return chartData.filter(
			(row) => row.step >= activeRange[0] && row.step <= activeRange[1]
		)
	}, [activeRange, chartData])

	const chartConfig = useMemo(() => {
		const config: Record<string, { label: string; color: string }> = {}
		selectedSeries.forEach((item) => {
			const color = getColorForKey(item.key)
			config[item.key] = {
				label: `${item.nodeId}.${item.metricName}`,
				color,
			}
		})
		return config
	}, [selectedSeries])

	const handleToggleMetric = (key: string) => {
		setSelectedKeys((prev) => {
			const next = new Set(prev)
			if (next.has(key)) {
				next.delete(key)
			} else {
				next.add(key)
			}
			return next
		})
	}

	const handleSelectAll = () => {
		setSelectedKeys(new Set(allMetrics.map((item) => item.key)))
	}

	const handleSelectDefaults = () => {
		setSelectedKeys(new Set(defaultMetrics.map((item) => item.key)))
	}

	const handleClearSelection = () => {
		setSelectedKeys(new Set())
	}

	const handleResetZoom = () => {
		if (!steps.length) {
			setRange(null)
			return
		}
		setRange([steps[0], steps[steps.length - 1]])
	}

	const handleExport = (format: "csv" | "json") => {
		if (selectedSeries.length === 0 || visibleData.length === 0) {
			return
		}

		if (typeof window === "undefined") {
			return
		}

		const selectedKeysArray = selectedSeries.map((item) => item.key)
		if (format === "csv") {
			const header = ["step", ...selectedKeysArray]
			const rows = visibleData.map((row) =>
				header
					.map((key) => {
						const value = row[key as keyof typeof row]
						if (key === "step") {
							return row.step.toString()
						}
						if (value === null || value === undefined) {
							return ""
						}
						return String(value)
					})
					.join(",")
			)
			const csvContent = [header.join(","), ...rows].join("\n")
			downloadBlob(csvContent, "metrics.csv", "text/csv;charset=utf-8;")
		} else {
			const payload = {
				range: activeRange,
				metrics: selectedSeries.map((item) => ({
					key: item.key,
					nodeId: item.nodeId,
					metricName: item.metricName,
				})),
				data: visibleData,
			}
			const jsonContent = JSON.stringify(payload, null, 2)
			downloadBlob(jsonContent, "metrics.json", "application/json")
		}
	}

	const hasData = selectedSeries.length > 0 && visibleData.length > 0

	return (
		<div className={cn("flex flex-col gap-4", className)}>
			<div className='grid grid-cols-[280px_1fr] gap-4'>
				<Card className='h-full'>
					<CardContent className='p-4 space-y-4'>
						<div className='flex items-center justify-between'>
							<h3 className='text-sm font-semibold'>指标选择</h3>
							<div className='flex items-center gap-2'>
								<Button
									variant='ghost'
									size='sm'
									onClick={handleSelectDefaults}
									disabled={defaultMetrics.length === 0}
								>
									默认
								</Button>
								<Button
									variant='ghost'
									size='sm'
									onClick={handleSelectAll}
									disabled={allMetrics.length === 0}
								>
									全选
								</Button>
								<Button
									variant='ghost'
									size='sm'
									onClick={handleClearSelection}
								>
									清空
								</Button>
							</div>
						</div>
						<ScrollArea className='h-64 rounded border border-dashed'>
							<div className='p-2 space-y-2'>
								{allMetrics.length === 0 ? (
									<div className='text-xs text-muted-foreground px-2 py-4 text-center'>
										暂无可用的数值型指标
									</div>
								) : (
									allMetrics.map((item) => {
										const key = item.key
										const isChecked = selectedKeys.has(key)
										const color = getColorForKey(key)
										return (
											<label
												key={key}
												className={cn(
													"group flex items-start gap-2 rounded px-2 py-1.5 text-xs hover:bg-muted",
													isChecked ? "bg-muted" : undefined
												)}
											>
												<Checkbox
													checked={isChecked}
													onCheckedChange={() => handleToggleMetric(key)}
												/>
												<div className='flex flex-col gap-0.5'>
													<span className='font-medium text-foreground'>
														{item.nodeId}
													</span>
													<span className='text-muted-foreground text-[11px]'>
														{item.metricName}
													</span>
												</div>
												<div
													className='ml-auto mt-1 h-2 w-2 shrink-0 rounded-sm'
													style={{ backgroundColor: color }}
												/>
											</label>
										)
									})
								)}
							</div>
						</ScrollArea>
					</CardContent>
				</Card>

				<Card>
					<CardContent className='p-4 space-y-4'>
						<div className='flex items-center justify-between'>
							<h3 className='text-sm font-semibold'>图表</h3>
							<div className='flex items-center gap-2'>
								<Button
									variant='outline'
									size='sm'
									onClick={() => handleExport("csv")}
									disabled={!hasData}
								>
									导出 CSV
								</Button>
								<Button
									variant='outline'
									size='sm'
									onClick={() => handleExport("json")}
									disabled={!hasData}
								>
									导出 JSON
								</Button>
								<Button
									variant='ghost'
									size='sm'
									onClick={handleResetZoom}
									disabled={!steps.length}
								>
									重置缩放
								</Button>
							</div>
						</div>

						<div className='space-y-2'>
							<Label className='text-xs text-muted-foreground'>
								缩放范围
							</Label>
							{steps.length > 1 ? (
								<>
									<Slider
										min={steps[0]}
										max={steps[steps.length - 1]}
										step={1}
										value={
											activeRange ?? [
												steps[0],
												steps[steps.length - 1],
											]
										}
										onValueChange={(value) => {
											const [start, end] = value as [number, number]
											setRange([start, end])
										}}
									/>
									<div className='flex items-center justify-between text-xs text-muted-foreground'>
										<span>第 {activeRange?.[0] ?? steps[0]} 步</span>
										<span>第 {activeRange?.[1] ?? steps[steps.length - 1]} 步</span>
									</div>
								</>
							) : (
								<div className='text-xs text-muted-foreground'>
									仅捕获到一个步骤，无法缩放
								</div>
							)}
						</div>

						<div className='h-72'>
							{hasData ? (
								<ChartContainer config={chartConfig}>
									<LineChart data={visibleData} margin={{ top: 16, right: 16, left: 16, bottom: 16 }}>
										<CartesianGrid strokeDasharray='3 3' />
										<XAxis
											dataKey='step'
											tickLine={false}
											axisLine={false}
											allowDecimals={false}
										/>
										<YAxis
											allowDecimals
											tickLine={false}
											axisLine={false}
										/>
										<ChartTooltip
											cursor={{ strokeDasharray: "3 3" }}
											content={<ChartTooltipContent indicator='line' />}
										/>
										<ChartLegend />
										{selectedSeries.map((item) => (
											<Line
												key={item.key}
												type='monotone'
												dataKey={item.key}
												stroke={getColorForKey(item.key)}
												strokeWidth={2}
												dot={false}
												isAnimationActive={false}
											/>
										))}
										<ReferenceLine
											x={currentStep}
											stroke='hsl(var(--muted-foreground))'
											strokeDasharray='4 4'
											ifOverflow='extendDomain'
										/>
									</LineChart>
								</ChartContainer>
							) : (
								<div className='flex h-full items-center justify-center rounded border border-dashed text-xs text-muted-foreground'>
									请选择至少一个指标以查看图表
								</div>
							)}
						</div>
					</CardContent>
				</Card>
			</div>
		</div>
	)
}

function downloadBlob(content: string, filename: string, mimeType: string) {
	const blob = new Blob([content], { type: mimeType })
	const url = URL.createObjectURL(blob)
	const link = document.createElement("a")
	link.href = url
	link.download = filename
	document.body.appendChild(link)
	link.click()
	document.body.removeChild(link)
	URL.revokeObjectURL(url)
}
