/**
 * 聊天状态管理Hook
 *
 * @format
 */

import { useState, useCallback, useRef, useEffect } from "react"
import {
	ChatService,
	ChatMessage,
	createChatService,
	type SendMessageHandlers,
} from "@/app/dashboard/pro/lib/chat-service"
import {
	AssistantComponentBuilder,
	componentsToText,
	INTERRUPTED_MESSAGE,
	turnsToMessages,
} from "@/app/dashboard/pro/lib/chunk-renderer"
import type { AppChunk, ToolChunk, UserAttachment } from "@/app/dashboard/pro/lib/chunk-types"
import { useEventBus } from "@/app/dashboard/pro/components/core/event-bus"
import { createProjectService } from "@/app/dashboard/pro/lib/project-service"
import {
	useResourceProcessActions,
	type ResourceProcessPayload,
} from "@/app/dashboard/pro/components/contexts/resource-process-context"
import { getResourceTargetConfig, ResourceProcessTarget } from "@/app/dashboard/pro/lib/resource-target-registry"
import { useAppStateContext } from "@/app/dashboard/pro/components/contexts/app-state-context"

export interface UseChatOptions {
	projectId?: string
	conversationId?: string | null
	onError?: (error: Error) => void
	onProjectChange?: (projectId: string) => void
	onConversationChange?: (conversationId: string | null) => void
	onConversationCreated?: (conversationId: string) => void
}

export interface UseChatReturn {
	messages: ChatMessage[]
	isLoading: boolean
	error: string | null
	isAutoNaming: boolean // 自动命名状态
	sendMessage: (content: string, attachments?: UserAttachment[]) => Promise<void>
	clearMessages: () => void
	cancelRequest: () => void
	loadConversationHistory: (conversationId: string) => Promise<void>
}

interface AssistantStreamState {
	messageId: string
	chunks: AppChunk[]
	builder: AssistantComponentBuilder
}

type TrackedToolOperation = {
	requestId: string
	operation: string
	operationKey: string
	target?: ResourceProcessTarget
	resourceId?: string
	started: boolean
	lastUpdated: number
}

const FRONTEND_INFERENCE_SOURCE = "frontend_tool_inference"

const IMMEDIATE_TOOL_TARGETS: Record<string, ResourceProcessTarget> = {
	create_agent_set: "agent_sets",
	create_logic_module: "logics",
	create_environment: "environments",
	create_schedule: "schedules",
}

const DIRECT_TOOL_TARGETS: Record<string, ResourceProcessTarget> = {
	diff_asset: "logics",
}

const KIND_BASED_TARGETS = new Set<ResourceProcessTarget>([
	"agent_sets",
	"logics",
	"environments",
	"schedules",
])

const TOOL_OPERATION_TIMEOUT = 60_000
const TOOL_OPERATION_SWEEP_INTERVAL = 30_000

function isTargetTool(toolName: string): boolean {
	return (
		toolName in IMMEDIATE_TOOL_TARGETS ||
		toolName in DIRECT_TOOL_TARGETS ||
		toolName === "patch_asset"
	)
}

function inferResourceTarget(
	toolName: string,
	args: Record<string, unknown> | undefined | null
): ResourceProcessTarget | null {
	if (toolName in IMMEDIATE_TOOL_TARGETS) {
		return IMMEDIATE_TOOL_TARGETS[toolName]
	}
	if (toolName in DIRECT_TOOL_TARGETS) {
		return DIRECT_TOOL_TARGETS[toolName]
	}
	if (toolName === "patch_asset" && args) {
		const kind = typeof args.kind === "string" ? args.kind : ""
		if (KIND_BASED_TARGETS.has(kind as ResourceProcessTarget)) {
			return kind as ResourceProcessTarget
		}
	}
	return null
}

function extractResourceId(
	toolName: string,
	args: Record<string, unknown> | undefined | null
): string | undefined {
	if (!args) {
		return undefined
	}

	switch (toolName) {
		case "create_agent_set":
		case "create_environment":
		case "create_schedule":
			return typeof args.name === "string" ? args.name : undefined
		case "create_logic_module":
			return typeof args.module_name === "string" ? args.module_name : undefined
		case "patch_asset":
			if (typeof args.asset_id === "string") {
				return args.asset_id
			}
			if (typeof args.name === "string") {
				return args.name
			}
			return undefined
		case "diff_asset":
			return typeof args.module_name === "string" ? args.module_name : undefined
		default:
			return undefined
	}
}

