/**
 * 应用状态管理 Hook
 * 管理项目、对话、文件等全局状态
 * @format
 */

"use client"

import { useState, useEffect, useCallback, useMemo, useRef } from "react"
import { createProjectService, type Conversation, type Project } from "@/app/dashboard/pro/lib/project-service"
import { createFileService, type FileNode } from "@/app/dashboard/pro/lib/file-service"
import { type ChatMessage } from "@/app/dashboard/pro/lib/chat-service"
import { useEventBus } from "@/app/dashboard/pro/components/core/event-bus"
import { turnsToMessages } from "@/app/dashboard/pro/lib/chunk-renderer"
import { useBackendStatus } from "@/app/dashboard/pro/components/contexts/backend-status-context"
import { isNetworkError } from "@/app/dashboard/pro/lib/api-client"
import { markProjectOnboardingPending, getProjectNameOverride, setProjectNameOverride } from "@/app/dashboard/pro/lib/project-preferences"

export interface AppState {
	// 项目状态
	currentProjectId: string
	currentProjectName: string // 当前项目名称
	projectStatus: "active" | "inactive" | "loading"
	projects: Project[]

	// 对话状态
	currentConversationId: string | null
	conversations: Conversation[]
	conversationTitle: string

	// 文件状态
	files: FileNode[]
	selectedFile: string | null

	// UI状态
	isCockpitVisible: boolean // 驾驶舱可见性
	cockpitPreviousSize: number | null // 驾驶舱隐藏前的宽度
	cockpitProjectState: Record<
		string,
		{
			lastVisible: boolean
			autoOpened: boolean
			hasContent: boolean
		}
	>
	isLoading: boolean
	error: string | null
}

export interface AppActions {
	// 项目操作
	loadProjects: () => Promise<void>
	createProject: () => Promise<string>
	setCurrentProject: (projectId: string) => void
	deleteProject: (projectId: string) => Promise<void>
	updateProject: (projectId: string, payload: { name?: string; description?: string }) => Promise<void>

	// 对话操作
	loadConversations: (projectId?: string) => Promise<void>
	createConversation: (name?: string) => Promise<string>
	switchConversation: (conversationId: string) => void
	deleteConversation: (conversationId: string) => Promise<void>
	setConversationTitle: (title: string) => void
	loadConversationMessages: (conversationId: string) => Promise<ChatMessage[]>

	// 文件操作
	loadFiles: () => Promise<void>
	selectFile: (fileId: string) => void

	// UI 操作
	toggleCockpit: () => void
	setCockpitVisible: (visible: boolean) => void
	setCockpitPreviousSize: (size: number) => void
	markCockpitAutoOpened: () => void
	setCockpitHasContent: (projectId: string, hasContent: boolean) => void

	// 错误处理
	clearError: () => void
}

import { DEFAULT_PROJECT_ID } from "@/app/dashboard/pro/lib/constants"

const COCKPIT_STORAGE_KEY = "cockpit-project-state"

const CONVERSATION_STORAGE_PREFIX = "project-conversation-id:"
const getConversationStorageKey = (projectId: string) =>
	`${CONVERSATION_STORAGE_PREFIX}${projectId}`

const CONVERSATION_LIST_STORAGE_PREFIX = "project-conversations-cache:"
const getConversationListStorageKey = (projectId: string) =>
	`${CONVERSATION_LIST_STORAGE_PREFIX}${projectId}`

const readStoredConversationId = (projectId?: string | null): string | null => {
	if (typeof window === "undefined" || !projectId) {
		return null
	}
	return localStorage.getItem(getConversationStorageKey(projectId))
}

const readStoredConversations = (projectId?: string | null): Conversation[] => {
	if (typeof window === "undefined" || !projectId) {
		return []
	}
	try {
		const raw = localStorage.getItem(getConversationListStorageKey(projectId))
		if (!raw) {
			return []
		}
		const parsed = JSON.parse(raw)
		return Array.isArray(parsed) ? parsed : []
	} catch (error) {
		console.warn("读取本地缓存的对话列表失败:", error)
		return []
	}
}

const persistConversationIdToStorage = (
	projectId: string | null,
	conversationId: string | null
) => {
	if (typeof window === "undefined" || !projectId) {
		return
	}
	const key = getConversationStorageKey(projectId)
	if (conversationId) {
		localStorage.setItem(key, conversationId)
	} else {
		localStorage.removeItem(key)
	}
}

