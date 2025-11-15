/** @format */

import apiClient, { apiPrefix } from "../api-client"
import type {
	ExperimentStatusResponse,
	ExperimentEventsResponse,
	SnapshotPayload,
	DiffPayload,
} from "@/app/dashboard/pro/types/experiment-monitor"
import type { ExperimentNotebook } from "@/src/types/experiment-notebook"
import type {
	ExperimentLogsResponse,
	AgentLogsListResponse,
} from "@/app/dashboard/pro/types/experiment-logs"

function ensureProjectId(projectId: string): string {
	if (!projectId) {
		throw new Error("projectId is required")
	}
	return projectId
}

function encode(value: string): string {
	return encodeURIComponent(value)
}

export interface ExperimentPrerequisites {
	has_schedules: boolean
	has_agent_sets: boolean
	has_environments: boolean
}

export interface CreateExperimentPayload {
    schedule_name: string
    experiment_name?: string | null
    steps?: number | null
    // Trial Run 扩展
    is_trail_run?: boolean
    trail_config?: {
        max_agents?: number
        min_agents_per_type?: number
        seed?: number
    } | null
}

export interface ExperimentSummary {
	experiment_id: string
	path: string
	metadata?: Record<string, unknown> | null
}

export interface ExperimentRunTask {
	experimentId: string
	experimentName: string
	taskId: string
	pid: number
	steps: number
	startedAt: string
}

export interface ExperimentStatus {
	experiment_id: string
	exists: boolean
	metadata: Record<string, unknown> | null
	results: Record<string, unknown>
}

export interface ExperimentEventsQuery {
	from_step?: number
	to_step?: number
	event_type?: string
	offset?: number
	limit?: number
}

export interface ObservationData {
	step: {
		number: number
		timestamp: number
	}
	agents_data: Record<string, AgentData>
	environment_data: {
		type: string
		state: any
	}
	step_flow: {
		nodes: StepNode[]
		execution_summary: {
			total_nodes: number
			successful_nodes: number
			step_start_time: number
			step_end_time: number
			world_step: number
		}
	}
	metrics?: Record<string, number>
}

export interface AgentData {
	id: string
	type: string
	archetype: string
	state: any
	properties?: any
	reminders?: any[]
	persona?: string
}

export interface StepNode {
	id: string
	inputs: Record<string, any>
	selector?: {
		params: Record<string, any>
		matched_ids: string[]
		match_count: number
	}
	operators: OperatorSnapshot[]
	converter?: {
		output: any
		expression?: string
	}
}

export interface OperatorSnapshot {
	id: string
	type: string
	executions: {
		agent_id: string
		status: string
		output: any
		structured_output: any
		execution_time?: number
		inputs: Record<string, any>
		error_message?: string
	}[]
}

export interface ExperimentSnapshotResponse {
	snapshot: SnapshotPayload
	diff?: DiffPayload | null
}

export interface ExperimentNotebookAsset {
	key: string
	format: string
	path: string
	content: string
}

