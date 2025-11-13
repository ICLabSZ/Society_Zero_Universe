/** @format */

export type ExperimentLogLevel = "DEBUG" | "INFO" | "WARNING" | "ERROR"

export interface ExperimentLogRecord {
	timestamp: string
	level: ExperimentLogLevel | string
	event: string
	[key: string]: unknown
}

export interface ExperimentLogsResponse {
	total: number
	offset: number
	limit: number
	log_type: string
	log_file: string
	agent_id?: string
	logs: ExperimentLogRecord[]
}

export interface AgentLogsListResponse {
	agents: string[]
}