export function useChat(options: UseChatOptions = {}): UseChatReturn {
	console.log("useChat: Initializing with options:", options);
	const {
		projectId = "default",
		conversationId = null,
		onError,
		onProjectChange,
		onConversationChange,
		onConversationCreated,
	} = options
	const eventBus = useEventBus()
	const { update: updateResourceProcess, getSnapshot } = useResourceProcessActions()
	const { state: appState } = useAppStateContext()

	const [messages, setMessages] = useState<ChatMessage[]>([])
	const [isLoading, setIsLoading] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [isAutoNaming, setIsAutoNaming] = useState(false) // 自动命名状态
	const [isLoadingHistory, setIsLoadingHistory] = useState(false) // 是否正在加载历史消息

	// 增强的流式会话状态管理
	const [streamSessionState, setStreamSessionState] = useState({
		isActive: false,      // 是否在流式会话中
		lastActivityTime: 0,  // 最后活动时间
		hasActiveActions: false, // 有活跃的action
	})

	const chatServiceRef = useRef<ChatService | null>(null)
	const assistantStreamRef = useRef<AssistantStreamState | null>(null)
	const previousProjectIdRef = useRef<string>(projectId)
	// 初始化为 null，确保首屏已有对话 ID 时也能触发历史加载
	const previousConversationIdRef = useRef<string | null>(null)
	const turnCountRef = useRef<number>(0) // 对话轮次计数
	const loadingTimeoutRef = useRef<NodeJS.Timeout | null>(null)
	const streamCooldownRef = useRef<NodeJS.Timeout | null>(null)
	// 移除项目轮次计数功能
	const projectServiceRef = useRef(createProjectService())
	const toolOperationsRef = useRef<Map<string, TrackedToolOperation>>(new Map())

	useEffect(() => {
		const unsubscribe = eventBus.on('chat:history-loaded', (data: any) => {
			if (data && data.messages) {
				setMessages(data.messages);
			}
		});
		return unsubscribe;
	}, [eventBus]);

	// 提取资产名称的辅助函数
	const extractAssetName = useCallback((payload: ResourceProcessPayload): string => {
		// 优先使用 details 中的名称
		if (payload.details?.name) {
			return payload.details.name
		}

		// 根据不同的操作类型提取名称
		if (payload.details?.displayName) {
			return payload.details.displayName
		}

		// 使用操作名称作为后备
		if (payload.operation) {
			return payload.operation
		}

		// 最后使用资源ID
		return payload.resource_id || "未知资产"
	}, [])

	const emitResourceProcessUI = useCallback(
		(payload: ResourceProcessPayload) => {
			console.log("useChat: emitResourceProcessUI called with payload:", payload)
			const config = getResourceTargetConfig(payload.target)
			if (!config) {
				console.log("useChat: emitResourceProcessUI - No config found for target:", payload.target)
				return
			}

			const cockpitState = appState?.cockpitProjectState?.[projectId]
			const hasExistingCockpitContent = cockpitState?.hasContent === true
			const wasPreviouslyVisible = cockpitState?.lastVisible === true

			if (payload.status === "started") {
				const operationName =
					typeof payload.operation === "string"
						? payload.operation.toLowerCase()
						: ""
				// 读取型操作（如加载/查询）不自动唤起驾驶舱，避免新项目初始化时误打开
				const isPassiveOperation =
					operationName === "" ||
					operationName.startsWith("load") ||
					operationName.startsWith("list") ||
					operationName.startsWith("get")

				const hasTurn = typeof payload.turn === "number"

				// 仅在 chat 流触发（存在 turn）且为写入型操作时自动打开；
				// 若项目曾手动打开过驾驶舱或已经有内容，也允许重开
				const shouldAutoOpen =
					(hasTurn && !isPassiveOperation) ||
					hasExistingCockpitContent ||
					wasPreviouslyVisible

				console.log("COCKPIT_TRACE:emitResourceProcessUI:started", {
					projectId,
					target: payload.target,
					operation: payload.operation,
					turn: payload.turn,
					isPassiveOperation,
					hasExistingCockpitContent,
					wasPreviouslyVisible,
					shouldAutoOpen,
				})

				if (shouldAutoOpen) {
					eventBus.emit("ui:ensure-cockpit-open")

					// 直接跳转到对应的资产页面
					console.log(
						`useChat: emitResourceProcessUI - Activating ${config.tabId} tab for ${payload.target} asset creation`
					)

					// 如果是项目资产标签，还需要指定具体要显示的子标签
					let props: Record<string, unknown> = {}

					// 如果是项目资产标签，还需要指定具体要显示的子标签
					if (config.tabId === "project-assets" && config.viewType === "ProjectAssets") {
						const assetTypeMap: Record<string, "agents" | "environments" | "logics" | "schedules"> = {
							agent_sets: "agents",
							environments: "environments",
							logics: "logics",
							schedules: "schedules",
						}
						const specificAssetType = assetTypeMap[payload.target]
						if (specificAssetType) {
							// 直接通过 props 传递 assetType，避免事件竞争
							props = { assetType: specificAssetType }
						}
					}

					eventBus.emit("canvas:activate-tab", {
						tabId: config.tabId,
						viewType: config.viewType,
						props,
					})
				}
			}

			// 发送聚焦事件到具体资产
			if (config.focusEvent && payload.resource_id) {
				eventBus.emit(config.focusEvent, {
					resourceId: payload.resource_id,
					target: payload.target,
					operation: payload.operation,
					details: payload.details ?? {},
				})
			}

			// 发送高亮事件（如果有路径变更）
			const changedPaths = payload.details?.changed_paths
			if (
				config.highlightEvent &&
				Array.isArray(changedPaths) &&
				changedPaths.length > 0
			) {
				eventBus.emit(config.highlightEvent, {
					resourceId: payload.resource_id,
					target: payload.target,
					operation: payload.operation,
					changedPaths,
				})
			}
		},
		[appState, projectId, eventBus]
	)

	const handleResourceProcessPayload = useCallback(
		(payload: ResourceProcessPayload) => {
			console.log("useChat: handleResourceProcessPayload called with payload:", payload)
			if (
				payload.status !== "started" &&
				payload.status !== "finished" &&
				payload.status !== "failed"
			) {
				return
			}
			updateResourceProcess(payload)
			emitResourceProcessUI(payload)
		},
		[emitResourceProcessUI, updateResourceProcess]
	)

	const flushActiveToolOperations = useCallback(
		(reason: string) => {
			const operations = Array.from(toolOperationsRef.current.values())
			if (operations.length === 0) {
				return
			}
			operations.forEach((operation) => {
				if (!operation.started || !operation.target) {
					return
				}
				const payload: ResourceProcessPayload = {
					kind: "resource_process_status",
					target: operation.target,
					operation: operation.operation,
					status: "failed",
					resource_id: operation.resourceId,
					error: reason,
					operation_key: operation.operationKey,
					metadata: {
						source: FRONTEND_INFERENCE_SOURCE,
						request_id: operation.requestId,
						reason,
					},
				}
				handleResourceProcessPayload(payload)
			})
			toolOperationsRef.current.clear()
		},
		[handleResourceProcessPayload]
	)

	const processToolChunk = useCallback(
		(chunk: ToolChunk) => {
			if (typeof chunk.request_id !== "string" || chunk.request_id.length === 0) {
				return
			}
			if (!isTargetTool(chunk.tool)) {
				return
			}

			const now = Date.now()
			const tracked =
				toolOperationsRef.current.get(chunk.request_id) ??
				{
					requestId: chunk.request_id,
					operation: chunk.tool,
					operationKey: chunk.request_id,
					started: false,
					lastUpdated: now,
				}

			const inferredTarget = inferResourceTarget(chunk.tool, chunk.arguments)
			if (inferredTarget) {
				tracked.target = inferredTarget
			}

			const inferredResourceId = extractResourceId(chunk.tool, chunk.arguments)
			if (inferredResourceId) {
				tracked.resourceId = inferredResourceId
			}

			tracked.lastUpdated = now
			toolOperationsRef.current.set(chunk.request_id, tracked)

			if (!tracked.started && tracked.target) {
				const snapshot = getSnapshot(tracked.target)
				const duplicated = snapshot.activeOperations.some(
					(operation) => operation.operationKey === tracked.operationKey
				)
				if (!duplicated) {
					tracked.started = true
					const startedPayload: ResourceProcessPayload = {
						kind: "resource_process_status",
						target: tracked.target,
						operation: tracked.operation,
						status: "started",
						turn: turnCountRef.current,
						resource_id: tracked.resourceId,
						operation_key: tracked.operationKey,
						metadata: {
							source: FRONTEND_INFERENCE_SOURCE,
							request_id: tracked.requestId,
							stage: chunk.stage,
						},
					}
					handleResourceProcessPayload(startedPayload)
				}
			}

			if (chunk.stage === "result") {
				if (tracked.target) {
					const resultPayload: ResourceProcessPayload = {
						kind: "resource_process_status",
						target: tracked.target,
						operation: tracked.operation,
						status: chunk.error ? "failed" : "finished",
						turn: turnCountRef.current,
						resource_id: tracked.resourceId,
						error: chunk.error ?? undefined,
						operation_key: tracked.operationKey,
						metadata: {
							source: FRONTEND_INFERENCE_SOURCE,
							request_id: tracked.requestId,
							stage: "result",
						},
					}
					handleResourceProcessPayload(resultPayload)
				}
				toolOperationsRef.current.delete(chunk.request_id)
			}
		},
		[getSnapshot, handleResourceProcessPayload]
	)

	useEffect(() => {
		const unsubscribe = eventBus.on("chat:stop-generation", () => {
			flushActiveToolOperations("用户已中断生成")
		})
		return unsubscribe
	}, [eventBus, flushActiveToolOperations])

	const isResourceProcessPayload = useCallback((value: unknown): value is ResourceProcessPayload => {
		if (!value || typeof value !== "object") {
			return false
		}
		const data = value as Partial<ResourceProcessPayload>
		return (
			data.kind === "resource_process_status" &&
			typeof data.target === "string" &&
			typeof data.operation === "string" &&
			typeof data.status === "string"
		)
	}, [])

	// 初始化聊天服务 - 只在projectId变化时重新创建
	useEffect(() => {
		console.log(`useChat useEffect: Creating chatService with projectId=${projectId}, conversationId=${conversationId}`);
		chatServiceRef.current = createChatService(projectId)
		if (conversationId) {
			chatServiceRef.current.setConversationId(conversationId)
		}
	}, [projectId]) // 移除conversationId依赖，避免重复创建

	// 单独处理conversationId变化，避免重新创建ChatService
	useEffect(() => {
		if (chatServiceRef.current && conversationId) {
			console.log(`useChat: Setting conversationId to ${conversationId}`);
			chatServiceRef.current.setConversationId(conversationId)
		}
	}, [conversationId])

	// 监听项目切换
	useEffect(() => {
		if (previousProjectIdRef.current !== projectId) {
			console.log(
				`useChat: Project changed from ${previousProjectIdRef.current} to ${projectId}`
			)

			// 只有在不是从null切换到新项目时才清空消息
			// 这样可以避免新项目创建时清空正在发送的消息
			const isNewProjectCreated =
				previousProjectIdRef.current === null && projectId !== null
			if (!isNewProjectCreated) {
				console.log("useChat: 清空消息 - 切换到不同项目")
				setMessages([]) // 清空消息
				turnCountRef.current = 0 // 重置对话轮次计数
			} else {
				console.log("useChat: 保留消息 - 新项目创建")
			}

			setError(null)
			onProjectChange?.(projectId)
			previousProjectIdRef.current = projectId
			eventBus.emit("workflow:state-changed", null)
		}
	}, [projectId, onProjectChange, eventBus])

	// 监听对话切换
	useEffect(() => {
		if (previousConversationIdRef.current !== conversationId) {
			console.log(
				`useChat: Conversation changed from ${previousConversationIdRef.current} to ${conversationId}`
			)

			// 只有在不是从null切换到新对话时才清空消息
			// 这样可以避免新对话创建时清空正在发送的消息
			const isNewConversationCreated =
				previousConversationIdRef.current === null &&
				conversationId !== null
			if (!isNewConversationCreated) {
				setMessages([]) // 清空消息
				turnCountRef.current = 0 // 重置轮次计数
				// 注意：不重置项目轮次计数，因为切换对话不应该重置项目总轮次
			}


			setError(null)
			onConversationChange?.(conversationId)
			previousConversationIdRef.current = conversationId
			eventBus.emit("workflow:state-changed", null)
		}
	}, [conversationId, projectId, onConversationChange, eventBus, appState?.conversations, appState?.projects])

	const generateMessageId = useCallback(() => {
		// 使用更稳定的ID生成方式，避免hydration问题
		return `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
	}, [])

	// 设置loading状态并发射事件
	const setLoadingState = useCallback(
		(loading: boolean) => {
			console.log("useChat: setLoadingState called with", loading)

			// 清除之前的超时
			if (loadingTimeoutRef.current) {
				clearTimeout(loadingTimeoutRef.current)
				loadingTimeoutRef.current = null
			}

			setIsLoading(loading)
			eventBus.emit("chat:loading-changed", { isLoading: loading })

			// 同时更新流式会话状态并通知输入控制器
			if (loading) {
				setStreamSessionState(prev => {
					const newState = {
						...prev,
						isActive: true,
						lastActivityTime: Date.now()
					}
					// 通知输入控制器流式会话状态变化（延迟执行避免在渲染期间更新状态）
					queueMicrotask(() => {
						eventBus.emit("chat:stream-session-changed", newState)
					})
					return newState
				})
			}

			// 如果设置为loading状态，添加一个超时保护
			if (loading) {
				loadingTimeoutRef.current = setTimeout(() => {
					console.log("useChat: Loading timeout reached, forcing loading to false")
					setIsLoading(false)
					setStreamSessionState(prev => ({
						...prev,
						isActive: false,
						hasActiveActions: false
					}))
					eventBus.emit("chat:loading-changed", { isLoading: false })
					assistantStreamRef.current = null
				}, 30000) // 30秒超时
			}
		},
		[eventBus]
	)

	// 触发自动命名
	const triggerAutoNaming = useCallback(
		async (targetConversationId: string) => {
			try {
				setIsAutoNaming(true)
				console.log(`开始为对话 ${targetConversationId} 自动命名...`)

				const generatedTitle =
					await projectServiceRef.current.autoTitleConversation(
						projectId,
						targetConversationId
					)

				eventBus.emit("conversation:title-updated", {
					conversationId: targetConversationId,
					title: generatedTitle,
					isAutoGenerated: true,
				})
				console.log(
					`对话 ${targetConversationId} 自动命名完成: ${generatedTitle}`
				)
			} catch (error) {
				console.error("自动命名失败:", error)
				// 不显示错误给用户，因为这是后台操作
			} finally {
				setIsAutoNaming(false)
			}
		},
		[projectId, eventBus]
	)

	// 移除项目自动命名功能

	const handleChunk = useCallback(
		(chunk: AppChunk, messageId: string) => {
			// 任何非finish的chunk都表示流式会话仍在继续
			if (chunk.finish !== true) {
				setStreamSessionState(prev => {
					const newState = {
						...prev,
						isActive: true,
						lastActivityTime: Date.now()
					}
					// 通知输入控制器流式会话状态变化（延迟执行避免在渲染期间更新状态）
					queueMicrotask(() => {
						eventBus.emit("chat:stream-session-changed", newState)
					})
					return newState
				})
			}

			// 检查是否是结束标志，如果是则完成streaming actions并延迟停止loading状态
			if (chunk.finish === true) {
				console.log("useChat: Received finish chunk, completing streaming actions")

				// 在收到finish标志时，完成所有streaming状态的action
				setMessages((prev) => {
					const index = prev.findIndex((msg) => msg.id === messageId)
					if (index === -1) {
						return prev
					}
					const message = prev[index]
					const components = Array.isArray(message.components) ? message.components : []

					// 完成所有streaming状态的action
					const updatedComponents = components.map((component) => {
						if (component.type === "Action" && component.props?.status === "streaming") {
							return {
								...component,
								props: {
									...component.props,
									status: "completed" as const
								}
							}
						}
						return component
					})

					const next = [...prev]
					next[index] = {
						...message,
						components: updatedComponents,
						content: componentsToText(updatedComponents) || message.content,
					}
					return next
				})
				console.log("useChat: Received finish chunk, scheduling delayed loading state stop")

				// 清除之前的延迟定时器
				if (streamCooldownRef.current) {
					clearTimeout(streamCooldownRef.current)
				}

				// 延迟停止loading，给action渲染留出时间
				streamCooldownRef.current = setTimeout(() => {
					// 检查是否还有活跃的streaming actions
					const hasStreamingActions = messages.some(msg =>
						msg.author === "agent" &&
						msg.components?.some(comp =>
							comp.type === "Action" &&
							comp.props?.status === "streaming"
						)
					)

					if (!hasStreamingActions) {
						console.log("useChat: No streaming actions found, stopping loading state")
						setLoadingState(false)
						setStreamSessionState(prev => ({
							...prev,
							isActive: false,
							hasActiveActions: false
						}))
					} else {
						console.log("useChat: Still has streaming actions, keeping loading state")
					}
				}, 2000) // 2秒延迟，给action组件渲染留出充足时间
			}

				// 对于某些特定类型的chunk，也可能表示响应完成
				if (chunk.type === "system" || (chunk.type === "text" && chunk.metadata?.final === true)) {
					// 只有在当前有loading状态时才停止，避免重复调用
					if (isLoading) {
						console.log("useChat: Detected completion chunk, scheduling delayed loading state stop")

						// 清除之前的延迟定时器
						if (streamCooldownRef.current) {
							clearTimeout(streamCooldownRef.current)
						}

						// 延迟停止loading
						streamCooldownRef.current = setTimeout(() => {
							const hasStreamingActions = messages.some(msg =>
								msg.author === "agent" &&
								msg.components?.some(comp =>
									comp.type === "Action" &&
									comp.props?.status === "streaming"
								)
							)

						if (!hasStreamingActions) {
								setLoadingState(false)
								setStreamSessionState(prev => ({
									...prev,
									isActive: false,
									hasActiveActions: false
								}))
							}
						}, 2000)
					}
				}

			if (chunk.type === "tool") {
					processToolChunk(chunk as ToolChunk)
				}
				if (chunk.type === "ui_event") {
					const enrichedPayload = {
						...(typeof chunk.payload === "object" && chunk.payload ? chunk.payload : {}),
						timestamp: chunk.timestamp,
						finish: chunk.finish,
						metadata: chunk.metadata,
					}
					eventBus.emit(chunk.name, enrichedPayload)
					return
				} else if (chunk.type === "plugin") {
					if (chunk.channel === "resource") {
						console.log("useChat: handleChunk received plugin resource chunk", chunk)
						try {
							const raw = chunk.content
							const payload =
								typeof raw === "string" ? JSON.parse(raw) : (raw as unknown)
							if (isResourceProcessPayload(payload)) {
								handleResourceProcessPayload(payload)
							}
						} catch (error) {
							console.error("解析 resource_process_status 事件失败", error)
						}
					} else if (chunk.channel === "workflow") {
						const raw = chunk.content
						let payload: Record<string, unknown> | null = null
						if (typeof raw === "string") {
							try {
								const parsed = JSON.parse(raw)
								if (parsed && typeof parsed === "object") {
									payload = parsed as Record<string, unknown>
								}
							} catch (error) {
								console.error("解析 workflow 状态块失败", error)
							}
						} else if (raw && typeof raw === "object") {
							payload = raw as Record<string, unknown>
						}
						eventBus.emit("workflow:state-changed", payload)
					} else if (chunk.channel === "ui_event") {
						const raw = chunk.content
						let payload: Record<string, unknown> | null = null
						if (typeof raw === "string") {
							try {
								const correctedJSON = raw.replace(/'/g, '"')
								const parsed = JSON.parse(correctedJSON)
								if (parsed && typeof parsed === "object") {
									payload = parsed as Record<string, unknown>
								}
							} catch (error) {
								console.error("解析 ui_event 状态块失败", error)
							}
						} else if (raw && typeof raw === "object") {
							payload = raw as Record<string, unknown>
						}
						if (payload && typeof payload.name === "string") {
							eventBus.emit(payload.name, payload.payload)
						}
					}
					return
				}

			const current = assistantStreamRef.current
			if (!current || current.messageId !== messageId) {
				assistantStreamRef.current = {
					messageId,
					chunks: [],
					builder: new AssistantComponentBuilder(),
				}
			}
			const state = assistantStreamRef.current!
			state.chunks.push(chunk)
			state.builder.append(chunk)
			const components = state.builder.getComponents()
			const content =
				componentsToText(components) ||
				components.map((component) => `[${component.type}]`).join()
			setMessages((prev) => {
				const index = prev.findIndex((msg) => msg.id === messageId)
				if (index === -1) {
					return prev
				}
				const next = [...prev]
				next[index] = {
					...next[index],
					content,
					components,
				}
				return next
			})
		},
			[
				handleResourceProcessPayload,
				isResourceProcessPayload,
				eventBus,
				setMessages,
				setLoadingState,
				processToolChunk,
			]
	)

	// 添加清理函数
	useEffect(() => {
		return () => {
			if (streamCooldownRef.current) {
				clearTimeout(streamCooldownRef.current)
			}
		}
	}, [])

	const handleChunkRef = useRef(handleChunk);
	useEffect(() => {
		handleChunkRef.current = handleChunk;
	}, [handleChunk]);

	const sendMessage = useCallback(
		async (content: string, attachments: UserAttachment[] = []) => {
			if (!chatServiceRef.current || isLoading || isLoadingHistory) {
				return
			}
			setLoadingState(true)
			setError(null)

			const now = new Date()
			const attachmentsSnapshot = attachments.map((item) => ({ ...item }))

			const userMessage: ChatMessage = {
				id: generateMessageId(),
				author: "user",
				content,
				timestamp: now,
				components: [
					{
						type: "Text",
						props: { content },
					},
				],
				attachments:
					attachmentsSnapshot.length > 0 ? attachmentsSnapshot : undefined,
			}

			const assistantMessage: ChatMessage = {
				id: generateMessageId(),
				author: "agent",
				content: "",
				timestamp: now,
				components: [],
			}

			assistantStreamRef.current = {
				messageId: assistantMessage.id,
				chunks: [],
				builder: new AssistantComponentBuilder(),
			}

			setMessages((prev) => [...prev, userMessage, assistantMessage])

				const handlers: SendMessageHandlers = {
					onChunk: (chunk) => handleChunkRef.current(chunk, assistantMessage.id),
					onConversationCreated: (event) => {
						chatServiceRef.current?.setConversationId(event.conversation_id)
						onConversationCreated?.(event.conversation_id)
					},
					onError: (err) => {
						// 清除所有延迟定时器，确保loading状态被正确清除
						if (streamCooldownRef.current) {
							clearTimeout(streamCooldownRef.current)
							streamCooldownRef.current = null
						}
						if (loadingTimeoutRef.current) {
							clearTimeout(loadingTimeoutRef.current)
							loadingTimeoutRef.current = null
						}

						if (toolOperationsRef.current.size > 0) {
							flushActiveToolOperations("网络异常导致工具调用中断")
						}

						const isCanceled =
							typeof err === "object" &&
							err !== null &&
							// @ts-ignore axios err code
							(err as { code?: string }).code === "ERR_CANCELED"
						if (!isCanceled) {
							setError(err instanceof Error ? err.message : "发送消息失败")
							onError?.(
								err instanceof Error ? err : new Error("发送消息失败")
							)

						}
						setLoadingState(false)
						setStreamSessionState((prev) => {
							const newState = {
								...prev,
								isActive: false,
								hasActiveActions: false,
							}
							// 通知输入控制器流式会话状态变化
							queueMicrotask(() => {
								eventBus.emit("chat:stream-session-changed", newState)
							})
							return newState
						})
						assistantStreamRef.current = null
					},
					onComplete: () => {
						// 清除所有延迟定时器，确保loading状态被正确清除
						if (streamCooldownRef.current) {
							clearTimeout(streamCooldownRef.current)
							streamCooldownRef.current = null
						}
						if (loadingTimeoutRef.current) {
							clearTimeout(loadingTimeoutRef.current)
							loadingTimeoutRef.current = null
						}

						if (toolOperationsRef.current.size > 0) {
							flushActiveToolOperations("会话已结束")
						}
						setLoadingState(false)
						setStreamSessionState((prev) => {
							const newState = {
								...prev,
								isActive: false,
								hasActiveActions: false,
							}
							// 通知输入控制器流式会话状态变化
							queueMicrotask(() => {
								eventBus.emit("chat:stream-session-changed", newState)
							})
							return newState
						})

						turnCountRef.current += 1
						const activeConversationId =
							conversationId ??
							chatServiceRef.current?.getConversationId()
						if (
							turnCountRef.current === 1 &&
							typeof activeConversationId === "string"
						) {
							triggerAutoNaming(activeConversationId)
						}
					},
				}

			try {
				await chatServiceRef.current.sendMessage(
					content,
					attachmentsSnapshot,
					handlers
				)
			} catch (unknownError) {
				const err =
					unknownError instanceof Error
						? unknownError
						: new Error("发送消息失败")
				setError(err.message)
				setLoadingState(false)
				onError?.(err)
			}
		},
		[
			isLoading,
			onConversationCreated,
			onError,
				setError,
					setLoadingState,
					triggerAutoNaming,
					conversationId,
					flushActiveToolOperations,
				]
			)


	const clearMessages = useCallback(() => {
		setMessages([])
		setError(null)
		assistantStreamRef.current = null
	}, [])
	const cancelRequest = useCallback(() => {
		if (toolOperationsRef.current.size > 0) {
			flushActiveToolOperations("用户已中断生成")
		}
		// 清除所有延迟定时器，确保loading状态被正确清除
		if (streamCooldownRef.current) {
			clearTimeout(streamCooldownRef.current)
			streamCooldownRef.current = null
		}
		if (loadingTimeoutRef.current) {
			clearTimeout(loadingTimeoutRef.current)
			loadingTimeoutRef.current = null
		}

		chatServiceRef.current?.cancelRequest()
		setMessages((prev) => {
			for (let idx = prev.length - 1; idx >= 0; idx -= 1) {
				const message = prev[idx]
				if (message.author !== "agent") {
					continue
				}
				const existingComponents = Array.isArray(message.components)
					? [...message.components]
					: []
				const alreadyNotified = existingComponents.some(
					(component) =>
						component.type === "SystemMessage" &&
						component.props?.content === INTERRUPTED_MESSAGE
				)
				if (alreadyNotified) {
					return prev
				}
				const nextComponents = [
					...existingComponents,
					{
						type: "SystemMessage",
						props: { content: INTERRUPTED_MESSAGE },
					},
				]
				const nextMessages = [...prev]
				nextMessages[idx] = {
					...message,
					components: nextComponents,
					content:
						componentsToText(nextComponents) || message.content,
				}
				return nextMessages
			}
			return prev
		})
		setLoadingState(false)
		setStreamSessionState(prev => {
			const newState = {
				...prev,
				isActive: false,
				hasActiveActions: false
			}
			// 通知输入控制器流式会话状态变化
			queueMicrotask(() => {
				eventBus.emit("chat:stream-session-changed", newState)
			})
			return newState
		})
	}, [flushActiveToolOperations, setLoadingState])

	const loadConversationHistory = useCallback(
		async (conversationId: string) => {
			try {
				setError(null)
				setIsLoading(true)
				setIsLoadingHistory(true)

				const result = await projectServiceRef.current.getConversationTurns(
					projectId,
					conversationId
				)
				const formattedMessages = turnsToMessages(result.turns)

				setMessages(formattedMessages)

				turnCountRef.current = formattedMessages.filter(
					(message) => message.author === "agent"
				).length

				// 恢复 Plugin 状态到前端 UI
				if (result.pluginStates.guided_workflow) {
					const workflowPayload = result.pluginStates.guided_workflow
					eventBus.emit("workflow:state-changed", workflowPayload)
				}
			} catch (error) {
				const errorMessage =
					error instanceof Error ? error.message : "加载对话历史失败"
				setError(errorMessage)
				onError?.(
					error instanceof Error ? error : new Error(errorMessage)
				)
			} finally {
				setIsLoading(false)
				setIsLoadingHistory(false)
				assistantStreamRef.current = null
			}
		},
		[onError, projectId, eventBus]
		)

	useEffect(() => {
		const timer = setInterval(() => {
			if (toolOperationsRef.current.size === 0) {
				return
			}
			const now = Date.now()
			Array.from(toolOperationsRef.current.values()).forEach((operation) => {
				if (!operation.started || !operation.target) {
					return
				}
				if (now - operation.lastUpdated < TOOL_OPERATION_TIMEOUT) {
					return
				}
				const payload: ResourceProcessPayload = {
					kind: "resource_process_status",
					target: operation.target,
					operation: operation.operation,
					status: "failed",
					resource_id: operation.resourceId,
					error: "工具执行超时",
					operation_key: operation.operationKey,
					metadata: {
						source: FRONTEND_INFERENCE_SOURCE,
						request_id: operation.requestId,
						reason: "timeout",
					},
				}
				handleResourceProcessPayload(payload)
				toolOperationsRef.current.delete(operation.requestId)
			})
		}, TOOL_OPERATION_SWEEP_INTERVAL)
		return () => clearInterval(timer)
	}, [handleResourceProcessPayload])


	// 清理超时的useEffect
	useEffect(() => {
		return () => {
			if (loadingTimeoutRef.current) {
				clearTimeout(loadingTimeoutRef.current)
				loadingTimeoutRef.current = null
			}
			if (toolOperationsRef.current.size > 0) {
				flushActiveToolOperations("组件卸载，清理未完成的工具操作")
			}
		}
	}, [flushActiveToolOperations])

	return {
		messages,
		isLoading,
		error,
		isAutoNaming,
		sendMessage,
		clearMessages,
		cancelRequest,
		loadConversationHistory,
	}
}