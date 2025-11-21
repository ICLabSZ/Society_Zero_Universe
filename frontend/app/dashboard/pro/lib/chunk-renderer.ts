/**
 * Chunk 渲染辅助函数，负责把后端 Chunk 转换为前端组件和消息模型。
 * @format
 */

import type { RenderableComponent } from "@/app/dashboard/pro/components/core/component-registry"
import type { ChatMessage, TokenUsageData } from "@/app/dashboard/pro/lib/chat-service"
import type {
	AppChunk,
	ToolChunk,
	TurnRecord,
	TurnStatus,
	UserAttachment,
} from "./chunk-types"

export const INTERRUPTED_MESSAGE = "用户已中断生成"
export const NETWORK_UNSTABLE_MESSAGE = "网络不稳定，请重试"

const nowSeconds = () => Date.now() / 1000

const toDate = (value?: number) => {
	const seconds = typeof value === "number" ? value : nowSeconds()
	return new Date(seconds * 1000)
}

const isNonEmptyString = (value: unknown): value is string =>
	typeof value === "string" && value.length > 0

const mergeTextComponent = (
	components: RenderableComponent[],
	content: string
) => {
	if (!content) return
	const last = components[components.length - 1]
	if (last && last.type === "Text" && isNonEmptyString(last.props?.content)) {
		const previous = last.props.content as string
		const merged = `${previous}${content}`
		components[components.length - 1] = {
			...last,
			props: {
				...last.props,
				content: merged,
			},
		}
		return
	}

	components.push({
		type: "Text",
		props: { content },
	})
}

const isTokenUsageData = (payload: unknown): payload is TokenUsageData => {
	if (!payload || typeof payload !== "object") {
		return false
	}
	const requiredKeys: Array<keyof TokenUsageData> = [
		"turn_llm_prompt_tokens",
		"turn_llm_completion_tokens",
		"turn_llm_total_tokens",
		"turn_llm_calls",
	]
	return requiredKeys.every((key) => key in (payload as Record<string, unknown>))
}

type ToolRenderState = {
	index: number
	props: Record<string, any>
}

const normalizeUserAttachments = (payload: unknown): UserAttachment[] => {
	if (!Array.isArray(payload)) {
		return []
	}
	return payload
		.map((item) => {
			if (!item || typeof item !== "object") {
				return null
			}
			const raw = item as Record<string, any>
			const type = typeof raw.type === "string" ? raw.type : ""
			if (type === "file") {
				const path = typeof raw.path === "string" ? raw.path : ""
				const filename =
					typeof raw.filename === "string"
						? raw.filename
						: typeof raw.stored_name === "string"
						? raw.stored_name
						: path.split("/").pop() ?? ""
				if (!path || !filename) {
					return null
				}
				const sizeValue = raw.size
				const size = typeof sizeValue === "number" ? sizeValue : undefined
				const md5 = typeof raw.md5 === "string" ? raw.md5 : undefined
				const uploadedAt =
					typeof raw.uploaded_at === "string" ? raw.uploaded_at : undefined
				return {
					type: "file" as const,
					filename,
					path,
					original_name:
						typeof raw.original_name === "string" ? raw.original_name : undefined,
					size,
					md5,
					uploaded_at: uploadedAt,
				}
			}
			if (type === "quote") {
				const path = typeof raw.path === "string" ? raw.path : ""
				if (!path) {
					return null
				}
				const label =
					typeof raw.label === "string"
						? raw.label
						: path.split("/").pop() ?? path
				return {
					type: "quote" as const,
					label,
					path,
				}
			}
			return null
		})
		.filter((item): item is UserAttachment => item !== null)
}

export class AssistantComponentBuilder {
	private components: RenderableComponent[] = []
	private requestState = new Map<string, ToolRenderState>()
	private activeKeys: string[] = []
	private activeKeySet = new Set<string>()
	private autoId = 0
	private turnStatus: TurnStatus = "in_progress"
	private hasStreamingContent = false // 跟踪是否正在接收流式内容

