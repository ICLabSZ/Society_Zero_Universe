/** @format */

export type StreamingMessageType =
	| "status"
	| "progress"
	| "snapshot"
	| "diff"
	| "event"
	| "bridge_shutdown"
	| string

export type ConnectionState = "connecting" | "live" | "disconnected"

export interface StreamingMessage<TPayload = unknown> {
	type: StreamingMessageType
	payload: TPayload
	published_at?: string
}

export interface StreamingEventPayload {
	event: Record<string, unknown>
	step_id?: string
	node_id?: string
	log_file?: string
	log_offset?: number
}

export interface SnapshotPayload {
	step_number: number
	step_label: string
	checkpoint_path: string
	snapshot: Record<string, unknown>
	metrics?: Record<string, unknown>
	analysis?: Record<string, unknown>
	diff_log_file?: string
	diff_log_exists?: boolean
	metadata?: Record<string, unknown>
}

export interface DiffPayload {
	step_number: number
	step_label: string
	events: Record<string, unknown>[]
	log_file?: string
}

export interface ProgressInfo {
	current_step: number
	total_steps: number
	progress_percent: number
	last_update?: string
	last_update_timestamp?: string
	average_step_duration_ms?: number
	estimated_remaining_seconds?: number
}

export type ExperimentStatusValue =
	| "pending"
	| "running"
	| "paused"
	| "completed"
	| "failed"
	| "unknown"

export interface EnvironmentInfo {
	type: string
	state: Record<string, unknown>
}

export interface ExperimentStatusResponse {
	experiment_id: string
	status: ExperimentStatusValue
	socket_available: boolean
	socket_path?: string
	requested_socket_path?: string
	progress: ProgressInfo | Record<string, unknown>
	lifecycle: Record<string, unknown>
	error?: Record<string, unknown> | string | null
	environment?: EnvironmentInfo | null
	latest_snapshot?: SnapshotPayload | null
	connection_state?: ConnectionState
	connection_message?: string | null
}

export interface ExperimentEventsResponse {
	total: number
	offset: number
	limit: number
	has_more: boolean
	events: StreamingMessage<StreamingEventPayload>[]
}

export interface MonitorEventEntry {
	id: string
	source: "history" | "live"
	message: StreamingMessage<StreamingEventPayload>
}

export interface MonitorSnapshotState {
	stepNumber: number
	stepLabel: string
	checkpointPath: string
	diffLogFile?: string
	diffLogExists?: boolean
	metadata?: Record<string, unknown>
	snapshot: Record<string, unknown>
	metrics?: Record<string, unknown>
	analysis?: Record<string, unknown>
	lastUpdatedAt: string
}
