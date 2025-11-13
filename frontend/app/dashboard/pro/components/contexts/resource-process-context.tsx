/**
 * 资源处理状态上下文
 * 负责维护 resource_process_status 事件对应的全局状态
 * @format
 */

"use client"

import {
	createContext,
	useCallback,
	useContext,
	useMemo,
	useReducer,
	type ReactNode,
} from "react"

export type ResourceProcessStatus = "started" | "finished" | "failed"

export type OperationSource = "user" | "system" | "ai"

export interface ResourceProcessPayload {
	kind: string
	target: string
    operation: string
    status: ResourceProcessStatus
    turn?: number
    resource_id?: string
    error?: string
    details?: {
        changed_paths?: string[]
        [key: string]: unknown
    }
    metadata?: Record<string, unknown>
    operation_key?: string
    operation_source?: OperationSource
    [key: string]: unknown
}

export interface ResourceProcessEvent extends ResourceProcessPayload {
    timestamp: number
}

export interface ResourceProcessOperation {
    id: string
    operation: string
    turn?: number
    startedAt: number
    event: ResourceProcessEvent
    operationKey?: string
}

interface TargetProcessState {
    active: Record<string, ResourceProcessOperation>
    lastEvent?: ResourceProcessEvent
    lastCompleted?: ResourceProcessEvent
    lastFailed?: ResourceProcessEvent
}

interface ResourceProcessState {
    targets: Record<string, TargetProcessState>
}

type ResourceProcessAction =
    | { type: "apply"; event: ResourceProcessPayload; timestamp: number }
    | { type: "reset"; target: string }

interface ResourceProcessContextValue {
    state: ResourceProcessState
    update: (event: ResourceProcessPayload) => void
    resetTarget: (target: string) => void
}

const ResourceProcessContext = createContext<ResourceProcessContextValue | null>(null)

const initialState: ResourceProcessState = {
    targets: {},
}

function createOperationId() {
    return `op_${Date.now()}_${Math.random().toString(16).slice(2)}`
}

function extractOperationKey(event: ResourceProcessPayload): string | undefined {
    if (typeof event.operation_key === "string" && event.operation_key.length > 0) {
        return event.operation_key
    }
    const metaKey = event.metadata?.operation_key
    if (typeof metaKey === "string" && metaKey.length > 0) {
        return metaKey
    }
    return undefined
}

function normalizePayload(event: ResourceProcessPayload, timestamp: number): ResourceProcessEvent {
    return {
        ...event,
        timestamp,
    }
}

function findMatchingOperationId(
    targetState: TargetProcessState,
    event: ResourceProcessPayload
): string | null {
    const candidates = Object.values(targetState.active)
    if (candidates.length === 0) return null

    const operationKey = extractOperationKey(event)
    if (operationKey) {
        const matched = candidates.find((item) => item.operationKey === operationKey)
        if (matched) return matched.id
    }

    if (typeof event.turn === "number") {
        const matched = candidates.find(
            (item) => item.operation === event.operation && item.turn === event.turn
        )
        if (matched) return matched.id
    }

    if (typeof event.resource_id === "string" && event.resource_id.length > 0) {
        const matched = candidates.find((item) => item.operation === event.operation)
        if (matched) return matched.id
    }

    const fallback = candidates.find((item) => item.operation === event.operation)
    return fallback ? fallback.id : null
}

function reducer(state: ResourceProcessState, action: ResourceProcessAction): ResourceProcessState {
    switch (action.type) {
        case "apply": {
            const { event, timestamp } = action
            if (typeof event.target !== "string" || typeof event.operation !== "string") {
                return state
            }
            if (!isKnownStatus(event.status)) {
                return state
            }

            const targetState: TargetProcessState = state.targets[event.target] ?? {
                active: {},
            }
            const eventWithTimestamp = normalizePayload(event, timestamp)
            const nextActive = { ...targetState.active }

            if (event.status === "started") {
                const id = createOperationId()
                nextActive[id] = {
                    id,
                    operation: event.operation,
                    turn: event.turn,
                    startedAt: timestamp,
                    event: eventWithTimestamp,
                    operationKey: extractOperationKey(event),
                }
            } else {
                const matchedId = findMatchingOperationId(targetState, event)
                if (matchedId) {
                    delete nextActive[matchedId]
                }
            }

            const nextTargetState: TargetProcessState = {
                ...targetState,
                active: nextActive,
                lastEvent: eventWithTimestamp,
                lastCompleted:
                    event.status === "finished"
                        ? eventWithTimestamp
                        : targetState.lastCompleted,
                lastFailed:
                    event.status === "failed"
                        ? eventWithTimestamp
                        : targetState.lastFailed,
            }

            return {
                ...state,
                targets: {
                    ...state.targets,
                    [event.target]: nextTargetState,
                },
            }
        }
        case "reset": {
            if (!state.targets[action.target]) {
                return state
            }
            const nextTargets = { ...state.targets }
            delete nextTargets[action.target]
            return {
                ...state,
                targets: nextTargets,
            }
        }
        default:
            return state
    }
}

