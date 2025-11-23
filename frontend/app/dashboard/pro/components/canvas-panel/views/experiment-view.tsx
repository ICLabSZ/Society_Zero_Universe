/** @format */
"use client"

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react"
import { Card, CardContent } from "@/components/ui/card"

import { Button } from "@/components/ui/button"
import { Loader2, Download, FolderOutput, ArrowLeft } from "lucide-react"
import { useRouter } from "next/navigation"

import { useExperimentMonitor } from "@/hooks/use-experiment-monitor"
import type { DiffPayload, MonitorEventEntry, MonitorSnapshotState } from "@/app/dashboard/pro/types/experiment-monitor"
import { MonitorFilterPanel, type MonitorFilters } from "@/app/dashboard/pro/components/experiments/monitor-filter-panel"
import { CompactExperimentHeader } from "@/app/dashboard/pro/components/experiments/compact-experiment-header"
import { ProgressTimelineBar } from "@/app/dashboard/pro/components/experiments/progress-timeline-bar"
import { ExperimentViewModeToggle, type ViewMode } from "@/app/dashboard/pro/components/experiments/experiment-view-mode-toggle"
import { NodeDetailPanel } from "@/app/dashboard/pro/components/experiments/node-detail-panel"
import { MetricsPanel } from "@/app/dashboard/pro/components/experiments/metrics-panel"
import { ExperimentNotebook } from "@/app/dashboard/pro/components/experiments/experiment-notebook"
import { ExecutionFlowView } from "@/app/dashboard/pro/components/experiments/execution-flow-view"
import { getVisualizer } from "@/app/dashboard/pro/components/experiments/visualizers/registry"
import { ObservationView } from "@/app/dashboard/pro/components/experiments/observation-view"
import { graphReducer, initialGraphState, type GraphAction } from "@/app/dashboard/pro/lib/graph-state"
import { useCurrentProject } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { useEventBus } from "@/app/dashboard/pro/components/core/event-bus"
import { apiPrefix } from "@/app/dashboard/pro/lib/api-client"

interface ExperimentViewProps {
	projectId?: string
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

export function ExperimentView({
	projectId,
	experimentId,
	experimentName,
}: ExperimentViewProps) {
	const { projectId: currentProjectId } = useCurrentProject()
	const resolvedProjectId = projectId ?? currentProjectId ?? null
	const eventBus = useEventBus()
	const router = useRouter()

	
	// 监控数据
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
		ensureSnapshotForStep,
		connectionState,
		connectionMessage,
		history,
		resetHistoryState,
		historyLoading,
	} = useExperimentMonitor({
		projectId: resolvedProjectId,
		experimentId,
		autoConnect: true,
		includeHistory: true,
		maxEvents: 2000,
	})

	// 图状态管理
	const [graphState, dispatch] = useReducer(graphReducer, initialGraphState)