	appendMany(chunks: AppChunk[]) {
		chunks.forEach((chunk) => this.append(chunk))
	}

	append(chunk: AppChunk) {
		switch (chunk.type) {
			case "text": {
				if (isNonEmptyString(chunk.content)) {
					// 不要在文本内容到达时完成streaming actions
					// 让action自己根据finish标志或其他条件来完成
					mergeTextComponent(this.components, chunk.content)
				}
				break
			}
			case "tool": {
				const toolChunk = chunk

				// 特殊处理：检测 display_long_content 工具
				// 支持流式渲染，但不显示 Action 组件
				if (toolChunk.tool === "display_long_content") {
					const key = this.resolveKey(toolChunk)
					const existing = this.requestState.get(key)
					const prevState = existing?.props || {}

					// 构建流式内容
					let title = prevState._title || ""
					let content = prevState._content || ""

					// 处理不同阶段
					if (toolChunk.stage === "stream") {
						// 流式阶段：优先使用 stream_delta 累积
						if (toolChunk.is_stream_argument && toolChunk.stream_key === "content") {
							// ✅ 只从 delta 累积 content
							const delta = toolChunk.stream_delta || ""
							content = content + delta
						} else if (toolChunk.stream_key === "content") {
							// 兼容：如果没有 is_stream_argument 标记，但有 stream_delta
							const delta = toolChunk.stream_delta || ""
							if (delta) {
								content = content + delta
							}
						}

						// title 不是流式字段，从 arguments 获取
						if (toolChunk.arguments && toolChunk.arguments.title) {
							title = toolChunk.arguments.title
						}
					} else if (toolChunk.stage === "request") {
						// request 阶段：使用完整的 arguments 作为最终确认
						if (toolChunk.arguments) {
							title = toolChunk.arguments.title || title
							content = toolChunk.arguments.content || content
						}
					} else if (toolChunk.stage === "result") {
						// result 阶段：工具返回字符串，从 arguments 获取最终值
						if (toolChunk.arguments) {
							title = toolChunk.arguments.title || title
							content = toolChunk.arguments.content || content
						}
					}

					// 更新或创建组件
					const nextProps = {
						title: title || "长内容",
						content: content,
						_title: title,  // 保存状态供下次使用
						_content: content,
						isStreaming: toolChunk.stage === "stream" && !toolChunk.finish, // 只有在流式且未完成时才显示状态
					}

					if (existing) {
						this.components[existing.index] = {
							type: "LongContent",
							props: nextProps,
						}
						this.requestState.set(key, {
							index: existing.index,
							props: nextProps,
						})
					} else {
						const index = this.components.length
						this.components.push({
							type: "LongContent",
							props: nextProps,
						})
						this.requestState.set(key, {
							index,
							props: nextProps,
						})
					}

					return
				}

				const key = this.resolveKey(toolChunk)
				const existing = this.requestState.get(key)
				const prev = existing?.props || {}
				let input: Record<string, unknown> = {
					...(prev.input ?? {}),
				}
				let streamFields: Record<string, string> = {
					...(prev.stream_fields ?? {}),
				}
				let status: "pending" | "running" | "streaming" | "completed" | "success" | "error" =
					(prev.status as typeof status) ?? "running"
				let result: unknown = prev.result
				let error: { message: string; type?: string } | undefined = prev.error
				let streamParam: string | undefined = prev.stream_param
				let streamContent: string | undefined = prev.stream_content
				const isStreamArgument = Boolean(toolChunk.is_stream_argument)
				let hint: string | undefined =
					toolChunk.hint != null ? String(toolChunk.hint) : prev.hint

				const processError = (e: any) => {
					if (!e) return undefined
					if (typeof e === "object" && e !== null && "message" in e) {
						return { message: String(e.message), type: e.type ? String(e.type) : undefined }
					}
					return { message: String(e) }
				}

				switch (toolChunk.stage) {
					case "request": {
						this.ensureActive(key)
						input = { ...toolChunk.arguments }
						streamFields = {}
						streamParam = undefined
						streamContent = undefined
						result = undefined
						error = processError(toolChunk.error)
						// 不要在request阶段立即完成action，保持running状态直到整个消息完成
						// 只有错误情况才立即设置
						if (toolChunk.error) {
							status = "error"
						} else {
							status = "running"
						}
						break
					}
					case "stream": {
						if (Object.keys(toolChunk.arguments || {}).length > 0) {
							input = {
								...input,
								...toolChunk.arguments,
							}
						}
						streamParam = undefined
						streamContent = undefined
						if (toolChunk.result !== undefined) {
							result = toolChunk.result
						}
						if (toolChunk.error) {
							error = processError(toolChunk.error)
						}
						if (isStreamArgument) {
							const fieldKey = toolChunk.stream_key ?? "output"
							const delta =
								toolChunk.stream_delta ?? toolChunk.content ?? ""
							if (delta) {
								streamFields[fieldKey] = `${streamFields[fieldKey] ?? ""}${delta}`
							} else if (
								toolChunk.content &&
								!streamFields[fieldKey]
							) {
								streamFields[fieldKey] = toolChunk.content
							}
							// 不要在stream阶段立即完成action，保持streaming状态直到整个消息完成
							status = toolChunk.error
								? "error"
								: "streaming"
							streamParam = fieldKey
							streamContent = streamFields[fieldKey]
						} else {
							// 不要在stream阶段立即完成action，保持streaming状态直到整个消息完成
							status = toolChunk.error
								? "error"
								: prev.status === "streaming"
								? "streaming"
								: "running"
						}
						break
					}
					case "result": {
						if (Object.keys(toolChunk.arguments || {}).length > 0) {
							input = { ...toolChunk.arguments }
						}
						if (toolChunk.result !== undefined) {
							result = toolChunk.result
						}
						if (toolChunk.content) {
							const fieldKey = toolChunk.stream_key ?? "output"
							streamFields[fieldKey] = `${streamFields[fieldKey] ?? ""}${toolChunk.content}`
							streamParam = fieldKey
							streamContent = streamFields[fieldKey]
						}
						error = processError(toolChunk.error)
						// 不要在result阶段立即完成action，让整个消息的finish标志来决定
						status = toolChunk.error ? "error" : "running"
						break
					}
				}

				if (toolChunk.finish) {
					status = toolChunk.error ? "error" : "completed"
				} else if (toolChunk.stage === "result" && !toolChunk.error) {
					status = "completed"
				}

				const nextProps = {
					action_id: key,
					tool: toolChunk.tool,
					input,
					tool_params: input,
					status,
					result,
					error,
					stream_fields: Object.keys(streamFields).length
						? streamFields
						: undefined,
					stream_param: streamParam,
					stream_content: streamContent,
					request_id: toolChunk.request_id ?? key,
					is_stream_argument: isStreamArgument,
					hint,
				}

				if (existing) {
					this.components[existing.index] = {
						type: "Action",
						props: nextProps,
					}
					this.requestState.set(key, { index: existing.index, props: nextProps })
				} else {
					const index = this.components.length
					this.components.push({ type: "Action", props: nextProps })
					this.requestState.set(key, { index, props: nextProps })
				}

				if (
					toolChunk.stage === "result" ||
					(toolChunk.stage === "stream" && toolChunk.finish) ||
					(toolChunk.stage === "request" && toolChunk.finish)
				) {
					this.releaseActive(key)
				}
				break
			}
			case "payload": {
				if (chunk.name === "token_usage") {
					if (isTokenUsageData(chunk.payload)) {
						this.components.push({
							type: "TokenUsage",
							props: {
								data: chunk.payload,
							},
						})
					} else {
						this.components.push({
							type: "StructuredData",
							props: {
								data: chunk.payload,
								format: "json",
							},
						})
					}
					break
				}

	if (
					chunk.name === "turn_snapshot" ||
					chunk.name === "agent_state"
				) {
					break
				}

				this.components.push({
					type: "StructuredData",
					props: {
						data: chunk.payload,
						format: "json",
					},
				})
				break
			}
		case "plugin": {
			const channel = chunk.channel.toLowerCase()
			if (channel === "resource" || channel === "workflow" || channel === "ui_event") {
				break
			}
			this.components.push({
				type: "StructuredData",
				props: {
					data: {
						channel: chunk.channel,
						content: chunk.content,
						metadata: chunk.metadata,
					},
					format: "json",
				},
			})
			break
		}
			case "ui_event": {
				// UI 事件通过全局事件总线处理，此处无需渲染。
				break
			}
			case "system": {
				if (isNonEmptyString(chunk.content)) {
					this.components.push({
						type: "Text",
						props: {
							content: chunk.content,
							className: "text-gray-500 italic",
						},
					})
				}
				break
			}
			case "error": {
				const message = chunk.message || chunk.error || "未知错误"

				// 检测特定的网络错误并使用用户友好的提示
				if (message.includes("LLM stream terminated unexpectedly")) {
					this.components.push({
						type: "SystemMessage",  // 使用 SystemMessage 保持样式一致
						props: {
							content: NETWORK_UNSTABLE_MESSAGE,
						},
					})
				} else {
					// 其他错误保持原有显示方式
					this.components.push({
						type: "Text",
						props: {
							content: `❌ ${message}`,
							className: "text-red-600",
						},
					})
				}
				break
			}
		}
	}

