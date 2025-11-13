/**
 * 全局应用状态上下文
 * 提供项目、对话、文件等状态的全局访问
 * @format
 */

"use client"

import { createContext, useContext, type ReactNode } from "react"
import {
	useAppState,
	type AppState,
	type AppActions,
} from "@/hooks/use-app-state"

interface AppStateContextValue {
	state: AppState
	actions: AppActions
}

const AppStateContext = createContext<AppStateContextValue | null>(null)

export function AppStateProvider({ children, initialProjectId }: { children: ReactNode; initialProjectId?: string }) {
	const [state, actions] = useAppState({ initialProjectId })

	const value: AppStateContextValue = {
		state,
		actions,
	}

	return (
		<AppStateContext.Provider value={value}>
			{children}
		</AppStateContext.Provider>
	)
}

export function useAppStateContext() {
	const context = useContext(AppStateContext)
	if (!context) {
		throw new Error(
			"useAppStateContext must be used within AppStateProvider"
		)
	}
	return context
}

// 便捷的 hooks
export function useCurrentProject() {
	const { state } = useAppStateContext()
	return {
		projectId: state.currentProjectId,
		projectName: state.currentProjectName, // 添加项目名称
		status: state.projectStatus,
	}
}

export function useCurrentConversation() {
	const { state, actions } = useAppStateContext()
	return {
		conversationId: state.currentConversationId,
		title: state.conversationTitle,
		conversations: state.conversations,
		switchConversation: actions.switchConversation,
		createConversation: actions.createConversation,
		deleteConversation: actions.deleteConversation,
	}
}

export function useProjectActions() {
	const { actions } = useAppStateContext()
	return {
		createProject: actions.createProject,
		setCurrentProject: actions.setCurrentProject,
		loadConversations: actions.loadConversations,
	}
}
