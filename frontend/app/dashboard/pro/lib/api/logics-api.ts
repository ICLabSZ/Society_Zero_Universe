/** @format */

import apiClient, { apiPrefix } from "../api-client"
import {
	normalizeLogicModuleDetail,
	normalizeLogicModuleSummary,
} from "./logics-normalizers"
import type {
	LogicModuleDetail,
	LogicModuleSummary,
} from "@/app/dashboard/pro/types/logics"

interface CreateModuleOptions {
	moduleName: string
	code: string
	displayName?: string
	description?: string
	tags?: string[]
	author?: string
	version?: string
}

export class LogicsAPI {
	private projectId: string

	constructor(projectId: string) {
		this.projectId = projectId
	}

	async listModules(): Promise<LogicModuleSummary[]> {
		const response = await apiClient.get(
			`${apiPrefix}/projects/${this.projectId}/logics/logics`
		)
		const itemsRaw = Array.isArray(response.data?.modules)
			? response.data.modules
			: []
		return itemsRaw
			.map((item) => normalizeLogicModuleSummary(item))
			.filter((item): item is LogicModuleSummary => item !== null)
	}

	async getModule(moduleName: string): Promise<LogicModuleDetail> {
		const response = await apiClient.get(
			`${apiPrefix}/projects/${this.projectId}/logics/logics/${moduleName}`
		)
		const normalized = normalizeLogicModuleDetail(response.data)
		if (!normalized) {
			throw new Error("invalid logic module payload")
		}
		return normalized
	}

	async createModule(options: CreateModuleOptions): Promise<LogicModuleDetail> {
		const payload = {
			module_name: options.moduleName,
			code: options.code,
			...(options.displayName ? { display_name: options.displayName } : {}),
			...(options.description ? { description: options.description } : {}),
			...(Array.isArray(options.tags) && options.tags.length
				? { tags: options.tags }
				: {}),
			...(options.author ? { author: options.author } : {}),
			...(options.version ? { version: options.version } : {}),
		}
		const response = await apiClient.post(
			`${apiPrefix}/projects/${this.projectId}/logics/logics`,
			payload,
		)
		const normalized = normalizeLogicModuleDetail(response.data)
		if (!normalized) {
			throw new Error("invalid logic module payload")
		}
		return normalized
	}

	async updateModuleSource(moduleName: string, diff: string): Promise<LogicModuleDetail> {
		const response = await apiClient.patch(
			`${apiPrefix}/projects/${this.projectId}/logics/logics/${moduleName}`,
			{ diff },
		)
		const normalized = normalizeLogicModuleDetail(response.data)
		if (!normalized) {
			throw new Error("invalid logic module payload")
		}
		return normalized
	}

	async updateModuleMetadata(
		moduleName: string,
		payload: Partial<{
			displayName: string
			description: string
			tags: string[]
			author: string
			version: string
		}>,
	): Promise<LogicModuleDetail> {
		const body = {
			...(payload.displayName !== undefined
				? { display_name: payload.displayName }
				: {}),
			...(payload.description !== undefined
				? { description: payload.description }
				: {}),
			...(payload.tags !== undefined ? { tags: payload.tags } : {}),
			...(payload.author !== undefined ? { author: payload.author } : {}),
			...(payload.version !== undefined ? { version: payload.version } : {}),
		}
		const response = await apiClient.patch(
			`${apiPrefix}/projects/${this.projectId}/logics/logics/${moduleName}/meta`,
			body,
		)
		const normalized = normalizeLogicModuleDetail(response.data)
		if (!normalized) {
			throw new Error("invalid logic module payload")
		}
		return normalized
	}

	async deleteModule(moduleName: string): Promise<void> {
		await apiClient.delete(
			`${apiPrefix}/projects/${this.projectId}/logics/logics/${moduleName}`,
		)
	}
}

export function createLogicsAPI(projectId: string): LogicsAPI {
	return new LogicsAPI(projectId)
}
