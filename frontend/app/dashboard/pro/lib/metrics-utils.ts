/** @format */

import type { MonitorSnapshotState } from "@/types/experiment-monitor"

export type MetricsLogger = (
	message: string,
	context?: Record<string, unknown>
) => void

export interface MetricDataPoint {
	step: number
	value: number | null
}

export interface MetricSeries {
	key: string
	nodeId: string
	metricName: string
	data: MetricDataPoint[]
	isDefault: boolean
}

export interface ExtractMetricsOptions {
	logger?: MetricsLogger
}

interface MutableMetricSeries {
	key: string
	nodeId: string
	metricName: string
	isDefault: boolean
	valuesByStep: Map<number, number>
}

/**
 * 从快照集合中提取所有顶层数值型 metric。
 * 仅处理 `metrics.step_context` 下的第一层键，忽略嵌套结构。
 */
export function extractNumericMetrics(
	snapshots: MonitorSnapshotState[],
	options: ExtractMetricsOptions = {}
): {
	series: MetricSeries[]
	steps: number[]
} {
	const { logger } = options
	const orderedSnapshots = [...snapshots].sort(
		(a, b) => a.stepNumber - b.stepNumber
	)
	const stepSet = new Set<number>()
	const seriesMap = new Map<string, MutableMetricSeries>()
	const loggedSkips = new Set<string>()

	for (const snapshot of orderedSnapshots) {
		const step = snapshot.stepNumber
		stepSet.add(step)

		const metrics =
			snapshot.metrics ??
			((snapshot.snapshot?.metrics as Record<string, unknown> | undefined) ??
				undefined)
		const stepContext = metrics?.step_context as
			| Record<string, Record<string, unknown>>
			| undefined

		if (!stepContext) {
			continue
		}

		for (const [nodeId, outputs] of Object.entries(stepContext)) {
			if (!outputs || typeof outputs !== "object") {
				continue
			}

			for (const [metricName, value] of Object.entries(outputs)) {
				const metricKey = `${nodeId}.${metricName}`

				if (typeof value === "number" && Number.isFinite(value)) {
					let record = seriesMap.get(metricKey)
					if (!record) {
						record = {
							key: metricKey,
							nodeId,
							metricName,
							isDefault: true,
							valuesByStep: new Map<number, number>(),
						}
						seriesMap.set(metricKey, record)
					}
					record.valuesByStep.set(step, value)
				} else {
					const skipKey = `${metricKey}:${typeof value}`
					if (!loggedSkips.has(skipKey)) {
						logger?.("metrics.extract.skip_non_numeric", {
							step,
							nodeId,
							metricName,
							valueType:
								value === null
									? "null"
									: Array.isArray(value)
										? "array"
										: typeof value,
						})
						loggedSkips.add(skipKey)
					}
				}
			}
		}
	}

	const steps = Array.from(stepSet.values()).sort((a, b) => a - b)

	const series: MetricSeries[] = Array.from(seriesMap.values()).map(
		(record) => ({
			key: record.key,
			nodeId: record.nodeId,
			metricName: record.metricName,
			isDefault: record.isDefault,
			data: steps.map((step) => ({
				step,
				value: record.valuesByStep.get(step) ?? null,
			})),
		})
	)

	return { series, steps }
}

/**
 * 将系列数据转换为图表可消费的形态。
 */
export function buildChartData(
	series: MetricSeries[],
	steps: number[]
): Array<{ step: number; [key: string]: number | null }> {
	return steps.map((step) => {
		const row: { step: number; [key: string]: number | null } = { step }
		for (const entry of series) {
			const point = entry.data.find((item) => item.step === step)
			row[entry.key] = point?.value ?? null
		}
		return row
	})
}
