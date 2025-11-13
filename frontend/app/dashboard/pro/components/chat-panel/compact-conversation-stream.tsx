/** @format */

"use client"

import {
	useEffect,
	useState,
	useRef,
	useCallback,
	type UIEvent,
} from "react"
import { CompactMessageGroup } from "./compact-message-group"
import { useChat } from "@/hooks/use-chat"
import { useEventBus } from "../core/event-bus"
import { ScrollArea } from "@/app/dashboard/pro/components/ui/scroll-area"
import {
	useCurrentProject,
	useCurrentConversation,
	useProjectActions,
} from "@/app/dashboard/pro/components/contexts/app-state-context"
import { ProjectService } from "@/app/dashboard/pro/lib/project-service"
import type { UserAttachment } from "@/app/dashboard/pro/lib/chunk-types"

export function CompactConversationStream() {
	const [isMounted, setIsMounted] = useState(false)
	const messagesEndRef = useRef<HTMLDivElement>(null)
	const viewportRef = useRef<HTMLDivElement | null>(null)
	const skipNextHistoryRef = useRef(false)
	const eventBus = useEventBus()
	const [isAutoScroll, setIsAutoScroll] = useState(true)
	const [customError, setCustomError] = useState<string | null>(null)

	// 获取全局状态
	const currentProject = useCurrentProject()
	const currentConversation = useCurrentConversation()
	const projectActions = useProjectActions()

	// 创建ProjectService实例
	const projectService = new ProjectService()

	const {
		messages,
		isLoading,
		error,
		sendMessage,
		clearMessages,
		cancelRequest,
		loadConversationHistory,
	} = useChat({
		projectId: currentProject.projectId,
		conversationId: currentConversation.conversationId,
		onError: (error) => {
			console.error("聊天错误:", error)
		},
		onProjectChange: (projectId) => {
			console.log("消息组件：项目切换到", projectId)
		},
		onConversationChange: (conversationId) => {
			console.log("消息组件：对话切换到", conversationId)
			if (conversationId) {
				if (skipNextHistoryRef.current) {
					console.log(
						"跳过新建对话的历史加载，等待实时流更新",
						conversationId
					)
					skipNextHistoryRef.current = false
					return
				}
				console.log("开始加载对话历史:", conversationId)
				loadConversationHistory(conversationId)
			} else {
				console.log("对话ID为空，清空消息")
			}
		},
		onConversationCreated: (conversationId) => {
			console.log("消息组件：收到对话创建事件", conversationId)
			skipNextHistoryRef.current = true
			// 重要：同步前端状态到后端实际创建的对话ID
			// 这解决了前端预创建对话与后端实际创建对话不一致的问题
			console.log("同步对话状态到后端创建的对话:", conversationId)

			// 验证 conversationId 有效性
			if (conversationId && typeof conversationId === "string") {
				currentConversation.switchConversation(conversationId)
				// 重新拉取对话列表，确保历史下拉立即出现新对话
				projectActions
					.loadConversations(currentProject.projectId)
					.catch((error) =>
						console.error("刷新对话历史失败:", error)
					)
			} else {
				console.error("收到无效的对话ID:", conversationId)
			}
		},
	})

	// 增强的消息发送函数，确保project和session存在
	const enhancedSendMessage = useCallback(
		async (content: string, attachments: UserAttachment[] = []) => {
			try {
				console.log("开始发送消息，检查project和session状态")

				// 1. 检查并确保项目存在且活跃
				let currentProjectId = currentProject.projectId
				console.log(
					"当前项目状态:",
					currentProject.status,
					"项目ID:",
					currentProjectId
				)

				if (
					!currentProjectId ||
					currentProject.status === "inactive"
				) {
					console.log("当前项目不可用，需要用户手动创建项目")
					// 不再自动创建项目，而是显示提示信息
					throw new Error("请先在项目页面创建一个项目，或选择现有项目后开始对话")
				} else if (currentProject.status === "loading") {
					console.log("项目仍在加载，复用当前项目继续发送消息")
				}

				// 2. 检查并确保session存在
				if (!currentConversation.conversationId) {
					console.log("没有当前session，创建新session...")
					// 使用确定的项目ID创建对话，避免状态不同步问题
					const newConversationId =
						await projectService.createConversation(
							currentProjectId
						)
					console.log("Session创建成功:", newConversationId)
					skipNextHistoryRef.current = true

					// 验证新创建的对话ID
					if (
						!newConversationId ||
						typeof newConversationId !== "string"
					) {
						console.error(
							"创建对话失败：返回的对话ID无效",
							newConversationId
						)
						return
					}

					// 3. 切换到新创建的session
					console.log("切换到新session...")
					currentConversation.switchConversation(newConversationId)

					// 4. 等待React状态更新完成，然后发送消息
					console.log("等待状态更新完成...")
					setTimeout(() => {
						console.log("状态更新完成，发送消息")
						sendMessage(content, attachments)
					}, 50) // 给React一个渲染周期的时间
				} else {
					// 5. 如果session已存在，直接发送消息
					console.log("Session已存在，直接发送消息")
					sendMessage(content, attachments)
				}
			} catch (error) {
				console.error("发送消息失败:", error)
				// 如果是需要创建项目的错误，发送事件显示提示
				if (error instanceof Error && error.message.includes("请先在项目页面创建一个项目")) {
					eventBus.emit("chat:error", { message: error.message })
				}
			}
		},
		[
			currentProject.status,
			projectActions,
			currentConversation,
			sendMessage,
			skipNextHistoryRef,
		]
	)

	// 防止hydration错误
	useEffect(() => {
		setIsMounted(true)
	}, [])

	// 监听发送消息事件
	useEffect(() => {
	const unsubscribe = eventBus.on("chat:send-message", (data) => {
			if (data?.content) {
				const attachments = Array.isArray(data.attachments)
					? (data.attachments as UserAttachment[])
					: []
				enhancedSendMessage(data.content, attachments)
			}
		})

		return unsubscribe
	}, [eventBus, enhancedSendMessage])

	// 监听清空对话事件
	useEffect(() => {
		const unsubscribe = eventBus.on("chat:clear-conversation", () => {
			clearMessages()
		})

		return unsubscribe
	}, [eventBus, clearMessages])

	// 监听停止生成事件
	useEffect(() => {
		const unsubscribe = eventBus.on("chat:stop-generation", () => {
			cancelRequest()
		})

		return unsubscribe
	}, [eventBus, cancelRequest])

	// 监听聊天错误事件
	useEffect(() => {
		const unsubscribe = eventBus.on("chat:error", (data) => {
			if (data?.message) {
				// 设置自定义错误信息
				setCustomError(data.message)
				// 3秒后自动清除错误
				setTimeout(() => setCustomError(null), 5000)
			}
		})

		return unsubscribe
	}, [eventBus])

	// 自动滚动到底部
	useEffect(() => {
		if (!isAutoScroll) {
			return
		}
		messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
	}, [messages, isLoading, isAutoScroll])

	const AUTO_SCROLL_THRESHOLD = 64
	const hasStreamingActions = messages.some((message) => {
		if (message.author !== "agent") {
			return false
		}
		const components = Array.isArray(message.components)
			? message.components
			: []
		return components.some(
			(component) =>
				component?.type === "Action" &&
				component?.props?.status === "streaming"
		)
	})

	useEffect(() => {
		eventBus.emit("chat:streaming-actions-changed", {
			isStreaming: hasStreamingActions,
		})
	}, [eventBus, hasStreamingActions])

	useEffect(() => {
		return () => {
			eventBus.emit("chat:streaming-actions-changed", {
				isStreaming: false,
			})
		}
	}, [eventBus])

	const handleViewportScroll = useCallback(
		(event: UIEvent<HTMLDivElement>) => {
			const target = event.currentTarget
			const distanceFromBottom =
				target.scrollHeight - (target.scrollTop + target.clientHeight)
			const shouldStick = distanceFromBottom <= AUTO_SCROLL_THRESHOLD
			setIsAutoScroll((prev) => {
				if (prev === shouldStick) {
					return prev
				}
				return shouldStick
			})
		},
		[]
	)

	// 在客户端挂载前显示加载状态
	if (!isMounted) {
		return (
			<ScrollArea className='h-full px-4'>
				<div className='space-y-4 pb-32'>
					<div className='text-center text-gray-500 py-8'>
						<p>正在加载聊天界面...</p>
					</div>
				</div>
			</ScrollArea>
		)
	}

	const latestAssistantMessage = [...messages]
		.slice()
		.reverse()
		.find((message) => message.author === "agent")

	const assistantHasContent = (() => {
		if (!latestAssistantMessage) {
			return false
		}
		const components = Array.isArray(latestAssistantMessage.components)
			? latestAssistantMessage.components
			: []
		if (components.length === 0) {
			return false
		}
		return components.some((component) => {
			if (!component) {
				return false
			}
			if (component.type === "Text") {
				const textContent =
					typeof component.props?.content === "string"
						? component.props.content.trim()
						: ""
				return textContent.length > 0
			}
			if (component.type === "SystemMessage") {
				const textContent =
					typeof component.props?.content === "string"
						? component.props.content.trim()
						: ""
				return textContent.length > 0
			}
			return true
		})
	})()

	const shouldShowThinkingIndicator = isLoading && !assistantHasContent

	return (
		<ScrollArea
			className='h-full px-4'
			viewportRef={viewportRef}
			viewportProps={{
				onScroll: handleViewportScroll,
			}}
			style={{
				scrollBehavior: "auto",
				WebkitOverflowScrolling: "auto",
			}}
		>
			<div className='space-y-4 pb-32'>
				{messages.length === 0 && (
					<div className='text-center text-gray-500 py-8'>
						<p>开始与Society Zero Universe Pro对话吧</p>
						<p className='text-sm mt-2'>
							您可以创建一个关于社会科学的仿真实验
						</p>
					</div>
				)}

				{messages.map((message) => (
					<CompactMessageGroup
						key={message.id}
						message={message}
					/>
				))}

				{shouldShowThinkingIndicator && (
					<div className='flex items-center space-x-2 text-gray-500'>
						<div className='animate-spin rounded-full h-4 w-4 border-b-2 border-gray-500'></div>
						<span>AI正在思考...</span>
					</div>
				)}

				{error && (
					<div className='bg-red-50 border border-red-200 rounded-lg p-3'>
						<p className='text-red-600 text-sm'>❌ {error}</p>
					</div>
				)}

				{customError && (
					<div className='bg-orange-50 border border-orange-200 rounded-lg p-3'>
						<p className='text-orange-600 text-sm'>⚠️ {customError}</p>
					</div>
				)}

				{/* 滚动目标 */}
				<div ref={messagesEndRef} />
			</div>
		</ScrollArea>
	)
}
