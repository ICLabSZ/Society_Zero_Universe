/** @format */

"use client"

import {
	createContext,
	useContext,
	useEffect,
	useMemo,
	useRef,
	type ReactNode,
} from "react"
import { useChat, type UseChatReturn } from "@/hooks/use-chat"
import {
	useCurrentConversation,
	useCurrentProject,
	useProjectActions,
} from "@/app/dashboard/pro/components/contexts/app-state-context"
import { useEventBus } from "../../core/event-bus"

interface ChatControllerContextValue extends UseChatReturn {
	skipNextHistoryRef: React.MutableRefObject<boolean>
}

const ChatControllerContext = createContext<ChatControllerContextValue | null>(
	null
)

export function ChatControllerProvider({ children }: { children: ReactNode }) {
	const eventBus = useEventBus()
	const currentProject = useCurrentProject()
	const currentConversation = useCurrentConversation()
	const projectActions = useProjectActions()
	const skipNextHistoryRef = useRef(false)
	const loadHistoryRef = useRef<
		((conversationId: string) => Promise<void>) | null
	>(null)
	const lastLoadedConversationRef = useRef<string | null>(null)

	const chatState = useChat({
		projectId: currentProject.projectId,
		conversationId: currentConversation.conversationId,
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
					return
				}
			} else {
				console.log("对话ID为空，清空消息")
			}
		},
		onConversationCreated: (conversationId) => {
			console.log("消息组件：收到对话创建事件", conversationId)
			skipNextHistoryRef.current = true

			if (conversationId && typeof conversationId === "string") {
				currentConversation.switchConversation(conversationId)
				projectActions
					.loadConversations(currentProject.projectId)
					.catch((error) =>
						console.error("刷新对话历史失败:", error)
					)
			} else {
				console.error("收到无效的对话ID:", conversationId)
				eventBus.emit("chat:error", {
					message: "创建对话失败，请重试",
				})
			}
		},
	})

	useEffect(() => {
		loadHistoryRef.current = chatState.loadConversationHistory
	}, [chatState.loadConversationHistory])

	useEffect(() => {
		const conversationId = currentConversation.conversationId
		if (!conversationId) {
			lastLoadedConversationRef.current = null
			return
		}

		if (skipNextHistoryRef.current) {
			// 新对话，无需立即加载历史
			skipNextHistoryRef.current = false
			lastLoadedConversationRef.current = conversationId
			return
		}

		// 如果当前对话已有内容且已经加载过，跳过
		if (
			chatState.messages.length > 0 &&
			lastLoadedConversationRef.current === conversationId
		) {
			return
		}

		// 避免重复加载同一对话
		if (
			lastLoadedConversationRef.current === conversationId &&
			chatState.messages.length === 0
		) {
			return
		}

		lastLoadedConversationRef.current = conversationId
		loadHistoryRef.current
			?.(conversationId)
			.catch((error) =>
				console.error("加载对话历史失败:", error)
			)
	}, [currentConversation.conversationId, chatState.messages.length])

	const value = useMemo<ChatControllerContextValue>(
		() => ({
			...chatState,
			skipNextHistoryRef,
		}),
		[chatState]
	)

	return (
		<ChatControllerContext.Provider value={value}>
			{children}
		</ChatControllerContext.Provider>
	)
}

export function useChatController() {
	const context = useContext(ChatControllerContext)
	if (!context) {
		throw new Error(
			"useChatController must be used within ChatControllerProvider"
		)
	}
	return context
}