	setTurnStatus(status: TurnStatus) {
		this.turnStatus = status
		if (status === "completed") {
			this.completeStreamingActions("completed")
		} else if (status === "error") {
			this.completeStreamingActions("error")
		} else if (status === "interrupted_by_user") {
			this.completeStreamingActions("completed")
		}
	}

	completeStreamingActions(
		fallbackStatus: "completed" | "error" = "completed"
	) {
		// 将所有streaming/running状态的action标记为最终状态
		this.requestState.forEach((state, key) => {
			if (
				state.props.status === "streaming" ||
				state.props.status === "running"
			) {
				const updatedStatus = state.props.error
					? "error"
					: fallbackStatus
				const updatedProps = {
					...state.props,
					status: updatedStatus,
				}
				this.components[state.index] = {
					type: "Action",
					props: updatedProps,
				}
				this.requestState.set(key, {
					index: state.index,
					props: updatedProps,
				})
			}
		})
	}

	getComponents(): RenderableComponent[] {
		const isStreaming = this.turnStatus !== "completed" && this.turnStatus !== "interrupted"
		const isThinking = this.components.some(c =>
			c.type === "Text" && c.props?.className?.includes("text-gray-500 italic")
		)

		const baseComponents = this.components.map((component) => ({
			...component,
			props: component.props
				? {
						...component.props,
						isStreaming:
							"isStreaming" in component.props
								? component.props.isStreaming
								: isStreaming,
						isThought:
							component.props?.className?.includes("text-gray-500 italic") ||
							isThinking,
				  }
				: { isStreaming, isThought: isThinking },
		}))

		if (baseComponents.length === 0 && isStreaming) {
			return [
				{
					type: "StreamingPlaceholder",
					props: { isStreaming: true },
				},
			]
		}

		return baseComponents
	}

