/** @format */
"use client"

import { useEffect, useMemo, useState } from "react"
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@/components/ui/accordion"
import { Slider } from "@/components/ui/slider"
import type { MonitorSnapshotState } from "@/app/dashboard/pro/types/experiment-monitor"

interface MetricsPanelProps {
	snapshot: MonitorSnapshotState | null
	snapshots?: MonitorSnapshotState[]
	currentStep?: number
	// 新增进度条相关props
	showProgressBar?: boolean
	maxStep?: number
	onStepChange?: (step: number) => void
	isBusy?: boolean
}

interface PreparedMetricsInfo {
	hasSnapshot: boolean
	hasMetrics: boolean
	stepNumber?: number
	nodesExecuted?: number
	stepContext?: Record<string, Record<string, unknown>>
	aggregateMetrics?: Record<string, unknown>
	executionSummary?: Record<string, unknown>
	analysisSections: { key: string; label: string; value: Record<string, unknown> }[]
	totalNodes?: number
	successfulNodes?: number
	duration?: string
	successRate?: string
	worldStep?: number
}

export function MetricsPanel({
	snapshot,
	snapshots = [],
	currentStep,
	showProgressBar = false,
	maxStep = 0,
	onStepChange,
	isBusy = false,
}: MetricsPanelProps) {
	const resolvedCurrentStep = currentStep ?? snapshot?.stepNumber ?? 0
	const hasGraphData = snapshots.length > 0
	const [viewMode, setViewMode] = useState<"graphs" | "raw">(
		hasGraphData ? "graphs" : "raw"
	)

	useEffect(() => {
		if (!hasGraphData && viewMode === "graphs") {
			setViewMode("raw")
		}
	}, [hasGraphData, viewMode])

	const metricsInfo = useMemo<PreparedMetricsInfo>(() => {
		const fallbackStep = snapshot?.stepNumber ?? resolvedCurrentStep
		if (!snapshot?.snapshot) {
			return {
				hasSnapshot: false,
				hasMetrics: false,
				stepNumber: fallbackStep,
				analysisSections: [],
			}
		}

		const snapshotData = snapshot.snapshot as Record<string, unknown>
		const metricsData =
			(snapshot.metrics as Record<string, unknown> | undefined) ??
			(snapshotData.metrics as Record<string, unknown> | undefined)

		if (!metricsData) {
			return {
				hasSnapshot: true,
				hasMetrics: false,
				stepNumber: fallbackStep,
				analysisSections: [],
			}
		}

		const stepNumber = (metricsData.step_number as number | undefined) ?? fallbackStep
		const nodesExecuted = metricsData.nodes_executed as number | undefined
		const stepContext = metricsData.step_context as Record<string, Record<string, unknown>> | undefined
		const aggregateMetrics = metricsData.aggregate_metrics as Record<string, unknown> | undefined
		const executionSummary = metricsData.execution_summary as Record<string, unknown> | undefined
		const analysisData =
			(snapshot.analysis as Record<string, unknown> | undefined) ??
			(metricsData
				? ((metricsData["jmespath_root"] as Record<string, unknown> | undefined) ??
					undefined)
				: undefined)

		const extractSection = (source: Record<string, unknown> | undefined, key: string) => {
			if (!source || typeof source !== "object") {
				return undefined
			}
			const value = source[key]
			return value && typeof value === "object"
				? (value as Record<string, unknown>)
				: undefined
		}

		const analysisSections: {
			key: string
			label: string
			value: Record<string, unknown>
		}[] = []
		const operatorsCtx = extractSection(analysisData, "operators")
		if (operatorsCtx) {
			analysisSections.push({
				key: "operators",
				label: "operators",
				value: operatorsCtx,
			})
		}
		const nodesCtx = extractSection(analysisData, "nodes")
		if (nodesCtx) {
			analysisSections.push({
				key: "nodes",
				label: "nodes",
				value: nodesCtx,
			})
		}
		const worldCtx = extractSection(analysisData, "world")
		if (worldCtx) {
			analysisSections.push({
				key: "world",
				label: "world",
				value: worldCtx,
			})
		}
		const debugCtx = extractSection(analysisData, "debug")
		if (debugCtx) {
			analysisSections.push({
				key: "debug",
				label: "debug",
				value: debugCtx,
			})
		}

		const totalNodes = executionSummary?.total_nodes as number | undefined
		const successfulNodes = executionSummary?.successful_nodes as number | undefined
		const stepStartTime = executionSummary?.step_start_time as number | undefined
		const stepEndTime = executionSummary?.step_end_time as number | undefined
		const worldStep = executionSummary?.world_step as number | undefined

		const duration =
			stepStartTime && stepEndTime
				? (stepEndTime - stepStartTime).toFixed(2)
				: undefined
		const successRate =
			totalNodes && successfulNodes
				? ((successfulNodes / totalNodes) * 100).toFixed(1)
				: undefined

		return {
			hasSnapshot: true,
			hasMetrics: true,
			stepNumber,
			nodesExecuted,
			stepContext,
			aggregateMetrics,
			executionSummary,
			analysisSections,
			totalNodes,
			successfulNodes,
			duration,
			successRate,
			worldStep,
		}
	}, [resolvedCurrentStep, snapshot])

	if (!metricsInfo.hasSnapshot && !hasGraphData) {
		return (
			<div className='flex items-center justify-center h-32 text-sm text-muted-foreground bg-muted/20 rounded-lg border border-dashed border-muted-foreground/30'>
				暂无指标数据
			</div>
		)
	}

	const {
		stepNumber,
		nodesExecuted,
		stepContext,
		aggregateMetrics,
		analysisSections,
		totalNodes,
		successfulNodes,
		duration,
		successRate,
		worldStep,
	} = metricsInfo

	const badgeStep = resolvedCurrentStep

	// 智能计算刻度间隔
	const getTickInterval = (max: number): number => {
		if (max <= 10) return 1
		if (max <= 20) return 2
		if (max <= 50) return 5
		if (max <= 100) return 10
		if (max <= 200) return 20
		if (max <= 500) return 50
		return Math.ceil(max / 10)
	}

	const tickInterval = showProgressBar ? getTickInterval(maxStep) : 1
	const ticks = showProgressBar
		? Array.from({ length: Math.floor(maxStep / tickInterval) + 1 }, (_, i) => i * tickInterval)
		: []
	if (showProgressBar && ticks[ticks.length - 1] !== maxStep && maxStep > 0) {
		ticks.push(maxStep)
	}

	return (
		<div className='relative flex flex-col h-full'>
			{/* 进度条部分 - 固定在顶部 */}
			{showProgressBar && onStepChange && (
				<div className='sticky top-0 z-20 bg-background/95 backdrop-blur-sm border-b border-border/50'>
					<div className='flex items-center gap-4 rounded-lg border bg-muted/30 mx-2 my-2 px-4 py-3'>
						{/* 步骤信息 */}
						<div className='text-sm text-muted-foreground whitespace-nowrap'>
							步骤 {resolvedCurrentStep}/{maxStep}
						</div>

						{/* 滑块 + 刻度线 */}
						<div className='flex-1 relative z-10'>
							<Slider
								value={[resolvedCurrentStep]}
								onValueChange={([v]) => onStepChange(v)}
								min={0}
								max={maxStep || 1}
								step={1}
								className='w-full [&_[data-slot=slider-track]]:h-2.5 cursor-pointer bg-gray-500 dark:bg-gray-400'
								disabled={maxStep === 0 || isBusy}
							/>
							{/* 刻度线（在轨道内部，但不影响滑块交互） */}
							<div className='absolute top-1/2 -translate-y-1/2 left-0 right-0 h-2.5 flex items-center pointer-events-none z-0'>
								{ticks.map((tick) => {
									const position = maxStep > 0 ? (tick / maxStep) * 100 : 0
									return (
										<div
											key={tick}
											className='absolute h-full flex items-center'
											style={{ left: `${position}%` }}
										>
											<div className='w-0.5 h-2 bg-border/50' />
										</div>
									)
								})}
							</div>
						</div>
					</div>
				</div>
			)}

			{/* 原始数据视图 - 可滚动区域 */}
			<div className='flex-1 overflow-y-auto space-y-6'>
						{metricsInfo.hasMetrics ? (
							<div className='space-y-6'>
								{/* 执行统计卡片 */}
								<div className='rounded-lg border bg-card p-4'>
									<div className='flex items-center gap-2 mb-4'>
										<div className='w-2 h-2 rounded-full bg-blue-500'></div>
										<h3 className='text-sm font-semibold'>执行统计</h3>
									</div>
									<div className='grid grid-cols-2 md:grid-cols-3 gap-4 text-sm'>
										{totalNodes !== undefined && (
											<div className='flex flex-col space-y-1'>
												<span className='text-muted-foreground text-xs'>环节总数</span>
												<span className='font-semibold text-base'>{totalNodes}</span>
											</div>
										)}
										{nodesExecuted !== undefined && (
											<div className='flex flex-col space-y-1'>
												<span className='text-muted-foreground text-xs'>已执行环节</span>
												<span className='font-semibold text-base'>{nodesExecuted}</span>
											</div>
										)}
										{successfulNodes !== undefined && (
											<div className='flex flex-col space-y-1'>
												<span className='text-muted-foreground text-xs'>成功执行环节</span>
												<span className='font-semibold text-base text-green-600'>
													{successfulNodes}
												</span>
											</div>
										)}
										{successRate && (
											<div className='flex flex-col space-y-1'>
												<span className='text-muted-foreground text-xs'>成功率</span>
												<span className='font-semibold text-base text-green-600'>
													{successRate}%
												</span>
											</div>
										)}
										{duration && (
											<div className='flex flex-col space-y-1'>
												<span className='text-muted-foreground text-xs'>执行耗时</span>
												<span className='font-semibold text-base'>{duration}s</span>
											</div>
										)}
										{worldStep !== undefined && (
											<div className='flex flex-col space-y-1'>
												<span className='text-muted-foreground text-xs'>世界步数</span>
												<span className='font-semibold text-base'>{worldStep}</span>
											</div>
										)}
									</div>
								</div>

								{stepContext && Object.keys(stepContext).length > 0 && (
									<div className='rounded-lg border bg-card p-4'>
										<div className='flex items-center gap-2 mb-4'>
											<div className='w-2 h-2 rounded-full bg-purple-500'></div>
											<h3 className='text-sm font-semibold'>分环节详情</h3>
										</div>
										<Accordion type='multiple' className='w-full'>
											{Object.entries(stepContext).map(([nodeId, data]) => (
												<AccordionItem key={nodeId} value={nodeId} className='border-b'>
													<AccordionTrigger className='text-sm py-3 px-2 hover:bg-muted/50'>
														<span className='font-mono'>{nodeId}</span>
													</AccordionTrigger>
													<AccordionContent className='px-2 pb-3'>
														<pre className='text-xs bg-muted/50 p-3 rounded-md overflow-auto max-h-40 border border-border/50'>
															{JSON.stringify(data, null, 2)}
														</pre>
													</AccordionContent>
												</AccordionItem>
											))}
										</Accordion>
									</div>
								)}

								{analysisSections.length > 0 && (
									<div className='rounded-lg border bg-card p-4'>
										<div className='flex items-center gap-2 mb-4'>
											<div className='w-2 h-2 rounded-full bg-orange-500'></div>
											<h3 className='text-sm font-semibold'>JMESPath 数据上下文</h3>
										</div>
										<Accordion type='multiple' className='w-full'>
											{analysisSections.map(({ key, label, value }) => (
												<AccordionItem key={key} value={key} className='border-b'>
													<AccordionTrigger className='text-sm py-3 px-2 hover:bg-muted/50'>
														<span className='font-mono'>{label}</span>
													</AccordionTrigger>
													<AccordionContent className='px-2 pb-3'>
														<pre className='text-xs bg-muted/50 p-3 rounded-md overflow-auto max-h-48 border border-border/50'>
															{JSON.stringify(value, null, 2)}
														</pre>
													</AccordionContent>
												</AccordionItem>
											))}
										</Accordion>
									</div>
								)}

								{aggregateMetrics && Object.keys(aggregateMetrics).length > 0 && (
									<div className='rounded-lg border bg-card p-4'>
										<div className='flex items-center gap-2 mb-4'>
											<div className='w-2 h-2 rounded-full bg-teal-500'></div>
											<h3 className='text-sm font-semibold'>聚合指标</h3>
										</div>
										<Accordion type='multiple' className='w-full'>
											{Object.entries(aggregateMetrics).map(([key, value]) => (
												<AccordionItem key={key} value={key} className='border-b'>
													<AccordionTrigger className='text-sm py-3 px-2 hover:bg-muted/50'>
														<span className='font-mono'>{key}</span>
													</AccordionTrigger>
													<AccordionContent className='px-2 pb-3'>
														<pre className='text-xs bg-muted/50 p-3 rounded-md overflow-auto max-h-40 border border-border/50'>
															{JSON.stringify(value, null, 2)}
														</pre>
													</AccordionContent>
												</AccordionItem>
											))}
										</Accordion>
									</div>
								)}
							</div>
						) : metricsInfo.hasSnapshot ? (
							<div className='flex items-center justify-center h-24 text-sm text-muted-foreground bg-muted/20 rounded-lg border border-dashed border-muted-foreground/30'>
								该步骤暂无指标数据
							</div>
						) : (
							<div className='flex items-center justify-center h-24 text-sm text-muted-foreground bg-muted/20 rounded-lg border border-dashed border-muted-foreground/30'>
								暂无指标数据
							</div>
						)}
				</div>
		</div>
	)
}