function isKnownStatus(value: unknown): value is ResourceProcessStatus {
    return value === "started" || value === "finished" || value === "failed"
}

export interface ResourceProcessSnapshot {
    isProcessing: boolean
    activeOperations: ResourceProcessOperation[]
    lastEvent?: ResourceProcessEvent
    lastCompleted?: ResourceProcessEvent
    lastFailed?: ResourceProcessEvent
    currentOperationSource?: OperationSource
}

function deriveSnapshot(targetState?: TargetProcessState): ResourceProcessSnapshot {
    if (!targetState) {
        return {
            isProcessing: false,
            activeOperations: [],
        }
    }
    const active = Object.values(targetState.active).sort(
        (a, b) => a.startedAt - b.startedAt
    )

    // 推断操作来源
    const inferOperationSource = (event: ResourceProcessEvent): OperationSource => {
        // 如果已经明确指定了操作来源，直接使用
        if (event.operation_source) {
            return event.operation_source
        }

        // 如果有turn字段，说明是chat流触发的AI操作
        if (typeof event.turn === "number") {
            return "ai"
        }

        // 手动编辑操作
        const manualEditOperations = ["create", "update", "delete", "patch", "change_type", "duplicate"]
        if (manualEditOperations.includes(event.operation)) {
            return "user"
        }

        // 系统数据加载操作
        return "system"
    }

    const latestEvent = active.length > 0 ? active[active.length - 1].event : undefined
    const currentOperationSource = latestEvent ? inferOperationSource(latestEvent) : undefined

    return {
        isProcessing: active.length > 0,
        activeOperations: active,
        lastEvent: targetState.lastEvent,
        lastCompleted: targetState.lastCompleted,
        lastFailed: targetState.lastFailed,
        currentOperationSource,
    }
}

function aggregateSnapshots(targetStates: TargetProcessState[]): ResourceProcessSnapshot {
    if (targetStates.length === 0) {
        return {
            isProcessing: false,
            activeOperations: [],
        }
    }

    const activeOperations = targetStates
        .flatMap((state) => Object.values(state.active))
        .sort((a, b) => a.startedAt - b.startedAt)

    const pickLatest = (key: "lastEvent" | "lastCompleted" | "lastFailed") => {
        let latest: ResourceProcessEvent | undefined
        for (const state of targetStates) {
            const candidate = state[key]
            if (!candidate) continue
            if (!latest || candidate.timestamp > latest.timestamp) {
                latest = candidate
            }
        }
        return latest
    }

    // 推断操作来源
    const inferOperationSource = (event: ResourceProcessEvent): OperationSource => {
        // 如果已经明确指定了操作来源，直接使用
        if (event.operation_source) {
            return event.operation_source
        }

        // 如果有turn字段，说明是chat流触发的AI操作
        if (typeof event.turn === "number") {
            return "ai"
        }

        // 手动编辑操作
        const manualEditOperations = ["create", "update", "delete", "patch", "change_type", "duplicate"]
        if (manualEditOperations.includes(event.operation)) {
            return "user"
        }

        // 系统数据加载操作
        return "system"
    }

    const latestEvent = activeOperations.length > 0 ? activeOperations[activeOperations.length - 1].event : undefined
    const currentOperationSource = latestEvent ? inferOperationSource(latestEvent) : undefined

    return {
        isProcessing: activeOperations.length > 0,
        activeOperations,
        lastEvent: pickLatest("lastEvent"),
        lastCompleted: pickLatest("lastCompleted"),
        lastFailed: pickLatest("lastFailed"),
        currentOperationSource,
    }
}


export function ResourceProcessProvider({ children }: { children: ReactNode }) {
	const [state, dispatch] = useReducer(reducer, initialState)

	const update = useCallback((event: ResourceProcessPayload) => {
		if (event.kind !== "resource_process_status") {
			return
		}
		dispatch({ type: "apply", event, timestamp: Date.now() })
	}, [])

	const resetTarget = useCallback((target: string) => {
		dispatch({ type: "reset", target })
	}, [])

	const value = useMemo<ResourceProcessContextValue>(
		() => ({ state, update, resetTarget }),
		[state, update, resetTarget]
	)

    return (
        <ResourceProcessContext.Provider value={value}>
            {children}
        </ResourceProcessContext.Provider>
    )
}

export function useResourceProcess(target?: string): ResourceProcessSnapshot {
    const context = useContext(ResourceProcessContext)
    if (!context) {
        throw new Error("useResourceProcess 必须在 ResourceProcessProvider 内使用")
    }
    if (target) {
        return deriveSnapshot(context.state.targets[target])
    }
    return aggregateSnapshots(Object.values(context.state.targets))
}

export function useResourceProcessActions() {
    const context = useContext(ResourceProcessContext)
    if (!context) {
        throw new Error("useResourceProcessActions 必须在 ResourceProcessProvider 内使用")
    }
    return {
        update: context.update,
        resetTarget: context.resetTarget,
        getSnapshot: (target: string) => deriveSnapshot(context.state.targets[target]),
    }
}
