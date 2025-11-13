/** @format */
"use client"

import {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react"
import {
	createExperimentsAPI,
	type ExperimentEventsQuery,
} from "@/app/dashboard/pro/lib/api/experiments"
import type {
	ConnectionState,
	DiffPayload,
	ExperimentEventsResponse,
	ExperimentStatusResponse,
	MonitorEventEntry,
	MonitorSnapshotState,
	ProgressInfo,
	SnapshotPayload,
	StreamingEventPayload,
	StreamingMessage,
} from "@/app/dashboard/pro/types/experiment-monitor"

interface UseExperimentMonitorOptions {
	projectId: string | null
	experimentId: string | null
	autoConnect?: boolean
	includeHistory?: boolean
	maxEvents?: number
}

interface UseExperimentMonitorReturn {
	status: ExperimentStatusResponse | null
	progress: ProgressInfo | null
	snapshot: MonitorSnapshotState | null
	events: MonitorEventEntry[]
	isLive: boolean
	isLoading: boolean
	error: string | null
	connect: () => void
	disconnect: () => void
	refreshStatus: () => Promise<void>
	clearEvents: () => void
	loadMoreHistory: (
		params?: ExperimentEventsQuery
	) => Promise<ExperimentEventsResponse | null>
	ensureSnapshotForStep: (
		step: number,
		options?: { includeDiffs?: boolean; diffLimit?: number }
	) => Promise<{ snapshot: MonitorSnapshotState; diff: DiffPayload | null } | null>
	connectionState: ConnectionState
	connectionMessage: string | null
	reconnect: () => void
	history: HistoryStateSnapshot
	resetHistoryState: (options?: ResetHistoryOptions) => void
	historyLoading: boolean
}

interface HistoryStateSnapshot {
	offset: number
	pageSize: number
	hasMore: boolean
	isLoading: boolean
}

interface ResetHistoryOptions {
	preservePrefetch?: boolean
}

const DEFAULT_MAX_EVENTS = 1000
const DEFAULT_HISTORY_PAGE_SIZE = 200
const HISTORY_PREFETCH_DELAY_MS = 2000

const isoNow = () => new Date().toISOString()

function createInitialHistoryState(): HistoryStateSnapshot {
	return {
		offset: 0,
		pageSize: DEFAULT_HISTORY_PAGE_SIZE,
		hasMore: true,
		isLoading: false,
	}
}

function coerceNumber(value: unknown, fallback = 0): number {
	if (typeof value === "number" && Number.isFinite(value)) {
		return value
	}
	if (typeof value === "string") {
		const parsed = Number.parseFloat(value)
		return Number.isFinite(parsed) ? parsed : fallback
	}
	return fallback
}

function parseConnectionState(
	value: unknown,
	socketAvailable: unknown,
): ConnectionState {
	if (value === "connecting" || value === "live" || value === "disconnected") {
		return value
	}
	if (socketAvailable === true) {
		return "live"
	}
	return "disconnected"
}

function normalizeProgress(progress: unknown): ProgressInfo | null {
	if (!progress || typeof progress !== "object") {
		return null
	}
	const raw = progress as Record<string, unknown>
	const current_step = coerceNumber(raw.current_step, 0)
	const total_steps = coerceNumber(raw.total_steps, 0)
	const progressPercentRaw = raw.progress_percent
	const progress_percent =
		progressPercentRaw !== undefined
			? coerceNumber(progressPercentRaw, 0)
			: total_steps > 0
				? (current_step / total_steps) * 100
				: 0

	const average = raw.average_step_duration_ms
	const remaining = raw.estimated_remaining_seconds

	let average_step_duration_ms: number | undefined
	if (average !== undefined) {
		const value = coerceNumber(average)
		if (Number.isFinite(value)) {
			average_step_duration_ms = value
		}
	}

	let estimated_remaining_seconds: number | undefined
	if (remaining !== undefined) {
		const value = coerceNumber(remaining)
		if (Number.isFinite(value)) {
			estimated_remaining_seconds = value
		}
	}

	return {
		current_step,
		total_steps,
		progress_percent,
		last_update:
			typeof raw.last_update === "string" ? raw.last_update : undefined,
		last_update_timestamp:
			typeof raw.last_update_timestamp === "string"
				? raw.last_update_timestamp
				: undefined,
		average_step_duration_ms,
		estimated_remaining_seconds,
	}
}

function deriveEventKey(message: StreamingMessage<StreamingEventPayload>): string {
	const evt = message.payload?.event ?? {}
	if (
		evt &&
		typeof evt === "object" &&
		"event_id" in evt &&
		typeof evt.event_id === "string"
	) {
		return evt.event_id
	}

	const eventType =
		(evt && typeof evt === "object" && "event_type" in evt
			? String((evt as Record<string, unknown>).event_type)
			: "UNKNOWN") || "UNKNOWN"
	const stepId = message.payload?.step_id ?? "unknown_step"
	const publishedAt = message.published_at ?? isoNow()
	return `${stepId}:${eventType}:${publishedAt}`
}

function fallbackStepId(
	event: Record<string, unknown>,
	defaultStep?: string
): string | undefined {
	if (typeof event.step_id === "string") {
		return event.step_id
	}
	const stack = event.context_stack
	if (Array.isArray(stack)) {
		for (let i = stack.length - 1; i >= 0; i -= 1) {
			const frame = stack[i]
			if (
				frame &&
				typeof frame === "object" &&
				"type" in frame &&
				(frame as Record<string, unknown>).type === "step" &&
				"id" in frame &&
				typeof (frame as Record<string, unknown>).id === "string"
			) {
				return (frame as Record<string, unknown>).id as string
			}
		}
	}
	return defaultStep
}

function snapshotPayloadToState(
	payload: SnapshotPayload,
	publishedAt?: string
): MonitorSnapshotState {
	const metrics = payload.metrics as Record<string, unknown> | undefined
	let analysis = payload.analysis as Record<string, unknown> | undefined
	if (!analysis && metrics && typeof metrics === "object") {
		const candidate = metrics.jmespath_root
		if (candidate && typeof candidate === "object") {
			analysis = candidate as Record<string, unknown>
		}
	}
	return {
		stepNumber: payload.step_number,
		stepLabel: payload.step_label,
		checkpointPath: payload.checkpoint_path,
		diffLogFile: payload.diff_log_file,
		diffLogExists: payload.diff_log_exists,
		metadata: payload.metadata,
		snapshot: payload.snapshot,
		metrics,
		analysis,
		lastUpdatedAt: publishedAt ?? isoNow(),
	}
}

function buildEventMessageFromRecord(
	record: Record<string, unknown>,
	stepLabel?: string,
	publishedAt?: string
): StreamingMessage<StreamingEventPayload> {
	const logOffsetRaw = record._log_offset
	let logOffset: number | undefined
	if (typeof logOffsetRaw === "number") {
		logOffset = logOffsetRaw
	} else if (typeof logOffsetRaw === "string") {
		const parsed = Number.parseInt(logOffsetRaw, 10)
		if (Number.isFinite(parsed)) {
			logOffset = parsed
		}
	}

	const payload: StreamingEventPayload = {
		event: record,
		step_id: fallbackStepId(record, stepLabel),
		node_id:
			typeof record.node_id === "string"
				? (record.node_id as string)
				: undefined,
		log_file:
			typeof record._log_file === "string"
				? (record._log_file as string)
				: undefined,
		log_offset: logOffset,
	}

	return {
		type: "event",
		payload,
		published_at: publishedAt ?? isoNow(),
	}
}

export function useExperimentMonitor(
	options: UseExperimentMonitorOptions
): UseExperimentMonitorReturn {
	const {
		projectId,
		experimentId,
		autoConnect = true,
		includeHistory = true,
		maxEvents = DEFAULT_MAX_EVENTS,
	} = options

	const api = useMemo(() => {
		if (!projectId) {
			return null
		}
		try {
			return createExperimentsAPI(projectId)
		} catch (error) {
			console.error("创建 ExperimentsAPI 失败:", error)
			return null
		}
	}, [projectId])

	const [status, setStatus] = useState<ExperimentStatusResponse | null>(null)
	const [progress, setProgress] = useState<ProgressInfo | null>(null)
	const [snapshot, setSnapshot] = useState<MonitorSnapshotState | null>(null)
	const [events, setEvents] = useState<MonitorEventEntry[]>([])
	const [isLive, setIsLive] = useState(false)
	const [isLoading, setIsLoading] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [connectionState, setConnectionState] =
		useState<ConnectionState>("disconnected")
	const [connectionMessage, setConnectionMessage] = useState<string | null>(null)
	const [historyState, setHistoryState] = useState<HistoryStateSnapshot>(() =>
		createInitialHistoryState()
	)
	const [isTerminated, setIsTerminated] = useState(false)

	const eventSourceRef = useRef<EventSource | null>(null)
	const seenEventIdsRef = useRef<Set<string>>(new Set())
	const historyPrefetchRequestedRef = useRef(false)
	const lastSnapshotStepRef = useRef<number | null>(null)
	const connectionStateBufferRef = useRef<{
		state: ConnectionState
		timestamp: number
		timeoutId?: ReturnType<typeof setTimeout>
	} | null>(null)
	const stepSnapshotsRef = useRef<Map<number, MonitorSnapshotState>>(new Map())
	const stepDiffsRef = useRef<Map<number, DiffPayload | null>>(new Map())

	const storeSnapshotState = useCallback((state: MonitorSnapshotState) => {
		stepSnapshotsRef.current.set(state.stepNumber, state)
	}, [])

	const storeDiffPayload = useCallback((stepNumber: number, diff: DiffPayload | null | undefined) => {
		if (diff === undefined) {
			return
		}
		stepDiffsRef.current.set(stepNumber, diff ?? null)
	}, [])

	const appendEvents = useCallback(
		(
			incoming: StreamingMessage<StreamingEventPayload>[],
			source: "history" | "live"
		) => {
			if (incoming.length === 0) {
				return
			}

			setEvents((prev) => {
				const seenIds = seenEventIdsRef.current
				const next: MonitorEventEntry[] = [...prev]

				for (const message of incoming) {
					const key = deriveEventKey(message)
					if (seenIds.has(key)) {
						continue
					}
					seenIds.add(key)
					next.push({
						id: key,
						source,
						message,
					})
				}

				if (next.length > maxEvents) {
					const trimmed = next.slice(-maxEvents)
					seenEventIdsRef.current = new Set(
						trimmed.map((entry) => deriveEventKey(entry.message))
					)
					return trimmed
				}

				return next
			})
		},
		[maxEvents]
	)

	const refreshStatus = useCallback(async () => {
		if (!api || !experimentId) {
			return
		}
		try {
			const response = await api.getMonitoringStatus(experimentId)
			setStatus(response)
			const normalized = normalizeProgress(response.progress)
			if (normalized) {
				setProgress(normalized)
			}
				if (response.latest_snapshot) {
					const latestSnapshotState = snapshotPayloadToState(
						response.latest_snapshot
					)
					setSnapshot((prev) => {
					const currentStep = prev?.stepNumber ?? -1
						if (
							response.latest_snapshot &&
							response.latest_snapshot.step_number >= currentStep
						) {
							lastSnapshotStepRef.current = latestSnapshotState.stepNumber
							storeSnapshotState(latestSnapshotState)
							return latestSnapshotState
						}
						return prev
					})
				}
		} catch (err) {
			console.error("加载实验监控状态失败:", err)
			setError((err as Error).message)
		}
		}, [api, experimentId, storeSnapshotState])

	const loadMoreHistory = useCallback(
		async (
			params: ExperimentEventsQuery = {}
		): Promise<ExperimentEventsResponse | null> => {
			if (!api || !experimentId) {
				return null
			}

			historyPrefetchRequestedRef.current = true

			const effectiveLimit =
				params.limit ?? historyState.pageSize ?? DEFAULT_HISTORY_PAGE_SIZE
			const effectiveOffset = params.offset ?? historyState.offset

			setHistoryState((prev) => ({
				...prev,
				isLoading: true,
				pageSize: effectiveLimit,
			}))

			try {
				const response = await api.listMonitorEvents(experimentId, {
					...params,
					offset: effectiveOffset,
					limit: effectiveLimit,
				})
				if (Array.isArray(response.events)) {
					appendEvents(response.events, "history")
				}
				setHistoryState((prev) => ({
					...prev,
					offset: response.offset + response.events.length,
					hasMore: response.has_more,
					isLoading: false,
					pageSize: effectiveLimit,
				}))
				return response
			} catch (err) {
				console.error("加载历史事件失败:", err)
				setError((err as Error).message)
				setHistoryState((prev) => ({
					...prev,
					isLoading: false,
				}))
				return null
			}
		},
		[api, appendEvents, experimentId, historyState.offset, historyState.pageSize]
	)

	const ensureSnapshotForStep = useCallback(
		async (
			stepNumber: number,
			options?: { includeDiffs?: boolean; diffLimit?: number }
		): Promise<{ snapshot: MonitorSnapshotState; diff: DiffPayload | null } | null> => {
			if (stepNumber < 0) {
				return null
			}
			const diffRequired = options?.includeDiffs !== false
			const cachedSnapshot = stepSnapshotsRef.current.get(stepNumber)
			const hasDiffCache = stepDiffsRef.current.has(stepNumber)

			if (cachedSnapshot && (!diffRequired || hasDiffCache)) {
				return {
					snapshot: cachedSnapshot,
					diff: diffRequired ? stepDiffsRef.current.get(stepNumber) ?? null : null,
				}
			}

			if (!api || !experimentId) {
				return null
			}

			try {
				const response = await api.fetchSnapshot(experimentId, stepNumber, {
					includeDiffs: diffRequired,
					diffLimit: options?.diffLimit,
				})
				const snapshotState = snapshotPayloadToState(response.snapshot)
				storeSnapshotState(snapshotState)
				if (diffRequired) {
					storeDiffPayload(stepNumber, response.diff ?? null)
				}
				return {
					snapshot: snapshotState,
					diff: diffRequired ? response.diff ?? null : null,
				}
			} catch (err) {
				console.error("加载指定步快照失败:", err)
				setError((err as Error).message)
				return null
			}
		},
		[api, experimentId, setError, storeDiffPayload, storeSnapshotState]
	)

	const disconnect = useCallback(() => {
		if (eventSourceRef.current) {
			eventSourceRef.current.close()
			eventSourceRef.current = null
		}
		setIsLive(false)
		setIsLoading(false)
		setConnectionState("disconnected")
		setConnectionMessage(null)
	}, [])

	const handleStreamingMessage = useCallback(
		(message: StreamingMessage<unknown>) => {
			switch (message.type) {
				case "status": {
					const payload =
						(message.payload as Record<string, unknown>) ?? {}
					const nextConnectionState = parseConnectionState(
						payload.connection_state,
						payload.socket_available,
					)
					const rawStatus = typeof payload.status === "string" ? payload.status : undefined
					const normalizedStatus = rawStatus?.toLowerCase()
					const terminalMessage =
						typeof payload.connection_message === "string"
							? (payload.connection_message as string)
							: null

					// 清理之前的 timer
					const buffer = connectionStateBufferRef.current
					if (buffer?.timeoutId) {
						clearTimeout(buffer.timeoutId)
					}

					// 状态转换逻辑：
					// 1. live -> live: 保持
					// 2. live -> connecting: 忽略(后端轮询抖动)
					// 3. connecting -> live: 立即更新
					// 4. connecting -> connecting: 保持
					// 5. disconnected -> *: 立即更新
					// 6. * -> disconnected: 立即更新

					setConnectionState((prevState) => {
						// 从 live 变成 connecting，需要持续一段时间才确认
						if (prevState === "live" && nextConnectionState === "connecting") {
							// 启动确认 timer
							const timeoutId = setTimeout(() => {
								setConnectionState("connecting")
								connectionStateBufferRef.current = null
							}, 3000) // 3秒后仍未恢复才显示 connecting

							connectionStateBufferRef.current = {
								state: "connecting",
								timestamp: Date.now(),
								timeoutId,
							}
							// 保持 live 状态
							return prevState
						}

						// 变成 live 或 disconnected，立即更新
						if (nextConnectionState === "live" || nextConnectionState === "disconnected") {
							connectionStateBufferRef.current = null
							return nextConnectionState
						}

						// 首次进入 connecting (从 disconnected)
						if (prevState === "disconnected" && nextConnectionState === "connecting") {
							return nextConnectionState
						}

						// 其他情况保持现状
						return prevState
					})

					// 根据实际状态更新 UI 辅助状态
					if (nextConnectionState === "connecting") {
						const msg =
							typeof payload.connection_message === "string"
								? (payload.connection_message as string)
								: "实验进程正在准备实时事件流..."
						setConnectionMessage(msg)
						setIsLive(false)
						setIsLoading(true)
						setError(null)
					} else if (nextConnectionState === "live") {
						setConnectionMessage(null)
						setIsLive(true)
						setIsLoading(false)
						setError(null)
					} else {
						const msg =
							typeof payload.connection_message === "string"
								? (payload.connection_message as string)
								: null
						setConnectionMessage(msg)
						setIsLive(false)
						setIsLoading(false)
					}
					setStatus((prev) => {
						const statusRaw = payload.status ?? prev?.status ?? "unknown"
						const statusValue = String(
							statusRaw
						) as ExperimentStatusResponse["status"]

						return {
							experiment_id: experimentId ?? prev?.experiment_id ?? "",
							status: statusValue,
							socket_available: Boolean(
								payload.socket_available ??
									prev?.socket_available ??
									false
							),
							socket_path:
								typeof payload.socket_path === "string"
									? (payload.socket_path as string)
									: prev?.socket_path,
							requested_socket_path:
								typeof payload.requested_socket_path === "string"
									? (payload.requested_socket_path as string)
									: prev?.requested_socket_path,
							progress:
								(payload.progress as Record<string, unknown>) ??
								prev?.progress ??
								{},
							lifecycle:
								(payload.lifecycle as Record<string, unknown>) ??
								prev?.lifecycle ??
								{},
							error: payload.error ?? prev?.error ?? null,
							latest_snapshot:
								(payload.latest_snapshot as SnapshotPayload | null) ??
								prev?.latest_snapshot ??
								null,
							connection_state: nextConnectionState,
							connection_message:
								typeof payload.connection_message === "string"
									? (payload.connection_message as string)
									: null,
						}
					})

					const normalized = normalizeProgress(
						(message.payload as Record<string, unknown>)?.progress
					)
					if (normalized) {
						setProgress(normalized)
					}
					const latestSnapshotPayload = payload.latest_snapshot as SnapshotPayload | null | undefined
					if (latestSnapshotPayload) {
						const latestSnapshotState = snapshotPayloadToState(
							latestSnapshotPayload
						)
						setSnapshot((prev) => {
							const currentStep = prev?.stepNumber ?? -1
							if (latestSnapshotPayload.step_number >= currentStep) {
								lastSnapshotStepRef.current =
									latestSnapshotState.stepNumber
								storeSnapshotState(latestSnapshotState)
								return latestSnapshotState
							}
							return prev
						})
					}

					if (normalizedStatus === "completed" || normalizedStatus === "failed") {
						setIsTerminated(true)
						disconnect()
						if (terminalMessage) {
							setConnectionMessage(terminalMessage)
						}
					}

					break
				}
				case "progress": {
					const normalized = normalizeProgress(message.payload)
					if (normalized) {
						setProgress(normalized)
					}
					break
				}
				case "snapshot": {
					const payload = message.payload as SnapshotPayload
					const incomingStep = payload.step_number
					const previousStep = lastSnapshotStepRef.current
					setSnapshot((prev) => {
						const nextState = snapshotPayloadToState(
							payload,
							message.published_at
						)
						if (prev && prev.stepNumber > nextState.stepNumber) {
							return prev
						}
						lastSnapshotStepRef.current = nextState.stepNumber
						storeSnapshotState(nextState)
						return nextState
					})
					if (
						typeof incomingStep === "number" &&
						incomingStep > (previousStep ?? -1)
					) {
						seenEventIdsRef.current.clear()
						setEvents([])
					}
					break
				}
				case "diff": {
					const payload = message.payload as DiffPayload
					storeDiffPayload(payload.step_number, payload)
					if (Array.isArray(payload.events) && payload.events.length > 0) {
						const batch = payload.events.map((record) =>
							buildEventMessageFromRecord(
								record as Record<string, unknown>,
								payload.step_label,
								message.published_at
							)
						)
						appendEvents(batch, "history")
					}
					break
				}
				case "event": {
					appendEvents(
						[message as StreamingMessage<StreamingEventPayload>],
						"live"
					)
					break
				}
				case "bridge_shutdown": {
					const payload =
						(message.payload as Record<string, unknown>) ?? {}
					const reason =
						typeof payload.reason === "string" ? payload.reason : null
					setIsLive(false)
					setIsLoading(false)
					if (reason && reason.startsWith("socket_")) {
						setConnectionState("connecting")
						setConnectionMessage("实验进程正在尝试恢复实时事件流...")
					} else {
						setConnectionState("disconnected")
						setConnectionMessage(reason)
					}
					break
				}
				default:
					break
			}
		},
		[appendEvents, disconnect, experimentId, storeDiffPayload, storeSnapshotState]
	)

	// FIXME: SSE临时屏蔽 - 改用轮询方案
	const connect = useCallback(() => {
		// if (!api || !experimentId) {
		// 	return
		// }
		// if (eventSourceRef.current) {
		// 	return
		// }

		// setIsTerminated(false)
		// setIsLoading(true)
		// setError(null)
		// setConnectionState("connecting")
		// setConnectionMessage("正在建立事件流连接...")

		// try {
		// 	const url = api.buildStreamUrl(experimentId, {
		// 		includeHistory,
		// 	})
		// 	const es = new EventSource(url, { withCredentials: true })
		// 	eventSourceRef.current = es

		// 	es.onopen = () => {
		// 		setIsLoading(false)
		// 	}

		// 	es.onerror = () => {
		// 		setError("事件流连接中断")
		// 		setIsLive(false)
		// 		setIsLoading(false)
		// 		setConnectionState("disconnected")
		// 		setConnectionMessage("事件流连接中断")
		// 	}

		// 	es.onmessage = (event) => {
		// 		try {
		// 			const data = JSON.parse(event.data) as StreamingMessage<unknown>
		// 			if (data && typeof data.type === "string") {
		// 				handleStreamingMessage(data)
		// 			}
		// 		} catch (parseError) {
		// 			console.error("解析事件流消息失败:", parseError, event.data)
		// 		}
		// 	}
		// } catch (err) {
		// 	console.error("连接事件流失败:", err)
		// 	setError((err as Error).message)
		// 	setIsLoading(false)
		// 	disconnect()
		// }

		// 轮询方案：简单设置状态为live
		setIsTerminated(false)
		setIsLoading(false)
		setError(null)
		setConnectionState("live")
		setConnectionMessage(null)
		console.log("[Polling Mode] SSE已屏蔽，使用轮询方案")
	}, [api, disconnect, experimentId, handleStreamingMessage, includeHistory])

	const reconnect = useCallback(() => {
		if (eventSourceRef.current) {
			eventSourceRef.current.close()
			eventSourceRef.current = null
		}
		setIsTerminated(false)
		setConnectionState("connecting")
		setConnectionMessage("正在尝试重新连接事件流...")
		connect()
	}, [connect])

	const resetHistoryState = useCallback((options?: ResetHistoryOptions) => {
		setHistoryState(createInitialHistoryState())
		if (!options?.preservePrefetch) {
			historyPrefetchRequestedRef.current = false
		}
	}, [])

	const clearEvents = useCallback(() => {
		setEvents([])
		seenEventIdsRef.current.clear()
		resetHistoryState()
	}, [resetHistoryState])

	useEffect(() => {
		setEvents([])
		seenEventIdsRef.current.clear()
		setSnapshot(null)
		setProgress(null)
		setStatus(null)
		setError(null)
		setConnectionState("disconnected")
		setConnectionMessage(null)
		resetHistoryState()
		setIsTerminated(false)
		lastSnapshotStepRef.current = null
		stepSnapshotsRef.current.clear()
		stepDiffsRef.current.clear()

		// 清理状态去抖 timer
		const buffer = connectionStateBufferRef.current
		if (buffer?.timeoutId) {
			clearTimeout(buffer.timeoutId)
		}
		connectionStateBufferRef.current = null

		disconnect()
	}, [disconnect, experimentId, projectId, resetHistoryState])

	// 初始加载状态 - 无论实验是否终止都要获取一次
	useEffect(() => {
		// 初始加载时立即获取状态，即使实验已终止
		if (!experimentId) {
			return
		}
		void refreshStatus()
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [experimentId]) // 只依赖 experimentId，确保每次打开实验都会获取一次状态

	// 连接和轮询 - 仅当实验未终止时
	useEffect(() => {
		if (!autoConnect || !experimentId || isTerminated) {
			return
		}
		connect()

		// 轮询逻辑 - 每5秒刷新状态和快照（仅当实验未终止时）
		const pollingInterval = setInterval(() => {
			void refreshStatus()
		}, 5000)

		return () => {
			disconnect()
			clearInterval(pollingInterval)
		}
	}, [autoConnect, connect, disconnect, experimentId, isTerminated, refreshStatus])

	const socketAvailable = status?.socket_available

	useEffect(() => {
		if (!includeHistory || !autoConnect || !experimentId) {
			return
		}
		if (socketAvailable !== false) {
			return
		}
		if (historyPrefetchRequestedRef.current) {
			return
		}

		historyPrefetchRequestedRef.current = true
		void loadMoreHistory({
			offset: 0,
			limit: historyState.pageSize ?? DEFAULT_HISTORY_PAGE_SIZE,
		})
	}, [
		autoConnect,
		experimentId,
		historyState.pageSize,
		includeHistory,
		loadMoreHistory,
		socketAvailable,
	])

	useEffect(() => {
		if (!includeHistory || !autoConnect || !experimentId) {
			return
		}
		if (historyPrefetchRequestedRef.current) {
			return
		}
		if (connectionState !== "connecting") {
			return
		}
		if (typeof window === "undefined") {
			return
		}

		const timer = window.setTimeout(() => {
			if (historyPrefetchRequestedRef.current) {
				return
			}
			if (seenEventIdsRef.current.size > 0) {
				historyPrefetchRequestedRef.current = true
				return
			}
			historyPrefetchRequestedRef.current = true
			void loadMoreHistory({
				offset: 0,
				limit: historyState.pageSize ?? DEFAULT_HISTORY_PAGE_SIZE,
			})
		}, HISTORY_PREFETCH_DELAY_MS)

		return () => {
			window.clearTimeout(timer)
		}
	}, [
		autoConnect,
		connectionState,
		experimentId,
		historyState.pageSize,
		includeHistory,
		loadMoreHistory,
	])

	return {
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
		history: historyState,
		resetHistoryState,
		historyLoading: historyState.isLoading,
	}
}
