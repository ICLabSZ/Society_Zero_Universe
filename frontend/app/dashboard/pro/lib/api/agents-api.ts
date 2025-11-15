// @ts-nocheck
/** @format */

import apiClient, { isNetworkError, apiPrefix } from "../api-client"
import type { AgentSet, AgentSetSummary } from "@/types/agents"
import type { PatchOperation } from "../json-patch-utils"
import {
	normalizeAgentSet,
	normalizeAgentSetSummary,
} from "./agents-normalizers"

const DEFAULT_TYPES_PAGE_SIZE = 20
const DEFAULT_AGENTS_PAGE_SIZE = 20

export class AgentSetsAPI {
	private projectId: string

	constructor(projectId: string) {
		this.projectId = projectId
	}

	async listSummaries(page = 0, pageSize = 50): Promise<AgentSetSummary[]> {
		try {
			const response = await apiClient.get(
				`${apiPrefix}/projects/${this.projectId}/agents/sets`,
				{
					params: { page, page_size: pageSize },
				},
			)
			const payload = Array.isArray(response.data?.sets) ? response.data.sets : []
			return payload
				.map((item) => normalizeAgentSetSummary(item))
				.filter((summary): summary is AgentSetSummary => summary !== null)
		} catch (error) {
			if (isNetworkError(error)) {
				console.warn("Failed to list agent sets: backend unavailable")
			} else {
				console.error("Failed to list agent sets:", error)
			}
			throw error
		}
	}

	async listSummariesPage(page = 0, pageSize = 50): Promise<{
		items: AgentSetSummary[]
		hasMore: boolean
		nextPage: number | null
	}> {
		const response = await apiClient.get(
			`${apiPrefix}/projects/${this.projectId}/agents/sets`,
			{ params: { page, page_size: pageSize } },
		)
		const itemsRaw = Array.isArray(response.data?.sets)
			? response.data.sets
			: []
		const items = itemsRaw
			.map((item) => normalizeAgentSetSummary(item))
			.filter((x): x is AgentSetSummary => x !== null)
		const hasMore = Boolean(response.data?.has_more)
		const nextPage =
			typeof response.data?.next_page === "number"
				? (response.data.next_page as number)
				: null
		return { items, hasMore, nextPage }
	}

	async getSet(setId: string): Promise<AgentSet> {
		try {
			const response = await apiClient.get(
				`${apiPrefix}/projects/${this.projectId}/agents/sets/${setId}`,
				{
					params: {
						types_page_size: DEFAULT_TYPES_PAGE_SIZE,
						agents_page_size: DEFAULT_AGENTS_PAGE_SIZE,
					},
				},
			)
			console.log("Raw agent set data from backend:", JSON.stringify(response.data, null, 2))
			const detail = response.data?.detail
			const normalized = normalizeAgentSet(detail)
			if (!normalized) {
				throw new Error("invalid agent set payload")
			}
			return normalized
		} catch (error) {
			if (isNetworkError(error)) {
				console.warn(`Failed to get agent set ${setId}: backend unavailable`)
			} else {
				console.error(`Failed to get agent set ${setId}:`, error)
			}
			throw error
		}
	}

	async getSetPage(
		setId: string,
		options: {
			typesPage?: number
			agentsPage?: number
			typesPageSize?: number
			agentsPageSize?: number
		} = {},
	): Promise<AgentSet> {
		const {
			typesPage = 0,
			agentsPage = 0,
			typesPageSize = DEFAULT_TYPES_PAGE_SIZE,
			agentsPageSize = DEFAULT_AGENTS_PAGE_SIZE,
		} = options
		const response = await apiClient.get(
			`${apiPrefix}/projects/${this.projectId}/agents/sets/${setId}`,
			{
				params: {
					types_page: typesPage,
					types_page_size: typesPageSize,
					agents_page: agentsPage,
					agents_page_size: agentsPageSize,
				},
			},
		)
		const detail = response.data?.detail
		const normalized = normalizeAgentSet(detail)
		if (!normalized) throw new Error("invalid agent set payload")
		return normalized
	}

	async createSet(
		options: {
			name: string
			description?: string
			tags?: string[]
			types: unknown[]
			agents: unknown[]
			if_exists?: "error" | "merge" | "replace"
			upsert_by?: "name" | "id"
			set_id?: string | null
		},
	): Promise<AgentSetSummary> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${this.projectId}/agents/sets`,
				options,
			)
			const summary = normalizeAgentSetSummary(response.data?.summary)
			if (!summary) {
				throw new Error("invalid agent set summary payload")
			}
			return summary
		} catch (error) {
			if (isNetworkError(error)) {
				console.warn("Failed to create agent set: backend unavailable")
			} else {
				console.error("Failed to create agent set:", error)
			}
			throw error
		}
	}

	async updateSet(
		setId: string,
		patches: PatchOperation[],
		options: { typesPageSize?: number; agentsPageSize?: number } = {},
	): Promise<AgentSet> {
		try {
			const { typesPageSize = DEFAULT_TYPES_PAGE_SIZE, agentsPageSize = DEFAULT_AGENTS_PAGE_SIZE } = options
			const response = await apiClient.patch(
				`${apiPrefix}/projects/${this.projectId}/agents/sets/${setId}`,
				patches,
				{
					params: {
						return_detail: true,
						types_page_size: typesPageSize,
						agents_page_size: agentsPageSize,
					},
				},
			)
			const detail = response.data?.result
			const normalized = normalizeAgentSet(detail)
			if (!normalized) {
				throw new Error("invalid agent set payload")
			}
			return normalized
		} catch (error) {
			if (isNetworkError(error)) {
				console.warn(`Failed to update agent set ${setId}: backend unavailable`)
			} else {
				console.error(`Failed to update agent set ${setId}:`, error)
			}
			throw error
		}
	}

	async deleteSet(setId: string): Promise<void> {
		try {
			await apiClient.delete(
				`${apiPrefix}/projects/${this.projectId}/agents/sets/${setId}`,
			)
		} catch (error) {
			if (isNetworkError(error)) {
				console.warn(`Failed to delete agent set ${setId}: backend unavailable`)
			} else {
				console.error(`Failed to delete agent set ${setId}:`, error)
			}
			throw error
		}
	}
}

export function createAgentSetsAPI(projectId: string): AgentSetsAPI {
	return new AgentSetsAPI(projectId)
}
