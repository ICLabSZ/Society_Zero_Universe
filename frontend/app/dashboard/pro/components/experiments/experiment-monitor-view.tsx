/** @format */
"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import { Button } from "@/components/ui/button"
import { Loader2 } from "lucide-react"

import { useExperimentMonitor } from "@/hooks/use-experiment-monitor"
import type { MonitorEventEntry } from "@/app/dashboard/pro/types/experiment-monitor"
import { MonitorControlPanel } from "./monitor-control-panel"
import { MonitorEventList } from "./monitor-event-list"
import { MonitorFilterPanel, type MonitorFilters } from "./monitor-filter-panel"
import { MonitorHeader } from "./monitor-header"
import { MonitorProgress } from "./monitor-progress"

interface ExperimentMonitorViewProps {
	projectId: string
	experimentId: string
	experimentName?: string
}

const DEFAULT_FILTERS: MonitorFilters = {
	eventType: "",
	stepId: "",
	nodeId: "",
	search: "",
	source: "all",
}

const HISTORY_PAGE_SIZE = 200

function filterEvents(events: MonitorEventEntry[], filters: MonitorFilters) {
	const typeQuery = filters.eventType.trim().toUpperCase()
	const stepQuery = filters.stepId.trim().toLowerCase()
	const nodeQuery = filters.nodeId.trim().toLowerCase()
	const searchQuery = filters.search.trim().toLowerCase()

	return events.filter((entry) => {
		if (filters.source !== "all" && entry.source !== filters.source) {
			return false
		}
		const payload = entry.message.payload
		const event = (payload.event || {}) as Record<string, unknown>
		const eventType = String(event.event_type ?? "").toUpperCase()
		const stepId = (payload.step_id ?? "").toString().toLowerCase()
		const nodeId = (payload.node_id ?? "").toString().toLowerCase()

		if (typeQuery && !eventType.includes(typeQuery)) {
			return false
		}
		if (stepQuery && !stepId.includes(stepQuery)) {
			return false
		}
		if (nodeQuery && !nodeId.includes(nodeQuery)) {
			return false
		}
		if (searchQuery) {
			try {
				const serialized = JSON.stringify(event).toLowerCase()
				if (!serialized.includes(searchQuery)) {
					return false
				}
			} catch (error) {
				return false
			}
		}
		return true
	})
}