	// 节点选择状态
	const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)

	// 步骤历史管理
	const [currentStep, setCurrentStep] = useState<number>(0)
	const [maxStep, setMaxStep] = useState<number>(0)
	const [isPlayingTimeline, setIsPlayingTimeline] = useState(false)
	const [timelineLoadingStep, setTimelineLoadingStep] = useState<number | null>(null)
	const [timelineError, setTimelineError] = useState<string | null>(null)
	const [displaySnapshot, setDisplaySnapshot] = useState<MonitorSnapshotState | null>(null)
	const [isFollowingLive, setIsFollowingLive] = useState(true)
	const [metricsSnapshots, setMetricsSnapshots] = useState<MonitorSnapshotState[]>([])
	const stepHistoryRef = useRef<Map<number, MonitorSnapshotState>>(new Map())
	const currentStepRef = useRef<number>(0)
	const maxStepRef = useRef<number>(0)
	const followingLiveRef = useRef<boolean>(true)
	const timelineRequestRef = useRef<symbol | null>(null)

	const syncMetricsSnapshots = useCallback(() => {
		const ordered = Array.from(stepHistoryRef.current.values()).sort(
			(a, b) => a.stepNumber - b.stepNumber
		)
		setMetricsSnapshots(ordered)
	}, [setMetricsSnapshots])

	// 节点 diff 历史索引
	interface DiffChange {
		target: { type: string; id?: string }
		path: string[]
		operation: string
		old_value: unknown
		new_value: unknown
		event_id?: string
		stepNumber: number
		timestamp?: string
	}
	const nodeDiffHistoryRef = useRef<Map<string, DiffChange[]>>(new Map())

	// 事件过滤
	const [filters, setFilters] = useState<MonitorFilters>(DEFAULT_FILTERS)

	// 视图模式
	const [viewMode, setViewMode] = useState<ViewMode>("monitor")

	// 下载状态
	const [isDownloadingProject, setIsDownloadingProject] = useState(false)
	const [isDownloadingCheckpoints, setIsDownloadingCheckpoints] = useState(false)

	// 来源判断：是否从实验管理页面进入
	const [fromExperimentManagement, setFromExperimentManagement] = useState(false)

	// 检查来源页面
	useEffect(() => {
		let shouldShowBackButton = false

		// 检查 URL 参数
		if (typeof window !== 'undefined') {
			const urlParams = new URLSearchParams(window.location.search)
			const fromParam = urlParams.get('from')
			if (fromParam === 'management') {
				shouldShowBackButton = true
			}
		}

		// 检查 sessionStorage 中的来源标记
		const storedSource = sessionStorage.getItem('experimentViewSource')
		if (storedSource === 'management-page') {
			shouldShowBackButton = true
			sessionStorage.removeItem('experimentViewSource')
		} else if (!shouldShowBackButton && typeof document !== 'undefined' && document.referrer) {
			// 检查 document.referrer（备用方案）
			try {
				const referrerUrl = new URL(document.referrer)
				if (referrerUrl.pathname.includes('/dashboard/management/experiments')) {
					shouldShowBackButton = true
					sessionStorage.setItem('experimentViewSource', 'management-page')
				}
			} catch (error) {
				// URL 解析失败，忽略
			}
		}

		setFromExperimentManagement(shouldShowBackButton)
	}, [])

	
	// 已处理事件追踪
	const processedEventIdsRef = useRef<Set<string>>(new Set())

	useEffect(() => {
		currentStepRef.current = currentStep
	}, [currentStep])

	useEffect(() => {
		maxStepRef.current = maxStep
	}, [maxStep])

	useEffect(() => {
		followingLiveRef.current = isFollowingLive
	}, [isFollowingLive])

	const updateGraphFromSnapshot = useCallback((snapshotState: MonitorSnapshotState) => {
		const envSnapshot = snapshotState.snapshot as Record<string, unknown>
		const envData = envSnapshot.environment_data as Record<string, unknown> | undefined
		const envSnapshotData = envData?.snapshot as Record<string, unknown> | undefined
		const graphData = envSnapshotData?.graph as Record<string, unknown> | undefined

		if (!graphData) {
			return
		}

		const nodes = graphData.nodes as string[] | undefined
		const edges = graphData.edges as [string, string][] | undefined

		if (nodes && edges) {
			dispatch({
				type: "INIT_FROM_SNAPSHOT",
				payload: { nodes, edges },
			})
		}
	}, [dispatch])

	const applySnapshotState = useCallback(
		(snapshotState: MonitorSnapshotState) => {
			stepHistoryRef.current.set(snapshotState.stepNumber, snapshotState)
			syncMetricsSnapshots()
			setDisplaySnapshot(snapshotState)
			updateGraphFromSnapshot(snapshotState)
		},
		[syncMetricsSnapshots, updateGraphFromSnapshot]
	)

	const consumeDiffPayload = useCallback(
		(diff: DiffPayload | null | undefined) => {
			if (!diff) return
			const events = Array.isArray(diff.events)
				? diff.events
				: Array.isArray((diff as Record<string, unknown>).diffs)
					? ((diff as Record<string, unknown>).diffs as Record<string, unknown>[])
					: []

			if (!events.length) {
				return
			}

			events.forEach((record) => {
				if (!record || typeof record !== "object") {
					return
				}
				const rawChanges = Array.isArray((record as Record<string, unknown>).changes)
					? ((record as { changes: DiffChange[] }).changes ?? [])
					: []
				rawChanges.forEach((change) => {
					if (!change?.target || change.target.type !== "agent" || !change.target.id) {
						return
					}
					const nodeId = change.target.id
					const history = nodeDiffHistoryRef.current.get(nodeId) || []
					if (
						typeof change.event_id === "string" &&
						history.some((entry) => entry.event_id === change.event_id)
					) {
						return
					}
					history.push({
						...change,
						stepNumber: diff.step_number ?? change.stepNumber ?? 0,
						timestamp:
							typeof (record as Record<string, unknown>).timestamp === "string"
								? ((record as Record<string, unknown>).timestamp as string)
								: change.timestamp,
					})
					nodeDiffHistoryRef.current.set(nodeId, history)
				})
			})
		},
		[]
	)

	const setFollowingLiveState = useCallback((next: boolean) => {
		followingLiveRef.current = next
		setIsFollowingLive(next)
	}, [])

	useEffect(() => {
		stepHistoryRef.current.clear()
		nodeDiffHistoryRef.current.clear()
		setDisplaySnapshot(null)
		setCurrentStep(0)
		setMaxStep(0)
		setIsPlayingTimeline(false)
		setTimelineLoadingStep(null)
		setTimelineError(null)
		timelineRequestRef.current = null
		processedEventIdsRef.current.clear()
		setMetricsSnapshots([])
		setFollowingLiveState(true)
	}, [experimentId, setFollowingLiveState])

	// 从 progress 更新总步骤数
	useEffect(() => {
		if (progress && typeof progress.total_steps === "number") {
			setMaxStep(progress.total_steps)
			maxStepRef.current = progress.total_steps
		}
	}, [progress])

	// 处理最新 snapshot：缓存并在跟随实时时更新视图
	useEffect(() => {
		if (!snapshot?.snapshot) return

		processedEventIdsRef.current.clear()
		stepHistoryRef.current.set(snapshot.stepNumber, snapshot)
		syncMetricsSnapshots()

		if (followingLiveRef.current) {
			setCurrentStep(snapshot.stepNumber)
			applySnapshotState(snapshot)
		} else if (!displaySnapshot) {
			setDisplaySnapshot(snapshot)
		}
	}, [snapshot, applySnapshotState, displaySnapshot, syncMetricsSnapshots])

	// 处理增量事件更新图
	useEffect(() => {
		events.forEach((entry) => {
			const eventId = entry.id

			// 跳过已处理的事件
			if (processedEventIdsRef.current.has(eventId)) {
				return
			}

			processedEventIdsRef.current.add(eventId)

			const messageType = entry.message.type
			const payload = entry.message.payload

			// 处理 diff 类型消息
			if (messageType === "diff") {
				const diffPayload = payload as any
				const stepNum = diffPayload.step_number as number | undefined
				const changes = diffPayload.changes as Array<{
					target: { type: string; id?: string }
					path: string[]
					operation: string
					old_value: unknown
					new_value: unknown
					event_id?: string
				}> | undefined

				changes?.forEach((change) => {
					// 构建 diff 历史索引
					if (change.target.type === "agent" && change.target.id) {
						const nodeId = change.target.id
						const history = nodeDiffHistoryRef.current.get(nodeId) || []
						history.push({
							...change,
							stepNumber: stepNum || 0,
							timestamp: entry.message.published_at,
						})
						nodeDiffHistoryRef.current.set(nodeId, history)
					}

					if (change.target.type === "agent" && change.target.id) {
						const nodeId = change.target.id

						// 高亮发生变化的节点
						dispatch({
							type: "HIGHLIGHT_NODE",
							payload: { nodeId, duration: 3000 },
						})

						// 根据变化类型设置颜色反馈
						const pathStr = change.path.join(".")

						// HP 下降 → 红色
						if (pathStr.includes("hp") || pathStr.includes("health")) {
							const oldVal = Number(change.old_value) || 0
							const newVal = Number(change.new_value) || 0
							if (newVal < oldVal) {
								dispatch({
									type: "UPDATE_NODE",
									payload: {
										nodeId,
										updates: { color: "#ef4444" }, // red-500
									},
								})
							}
						}

						// 能量/分数增加 → 绿色
						if (pathStr.includes("energy") || pathStr.includes("score")) {
							const oldVal = Number(change.old_value) || 0
							const newVal = Number(change.new_value) || 0
							if (newVal > oldVal) {
								dispatch({
									type: "UPDATE_NODE",
									payload: {
										nodeId,
										updates: { color: "#22c55e" }, // green-500
									},
								})
							}
						}
					}
				})

				return
			}

			// 处理 event 类型消息
			if (messageType === "event") {
				const event = payload.event as Record<string, unknown>
				const eventType = event.event_type as string

				// 处理 follow 事件
				if (eventType === "follow") {
					const source = event.source as string | undefined
					const data = event.data as Record<string, unknown> | undefined
					const target = data?.target as string | undefined

					if (source && target) {
						dispatch({
							type: "ADD_EDGE",
							payload: { source, target },
						})
					}
				}

				// 处理 unfollow 事件
				if (eventType === "unfollow") {
					const source = event.source as string | undefined
					const data = event.data as Record<string, unknown> | undefined
					const target = data?.target as string | undefined

					if (source && target) {
						dispatch({
							type: "REMOVE_EDGE",
							payload: { source, target },
						})
					}
				}

				// 处理 STATE_CHANGE 事件
				if (eventType === "STATE_CHANGE") {
					const source = event.source as string | undefined
					if (source) {
						// 状态变化 → 节点闪烁高亮
						dispatch({
							type: "HIGHLIGHT_NODE",
							payload: { nodeId: source, duration: 2000 },
						})
					}
				}

				// 处理 AGENT_CREATED 事件
				if (eventType === "AGENT_CREATED" || eventType === "agent_created") {
					const data = event.data as Record<string, unknown> | undefined
					const agentId = (data?.agent_id || event.source) as string | undefined
					if (agentId) {
						dispatch({
							type: "ADD_NODE",
							payload: {
								nodeId: agentId,
								attributes: {
									name: agentId,
									color: "#10b981", // emerald-500 (新节点用绿色)
									size: 6,
								},
							},
						})
					}
				}

				// 处理 AGENT_REMOVED 事件
				if (eventType === "AGENT_REMOVED" || eventType === "agent_removed") {
					const data = event.data as Record<string, unknown> | undefined
					const agentId = (data?.agent_id || event.source) as string | undefined
					if (agentId) {
						dispatch({
							type: "REMOVE_NODE",
							payload: { nodeId: agentId },
						})
					}
				}

				// 处理 METRIC_UPDATE 事件
				if (eventType === "METRIC_UPDATE" || eventType === "metric_update") {
					const source = event.source as string | undefined
					const data = event.data as Record<string, unknown> | undefined
					const score = data?.score as number | undefined

					if (source && score !== undefined) {
						// 根据分数调整节点大小
						const size = Math.max(3, Math.min(15, 5 + score * 5))
						dispatch({
							type: "UPDATE_NODE",
							payload: {
								nodeId: source,
								updates: { size },
							},
						})
					}
				}
			}
		})
	}, [events])

	// 定时清理过期的高亮
	useEffect(() => {
		const interval = setInterval(() => {
			dispatch({ type: "CLEAR_HIGHLIGHTS" })
		}, 1000)

		return () => clearInterval(interval)
	}, [])

	// 获取环境类型
	const activeSnapshot = displaySnapshot ?? snapshot

	const envType = useMemo(() => {
		// 优先从 status 中获取
		if (status?.environment?.type) {
			return status.environment.type
		}

		// 备选：从 snapshot 中获取
		if (activeSnapshot?.snapshot) {
			const envSnapshot = activeSnapshot.snapshot as Record<string, unknown>
			const envData = envSnapshot.environment_data as Record<string, unknown> | undefined
			return envData?.type as string | undefined
		}

		// 备选：从 metadata 中获取
		return activeSnapshot?.metadata?.environment_type as string | undefined
	}, [status, activeSnapshot])

	// 检查是否正在初始加载（还没有获取到任何数据，或正在连接中）
	const isInitialLoading = connectionState === "connecting" || (!status && !snapshot)

	// 获取对应的可视化组件
	const VisualizerComponent = useMemo(() => getVisualizer(envType), [envType])

	// 获取选中节点的详细数据
	const selectedNodeData = useMemo(() => {
		if (!selectedNodeId || !activeSnapshot?.snapshot) return undefined

		const envSnapshot = activeSnapshot.snapshot as Record<string, unknown>
		const agentsData = envSnapshot.agents_data as Record<string, Record<string, unknown>> | undefined

		return agentsData?.[selectedNodeId]
	}, [selectedNodeId, activeSnapshot])

	// 获取选中节点的变化历史
	const selectedNodeHistory = useMemo(() => {
		if (!selectedNodeId) return undefined
		return nodeDiffHistoryRef.current.get(selectedNodeId)
	}, [selectedNodeId])

	// 事件过滤
	const filteredEvents = useMemo(
		() => filterEvents(events, filters),
		[events, filters]
	)

	const {
		hasMore: historyHasMore,
		offset: historyOffset,
		pageSize: historyPageSize,
	} = history

	// 事件处理函数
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

	const handleGoBack = useCallback(() => {
		router.push('/dashboard/management/experiments')
	}, [router])

	const handleReconnect = useCallback(() => {
		reconnect()
		resetHistoryState()
	}, [reconnect, resetHistoryState])

	const handleLoadMoreHistory = useCallback(async () => {
		if (!historyHasMore) {
			return
		}
		await loadMoreHistory({
			offset: historyOffset,
			limit: historyPageSize,
			event_type: filters.eventType || undefined,
		})
	}, [
		filters.eventType,
		historyHasMore,
		historyOffset,
		historyPageSize,
		loadMoreHistory,
	])

	const handleClearEvents = useCallback(() => {
		clearEvents()
	}, [clearEvents])

	const handleNodeSelect = useCallback((nodeId: string) => {
		setSelectedNodeId(nodeId)
	}, [])

	const handleNodeDeselect = useCallback(() => {
		setSelectedNodeId(null)
	}, [])

	// 下载处理函数
	const handleDownloadProject = useCallback(async () => {
		if (!resolvedProjectId || isDownloadingProject) return

		setIsDownloadingProject(true)
		try {
			const response = await fetch(
				`${apiPrefix}/projects/${resolvedProjectId}/experiments/${experimentId}/download/project`,
				{ method: 'GET' }
			)

			if (!response.ok) {
				const errorText = await response.text()
				console.error('下载项目数据失败:', response.status, errorText)
				throw new Error(`下载项目数据失败: ${response.status} - ${errorText}`)
			}

			const blob = await response.blob()
			const url = window.URL.createObjectURL(blob)
			const a = document.createElement('a')
			a.href = url
			a.download = `project_${resolvedProjectId}_exp_${experimentId}.zip`
			document.body.appendChild(a)
			a.click()
			window.URL.revokeObjectURL(url)
			document.body.removeChild(a)
		} catch (error) {
			console.error('下载项目数据失败:', error)
			alert(`下载项目数据失败: ${error instanceof Error ? error.message : '请稍后重试'}`)
		} finally {
			setIsDownloadingProject(false)
		}
	}, [resolvedProjectId, experimentId, isDownloadingProject])

	const handleDownloadCheckpoints = useCallback(async () => {
		if (!resolvedProjectId || isDownloadingCheckpoints) return

		setIsDownloadingCheckpoints(true)
		try {
			const response = await fetch(
				`${apiPrefix}/projects/${resolvedProjectId}/experiments/${experimentId}/download/checkpoints`,
				{ method: 'GET' }
			)

			if (!response.ok) {
				const errorText = await response.text()
				console.error('下载 checkpoints 失败:', response.status, errorText)
				throw new Error(`下载 checkpoints 失败: ${response.status} - ${errorText}`)
			}

			const blob = await response.blob()
			const url = window.URL.createObjectURL(blob)
			const a = document.createElement('a')
			a.href = url
			a.download = `checkpoints_${experimentId}.zip`
			document.body.appendChild(a)
			a.click()
			window.URL.revokeObjectURL(url)
			document.body.removeChild(a)
		} catch (error) {
			console.error('下载 checkpoints 失败:', error)
			alert(`下载 checkpoints 失败: ${error instanceof Error ? error.message : '请稍后重试'}`)
		} finally {
			setIsDownloadingCheckpoints(false)
		}
	}, [resolvedProjectId, experimentId, isDownloadingCheckpoints])

	// 步骤导航处理函数
	const handleStepChange = useCallback(
		(
			step: number,
			options?: {
				reason?: "user" | "auto"
				snapshotOverride?: MonitorSnapshotState
				diffOverride?: DiffPayload | null
			}
		) => {
			const reason = options?.reason ?? "user"
			const targetStep = Math.max(0, Math.min(step, maxStepRef.current))

			if (!options?.snapshotOverride && currentStepRef.current === targetStep) {
				return
			}
			if (timelineRequestRef.current && timelineLoadingStep === targetStep) {
				return
			}

			setTimelineError(null)

			const cachedSnapshot =
				options?.snapshotOverride ?? stepHistoryRef.current.get(targetStep)

			if (cachedSnapshot) {
				setCurrentStep(targetStep)
				applySnapshotState(cachedSnapshot)
				if (options?.diffOverride) {
					consumeDiffPayload(options.diffOverride)
				}
				if (reason === "user") {
					setIsPlayingTimeline(false)
					setFollowingLiveState(targetStep >= maxStepRef.current)
				}
				return
			}

			if (reason === "user") {
				setIsPlayingTimeline(false)
				setFollowingLiveState(targetStep >= maxStepRef.current)
				setCurrentStep(targetStep)
			}

			const requestId = Symbol("timeline-step")
			timelineRequestRef.current = requestId
			setTimelineLoadingStep(targetStep)

			void (async () => {
				try {
					const result = await ensureSnapshotForStep(targetStep, {
						includeDiffs: true,
					})

					if (!result) {
						if (timelineRequestRef.current === requestId) {
							setTimelineError(`无法加载第 ${targetStep} 步的快照`)
							if (reason === "auto") {
								setIsPlayingTimeline(false)
							}
						}
						return
					}

					stepHistoryRef.current.set(targetStep, result.snapshot)
					syncMetricsSnapshots()
					if (result.diff) {
						consumeDiffPayload(result.diff)
					}

					if (timelineRequestRef.current !== requestId) {
						return
					}

					setCurrentStep(targetStep)
					applySnapshotState(result.snapshot)
				} catch (error) {
					console.error("加载时间轴快照失败:", error)
					if (timelineRequestRef.current === requestId) {
						setTimelineError(
							error instanceof Error
								? error.message
								: `加载第 ${targetStep} 步失败`
						)
						if (reason === "auto") {
							setIsPlayingTimeline(false)
						}
					}
				} finally {
					if (timelineRequestRef.current === requestId) {
						timelineRequestRef.current = null
						setTimelineLoadingStep(null)
					}
				}
			})()
		},
		[
			applySnapshotState,
			consumeDiffPayload,
			ensureSnapshotForStep,
			syncMetricsSnapshots,
			setFollowingLiveState,
			timelineLoadingStep,
		]
	)

	const handlePlayTimeline = useCallback(() => {
		if (currentStep < maxStep) {
			setIsPlayingTimeline(true)
			if (currentStep < maxStep) {
				setFollowingLiveState(false)
			}
		}
	}, [currentStep, maxStep, setFollowingLiveState])

	const handlePauseTimeline = useCallback(() => {
		setIsPlayingTimeline(false)
	}, [])

	const handleNextStep = useCallback(() => {
		if (currentStep < maxStep) {
			handleStepChange(currentStep + 1, { reason: "user" })
		}
	}, [currentStep, maxStep, handleStepChange])

	const handlePrevStep = useCallback(() => {
		if (currentStep > 0) {
			handleStepChange(currentStep - 1, { reason: "user" })
		}
	}, [currentStep, handleStepChange])

	const handleFirstStep = useCallback(() => {
		handleStepChange(0, { reason: "user" })
	}, [handleStepChange])

	const handleLastStep = useCallback(() => {
		handleStepChange(maxStep, { reason: "user" })
	}, [maxStep, handleStepChange])

	const handleTimelineStepSelect = useCallback(
		(step: number) => {
			handleStepChange(step, { reason: "user" })
		},
		[handleStepChange]
	)

	// 自动播放效果
	useEffect(() => {
		if (!isPlayingTimeline) return

		const interval = setInterval(() => {
			if (!isPlayingTimeline) {
				return
			}
			if (timelineRequestRef.current) {
				return
			}

			const next = currentStepRef.current + 1
			if (next > maxStepRef.current) {
				setIsPlayingTimeline(false)
				return
			}

			handleStepChange(next, { reason: "auto" })
		}, 1000) // 每秒播放一步

		return () => clearInterval(interval)
	}, [handleStepChange, isPlayingTimeline])

	const showConnectingMask = connectionState === "connecting"
	const showStaticHistoryMessage =
		connectionState === "disconnected" && !!connectionMessage

	const showSocketWarning =
		!showStaticHistoryMessage &&
		connectionState !== "connecting" &&
		status?.socket_available === false &&
		!isLive &&
		!isLoading

	return (
		<div className='relative flex h-full min-h-0 flex-col'>
			<div className='flex-1 flex min-h-0 flex-col gap-3 sm:gap-4 p-3 sm:p-4'>
				{showConnectingMask ? (
				<div className='absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-background/90 backdrop-blur'>
					<Loader2 className='h-6 w-6 animate-spin text-muted-foreground' />
					<div className='text-center space-y-2'>
						<p className='text-base font-medium text-foreground'>
							正在连接实时事件流
						</p>
						<p className='text-base text-muted-foreground max-w-sm'>
							{connectionMessage ?? "实验进程正在准备通信通道，请稍候..."}
						</p>
					</div>
					<Button onClick={handleReconnect} variant='outline' size='sm'>
						重新发起连接
					</Button>
				</div>
			) : null}

			{/* 顶部区域：返回按钮 + 视图标题 + 视图切换 */}
			<div className='flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4'>
				{/* 左侧：返回按钮 + 视图标题和描述 */}
				<div className='flex items-center gap-3 sm:gap-4'>
					{/* 返回按钮 - 仅在从实验管理进入时显示 */}
					{fromExperimentManagement && (
						<Button
							variant='ghost'
							size='sm'
							onClick={handleGoBack}
							className='flex items-center gap-1 sm:gap-2 text-muted-foreground hover:text-foreground text-sm sm:text-base px-2 sm:px-3'
							title='返回实验管理'
						>
							<ArrowLeft className='w-3 h-3 sm:w-4 sm:h-4' />
							<span className='hidden sm:inline'>返回</span>
						</Button>
					)}

					{/* 视图标题和描述 */}
					<div>
						{viewMode === "monitor" ? (
							<div>
								<div className='flex items-center gap-3'>
									<h1 className='text-lg sm:text-2xl font-semibold tracking-tight'>实验监督</h1>
									<CompactExperimentHeader
										experimentId={experimentId}
										experimentName={experimentName}
										status={status}
										connectionState={connectionState}
										snapshot={activeSnapshot}
									/>
								</div>
								<p className='text-sm sm:text-base text-muted-foreground mt-1 hidden sm:block'>实时监控实验运行状态和智能体交互</p>
								</div>
						) : viewMode === "data" ? (
							<div>
								<h1 className='text-lg sm:text-2xl font-semibold tracking-tight'>分步数据</h1>
								<p className='text-sm sm:text-base text-muted-foreground mt-1 hidden sm:block'>查看步骤指标并导出实验数据</p>
							</div>
						) : viewMode === "execution_flow" ? (
							<div>
								<h1 className='text-lg sm:text-2xl font-semibold tracking-tight'>执行流</h1>
								<p className='text-sm sm:text-base text-muted-foreground mt-1 hidden sm:block'>查看实验执行的详细流程和智能体交互</p>
							</div>
						) : viewMode === "observation" ? (
							<div>
								<h1 className='text-lg sm:text-2xl font-semibold tracking-tight'>观察</h1>
								<p className='text-sm sm:text-base text-muted-foreground mt-1 hidden sm:block'>查看实验快照和智能体详细状态</p>
							</div>
						) : (
							<div>
								<h1 className='text-lg sm:text-2xl font-semibold tracking-tight'>实验记录本</h1>
								<p className='text-sm sm:text-base text-muted-foreground mt-1 hidden sm:block'>实验配置详情和完整记录</p>
							</div>
						)}
					</div>
				</div>

				{/* 右侧：视图切换 */}
				<ExperimentViewModeToggle value={viewMode} onValueChange={setViewMode} />
			</div>

			{/* 进度时间轴合并条 - 仅在监看和观察视图显示 */}
			{viewMode !== "notebook" && viewMode !== "data" && viewMode !== "execution_flow" && maxStep > 0 && (
				<ProgressTimelineBar
					progress={progress}
					snapshot={activeSnapshot}
					currentStep={currentStep}
					maxStep={maxStep}
					isPlaying={isPlayingTimeline}
					onStepChange={handleTimelineStepSelect}
					onPlay={handlePlayTimeline}
					onPause={handlePauseTimeline}
					onNext={handleNextStep}
					onPrev={handlePrevStep}
					onFirst={handleFirstStep}
					onLast={handleLastStep}
					isBusy={timelineLoadingStep !== null}
					loadingStep={timelineLoadingStep ?? undefined}
				/>
			)}

			{/* 主内容区域：根据 viewMode 渲染不同视图 */}
			{viewMode === "monitor" ? (
				// 监看视图：可视化 + 节点详情（下方独立区域）
				<div className='flex-1 min-h-0 flex flex-col gap-3 sm:gap-4'>
					<div className='flex-none h-[40vh] sm:h-[50vh] min-h-[200px] sm:min-h-[240px] rounded-lg border overflow-hidden'>
						{isInitialLoading ? (
							<div className='w-full h-full flex items-center justify-center bg-muted/20'>
								<div className='text-center space-y-3 sm:space-y-4'>
									<Loader2 className='h-6 w-6 sm:h-8 sm:w-8 animate-spin text-primary mx-auto' />
									<div className='space-y-1 sm:space-y-2'>
										<p className='text-sm sm:text-lg font-medium'>加载实验数据中...</p>
										<p className='text-sm sm:text-base text-muted-foreground'>
											正在获取实验环境信息
										</p>
									</div>
								</div>
							</div>
						) : (
							<VisualizerComponent
								nodes={graphState.nodes}
								links={graphState.links}
								interaction={{
									selectedNodeId,
									onNodeSelect: handleNodeSelect,
									onNodeDeselect: handleNodeDeselect,
								}}
							/>
						)}
					</div>

						{selectedNodeId && (
							<div className='flex-1 min-h-0 rounded-lg border bg-background shadow-sm max-h-[60vh] sm:max-h-[420px] overflow-y-auto'>
							<NodeDetailPanel
								nodeId={selectedNodeId}
								nodeData={selectedNodeData}
								changeHistory={selectedNodeHistory}
								onClose={handleNodeDeselect}
								className='w-full'
								scrollable={false}
							/>
						</div>
					)}
				</div>
			) : viewMode === "data" ? (
				// 数据视图：步骤指标（包含进度条） + 下载按钮
				<div className='flex flex-col gap-3 sm:gap-4'>
					{/* 步骤指标（包含进度条） */}
					<div className='max-h-[calc(100vh-16rem)] sm:max-h-[calc(100vh-20rem)] overflow-y-auto'>
						<MetricsPanel
							snapshot={activeSnapshot}
							snapshots={metricsSnapshots}
							currentStep={currentStep}
							showProgressBar={true}
							maxStep={maxStep}
							onStepChange={handleTimelineStepSelect}
							isBusy={timelineLoadingStep !== null}
						/>
					</div>

					{/* 下载按钮区域 - 靠右 */}
					<div className='flex flex-col sm:flex-row sm:justify-end gap-2 sm:gap-3'>
						<Button
							variant='outline'
							size='sm'
							onClick={handleDownloadProject}
							disabled={isDownloadingProject || !resolvedProjectId}
							className='gap-1 sm:gap-2 text-xs sm:text-sm w-full sm:w-auto'
						>
							{isDownloadingProject ? (
								<Loader2 className='h-3 w-3 sm:h-4 sm:w-4 animate-spin' />
							) : (
								<FolderOutput className='h-3 w-3 sm:h-4 sm:w-4' />
							)}
							导出实验
						</Button>
						<Button
							variant='outline'
							size='sm'
							onClick={handleDownloadCheckpoints}
							disabled={isDownloadingCheckpoints || !resolvedProjectId}
							className='gap-1 sm:gap-2 text-xs sm:text-sm w-full sm:w-auto'
						>
							{isDownloadingCheckpoints ? (
								<Loader2 className='h-3 w-3 sm:h-4 sm:w-4 animate-spin' />
							) : (
								<Download className='h-3 w-3 sm:h-4 sm:w-4' />
							)}
							下载实验数据
						</Button>
					</div>
				</div>
				) : viewMode === "execution_flow" ? (
					// 执行流视图：ExecutionFlowView
					<div className='flex-1 flex min-h-0 flex-col'>
					{resolvedProjectId ? (
						<ExecutionFlowView
							projectId={resolvedProjectId}
							experimentId={experimentId}
							currentStep={currentStep}
							maxStep={maxStep}
							onStepChange={handleTimelineStepSelect}
						/>
					) : (
						<Card className='h-full flex items-center justify-center'>
							<CardContent className='text-sm text-muted-foreground'>
								无法获取项目 ID，暂时无法加载执行流视图。
							</CardContent>
						</Card>
					)}
				</div>
			) : viewMode === "observation" ? (
				// 观察视图：ObservationView
				<div className='flex-1 w-full h-full'>
					{resolvedProjectId ? (
						<ObservationView
							projectId={resolvedProjectId}
							experimentId={experimentId}
							environmentType={envType || "unknown"}
							width={1200}
							height={800}
						/>
					) : (
						<Card className='h-full flex items-center justify-center'>
							<CardContent className='text-sm text-muted-foreground'>
								无法获取项目 ID，暂时无法加载观察视图。
							</CardContent>
						</Card>
					)}
				</div>
			) : (
				<div className='flex-1 overflow-y-auto'>
					{resolvedProjectId ? (
						<ExperimentNotebook
							projectId={resolvedProjectId}
							experimentId={experimentId}
						/>
					) : (
						<Card>
							<CardContent className='py-6 text-sm text-muted-foreground'>
								无法获取项目 ID，暂时无法加载实验记录本。
							</CardContent>
						</Card>
					)}
				</div>
			)}
		</div>
	</div>
	)
}
