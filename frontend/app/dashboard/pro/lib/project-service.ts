/**
 * 项目管理服务 - 处理项目相关的API调用
 * @format
 */

import apiClient, { isNetworkError, apiPrefix } from "./api-client"
import { TurnRecord } from "./chunk-types"

export interface Project {
	id: string
	name: string
	description?: string
	user_id?: string
	created_at: number
	last_updated: number
	updated_at?: number
}

export interface Conversation {
	conversation_id: string
	name: string
	title?: string // 新的标题字段
	is_default_title?: boolean // 是否为默认标题
	created_at: number
	last_updated: number
}

export class ProjectService {
	constructor() {
		// 使用统一的apiClient，不需要配置
	}

	private normalizeTimestamp(value: unknown): number {
		if (value instanceof Date) {
			return value.getTime()
		}

		if (typeof value === "number" && Number.isFinite(value)) {
			// 如果是秒级时间戳（小于毫秒级阈值），转换为毫秒
			return value < 1_000_000_000_000 ? value * 1000 : value
		}

		if (typeof value === "string" && value.trim()) {
			const numericValue = Number(value)
			if (!Number.isNaN(numericValue)) {
				return this.normalizeTimestamp(numericValue)
			}

			const parsed = Date.parse(value)
			if (!Number.isNaN(parsed)) {
				return parsed
			}
		}

		// 无法解析时使用当前时间，避免返回 NaN
		return Date.now()
	}

	private normalizeProject(raw: any): Project {
		const id = raw?.project_id ?? raw?.id
		const createdAt = this.normalizeTimestamp(raw?.created_at)
		const updatedAt = this.normalizeTimestamp(raw?.last_updated ?? raw?.updated_at ?? createdAt)
		return {
			id,
			name: raw?.name || (id ? `项目 ${String(id).slice(-8)}` : "未命名项目"),
			description: raw?.description,
			user_id: raw?.user_id,  // 添加用户ID字段
			created_at: createdAt,
			last_updated: updatedAt,
			updated_at: updatedAt,
		}
	}

	/**
	 * 获取所有项目列表
	 */
	async getProjects(): Promise<Project[]> {
		try {
			const response = await apiClient.get(`${apiPrefix}/projects`)
			const rawList = Array.isArray(response.data?.projects)
				? response.data.projects
				: Array.isArray(response.data)
					? response.data
					: []
			return rawList.map((item: any) => this.normalizeProject(item))
		} catch (error) {
			// 标记为网络错误以便上层处理
			if (isNetworkError(error) || error?.code === 'NETWORK_ERROR' || error?.message?.includes('Network Error')) {
				console.warn("获取项目列表失败：后端不可用")
				const networkError = new Error('Network Error')
				networkError.code = 'NETWORK_ERROR'
				throw networkError
			} else {
				console.error("获取项目列表失败:", error)
				throw error
			}
		}
	}

	/**
	 * 创建新项目
	 */
	async createProject(payload?: { name?: string; description?: string }): Promise<Project> {
		try {
			const response = await apiClient.post(`${apiPrefix}/projects`, payload ?? {})
			return this.normalizeProject(response.data)
		} catch (error: any) {
			if (isNetworkError(error)) {
				console.warn("创建项目失败：后端不可用")
				throw error
			}

			if (error?.response?.status === 409) {
				const detail =
					error.response?.data?.detail ??
					error.response?.data?.message ??
					error.response?.data?.error ??
					"项目名称已存在，请使用其他名称。"
				const message =
					typeof detail === "string"
						? detail
						: "项目名称已存在，请使用其他名称。"
				throw new Error(message)
			}

			console.error("创建项目失败:", error)
			throw error instanceof Error ? error : new Error("创建项目失败")
		}
	}

	/**
	 * 更新项目元数据
	 */
	async updateProject(
		projectId: string,
		payload: { name?: string; description?: string }
	): Promise<Project> {
		try {
			const response = await apiClient.put(
				`${apiPrefix}/projects/${projectId}`,
				payload
			)
			return this.normalizeProject(response.data ?? { ...payload, project_id: projectId })
		} catch (error) {
			if (isNetworkError(error)) {
				console.warn("更新项目失败：后端不可用")
			} else {
				console.error("更新项目失败:", error)
			}
			throw error
		}
	}