	private createFallbackKey = (tool: string) => `tool-${tool}-${this.autoId++}`

	private isToolRequiringApproval(tool: string, toolArgs?: Record<string, unknown>): boolean {
		// 定义需要用户批准的工具
		const approvalRequiredTools = [
			"create_file",
			"write_file",
			"execute_code",
			"modify_file",
			"delete_file",
			"create_directory",
			"install_package",
			"run_command",
			// 可以根据需要添加更多工具
		]

		return approvalRequiredTools.includes(tool)
	}

	private ensureActive(key: string) {
		if (this.activeKeySet.has(key)) {
			return
		}
		this.activeKeySet.add(key)
		this.activeKeys.push(key)
	}

	private releaseActive(key: string) {
		if (!this.activeKeySet.has(key)) {
			return
		}
		this.activeKeySet.delete(key)
		const idx = this.activeKeys.lastIndexOf(key)
		if (idx >= 0) {
			this.activeKeys.splice(idx, 1)
		}
	}

	private resolveKey(chunk: ToolChunk): string {
		if (chunk.request_id && chunk.request_id.length > 0) {
			return chunk.request_id
		}
		if (chunk.stage === "request") {
			return this.createFallbackKey(chunk.tool)
		}
		const fallback = this.activeKeys[this.activeKeys.length - 1]
		return fallback ?? this.createFallbackKey(chunk.tool)
	}
}