export function createExperimentsAPI(projectId: string) {
	const pid = ensureProjectId(projectId)

	return {
		async checkPrerequisites(): Promise<ExperimentPrerequisites> {
			const response = await apiClient.get(
				`${apiPrefix}/projects/${encode(pid)}/experiments/prerequisites`
			)
			return response.data as ExperimentPrerequisites
		},

		async createExperiment(
			payload: CreateExperimentPayload
		): Promise<{ experimentId: string; experimentName: string }> {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${encode(pid)}/experiments`,
				payload
			)
			const data = response.data ?? {}
			const fallbackName = payload.experiment_name ?? payload.schedule_name
			return {
				experimentId:
					data.experimentId ??
					data.experiment_id ??
					data.experimentId ??
					"",
				experimentName:
					data.experimentName ??
					data.experiment_name ??
					fallbackName,
			}
		},

		// Trial Run: 快速试运行创建（并不自动启动）。
		async createTrailRun(
			scheduleName: string,
			options?: { maxAgents?: number; steps?: number }
		): Promise<{ experimentId: string; experimentName: string }> {
			const maxAgents = typeof options?.maxAgents === "number" ? options!.maxAgents! : 3
			const steps = typeof options?.steps === "number" ? options!.steps! : 1
			const payload: CreateExperimentPayload = {
				schedule_name: scheduleName,
				experiment_name: `Trial: ${scheduleName}`,
				steps,
				is_trail_run: true,
				trail_config: {
					max_agents: maxAgents,
					min_agents_per_type: 1,
					seed: 42,
				},
			}
			return this.createExperiment(payload)
		},

        async runExperiment(
            experimentId: string,
            steps?: number
        ): Promise<ExperimentRunTask> {
            const payload: Record<string, unknown> = {}
            if (typeof steps === "number" && Number.isFinite(steps)) {
                payload.steps = steps
            }
			console.log("Sending payload to /run:", payload);
            const response = await apiClient.post(
                `${apiPrefix}/projects/${encode(pid)}/experiments/${encode(
                    experimentId
                )}/run`,
                payload
            )
			const data = response.data ?? {}
			const parsedPid =
				typeof data.pid === "number"
					? data.pid
					: Number.parseInt(String(data.pid ?? ""), 10)
			const parsedSteps =
				typeof data.steps === "number"
					? data.steps
					: Number.parseInt(
							String(
								data.steps ??
									(steps !== undefined ? steps : 10)
							),
							10
					  )
			return {
				experimentId:
					data.experimentId ??
					data.experiment_id ??
					experimentId,
				experimentName:
					data.experimentName ??
					data.experiment_name ??
					data.metadata?.experiment_name ??
					experimentId,
				taskId: data.taskId ?? data.task_id ?? `${experimentId}:${data.pid ?? ""}`,
				pid: Number.isFinite(parsedPid) ? parsedPid : 0,
				steps: Number.isFinite(parsedSteps) ? parsedSteps : 0,
				startedAt:
					data.startedAt ??
					data.started_at ??
					new Date().toISOString(),
			}
		},

		async listExperiments(): Promise<ExperimentSummary[]> {
			const response = await apiClient.get(
				`${apiPrefix}/projects/${encode(pid)}/experiments`
			)
			if (!Array.isArray(response.data)) {
				return []
			}
			return response.data as ExperimentSummary[]
		},

		async deleteExperiment(experimentId: string): Promise<{ success: boolean; message: string }> {
			const response = await apiClient.delete(
				`${apiPrefix}/projects/${encode(pid)}/experiments/${encode(experimentId)}`
			)
			return response.data as { success: boolean; message: string }
		},

	async getExperimentStatus(
		experimentId: string
	): Promise<ExperimentStatus> {
		const response = await apiClient.get(
			`${apiPrefix}/projects/${encode(pid)}/experiments/${encode(experimentId)}`
		)
		return response.data as ExperimentStatus
	},

		async getNotebookSummary(
			experimentId: string,
			options?: { includeRaw?: boolean; rawAssets?: string[] }
		): Promise<ExperimentNotebook> {
			const params: Record<string, string> = {}
			if (options?.includeRaw) {
				params.include_raw = "true"
			}
			if (options?.rawAssets?.length) {
				params.raw_assets = options.rawAssets.filter(Boolean).join(",")
			}
			const response = await apiClient.get(
				`${apiPrefix}/projects/${encode(pid)}/experiments/${encode(
					experimentId
				)}/notebook`,
				{ params }
			)
			const payload = response.data?.notebook ?? response.data
			if (!payload) {
				throw new Error("Notebook 数据为空")
			}
			return payload as ExperimentNotebook
		},

		async getNotebookAsset(
			experimentId: string,
			assetKey: string
		): Promise<ExperimentNotebookAsset> {
			const response = await apiClient.get(
				`${apiPrefix}/projects/${encode(pid)}/experiments/${encode(
					experimentId
				)}/notebook/raw/${encode(assetKey)}`
			)
			const payload = response.data?.asset ?? response.data
			if (!payload) {
				throw new Error("未获取到 Notebook 资产内容")
			}
			return payload as ExperimentNotebookAsset
		},

	async getMonitoringStatus(
		experimentId: string
	): Promise<ExperimentStatusResponse> {
		const response = await apiClient.get(
			`${apiPrefix}/projects/${encode(pid)}/experiments/${encode(experimentId)}/status`
		)
		return response.data as ExperimentStatusResponse
	},

		async listMonitorEvents(
		experimentId: string,
		params: ExperimentEventsQuery = {}
	): Promise<ExperimentEventsResponse> {
		const response = await apiClient.get(
			`${apiPrefix}/projects/${encode(pid)}/experiments/${encode(experimentId)}/events`,
			{
				params: {
					from_step: params.from_step,
					to_step: params.to_step,
					event_type: params.event_type,
					offset: params.offset,
					limit: params.limit,
				},
			}
		)
		return response.data as ExperimentEventsResponse
	},

		async fetchSnapshot(
		experimentId: string,
		stepNumber: number,
		options?: { includeDiffs?: boolean; diffLimit?: number }
	): Promise<ExperimentSnapshotResponse> {
		const params: Record<string, unknown> = {
			include_diffs: options?.includeDiffs ?? true,
		}
		if (typeof options?.diffLimit === "number") {
			params.diff_limit = options.diffLimit
		}

		const response = await apiClient.get(
			`${apiPrefix}/projects/${encode(pid)}/experiments/${encode(
				experimentId
			)}/snapshots/${encode(String(stepNumber))}`,
			{
				params,
			}
		)
		return response.data as ExperimentSnapshotResponse
	},

	async fetchObservation(
		experimentId: string,
		stepNumber: number
	): Promise<ObservationData> {
		const response = await apiClient.get(
			`${apiPrefix}/projects/${encode(pid)}/experiments/${encode(
				experimentId
			)}/observations/${encode(String(stepNumber))}`
		)

		return response.data as ObservationData
	},

		async fetchLogs(
		experimentId: string,
		logType: string,
		params: ExperimentLogsQuery = {}
	): Promise<ExperimentLogsResponse> {
		const search = new URLSearchParams()
		if (params.level) {
			search.set("level", params.level)
		}
		if (params.event) {
			search.set("event", params.event)
		}
		if (typeof params.offset === "number") {
			search.set("offset", String(params.offset))
		}
		if (typeof params.limit === "number") {
			search.set("limit", String(params.limit))
		}
		if (logType === "agent" && params.agentId) {
			search.set("agent_id", params.agentId)
		}

		const url = `${apiPrefix}/projects/${encode(pid)}/experiments/${encode(
			experimentId
		)}/logs/${encode(logType)}`
		const finalUrl =
			search.toString().length > 0 ? `${url}?${search.toString()}` : url

		const response = await apiClient.get(finalUrl)
		return response.data as ExperimentLogsResponse
	},

		async listAgentLogs(
		experimentId: string
	): Promise<AgentLogsListResponse> {
		const response = await apiClient.get(
			`${apiPrefix}/projects/${encode(pid)}/experiments/${encode(
				experimentId
			)}/logs/agents`
		)
		return response.data as AgentLogsListResponse
	},

		buildStreamUrl(
		experimentId: string,
		options?: { includeHistory?: boolean }
	): string {
		const defaultOrigin =
			typeof window !== "undefined" ? window.location.origin : ""
		const baseURL = apiClient.defaults.baseURL || defaultOrigin
		const url = new URL(
			`${apiPrefix}/projects/${encode(pid)}/experiments/${encode(experimentId)}/stream`,
			baseURL
		)
		if (options?.includeHistory === false) {
			url.searchParams.set("include_history", "0")
		}
		return url.toString()
	},
	}
}