	/**
	 * 获取对话的历史回合和 Plugin 状态
	 */
	async getConversationTurns(
		projectId: string,
		conversationId: string
	): Promise<{ turns: TurnRecord[]; pluginStates: Record<string, any> }> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${projectId}/chat/messages`,
				{
					conversation_id: conversationId,
				}
			)
			return {
				turns: (response.data.turns as TurnRecord[]) || [],
				pluginStates: response.data.plugin_session_states || {},
			}
		} catch (error) {
			if (isNetworkError(error)) {
				console.warn("获取对话消息失败：后端不可用")
			} else {
				console.error("获取对话消息失败:", error)
			}
			return { turns: [], pluginStates: {} }
		}
	}

	/**
	 * @deprecated 请使用 getConversationTurns
	 */
	async getConversationMessages(
		projectId: string,
		conversationId: string
	): Promise<TurnRecord[]> {
		const result = await this.getConversationTurns(projectId, conversationId)
		return result.turns
	}

	/**
	 * 获取项目的所有对话列表
	 */
	async getProjectConversations(projectId: string): Promise<Conversation[]> {
		try {
			const response = await apiClient.get(
				`${apiPrefix}/projects/${projectId}/conversations`
			)
			return response.data.conversations || []
		} catch (error) {
			if (isNetworkError(error)) {
				console.warn("获取对话列表失败：后端不可用")
			} else {
				console.error("获取对话列表失败:", error)
			}
			throw error
		}
	}

	/**
	 * 创建新对话
	 */
	async createConversation(
		projectId: string,
		name?: string
	): Promise<string> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${projectId}/conversations`,
				{
					name: name || undefined,
				}
			)
			return response.data.conversation_id // 真正的后端返回 conversation_id
		} catch (error) {
			if (isNetworkError(error)) {
				console.warn("创建对话失败：后端不可用")
			} else {
				console.error("创建对话失败:", error)
			}
			throw error
		}
	}

	/**
	 * 删除对话
	 */
	async deleteConversation(
		projectId: string,
		conversationId: string
	): Promise<boolean> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${projectId}/chat/delete`,
				{
					conversation_id: conversationId,
				}
			)
			return response.data.success
		} catch (error) {
			if (isNetworkError(error)) {
				console.warn("删除对话失败：后端不可用")
			} else {
				console.error("删除对话失败:", error)
			}
			throw error
		}
	}

	/**
	 * 清空项目的对话记录
	 */
	async clearConversation(
		projectId: string,
		conversationId?: string
	): Promise<boolean> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${projectId}/chat/clear`,
				{
					conversation_id: conversationId,
				}
			)
			return response.data.success
		} catch (error) {
			if (isNetworkError(error)) {
				console.warn("清空对话失败：后端不可用")
			} else {
				console.error("清空对话失败:", error)
			}
			throw error
		}
	}

	/**
	 * 更新对话标题
	 */
	async updateConversationTitle(
		projectId: string,
		conversationId: string,
		title: string
	): Promise<boolean> {
		try {
			const response = await apiClient.put(
				`${apiPrefix}/projects/${projectId}/conversations/${conversationId}`,
				{ title }
			)
			return response.data.success
		} catch (error) {
			if (isNetworkError(error)) {
				console.warn("更新对话标题失败：后端不可用")
			} else {
				console.error("更新对话标题失败:", error)
			}
			throw error
		}
	}

		/**
		 * 自动生成对话标题（非流式）
		 */
	async autoTitleConversation(
		projectId: string,
		conversationId: string
	): Promise<string> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${projectId}/chat/auto-title`,
				{ conversation_id: conversationId }
			)

			const result = response.data

			if (result?.type === "title_complete" && result?.title) {
				if (result.success !== true) {
					console.warn(
						"自动生成对话标题未能持久化",
						result.error || "未知原因"
					)
				}
				return result.title as string
			}

			if (result?.type === "error") {
				throw new Error(result.error || "自动命名失败")
			}

			throw new Error("自动命名失败")
		} catch (error) {
			if (isNetworkError(error)) {
				console.warn("自动生成对话标题失败：后端不可用")
			} else {
				console.error("自动生成对话标题失败:", error)
			}
			throw error
		}
	}

	// 移除项目自动命名功能

	/**
	 * 删除项目
	 */
	async deleteProject(projectId: string): Promise<boolean> {
		try {
			const response = await apiClient.delete(`${apiPrefix}/projects/${projectId}`)
			return Boolean(response.data?.success)
		} catch (error) {
			if (isNetworkError(error)) {
				console.warn("删除项目失败：后端不可用")
			} else {
				console.error("删除项目失败:", error)
			}
			throw error
		}
	}
}

/**
 * 创建默认的项目服务实例
 */
export function createProjectService(): ProjectService {
	return new ProjectService()
}
