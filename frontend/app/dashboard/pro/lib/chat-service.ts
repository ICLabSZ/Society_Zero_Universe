/**
 * 聊天服务 - 处理与API后端的SSE通信
 *
 * @format
 */

import apiClient, { sseStreamRequest, apiPrefix } from "./api-client"
import {
	AppChunk,
	StreamConversationCreated,
	StreamMessage,
	isChunkMessage,
} from "./chunk-types"
import type { UserAttachment } from "./chunk-types"

// Token统计数据结构 - 支持三层统计架构
export interface TokenUsageData {
	// 当前Turn - LLM成本统计
	turn_llm_prompt_tokens: number
	turn_llm_completion_tokens: number
	turn_llm_total_tokens: number
	turn_llm_calls: number

	// 当前Turn - LLM成本分解
	turn_llm_system_tokens: number
	turn_llm_history_tokens: number
	turn_llm_user_tokens: number

	// 当前Turn - 内容占用统计
	turn_content_user_tokens: number
	turn_content_ai_tokens: number
	turn_content_total_tokens: number

	// 当前Turn - AI回复详细分解
	turn_breakdown: {
		thought: number
		action: number
		observation: number
		final_answer: number
	}

	// 上下文长度统计
	context_uncompressed_tokens: number
	context_summary_tokens: number
	context_total_tokens: number
	context_compression_ratio: number

	// 压缩相关
	compression_threshold: number
	tokens_until_compression: number

	// 累计统计
	total_turns: number
	compressed_turns: number
	uncompressed_turns: number

	// 压缩统计
	total_compressions: number
	total_tokens_saved: number

	// 时间戳
	timestamp: number
}

// 为了向后兼容保留的简化接口
export interface TokenUsageInfo {
	turn_input_tokens: number
	turn_output_tokens: number
	cumulative_input_tokens: number
	cumulative_output_tokens: number
	memory_compression?: number
	timestamp: number
}

export interface ChatMessage {
	id: string
	author: "user" | "agent"
	content: string
	timestamp: Date
	components?: any[]
	attachments?: UserAttachment[]
}

export interface ChatServiceConfig {
	projectId: string
	conversationId?: string
}

export interface SendMessageHandlers {
	onChunk: (chunk: AppChunk) => void
	onError: (error: Error) => void
	onComplete: () => void
	onConversationCreated?: (event: StreamConversationCreated) => void
}

const nowSeconds = () => Date.now() / 1000

function normalizeChunk(data: AppChunk | Record<string, unknown>): AppChunk {
	const base = data as Partial<AppChunk>
	const finish = typeof base.finish === "boolean" ? base.finish : false
	const timestamp = typeof base.timestamp === "number" ? base.timestamp : nowSeconds()
	return {
		...(data as Record<string, unknown>),
		finish,
		timestamp,
	} as AppChunk
}

export class ChatService {
	private config: ChatServiceConfig
	private abortController: AbortController | null = null

	constructor(config: ChatServiceConfig) {
		this.config = config
	}

	/**
	 * 更新对话ID
	 */
	setConversationId(conversationId: string) {
		this.config.conversationId = conversationId
	}

	/**
	 * 获取当前对话ID
	 */
	getConversationId(): string | undefined {
		return this.config.conversationId
	}

	/**
	 * 发送消息并返回流式响应
	 */
	async sendMessage(
		message: string,
		attachments: UserAttachment[] | undefined,
		handlers: SendMessageHandlers
	): Promise<void> {
		try {
			if (this.abortController) {
				this.abortController.abort()
				this.abortController = null
			}
			const controller = new AbortController()
			this.abortController = controller

			const endpoint = `${apiPrefix}/projects/${this.config.projectId}/chat`
			const payload: Record<string, any> = {
				message,
				conversation_id: this.config.conversationId,
			}
			if (attachments && attachments.length > 0) {
				payload.attachments = attachments
			}

			let completed = false
			const finalize = () => {
				if (!completed) {
					completed = true
					handlers.onComplete()
					if (this.abortController === controller) {
						this.abortController = null
					}
				}
			}

			sseStreamRequest<StreamMessage>(endpoint, payload, {
				onMessage: (data: StreamMessage) => {
					if (isChunkMessage(data)) {
						handlers.onChunk(normalizeChunk(data))
						return
					}

					if (data.type === "conversation_created") {
						handlers.onConversationCreated?.(data)
						return
					}

					if (data.type === "error") {
						handlers.onChunk(
							normalizeChunk({
								type: "error",
								message: (data as { message?: string; error?: string }).message,
								error: (data as { error?: string }).error,
								finish: true,
								timestamp: nowSeconds(),
							})
						)
						return
					}

					if (data.type === "end") {
						finalize()
					}
				},
				onClose: finalize,
				onError: (error) => {
					if (this.abortController === controller) {
						this.abortController = null
					}
					handlers.onError(error)
					finalize()
				},
			}, controller.signal)
		} catch (error) {
			this.abortController = null
			if (error instanceof Error) {
				handlers.onError(error)
			} else {
				handlers.onError(new Error("未知错误"))
			}
		}
	}

	/**
	 * 取消当前请求
	 */
	cancelRequest(): void {
		if (this.abortController) {
			this.abortController.abort()
			this.abortController = null
		}
	}

	/**
	 * 检查API健康状态
	 */
	async checkHealth(): Promise<boolean> {
		try {
			const response = await apiClient.get(`${apiPrefix}/health`)
			return response.status === 200
		} catch {
			return false
		}
	}

	/**
	 * 清空对话记录
	 */
	async clearConversation(conversationId?: string): Promise<boolean> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${this.config.projectId}/chat/clear`,
				{
					conversation_id:
						conversationId || this.config.conversationId,
				}
			)
			return response.status === 200
		} catch {
			return false
		}
	}
}

/**
 * 创建默认的聊天服务实例
 */
export function createChatService(projectId: string): ChatService {
	console.log(`createChatService: Instantiating for projectId: ${projectId}`);

	return new ChatService({
		apiClient,
		projectId,
	})
}