export function ExperimentMonitorView({
	projectId,
	experimentId,
	experimentName,
}: ExperimentMonitorViewProps) {
	const [filters, setFilters] = useState<MonitorFilters>(DEFAULT_FILTERS)

	const {
		status,
		progress,
		snapshot,
		events,
		isLive,
		isLoading,
		error,
		connect,
		reconnect,
		disconnect,
		refreshStatus,
		clearEvents,
		loadMoreHistory,
		connectionState,
		connectionMessage,
		history,
		resetHistoryState,
		historyLoading,
	} = useExperimentMonitor({
		projectId,
		experimentId,
		autoConnect: true,
		includeHistory: true,
		maxEvents: 2000,
	})

	const filteredEvents = useMemo(
		() => filterEvents(events, filters),
		[events, filters]
	)

	const { hasMore: historyHasMore, offset: historyOffset, pageSize: historyPageSize } =
		history

	useEffect(() => {
		resetHistoryState()
	}, [experimentId, resetHistoryState])

	useEffect(() => {
		resetHistoryState({ preservePrefetch: true })
	}, [filters.eventType, resetHistoryState])

	const handleFiltersChange = useCallback((next: MonitorFilters) => {
		setFilters(next)
	}, [])

	const handleResetFilters = useCallback(() => {
		setFilters(DEFAULT_FILTERS)
	}, [])

	const handleReconnect = useCallback(() => {
		reconnect()
		resetHistoryState()
	}, [reconnect, resetHistoryState])

	const handleLoadMoreHistory = useCallback(async () => {
		if (!historyHasMore) {
			return
		}
		const response = await loadMoreHistory({
			offset: historyOffset,
			limit: historyPageSize,
			event_type: filters.eventType || undefined,
		})
		return response
	}, [
		filters.eventType,
		historyHasMore,
		historyOffset,
		historyPageSize,
		loadMoreHistory,
	])

	const showStaticHistoryMessage =
		connectionState === "disconnected" && !!connectionMessage
	const showSocketWarning =
		!showStaticHistoryMessage &&
		connectionState !== "connecting" &&
		status?.socket_available === false &&
		!isLive &&
		!isLoading

	// FIXME: 临时屏蔽SSE - 不再显示connecting遮罩
	const showConnectingMask = false // connectionState === "connecting"

	return (
		<div className='relative flex h-full flex-col gap-4'>
			{/* FIXME: SSE屏蔽期间不显示连接遮罩 */}
			{showConnectingMask ? (
				<div className='absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-background/90 backdrop-blur'>
					<Loader2 className='h-6 w-6 animate-spin text-muted-foreground' />
					<div className='text-center space-y-2'>
						<p className='text-base font-medium text-foreground'>
							正在连接实时事件流
						</p>
						<p className='text-sm text-muted-foreground max-w-sm'>
							{connectionMessage ?? "实验进程正在准备通信通道，请稍候..."}
						</p>
					</div>
					<Button onClick={handleReconnect} variant='outline' size='sm'>
						重新发起连接
					</Button>
				</div>
			) : null}

			<MonitorHeader
				experimentId={experimentId}
				experimentName={experimentName}
				status={status}
				isLive={isLive}
				connectionState={connectionState}
				snapshot={snapshot}
			/>
			{/* <MonitorProgress progress={progress} snapshot={snapshot} />

				{error ? (
					<Alert variant='destructive'>
						<AlertTitle>连接错误</AlertTitle>
						<AlertDescription>{error}</AlertDescription>
					</Alert>
				) : null}

				{showStaticHistoryMessage ? (
					<Alert>
						<AlertTitle>历史记录模式</AlertTitle>
						<AlertDescription>{connectionMessage}</AlertDescription>
					</Alert>
				) : null}

			{showSocketWarning ? (
				<Alert>
					<AlertTitle></AlertTitle>
					<AlertDescription>
						StreamingBridge 尚未建立 socket 连接，稍后可点击重新连接重试。
					</AlertDescription>
				</Alert>
			) : null} */}

			<div className='grid flex-1 gap-4 lg:grid-cols-[320px_1fr]'>
				<div className='flex h-full flex-col gap-4'>
						<MonitorFilterPanel
							filters={filters}
							onFiltersChange={handleFiltersChange}
							onReset={handleResetFilters}
						/>
						<MonitorControlPanel
							isLive={isLive}
							isLoading={isLoading}
							connectionState={connectionState}
							canLoadMore={historyHasMore}
							isHistoryLoading={historyLoading}
							onReconnect={handleReconnect}
							onDisconnect={disconnect}
							onRefresh={() => void refreshStatus()}
							onClear={clearEvents}
						onLoadMore={handleLoadMoreHistory}
					/>
					{snapshot ? (
						<Card>
							<CardHeader className='space-y-1'>
								<CardTitle className='text-sm font-medium'>快照摘要</CardTitle>
							</CardHeader>
							<CardContent className='space-y-2 text-xs text-muted-foreground'>
								<p>
									Step：
									<span className='font-mono text-foreground'>{snapshot.stepLabel}</span>
								</p>
								<p>
									Checkpoint：
									<span className='font-mono text-foreground'>{snapshot.checkpointPath}</span>
								</p>
								<Separator />
								<pre className='max-h-48 overflow-auto rounded-md bg-muted p-3 text-[11px] leading-relaxed'>
									{JSON.stringify(snapshot.snapshot, null, 2).slice(0, 2000)}
								</pre>
							</CardContent>
						</Card>
					) : (
						<Card>
							<CardContent className='p-4 text-sm text-muted-foreground'>
								暂无快照信息。
							</CardContent>
						</Card>
					)}
				</div>
				<Card className='flex h-full flex-col'>
					<CardHeader className='flex flex-row items-center justify-between gap-2'>
						<CardTitle className='text-sm font-medium'>事件时间线</CardTitle>
						<span className='text-xs text-muted-foreground'>共 {filteredEvents.length} 条</span>
					</CardHeader>
					<CardContent className='flex-1 overflow-hidden p-0'>
						{isLoading && events.length === 0 ? (
							<div className='flex h-full items-center justify-center'>
								<Skeleton className='h-12 w-12 rounded-full' />
							</div>
						) : filteredEvents.length > 0 ? (
							<MonitorEventList events={filteredEvents} />
						) : (
							<div className='flex h-full flex-col items-center justify-center gap-2 text-sm text-muted-foreground'>
								暂无事件，等待仿真写入。
							</div>
						)}
					</CardContent>
				</Card>
			</div>
		</div>
	)
}