export const buildAssistantComponents = (
	chunks: AppChunk[],
	turnStatus?: TurnStatus
): RenderableComponent[] => {
	const builder = new AssistantComponentBuilder()
	builder.appendMany(chunks)
	if (turnStatus) {
		builder.setTurnStatus(turnStatus)
	}
	return builder.getComponents()
}
export const componentsToText = (components: RenderableComponent[]) => {
	// 过滤并清理文本内容
	const textParts = components
		.filter((component) => {
			if (component.type !== "Text" && component.type !== "SystemMessage") {
				return false
			}
			const content = component.props?.content
			if (!isNonEmptyString(content)) {
				return false
			}
			// 过滤掉只包含空白字符的文本
			const trimmedContent = (content as string).trim()
			return trimmedContent.length > 0
		})
		.map((component) => {
			// 清理文本：去除前后多余空白，但保留段落结构
			const content = component.props.content as string
			return content.trim()
		})

	return textParts.join("\n\n") // 使用双换行保持段落结构
}

export const turnsToMessages = (turns: TurnRecord[]): ChatMessage[] => {
	const messages: ChatMessage[] = []

	turns.forEach((turn) => {
		const userContent = turn.user_input?.content ?? ""
		const userOriginalContent = turn.user_input?.original_content ?? undefined
		const attachments = normalizeUserAttachments(
			turn.user_input?.attachments
		)
		const displayContent = isNonEmptyString(userOriginalContent)
			? userOriginalContent
			: userContent
		const userTimestamp =
			turn.user_input?.timestamp ?? turn.timestamp ?? nowSeconds()

		const hasText = isNonEmptyString(displayContent)
		if (hasText || attachments.length > 0) {
			const textComponents: RenderableComponent[] = []
			if (hasText) {
				textComponents.push({
					type: "Text",
					props: { content: displayContent },
				})
			}
			messages.push({
				id: `user-${turn.turn_id}`,
				author: "user",
				content: displayContent,
				timestamp: toDate(userTimestamp),
				components: textComponents,
				attachments: attachments.length > 0 ? attachments : undefined,
			})
		}

		const turnStatus = (turn.status ??
			turn.turn?.status) as TurnStatus | undefined

		const assistantComponents = buildAssistantComponents(turn.chunks || [], turnStatus)

		if (turnStatus === "interrupted_by_user") {
			assistantComponents.push({
				type: "SystemMessage",
				props: { content: INTERRUPTED_MESSAGE },
			})
		}

		if (assistantComponents.length === 0) {
			return
		}

		const firstChunkTs = turn.chunks?.find((chk) =>
			typeof chk.timestamp === "number"
		)?.timestamp
		const assistantTimestamp = firstChunkTs ?? turn.timestamp ?? nowSeconds()
		const summary = componentsToText(assistantComponents)
		const fallbackContent =
			summary || assistantComponents.map((c) => `[${c.type}]`).join(" ")

		messages.push({
			id: `agent-${turn.turn_id}`,
			author: "agent",
			content: fallbackContent,
			timestamp: toDate(assistantTimestamp),
			components: assistantComponents,
		})
	})

	return messages
}

export type { RenderableComponent }
