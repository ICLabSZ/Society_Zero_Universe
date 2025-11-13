/** @format */

"use client"

import { useMemo } from "react"
import type { MonitorSnapshotState } from "@/types/experiment-monitor"
import {
	buildChartData,
	extractNumericMetrics,
	type MetricSeries,
	type MetricsLogger,
} from "@/lib/metrics-utils"

export interface UseMetricsDataArgs {
	snapshots: MonitorSnapshotState[]
	logger?: MetricsLogger
}

export interface UseMetricsDataReturn {
	defaultMetrics: MetricSeries[]
	allMetrics: MetricSeries[]
	chartData: Array<{ step: number; [key: string]: number | null }>
	steps: number[]
	loading: boolean
	error: string | null
}

const defaultLogger: MetricsLogger = (message, context) => {
	// 使用 debug 级别日志，便于后续分析被过滤的数据结构
	console.debug(message, context)
}

export function useMetricsData(
	args: UseMetricsDataArgs
): UseMetricsDataReturn {
	const { snapshots, logger = defaultLogger } = args

	const { defaultMetrics, allMetrics, chartData, steps } = useMemo(() => {
		if (!snapshots.length) {
			return {
				defaultMetrics: [] as MetricSeries[],
				allMetrics: [] as MetricSeries[],
				chartData: [] as Array<{ step: number; [key: string]: number | null }>,
				steps: [] as number[],
			}
		}

		const extraction = extractNumericMetrics(snapshots, { logger })
		const chartRows = buildChartData(extraction.series, extraction.steps)
		const defaults = extraction.series.filter((item) => item.isDefault)

		return {
			defaultMetrics: defaults,
			allMetrics: extraction.series,
			chartData: chartRows,
			steps: extraction.steps,
		}
	}, [logger, snapshots])

	return {
		defaultMetrics,
		allMetrics,
		chartData,
		steps,
		loading: false,
		error: null,
	}
}