const persistConversationsToStorage = (
	projectId: string | null,
	conversations: Conversation[]
) => {
	if (typeof window === "undefined" || !projectId) {
		return
	}
	try {
		localStorage.setItem(
			getConversationListStorageKey(projectId),
			JSON.stringify(conversations)
		)
	} catch (error) {
		console.warn("无法缓存对话列表:", error)
	}
}

const clearStoredConversations = (projectId: string | null) => {
	if (typeof window === "undefined" || !projectId) {
		return
	}
	try {
		localStorage.removeItem(getConversationListStorageKey(projectId))
	} catch (error) {
		console.warn("清理对话列表缓存失败:", error)
	}
}

export function useAppState(options?: { initialProjectId?: string }): [AppState, AppActions] {
	const eventBus = useEventBus()
	const { isBackendAvailable, hasChecked } = useBackendStatus()

	const getInitialState = (): AppState => {
		const storedProjectId = typeof window !== "undefined" ? localStorage.getItem("current-project-id") : null
		const initialProjectId = options?.initialProjectId || storedProjectId || DEFAULT_PROJECT_ID
		const storedConversationId =
			readStoredConversationId(initialProjectId) ||
			(typeof window !== "undefined"
				? localStorage.getItem("current-conversation-id")
				: null)
		const cachedConversations =
			typeof window !== "undefined"
				? readStoredConversations(initialProjectId)
				: []

		let initialConversationId = storedConversationId
		if (!initialConversationId && cachedConversations.length > 0) {
			initialConversationId = cachedConversations[0].conversation_id
		}

		const selectedInitialConversation =
			initialConversationId &&
			cachedConversations.find(
				(conv) => conv.conversation_id === initialConversationId
			)

		const initialConversationTitle = selectedInitialConversation
			? selectedInitialConversation.title ||
			  selectedInitialConversation.name ||
			  `对话 ${selectedInitialConversation.conversation_id.slice(0, 8)}`
			: "新对话"

		return {
			currentProjectId: initialProjectId,
			currentProjectName: "默认项目", // This will be updated later
			projectStatus: "loading",
			projects: [],
			currentConversationId: initialConversationId,
			conversations: cachedConversations,
			conversationTitle: initialConversationTitle,
			files: [],
			selectedFile: null,
			isCockpitVisible: false,
			cockpitPreviousSize: 60,
			cockpitProjectState: {},
			isLoading: false,
			error: null,
		}
	}

	const [state, setState] = useState<AppState>(getInitialState())
	const hasLoadedConversationsRef = useRef<Record<string, boolean>>({})

	useEffect(() => {
		if (typeof window !== "undefined" && state.currentProjectId) {
			localStorage.setItem("current-project-id", state.currentProjectId)
		}
	}, [state.currentProjectId])

	useEffect(() => {
		if (typeof window === "undefined") {
			return
		}
		if (state.currentConversationId) {
			localStorage.setItem(
				"current-conversation-id",
				state.currentConversationId
			)
			if (state.currentProjectId) {
				persistConversationIdToStorage(
					state.currentProjectId,
					state.currentConversationId
				)
			}
		} else {
			localStorage.removeItem("current-conversation-id")
		}
	}, [state.currentConversationId, state.currentProjectId])

	const persistCockpitState = useCallback((next: AppState["cockpitProjectState"]) => {
		if (typeof window === "undefined") {
			return
		}
		try {
			localStorage.setItem(COCKPIT_STORAGE_KEY, JSON.stringify(next))
		} catch (error) {
			console.warn("无法持久化驾驶舱状态:", error)
		}
	}, [])

	// 服务实例 - 使用 useMemo 避免重复创建
	const projectService = useMemo(() => createProjectService(), [])
	const fileService = useMemo(
		() => createFileService(state.currentProjectId),
		[state.currentProjectId]
	)

	// 加载项目列表
	const loadProjects = useCallback(async () => {
		if (!hasChecked) {
			return
		}
		// 如果后端不可用，跳过请求
		if (!isBackendAvailable) {
			console.log("后端不可用，跳过加载项目列表")
			return
		}

		try {
			setState((prev) => ({ ...prev, isLoading: true, error: null }))

			const projects = await projectService.getProjects()
			// 后端已经返回了 name，优先使用后端的 name
			// 只有在后端返回的是默认 name 时才检查 localStorage 的覆盖值
			const nextProjects = projects.map((project) => {
				const override = getProjectNameOverride(project.id)
				// 如果有 localStorage 覆盖值，并且后端的 name 是默认名称，则使用覆盖值
				const shouldUseOverride = override && project.name?.startsWith("项目 ")
				return shouldUseOverride ? { ...project, name: override } : project
			})

			setState((prev) => {
				const currentProject = prev.currentProjectId
					? nextProjects.find((project) => project.id === prev.currentProjectId)
					: null
				return {
					...prev,
					projects: nextProjects,
					currentProjectName:
						currentProject?.name ?? prev.currentProjectName,
					isLoading: false,
				}
			})
		} catch (error) {
			setState((prev) => ({
				...prev,
				error:
					error instanceof Error ? error.message : "加载项目列表失败",
				isLoading: false,
			}))
		}
	}, [projectService, isBackendAvailable, hasChecked])

		// 加载对话列表
		const loadConversations = useCallback(
			async (projectId?: string) => {
				const targetProjectId = projectId || state.currentProjectId

				if (!hasChecked) {
					return
				}

				try {
					if (!isBackendAvailable) {
						console.warn("后端状态标记为不可用，尝试使用缓存并重新请求对话列表")
					}
					setState((prev) => ({ ...prev, isLoading: true, error: null }))

					console.log(`加载项目 ${targetProjectId} 的对话列表`)
					const conversations =
						await projectService.getProjectConversations(
							targetProjectId
						)
					const sortedConversations = [...conversations].sort(
						(a, b) =>
							(b.last_updated ?? 0) - (a.last_updated ?? 0)
					)
					const storedConversationId =
						readStoredConversationId(targetProjectId)
					let resolvedConversationId: string | null = null
					let resolvedConversationTitle = "新对话"

					console.log(
						`加载到 ${sortedConversations.length} 个对话:`,
						sortedConversations
					)

					if (targetProjectId) {
						if (sortedConversations.length > 0) {
							persistConversationsToStorage(
								targetProjectId,
								sortedConversations
							)
						} else {
							clearStoredConversations(targetProjectId)
						}
					}

					setState((prev) => {
						const availableIds = new Set(
							sortedConversations.map(
								(conv) => conv.conversation_id
							)
						)

						let nextConversationId: string | null =
							prev.currentConversationId &&
							availableIds.has(prev.currentConversationId)
								? prev.currentConversationId
								: null

						if (sortedConversations.length === 0) {
							nextConversationId = null
						} else if (!nextConversationId) {
							if (
								storedConversationId &&
								availableIds.has(storedConversationId)
							) {
								nextConversationId = storedConversationId
							} else {
								nextConversationId =
									sortedConversations[0].conversation_id
							}
						}

						const selectedConversation =
							nextConversationId &&
							sortedConversations.find(
								(conv) =>
									conv.conversation_id === nextConversationId
							)

						if (selectedConversation) {
							resolvedConversationId =
								selectedConversation.conversation_id
							resolvedConversationTitle =
								selectedConversation.title ||
								selectedConversation.name ||
								`对话 ${selectedConversation.conversation_id.slice(0, 8)}`
						} else {
							resolvedConversationId = null
							resolvedConversationTitle = "新对话"
						}

						return {
							...prev,
							conversations: sortedConversations,
							currentConversationId: resolvedConversationId,
							conversationTitle: resolvedConversationTitle,
							isLoading: false,
						}
					})

					if (typeof window !== "undefined") {
						if (sortedConversations.length === 0) {
							persistConversationIdToStorage(
								targetProjectId,
								null
							)
						} else if (resolvedConversationId) {
							persistConversationIdToStorage(
								targetProjectId,
								resolvedConversationId
							)
						}
					}

					if (targetProjectId) {
						hasLoadedConversationsRef.current[targetProjectId] = true
					}
				} catch (error) {
					if (isNetworkError(error)) {
						console.warn("加载对话列表失败：后端不可用")
					} else {
						console.error("加载对话列表失败:", error)
					}

					const cached = readStoredConversations(targetProjectId)
					if (cached.length > 0 && targetProjectId) {
						console.warn("使用本地缓存的对话列表作为回退")
						setState((prev) => {
							const availableIds = new Set(
								cached.map((conv) => conv.conversation_id)
							)

							let nextConversationId: string | null =
								prev.currentConversationId &&
								availableIds.has(prev.currentConversationId)
									? prev.currentConversationId
									: null

							const storedConversationId =
								readStoredConversationId(targetProjectId)

							if (cached.length === 0) {
								nextConversationId = null
							} else if (!nextConversationId) {
								if (
									storedConversationId &&
									availableIds.has(storedConversationId)
								) {
									nextConversationId = storedConversationId
								} else {
									nextConversationId = cached[0].conversation_id
								}
							}

							const selectedConversation =
								nextConversationId &&
								cached.find(
									(conv) =>
										conv.conversation_id === nextConversationId
								)

							const fallbackTitle = selectedConversation
								? selectedConversation.title ||
								  selectedConversation.name ||
								  `对话 ${selectedConversation.conversation_id.slice(0, 8)}`
								: "新对话"

							return {
								...prev,
								conversations: cached,
								currentConversationId: nextConversationId,
								conversationTitle: fallbackTitle,
								isLoading: false,
							}
						})
						return
					}

					setState((prev) => ({
						...prev,
						error:
							error instanceof Error ? error.message : "加载对话失败",
						isLoading: false,
					}))
				}
			},
			[state.currentProjectId, projectService, isBackendAvailable, hasChecked]
		)

	// 创建新项目
	const createProject = useCallback(async (): Promise<string> => {
		console.log("useAppState: createProject action started");
		setState((prev) => ({ ...prev, isLoading: true, error: null }))
		try {
			const project = await projectService.createProject()
			console.log("useAppState: projectService.createProject returned", project);
			setState((prev) => ({
				...prev,
				projects: [...prev.projects, project],
				currentProjectId: project.id,
				currentProjectName: project.name || `项目 ${project.id.slice(-8)}`,
				// 新项目创建时，确保驾驶舱是隐藏的
				isCockpitVisible: false,
				// 初始化新项目的驾驶舱状态
				cockpitProjectState: {
					...prev.cockpitProjectState,
					[project.id]: {
						lastVisible: false,
						autoOpened: false,
						hasContent: false,
					},
				},
				error: null,
				isLoading: false,
			}))
			markProjectOnboardingPending(project.id)
			console.log("COCKPIT_TRACE:createProject:setState", {
				projectId: project.id,
				projectName: project.name,
				isCockpitVisible: false,
				cockpitEntry: {
					lastVisible: false,
					autoOpened: false,
					hasContent: false,
				},
			})
			console.log(`useAppState: Added project and set current project ID: ${project.id}`);
			return project.id
		} catch (error) {
			setState((prev) => ({
				...prev,
				error: error instanceof Error ? error.message : "创建项目失败",
				isLoading: false,
			}))
			throw error
		}
	}, [projectService, loadProjects, persistCockpitState])

		// 设置当前项目
		const setCurrentProject = useCallback(
			async (projectId: string) => {
				try {
					const project = state.projects.find((p) => p.id === projectId)
					// 优先使用项目自身的 name，如果是默认名称则检查 localStorage 覆盖
					const isDefaultName = project?.name?.startsWith("项目 ")
					const overrideName = isDefaultName ? getProjectNameOverride(projectId) : null
					const projectName =
						overrideName || project?.name || `项目 ${projectId.slice(-8)}`

					const cachedConversations = readStoredConversations(projectId)
					const storedConversationIdForProject =
						readStoredConversationId(projectId)
					let nextConversationId =
						storedConversationIdForProject ||
						(cachedConversations.length > 0
							? cachedConversations[0].conversation_id
							: null)
					const selectedCachedConversation =
						nextConversationId &&
						cachedConversations.find(
							(conv) => conv.conversation_id === nextConversationId
						)
					const cachedTitle = selectedCachedConversation
						? selectedCachedConversation.title ||
						  selectedCachedConversation.name ||
						  `对话 ${selectedCachedConversation.conversation_id.slice(0, 8)}`
						: "新对话"

					setState((prev) => {
						const existingEntry = prev.cockpitProjectState[projectId]
						let nextProjectState = prev.cockpitProjectState
						const entry =
							existingEntry ?? {
								lastVisible: false,
								autoOpened: false,
								hasContent: false,
							}

						// 对于新项目，确保驾驶舱是隐藏的
						// 只有用户手动打开过且有内容时才显示驾驶舱
						const desiredVisible = existingEntry && entry.lastVisible && entry.hasContent

						if (!existingEntry) {
							nextProjectState = {
								...prev.cockpitProjectState,
								[projectId]: entry,
							}
							persistCockpitState(nextProjectState)
						}

						return {
							...prev,
							currentProjectId: projectId,
							currentProjectName: projectName,
							projectStatus: "loading",
							currentConversationId: nextConversationId,
							conversations: cachedConversations,
							conversationTitle: cachedTitle,
							files: [],
							isCockpitVisible: desiredVisible,
							cockpitProjectState: nextProjectState,
							isLoading: true,
							error: null,
						}
					})
					console.log("COCKPIT_TRACE:setCurrentProject:afterState", {
						projectId,
						projectName,
						desiredVisible,
					})

					if (projectId) {
						hasLoadedConversationsRef.current[projectId] = false
					}

					await loadConversations(projectId)

					setState((prev) => ({
						...prev,
						projectStatus: "active",
						isLoading: false,
					}))
				} catch (error) {
					// 即使加载对话失败，也保持项目为active状态，而不是inactive
					// 这样用户仍然可以继续对话，只是没有历史对话记录
					console.warn("加载对话列表失败，但保持项目活跃状态:", error)
					setState((prev) => ({
						...prev,
						error: null, // 清除错误，不显示给用户
						projectStatus: "active", // 保持项目活跃
						isLoading: false,
					}))
				}
			},
			[loadConversations, persistCockpitState, state.projects]
		)

	const updateProject = useCallback(
		async (projectId: string, payload: { name?: string; description?: string }) => {
			// 如果要更新项目名称，先检查重名
			if (payload.name && payload.name.trim()) {
				const trimmedName = payload.name.trim()
				const duplicateProject = state.projects.find(
					(project) =>
						project.id !== projectId &&
						project.name?.trim() === trimmedName
				)

				if (duplicateProject) {
					const error = `项目名称 "${trimmedName}" 已存在，请使用其他名称`
					setState((prev) => ({
						...prev,
						error,
					}))
					throw new Error(error)
				}
			}

			const applyLocal = (partial?: { name?: string; description?: string }) => {
				setState((prev) => {
					const nextProjects = prev.projects.map((project) =>
						project.id === projectId ? { ...project, ...partial } : project
					)
					return {
						...prev,
						projects: nextProjects,
						currentProjectName:
							prev.currentProjectId === projectId && partial?.name
								? partial.name
								: prev.currentProjectName,
					}
				})
			}
			try {
				const updated = await projectService.updateProject(projectId, payload)
				applyLocal(updated)
				// 后端更新成功后，清理 localStorage 的覆盖值，使用后端作为唯一数据源
				if (payload.name) {
					setProjectNameOverride(projectId, "")
				}
			} catch (error: any) {
				const status = error?.response?.status
				if (status === 405 || status === 404) {
					// 后端不支持或项目不存在时，降级到本地更新
					console.warn("updateProject fallback: using local-only update")
					applyLocal(payload)
					if (payload.name) {
						setProjectNameOverride(projectId, payload.name)
					}
					return
				}
				setState((prev) => ({
					...prev,
					error: error instanceof Error ? error.message : "更新项目失败",
				}))
				throw error
			}
		},
		[projectService, state.projects]
	)

	// 删除项目
	const deleteProject = useCallback(
		async (projectId: string) => {
			try {
				setState((prev) => ({ ...prev, isLoading: true, error: null }))

				await projectService.deleteProject(projectId)

				setState(prev => {
					const newProjects = prev.projects.filter(p => p.id !== projectId);
					if (prev.currentProjectId === projectId) {
						return {
							...prev,
							projects: newProjects,
							currentProjectId: DEFAULT_PROJECT_ID,
							currentProjectName: "默认项目",
							conversations: [],
							currentConversationId: null,
							files: [],
							selectedFile: null,
							isLoading: false,
						}
					} else {
						return {
							...prev,
							projects: newProjects,
							isLoading: false,
						}
					}
				});
				clearStoredConversations(projectId)
				if (projectId) {
					delete hasLoadedConversationsRef.current[projectId]
				}

			} catch (error) {
				setState((prev) => ({
					...prev,
					error:
						error instanceof Error ? error.message : "删除项目失败",
					isLoading: false,
				}))
				throw error
			}
		},
		[projectService]
	)

	// 创建新对话
	const createConversation = useCallback(
		async (name?: string): Promise<string> => {
			try {
				setState((prev) => ({ ...prev, isLoading: true, error: null }))

				const conversationId = await projectService.createConversation(
					state.currentProjectId,
					name
				)

				// 验证返回的 conversationId
				if (!conversationId || typeof conversationId !== "string") {
					throw new Error("创建对话失败：返回的对话ID无效")
				}

				// 重新加载对话列表
				await loadConversations()

				setState((prev) => ({
					...prev,
					currentConversationId: conversationId,
					conversationTitle:
						name || `对话 ${conversationId.slice(0, 8)}`,
					isLoading: false,
				}))

				// 注意：chatService 现在在 use-chat.ts 中管理，会自动同步

				return conversationId
			} catch (error) {
				setState((prev) => ({
					...prev,
					error:
						error instanceof Error ? error.message : "创建对话失败",
					isLoading: false,
				}))
				throw error
			}
		},
		[state.currentProjectId, projectService, loadConversations]
	)

	// 切换对话
	const switchConversation = useCallback(
		(conversationId: string) => {
			// 参数验证：确保 conversationId 不为空
			if (!conversationId || typeof conversationId !== "string") {
				console.error(
					"switchConversation: Invalid conversationId:",
					conversationId
				)
				return
			}

			const conversation = state.conversations.find(
				(c) => c.conversation_id === conversationId
			)

			setState((prev) => ({
				...prev,
				currentConversationId: conversationId,
				conversationTitle:
					conversation?.title ||
					conversation?.name ||
					`对话 ${conversationId.slice(0, 8)}`,
			}))

			// 注意：chatService 现在在 use-chat.ts 中管理，会自动同步
		},
		[state.conversations]
	)

	// 删除对话
	const deleteConversation = useCallback(
		async (conversationId: string) => {
			try {
				setState((prev) => ({ ...prev, isLoading: true, error: null }))

				await projectService.deleteConversation(
					state.currentProjectId,
					conversationId
				)

				// 如果删除的是当前对话，清空当前对话
				if (state.currentConversationId === conversationId) {
					setState((prev) => ({
						...prev,
						currentConversationId: null,
						conversationTitle: "新对话",
					}))
					// 注意：chatService 现在在 use-chat.ts 中管理，会自动同步
				}

				// 重新加载对话列表
				await loadConversations()

				setState((prev) => ({ ...prev, isLoading: false }))
			} catch (error) {
				setState((prev) => ({
					...prev,
					error:
						error instanceof Error ? error.message : "删除对话失败",
					isLoading: false,
				}))
			}
		},
		[
			state.currentProjectId,
			state.currentConversationId,
			projectService,
			loadConversations,
		]
	)

	// 设置对话标题
	const setConversationTitle = useCallback((title: string) => {
		setState((prev) => ({ ...prev, conversationTitle: title }))
	}, [])

	// 加载文件列表 - 暂时禁用，避免无限循环
	const loadFiles = useCallback(async () => {
		try {
			// TODO: 实现真实的文件加载
			console.log("文件加载功能暂时禁用")
			setState((prev) => ({
				...prev,
				files: [], // 暂时返回空数组
				isLoading: false,
			}))
		} catch (error) {
			setState((prev) => ({
				...prev,
				error: error instanceof Error ? error.message : "加载文件失败",
				isLoading: false,
			}))
		}
	}, [])

	// 选择文件
	const selectFile = useCallback((fileId: string) => {
		setState((prev) => ({ ...prev, selectedFile: fileId }))
	}, [])

	// 加载对话消息
	const loadConversationMessages = useCallback(
		async (conversationId: string): Promise<ChatMessage[]> => {
			try {
				if (!state.currentProjectId) {
					return []
				}
				const result = await projectService.getConversationTurns(
					state.currentProjectId,
					conversationId
				)
				return turnsToMessages(result.turns)
			} catch (error) {
				if (isNetworkError(error)) {
					console.warn("加载对话消息失败：后端不可用")
				} else {
					console.error("加载对话消息失败:", error)
				}
				return []
			}
		},
		[projectService, state.currentProjectId]
	)

	useEffect(() => {
		if (hasChecked && state.currentProjectId && state.currentConversationId) {
			const loadAndBroadcastHistory = async () => {
				const messages = await loadConversationMessages(state.currentConversationId);
				if (messages && messages.length > 0) {
					eventBus.emit('chat:history-loaded', { messages });
				}
			};
			loadAndBroadcastHistory();
		}
	}, [hasChecked, state.currentProjectId, state.currentConversationId, loadConversationMessages, eventBus]);

	// 清除错误
	const clearError = useCallback(() => {
		setState((prev) => ({ ...prev, error: null }))
	}, [])

	// 切换驾驶舱显示状态
	const toggleCockpit = useCallback(() => {
		setState((prev) => {
			const newVisible = !prev.isCockpitVisible
			const projectId = prev.currentProjectId
			let nextProjectState = prev.cockpitProjectState

			if (projectId) {
				const entry = nextProjectState[projectId] ?? {
					lastVisible: false,
					autoOpened: false,
					hasContent: false,
				}
				const updatedEntry = {
					...entry,
					lastVisible: newVisible,
				}
				nextProjectState = {
					...nextProjectState,
					[projectId]: updatedEntry,
				}
				persistCockpitState(nextProjectState)
			}

			return {
				...prev,
				isCockpitVisible: newVisible,
				cockpitProjectState: nextProjectState,
			}
		})
	}, [persistCockpitState])

	// 设置驾驶舱显示状态
	const setCockpitVisible = useCallback((visible: boolean) => {
		setState((prev) => {
			console.log("COCKPIT_TRACE:setCockpitVisible", {
				projectId: prev.currentProjectId,
				from: prev.isCockpitVisible,
				to: visible,
			})
			if (prev.isCockpitVisible === visible) {
				return prev
			}

			const projectId = prev.currentProjectId
			let nextProjectState = prev.cockpitProjectState

			if (projectId) {
				const entry = nextProjectState[projectId] ?? {
					lastVisible: false,
					autoOpened: false,
					hasContent: false,
				}
				if (entry.lastVisible !== visible) {
					nextProjectState = {
						...nextProjectState,
						[projectId]: {
							...entry,
							lastVisible: visible,
						},
					}
					persistCockpitState(nextProjectState)
				}
			}

			return {
				...prev,
				isCockpitVisible: visible,
				cockpitProjectState: nextProjectState,
			}
		})
		}, [persistCockpitState])

	// 设置驾驶舱之前的宽度
	const setCockpitPreviousSize = useCallback((size: number) => {
		setState((prev) => ({ ...prev, cockpitPreviousSize: size }))
	}, [])

	const setCockpitHasContent = useCallback(
		(projectId: string, hasContent: boolean, isUserAction: boolean = false) => {
			if (!projectId) {
				return
			}
			console.log("COCKPIT_TRACE:setCockpitHasContent", {
				projectId,
				hasContent,
				isUserAction,
			})

			setState((prev) => {
				const existingEntry = prev.cockpitProjectState[projectId]
				const inferredVisible =
					projectId === prev.currentProjectId && prev.isCockpitVisible
				const baseEntry =
					existingEntry ?? {
						lastVisible: inferredVisible,
						autoOpened: false,
						hasContent: false,
					}
				const updatedEntry = {
					...baseEntry,
					hasContent,
					lastVisible: hasContent ? true : baseEntry.lastVisible,
					autoOpened: isUserAction ? false : (hasContent ? baseEntry.autoOpened : false), // 用户手动操作时，标记为非自动打开
				}

				const nextProjectState = {
					...prev.cockpitProjectState,
					[projectId]: {
						...updatedEntry,
					},
				}
				persistCockpitState(nextProjectState)

				const shouldDisplay =
					projectId === prev.currentProjectId &&
					updatedEntry.lastVisible &&
					updatedEntry.hasContent

				return {
					...prev,
					isCockpitVisible: shouldDisplay
						? true
						: projectId === prev.currentProjectId
						? prev.isCockpitVisible
						: prev.isCockpitVisible,
					cockpitProjectState: nextProjectState,
				}
			})
		},
		[persistCockpitState]
	)

	const markCockpitAutoOpened = useCallback(() => {
		setState((prev) => {
			const projectId = prev.currentProjectId
			if (!projectId) {
				return prev
			}
			const entry = prev.cockpitProjectState[projectId] ?? {
				lastVisible: prev.isCockpitVisible,
				autoOpened: false,
				hasContent: false,
			}
			if (entry.autoOpened && entry.lastVisible) {
				return prev
			}
			const updatedEntry = {
				...entry,
				lastVisible: true,
				autoOpened: true,
				hasContent: true,
			}
			const nextProjectState = {
				...prev.cockpitProjectState,
				[projectId]: updatedEntry,
			}
			persistCockpitState(nextProjectState)
			console.log("COCKPIT_TRACE:markCockpitAutoOpened", {
				projectId,
				updatedEntry,
			})
			return {
				...prev,
				isCockpitVisible: true,
				cockpitProjectState: nextProjectState,
			}
		})
	}, [persistCockpitState])

	// 使用 ref 来跟踪是否已经初始化，避免无限循环
	const initializedRef = useRef(false)
	const currentProjectRef = useRef<string | null>(null) // 初始化为null，确保第一次加载

	// 从 localStorage 恢复驾驶舱状态
	useEffect(() => {
		if (typeof window === "undefined") {
			return
		}
		const saved = localStorage.getItem(COCKPIT_STORAGE_KEY)
		if (!saved) {
			return
		}
		try {
			const parsed = JSON.parse(saved) as Record<
				string,
				Partial<{
					lastVisible: boolean
					autoOpened: boolean
					hasContent: boolean
				}>
			>
			const normalized = Object.entries(parsed).reduce<
				AppState["cockpitProjectState"]
			>((acc, [id, entry]) => {
				const lastVisible = Boolean(entry?.lastVisible)
				const autoOpened = Boolean(entry?.autoOpened)
				const hasContent =
					entry?.hasContent !== undefined
						? Boolean(entry.hasContent)
						: autoOpened
				acc[id] = {
					lastVisible,
					autoOpened,
					hasContent,
				}
				return acc
			}, {})
			setState((prev) => {
				const currentId = prev.currentProjectId
				let nextVisible = false

				if (currentId && currentId !== DEFAULT_PROJECT_ID) {
					const entry = normalized[currentId]
					// 只有在用户手动打开过且有内容时才显示驾驶舱
					// 对于新项目或默认项目，始终隐藏驾驶舱
					nextVisible = entry?.lastVisible === true && entry?.autoOpened === false && entry?.hasContent === true
				}

				return {
					...prev,
					cockpitProjectState: normalized,
					isCockpitVisible: nextVisible,
				}
			})
		} catch (error) {
			console.warn("恢复驾驶舱状态失败:", error)
		}
	}, [])

	// 初始化加载项目列表 - 只在完成首次健康检查后执行
	useEffect(() => {
		if (!hasChecked || initializedRef.current) {
			return
		}
		loadProjects()
		initializedRef.current = true
	}, [hasChecked, loadProjects])

	// 项目切换时加载对话列表
	useEffect(() => {
		// 等待首次健康检查完成
		if (!hasChecked) {
			return
		}
			const projectKey = state.currentProjectId
			const hasLoadedBefore =
				projectKey ? hasLoadedConversationsRef.current[projectKey] === true : false
			// 如果项目ID没有变化并且已经成功加载过，跳过
			if (currentProjectRef.current === state.currentProjectId && hasLoadedBefore) {
				return
			}

			const initializeData = async () => {
			try {
				setState((prev) => ({ ...prev, isLoading: true, error: null }))

				// 加载对话列表
				await loadConversations(state.currentProjectId)

				// 更新当前项目引用
				currentProjectRef.current = state.currentProjectId

				// 检查项目是否有资产内容
				const projectEntry = state.cockpitProjectState[state.currentProjectId]
				const hasContent = projectEntry?.hasContent || false
				const wasManuallyOpened = projectEntry?.lastVisible === true && projectEntry?.autoOpened === false

				// 对于新项目或没有资产的项目，确保驾驶舱是隐藏的
				// 只有用户手动打开过且有内容时才显示驾驶舱
				setState((prev) => ({
					...prev,
					projectStatus: "active",
					isLoading: false,
					isCockpitVisible: hasContent && wasManuallyOpened, // 有内容且用户手动打开过才显示
				}))
			} catch (error) {
				setState((prev) => ({
					...prev,
					error:
						error instanceof Error ? error.message : "初始化失败",
					isLoading: false,
					isCockpitVisible: false, // 出错时隐藏驾驶舱
				}))
			}
		}

		initializeData()
	}, [state.currentProjectId, projectService, loadConversations, hasChecked]) // 依赖项目ID和服务实例

	// 监听对话标题更新事件
	useEffect(() => {
		const unsubscribe = eventBus.on(
			"conversation:title-updated",
			(data: {
				conversationId: string
				title: string
				isAutoGenerated: boolean
			}) => {
				console.log("收到标题更新事件:", data)

				// 更新当前对话标题（如果是当前对话）
				if (data.conversationId === state.currentConversationId) {
					setState((prev) => ({
						...prev,
						conversationTitle: data.title,
					}))
				}

				// 更新conversations数组中的对话标题
					setState((prev) => {
						const nextConversations = prev.conversations.map((conv) =>
							conv.conversation_id === data.conversationId
								? { ...conv, title: data.title, name: data.title }
								: conv
						)
						if (prev.currentProjectId) {
							persistConversationsToStorage(prev.currentProjectId, nextConversations)
						}
						return {
							...prev,
							conversations: nextConversations,
						}
					})
			}
		)

		return unsubscribe
	}, [eventBus, state.currentConversationId])

	const actions: AppActions = {
		loadProjects,
		createProject,
		setCurrentProject,
		updateProject,
		deleteProject,
		loadConversations,
		createConversation,
		switchConversation,
		deleteConversation,
		setConversationTitle,
		loadConversationMessages,
		loadFiles,
		selectFile,
		toggleCockpit,
		setCockpitVisible,
		setCockpitPreviousSize,
		markCockpitAutoOpened,
		setCockpitHasContent,
		clearError,
}

	return [state, actions]
}
