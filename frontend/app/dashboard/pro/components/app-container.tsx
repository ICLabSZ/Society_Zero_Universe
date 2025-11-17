/** @format */

"use client"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter, usePathname } from "next/navigation"
import { DEFAULT_PROJECT_ID } from "@/app/dashboard/pro/lib/constants"
import {
	ResizablePanelGroup,
	ResizablePanel,
	ResizableHandle,
} from "@/components/ui/resizable"
import type { ImperativePanelHandle } from "react-resizable-panels"
import { ChatPanel } from "./chat-panel/chat-panel"
import { CanvasPanel } from "./canvas-panel/canvas-panel"
import { useAppStateContext } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { useEventBus } from "./core/event-bus"
import { createExperimentsAPI } from "@/app/dashboard/pro/lib/api/experiments"
import { createAgentSetsAPI } from "@/app/dashboard/pro/lib/api/agents-api"
import { createLogicsAPI } from "@/app/dashboard/pro/lib/api/logics-api"
import { getSchedule } from "@/app/dashboard/pro/lib/api/schedules"
import { getEnvironment, listEnvironments } from "@/src/lib/api/environmentAssets"
import type { ScheduleSpec } from "@/src/types/schedules"
import type { AgentSet, AgentSetSummary } from "@/app/dashboard/pro/types/agents"
import type { EnvAssetDetail, EnvAssetSummary } from "@/src/types/environments"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { useToast } from "@/hooks/use-toast"
import { LoadingDialog } from "@/components/ui/loading-dialog"
import { ProjectOnboarding } from "@/app/dashboard/pro/components/onboarding/project-onboarding"
import {
	ExperimentWorkflowModal,
	type ExperimentReviewData,
	type ExperimentSelections,
} from "@/app/dashboard/pro/components/experiments/experiment-workflow-modal"
import { getStoredModelSelection, isProjectOnboardingPending, markProjectOnboardingComplete, setStoredModelSelection } from "@/app/dashboard/pro/lib/project-preferences"

interface ExperimentWorkflowState {
	isOpen: boolean
	showPrerequisites: boolean
	missingAssets: string[]
	step: "select" | "review"
	selections: ExperimentSelections
	isPreparing: boolean
	isSubmitting: boolean
	reviewData: ExperimentReviewData | null
	preparedExperiment: {
		experimentId: string
		experimentName?: string
		steps?: number | null
		fileManifest?: Array<Record<string, unknown>>
		scheduleName?: string
		agentSetName?: string
		environmentName?: string
	} | null
}


const INITIAL_SELECTIONS: ExperimentSelections = {
	schedule: undefined,
	steps: 10,
}

function createInitialWorkflowState(): ExperimentWorkflowState {
	return {
		isOpen: false,
		showPrerequisites: false,
		missingAssets: [],
		step: "select",
		selections: { ...INITIAL_SELECTIONS },
		isPreparing: false,
		isSubmitting: false,
		reviewData: null,
		preparedExperiment: null,
	}
}


function extractLogicModuleNames(schedule: ScheduleSpec | Record<string, unknown>): string[] {
	const modules = new Set<string>()
	const anySchedule = schedule as any
	const declared = anySchedule?.dependencies?.logics
	if (Array.isArray(declared)) {
		for (const name of declared) {
			if (typeof name === "string" && name.trim()) {
				modules.add(name.trim())
			}
		}
	}
	if (Array.isArray(schedule.nodes)) {
		for (const node of schedule.nodes) {
			const operators = Array.isArray(node?.operators) ? node.operators : []
			for (const operator of operators) {
				const rawName = typeof operator?.name === "string" ? operator.name : null
				if (!rawName) continue
				if (rawName.startsWith("env.")) {
					continue
				}
				const [moduleName] = rawName.split(".", 1)
				if (moduleName && moduleName.trim()) {
					modules.add(moduleName.trim())
				}
			}
		}
	}
	return Array.from(modules)
}

function AppLayout({ showInitializingDialog = false }: { showInitializingDialog?: boolean }) {
	const { state, actions } = useAppStateContext()
	const router = useRouter()
	const pathname = usePathname()
	const cockpitPanelRef = useRef<ImperativePanelHandle>(null)
	const eventBus = useEventBus()
	const { toast } = useToast()
	const [isMounted, setIsMounted] = useState(false)
	const [showInitializing, setShowInitializing] = useState(false)
	const [workflowState, setWorkflowState] =
		useState<ExperimentWorkflowState>(createInitialWorkflowState)
	const [showOnboarding, setShowOnboarding] = useState(false)
	const [onboardingModelId, setOnboardingModelId] = useState<string | null>(null)

  const experimentsApi = useMemo(() => {
		if (!state.currentProjectId) {
			return null
		}
		try {
			return createExperimentsAPI(state.currentProjectId)
		} catch (error) {
			console.error("创建 ExperimentsAPI 失败:", error)
			return null
		}
  }, [state.currentProjectId])

	const agentSetsApi = useMemo(() => {
		if (!state.currentProjectId) {
			return null
		}
		return createAgentSetsAPI(state.currentProjectId)
	}, [state.currentProjectId])

	const logicsApi = useMemo(() => {
		if (!state.currentProjectId) {
			return null
		}
		return createLogicsAPI(state.currentProjectId)
	}, [state.currentProjectId])

	useEffect(() => {
		if (!state.currentProjectId || state.currentProjectId === DEFAULT_PROJECT_ID) {
			setShowOnboarding(false)
			setOnboardingModelId(null)
			return
		}
		const pending = isProjectOnboardingPending(state.currentProjectId)
		setShowOnboarding(pending)
		setOnboardingModelId(getStoredModelSelection(state.currentProjectId))
	}, [state.currentProjectId, state.projects])

	// 先定义：供后续回调依赖使用，避免在初始化前被访问
	const buildReviewData = useCallback(
		async (scheduleName: string): Promise<ExperimentReviewData | null> => {
			if (!state.currentProjectId || !agentSetsApi || !logicsApi) {
				return null
			}

			const loadAgentSetByIdentifier = async (identifier: string): Promise<AgentSet | null> => {
				try {
					// 先列出所有 agent sets，查找匹配的 ID 或 name
					const summaries: AgentSetSummary[] = await agentSetsApi.listSummaries()
					const matched = summaries.find((item) => item.id === identifier || item.name === identifier)
					if (!matched) {
						console.warn(`未找到 Agent Set: ${identifier}`)
						return null
					}
					// 使用找到的 ID 获取详情
					return await agentSetsApi.getSet(matched.id)
				} catch (error) {
					console.warn("加载 Agent Set 失败:", error)
					return null
				}
			}

			const loadEnvironmentByIdentifier = async (identifier: string): Promise<EnvAssetDetail | null> => {
				try {
					return await getEnvironment(state.currentProjectId, identifier)
				} catch (error) {
					// fallback to summary lookup
				}
				try {
					const summaries: EnvAssetSummary[] = await listEnvironments(state.currentProjectId)
					const matched = summaries.find((item) => item.name === identifier || item.id === identifier)
					if (!matched) {
						return null
					}
					return await getEnvironment(state.currentProjectId, matched.name)
				} catch (error) {
					console.warn("加载 Environment 失败:", error)
					return null
				}
			}

			const schedule = await getSchedule(state.currentProjectId, scheduleName)
			const dependencies = schedule.dependencies
			if (!dependencies) {
				throw new Error("该 Schedule 未声明 dependencies，无法解析关联资产。")
			}
			const agentSetId = dependencies.agent_set
			const environmentName = dependencies.environment
			if (!agentSetId || !environmentName) {
				throw new Error("Schedule 的 dependencies 未声明 agent_set 或 environment。")
			}

			const agentSet = await loadAgentSetByIdentifier(agentSetId)
			const environment = await loadEnvironmentByIdentifier(environmentName)

			const moduleNames = new Set<string>()
			if (Array.isArray(dependencies.logics)) {
				for (const moduleName of dependencies.logics) {
					if (typeof moduleName === "string" && moduleName.trim()) {
						moduleNames.add(moduleName.trim())
					}
				}
			}
			for (const moduleName of extractLogicModuleNames(schedule)) {
				moduleNames.add(moduleName)
			}

			const logicEntries: ExperimentReviewData["logics"] = []
			for (const moduleName of moduleNames) {
				try {
					const detail = await logicsApi.getModule(moduleName)
					logicEntries.push({
						moduleName,
						code: detail.code ?? "",
					})
				} catch (error: any) {
					logicEntries.push({
						moduleName,
						error: error?.message ?? `无法加载模块 ${moduleName}`,
					})
				}
			}

			return {
				schedule,
				agentSet,
				environment,
				logics: logicEntries,
			}
		},
		[agentSetsApi, logicsApi, state.currentProjectId]
	)

	const resetWorkflow = useCallback(() => {
		setWorkflowState(createInitialWorkflowState())
	}, [])

	const handleSelectionChange = useCallback(
		(field: keyof ExperimentSelections, value: string | number) => {
			setWorkflowState((prev) => {
				const nextSelections: ExperimentSelections = { ...prev.selections }
				if (field === "steps") {
					const numeric = typeof value === "number" ? value : Number(value)
					nextSelections.steps = Number.isFinite(numeric) ? numeric : 0
				} else if (typeof value === "string") {
					nextSelections[field] = value
				}
				return {
					...prev,
					selections: nextSelections,
					reviewData: field === "steps" ? prev.reviewData : null,
					preparedExperiment: null,
				}
			})
		},
		[]
	)

	const handleShowExperimentConfirmation = useCallback(
		(payload: Record<string, unknown> | undefined) => {
			const data = payload ?? {}
			const projectIdFromEvent =
				typeof data.projectId === "string" ? data.projectId : null
			if (
				projectIdFromEvent &&
				state.currentProjectId &&
				projectIdFromEvent !== state.currentProjectId
			) {
				console.warn(
					"忽略来自其它项目的实验确认事件",
					projectIdFromEvent,
					state.currentProjectId
				)
				return
			}

			const scheduleName =
				typeof data.scheduleName === "string" && data.scheduleName
					? data.scheduleName
					: undefined
			const agentSetName =
				typeof data.agentSetName === "string" && data.agentSetName
					? data.agentSetName
					: undefined
			const environmentName =
				typeof data.environmentName === "string" && data.environmentName
					? data.environmentName
					: undefined
			const experimentId =
				typeof data.experimentId === "string" && data.experimentId
					? data.experimentId
					: undefined
			const experimentName =
				typeof data.experimentName === "string" ? data.experimentName : undefined
			const rawSteps =
				typeof data.steps === "number" && Number.isFinite(data.steps)
					? data.steps
					: undefined
			const resolvedSteps =
				rawSteps && rawSteps > 0 ? rawSteps : INITIAL_SELECTIONS.steps

			if (!scheduleName || !experimentId || !state.currentProjectId) {
				console.warn("实验确认事件缺少必要信息，无法自动开启确认界面", data)
				return
			}

			const manifest = Array.isArray((data as any).fileManifest)
				? ((data as any).fileManifest as Array<Record<string, unknown>>)
				: undefined

			setWorkflowState({
				isOpen: true,
				showPrerequisites: false,
				missingAssets: [],
				step: "review",
				selections: {
					schedule: scheduleName,
					steps: resolvedSteps ?? 10,
				},
				isPreparing: true,
				isSubmitting: false,
				reviewData: null,
				preparedExperiment: {
					experimentId,
					experimentName,
					steps: resolvedSteps,
					fileManifest: manifest,
					scheduleName,
					agentSetName,
					environmentName,
				},
			})

			eventBus.emit("ui:ensure-cockpit-open")

			const load = async () => {
				try {
					const data = await buildReviewData(scheduleName)
					setWorkflowState((prev) => ({
						...prev,
						isPreparing: false,
						reviewData: data,
					}))
				} catch (error: any) {
					console.error("通过 Agent 准备实验预览失败:", error)
					toast({
						variant: "destructive",
						description: error?.message ?? "准备实验预览失败",
					})
					setWorkflowState((prev) => ({
						...prev,
						isPreparing: false,
						reviewData: null,
					}))
				}
			}
			void load()
		},
		[buildReviewData, eventBus, state.currentProjectId, toast]
	)

	const handleBackToSelect = useCallback(() => {
		setWorkflowState((prev) => ({
			...prev,
			step: "select",
			isPreparing: false,
			isSubmitting: false,
			reviewData: null,
			preparedExperiment: null,
		}))
	}, [])


	const handlePreparePreview = useCallback(async () => {
		const scheduleName = workflowState.selections.schedule
		if (!scheduleName) {
			toast({
				variant: "destructive",
				description: "请先选择一个 Schedule。",
			})
			return
		}
		setWorkflowState((prev) => ({
			...prev,
			step: "review",
			isPreparing: true,
			reviewData: null,
			preparedExperiment: null,
		}))
		try {
			const data = await buildReviewData(scheduleName)
			setWorkflowState((prev) => ({
				...prev,
				isPreparing: false,
				reviewData: data,
				preparedExperiment: prev.preparedExperiment,
			}))
		} catch (error: any) {
			console.error("准备实验预览失败:", error)
			toast({
				variant: "destructive",
				description: error?.message ?? "准备实验预览失败",
			})
			setWorkflowState((prev) => ({
				...prev,
				step: "select",
				isPreparing: false,
				reviewData: null,
				preparedExperiment: null,
			}))
		}
	}, [buildReviewData, toast, workflowState.selections.schedule])

	const handleConfirmExperiment = useCallback(async () => {
		if (!experimentsApi || !workflowState.selections.schedule) {
			return
		}
		const scheduleName = workflowState.selections.schedule
		const steps =
			workflowState.selections.steps && workflowState.selections.steps > 0
				? workflowState.selections.steps
				: 10
		setWorkflowState((prev) => ({ ...prev, isSubmitting: true }))
		try {
			if (workflowState.preparedExperiment?.experimentId) {
				const prepared = workflowState.preparedExperiment
				const experimentId = prepared.experimentId
				const experimentName = prepared.experimentName || experimentId

				const runTask = await experimentsApi.runExperiment(experimentId, steps)

				toast({
					description: `实验 ${experimentName} 已启动运行`,
				})

				resetWorkflow()
				eventBus.emit("canvas:open-experiment", {
					experimentId: runTask.experimentId,
					experimentName: runTask.experimentName || experimentName,
					status: "running",
				})
				eventBus.emit("experiments:refresh", { experimentId })
				const agentSetLabel =
					workflowState.reviewData?.agentSet?.version?.name ||
					prepared.agentSetName ||
					"未指定"
				const environmentLabel =
					workflowState.reviewData?.environment?.name ||
					prepared.environmentName ||
					"未指定"
				// 注释掉自动发送消息功能	
				// eventBus.emit("chat:send-message-and-focus", {
				// 	message: `实验 ${experimentName} 已创建并启动，Schedule 为 ${scheduleName}，Agent Set 使用 ${agentSetLabel}，Environment 使用 ${environmentLabel}，运行步数 ${steps}。请结合后续运行结果给出建议。`,
				// })
				return
			}

			const payload = {
				schedule_name: scheduleName,
				experiment_name: scheduleName,
				steps,
			}
			const { experimentId, experimentName } =
				await experimentsApi.createExperiment(payload)
			const runTask = await experimentsApi.runExperiment(experimentId, steps)

			toast({
				description: `实验 ${experimentName || experimentId} 已启动运行`,
			})

			resetWorkflow()
			eventBus.emit("canvas:open-experiment", {
				experimentId: runTask.experimentId,
				experimentName: runTask.experimentName || experimentName || experimentId,
				status: "running",
			})
			eventBus.emit("experiments:refresh", { experimentId })
			const agentSetLabel = workflowState.reviewData?.agentSet?.version?.name || "未指定"
			const environmentLabel = workflowState.reviewData?.environment?.name || "未指定"
			// 注释掉自动发送消息功能
			// eventBus.emit("chat:send-message-and-focus", {
			// 	message: `实验 ${experimentName || experimentId} 已创建并启动，Schedule 为 ${scheduleName}，Agent Set 使用 ${agentSetLabel}，Environment 使用 ${environmentLabel}，运行步数 ${steps}。请结合后续运行结果给出建议。`,
			// })
		} catch (error: any) {
			console.error("创建并运行实验失败:", error)
			toast({
				variant: "destructive",
				description: error?.message ?? "创建并运行实验失败",
			})
		} finally {
			setWorkflowState((prev) => ({ ...prev, isSubmitting: false }))
		}
	}, [eventBus, experimentsApi, resetWorkflow, toast, workflowState.preparedExperiment, workflowState.reviewData, workflowState.selections.schedule, workflowState.selections.steps])

	const handleAskAIForAssets = useCallback(() => {
		if (workflowState.missingAssets.length === 0) {
			return
		}
		const readable = workflowState.missingAssets.join("、")
		const message = `当前项目缺少实验所需资产：${readable}。请帮我创建这些资产并告知名称。`
		eventBus.emit("chat:send-message-and-focus", { message })
		setWorkflowState((prev) => ({ ...prev, showPrerequisites: false }))
	}, [eventBus, workflowState.missingAssets])

	const handleOpenWorkflow = useCallback(async () => {
		if (!experimentsApi) {
			toast({
				variant: "destructive",
				description: "当前项目不可用，无法创建实验。",
			})
			return
		}
		try {
			const prerequisites = await experimentsApi.checkPrerequisites()
			const missing: string[] = []
			if (!prerequisites.has_schedules) missing.push("Schedule")
			if (!prerequisites.has_agent_sets) missing.push("Agent Set")
			if (!prerequisites.has_environments) missing.push("Environment")
			if (missing.length > 0) {
				setWorkflowState((prev) => ({
					...prev,
					missingAssets: missing,
					showPrerequisites: true,
				}))
				return
			}
			eventBus.emit("ui:ensure-cockpit-open")
			setWorkflowState({
				...createInitialWorkflowState(),
				isOpen: true,
			})
		} catch (error: any) {
			console.error("检查实验前置条件失败:", error)
			toast({
				variant: "destructive",
				description: error?.message ?? "检查实验前置条件失败",
			})
		}
	}, [eventBus, experimentsApi, toast])

	const handleTrialRun = useCallback(async () => {
		if (!experimentsApi) {
			return
		}
		const scheduleName =
			workflowState.preparedExperiment?.scheduleName ||
			workflowState.selections.schedule
		if (!scheduleName) {
			return
		}
		setWorkflowState((prev) => ({ ...prev, isSubmitting: true }))
		try {
			const { experimentId, experimentName } = await experimentsApi.createTrailRun(
				scheduleName,
				{ maxAgents: 3, steps: 1 }
			)
			const runTask = await experimentsApi.runExperiment(experimentId)
			toast({
				description: `Trial Run ${experimentName || experimentId} 已启动`,
			})
			resetWorkflow()
			eventBus.emit("canvas:open-experiment", {
				experimentId: runTask.experimentId,
				experimentName: runTask.experimentName || experimentName || experimentId,
				status: "running",
			})
			eventBus.emit("experiments:refresh", { experimentId })
		} catch (error: any) {
			console.error("Trial Run 启动失败:", error)
			toast({
				variant: "destructive",
				description: error?.message ?? "Trial Run 启动失败",
			})
		} finally {
			setWorkflowState((prev) => ({ ...prev, isSubmitting: false }))
		}
	}, [
		eventBus,
		experimentsApi,
		resetWorkflow,
		toast,
		workflowState.preparedExperiment,
		workflowState.selections.schedule,
	])


	const handleCompleteOnboarding = useCallback(
		async ({ projectName, modelId }: { projectName: string; modelId: string }) => {
			if (!state.currentProjectId) {
				throw new Error("当前没有可配置的项目")
			}
			const projectId = state.currentProjectId
			const trimmedName = projectName.trim()
			if (
				trimmedName &&
				trimmedName !== (state.currentProjectName?.trim() ?? "")
			) {
				try {
					await actions.updateProject(projectId, { name: trimmedName })
				} catch (error: any) {
					// 项目名称重复错误
					toast({
						variant: "destructive",
						title: "项目名称设置失败",
						description: error?.message || "无法设置项目名称",
					})
					throw error
				}
			}
			setStoredModelSelection(projectId, modelId)
			markProjectOnboardingComplete(projectId)
			setShowOnboarding(false)
			setOnboardingModelId(modelId)
			await handleOpenWorkflow()
		},
		[actions, handleOpenWorkflow, state.currentProjectId, state.currentProjectName, toast]
	)

	const handleCancelOnboarding = useCallback(async () => {
		console.log("🔍 handleCancelOnboarding called");
		console.log("🔍 currentProjectId:", state.currentProjectId);
		console.log("🔍 DEFAULT_PROJECT_ID:", DEFAULT_PROJECT_ID);

		if (!state.currentProjectId || state.currentProjectId === DEFAULT_PROJECT_ID) {
			console.log("🔍 Jumping to /dashboard/pro (no project case)");
			router.push("/dashboard/pro")
			return
		}
		const projectId = state.currentProjectId
		try {
			await actions.deleteProject(projectId)
			toast({
				title: "已取消创建新项目",
				description: "项目已从列表中移除。",
			})
		} catch (error: any) {
			toast({
				variant: "destructive",
				title: "取消创建失败",
				description: error?.message ?? "无法删除刚创建的项目，请稍后重试。",
			})
		} finally {
			console.log("🔍 Jumping to /dashboard/pro (after deletion)");
			router.push("/dashboard/pro")
		}
	}, [actions, router, state.currentProjectId, toast])


  // Trial Run 入口已集成到实验模态框，顶部按钮暂时屏蔽

	useEffect(() => {
		const unsubscribe = eventBus.on(
			"show_experiment_confirmation",
			(data: Record<string, unknown>) => {
				handleShowExperimentConfirmation(data)
			}
		)
		return unsubscribe
	}, [eventBus, handleShowExperimentConfirmation])

	useEffect(() => {
		const unsubscribe = eventBus.on("experiments:open-workflow", () => {
			void handleOpenWorkflow()
		})
		return unsubscribe
	}, [eventBus, handleOpenWorkflow])

	useEffect(() => {
		setIsMounted(true)
	}, [])

	// 管理初始化对话框的显示
	useEffect(() => {
		if (showInitializingDialog) {
			setShowInitializing(true)

			// 设置超时来隐藏对话框
			const timer = setTimeout(() => {
				setShowInitializing(false)
			}, 2000) // 2秒后自动关闭

			// 监听项目状态变化，当项目变为active时提前关闭
			const checkProjectStatus = () => {
				if (state.projectStatus === "active" && state.currentProjectId) {
					setShowInitializing(false)
					clearTimeout(timer)
				}
			}

			const interval = setInterval(checkProjectStatus, 100)

			return () => {
				clearTimeout(timer)
				clearInterval(interval)
			}
		}

		// 如果标识为已有项目或项目已激活，立即关闭对话框
		setShowInitializing(false)
	}, [showInitializingDialog, state.projectStatus, state.currentProjectId])

	useEffect(() => {
		const isProProjectsPage = pathname === "/dashboard/pro"
		const isBasicProjectsPage = pathname === "/dashboard/basic"
		const isProjectsPage = isProProjectsPage || isBasicProjectsPage || pathname === "/projects"
		const isProjectDetail = pathname.startsWith("/dashboard/pro/project/") || pathname.startsWith("/dashboard/basic/project/") || pathname.startsWith("/project/")
		const hasActiveProject =
			state.currentProjectId && state.currentProjectId !== DEFAULT_PROJECT_ID

		if (!hasActiveProject && !isProjectsPage && !isProjectDetail) {
			console.log("🔍 useEffect redirecting to /dashboard/pro (no active project)")
			router.replace("/dashboard/pro")
		}
	}, [pathname, router, state.currentProjectId])

	const openCockpit = useCallback(
		(targetSize?: number, options?: { source?: "manual" | "auto" }) => {
			const panel = cockpitPanelRef.current
			const size = targetSize ?? state.cockpitPreviousSize ?? 60

			console.log("COCKPIT_TRACE:openCockpit", {
				projectId: state.currentProjectId,
				source: options?.source ?? "unknown",
				size,
			})

			if (panel) {
				panel.expand(size)
			}

			actions.setCockpitPreviousSize(size)
			actions.setCockpitVisible(true)

			if (options?.source === "manual") {
				// 用户手动打开，标记为用户主动行为
				actions.setCockpitHasContent(state.currentProjectId || "", true)
			} else {
				// 自动打开（如AI生成资产时）
				actions.markCockpitAutoOpened()
			}
		},
		[actions, state.cockpitPreviousSize, state.currentProjectId]
	)

	const closeCockpit = useCallback(() => {
		const panel = cockpitPanelRef.current
		if (!panel) return

		const currentSize = panel.getSize()
		if (currentSize > 0) {
			actions.setCockpitPreviousSize(currentSize)
		}

		panel.collapse()
		actions.setCockpitVisible(false)
	}, [actions])

	// 处理驾驶舱切换
	const handleToggleCockpit = () => {
		if (state.isCockpitVisible) {
			closeCockpit()
		} else {
			openCockpit(undefined, { source: "manual" })
		}
	}

	useEffect(() => {
		const unsubscribe = eventBus.on("ui:ensure-cockpit-open", () => {
			console.log("COCKPIT_TRACE:event:ui:ensure-cockpit-open", {
				projectId: state.currentProjectId,
			})
			openCockpit(undefined, { source: "auto" })
		})

		return unsubscribe
	}, [eventBus, openCockpit])

	useEffect(() => {
		const panel = cockpitPanelRef.current
		if (!panel) {
			return
		}

		if (state.isCockpitVisible) {
			const targetSize = state.cockpitPreviousSize || 60
			if (panel.isCollapsed()) {
				panel.expand(targetSize)
			} else {
				panel.resize(targetSize)
			}
		} else if (!panel.isCollapsed()) {
			const currentSize = panel.getSize()
			if (currentSize > 0) {
				actions.setCockpitPreviousSize(currentSize)
			}
			panel.collapse()
		}
	}, [actions, state.cockpitPreviousSize, state.isCockpitVisible])

	if (state.currentProjectId && state.currentProjectId !== DEFAULT_PROJECT_ID) {
		if (!isMounted) {
			return (
				<div className='h-screen bg-background text-foreground font-sans flex items-center justify-center'>
					<p>加载中...</p>
				</div>
			)
		}

		return (
			<div className='h-screen bg-background text-foreground font-sans flex flex-col'>
				{showOnboarding ? (
					<div className='flex-1 flex'>
						<ProjectOnboarding
							initialProjectName={state.currentProjectName || ""}
							initialModelId={onboardingModelId}
							onSubmit={handleCompleteOnboarding}
							onCancel={handleCancelOnboarding}
						/>
					</div>
				) : (
					<ResizablePanelGroup
						direction='horizontal'
						className='h-full flex-1'
					>
						{/* 左侧对话面板 */}
						<ResizablePanel
							defaultSize={50}
							minSize={30}
						>
							<ChatPanel onToggleCockpit={handleToggleCockpit} />
						</ResizablePanel>

						{/* 中间分割线 */}
						<ResizableHandle className='w-2 bg-slate-200 hover:bg-slate-400 transition-colors border-l-2 border-r-2 border-transparent hover:border-slate-500' withHandle />

						{/* 右侧驾驶舱面板 */}
						<ResizablePanel
							ref={cockpitPanelRef}
							defaultSize={
								state.isCockpitVisible
									? state.cockpitPreviousSize ?? 60
									: 0
							}
							minSize={0}
							maxSize={70}
							collapsible={true}
							collapsedSize={0}
							onResize={(size, prevSize) => {
								// 只在未折叠状态下记录宽度（size > 5 避免折叠过程中的极小值）
								if (size > 5 && prevSize !== undefined) {
									actions.setCockpitPreviousSize(size)
								}
								// 拖动到 0 宽时视为折叠
								actions.setCockpitVisible(size > 0)
							}}
							onCollapse={() => actions.setCockpitVisible(false)}
							onExpand={() => actions.setCockpitVisible(true)}
							className="overflow-y-auto"
						>
							<CanvasPanel />
						</ResizablePanel>
					</ResizablePanelGroup>
				)}


				{state.currentProjectId && (
					<ExperimentWorkflowModal
						projectId={state.currentProjectId}
						isOpen={workflowState.isOpen}
						step={workflowState.step}
						selections={workflowState.selections}
						onSelectionChange={handleSelectionChange}
						onClose={resetWorkflow}
						onNext={handlePreparePreview}
						onBack={handleBackToSelect}
						onConfirm={handleConfirmExperiment}
						onTrialRun={handleTrialRun}
						isPreparing={workflowState.isPreparing}
						isSubmitting={workflowState.isSubmitting}
						assetPreviewLoading={workflowState.isPreparing}
						assetPreviewError={null}
						reviewData={workflowState.reviewData}
					/>
				)}
				<AlertDialog
					open={workflowState.showPrerequisites}
					onOpenChange={(open) =>
						setWorkflowState((prev) => ({
							...prev,
							showPrerequisites: open,
						}))
					}
				>
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>资产尚未准备就绪</AlertDialogTitle>
							<AlertDialogDescription>
								要创建实验，需要具备以下资产：
								{workflowState.missingAssets.join("、")}。请先补齐缺失的资产。
							</AlertDialogDescription>
						</AlertDialogHeader>
						<AlertDialogFooter>
							<AlertDialogCancel>稍后再说</AlertDialogCancel>
							<AlertDialogAction onClick={handleAskAIForAssets}>
								请 AI 帮忙
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>

				{/* 初始化对话框 */}
				<LoadingDialog
					open={showInitializing}
					title="正在创建新项目"
					description="请稍候，系统正在为您准备中..."
				/>
			</div>
		)
	}

	return (
		<div className='h-screen bg-background text-foreground font-sans flex items-center justify-center'>
			<p>加载中...</p>
		</div>
	)
}

export function AppContainer({ initialProjectId }: { initialProjectId?: string }) {
	const { state, actions } = useAppStateContext()
	const eventBus = useEventBus()
	const [hasInitializedProject, setHasInitializedProject] = useState(false)
	const [isExistingProject, setIsExistingProject] = useState(false) // 是否为现有项目

	// 检查URL参数标识是否为现有项目
	useEffect(() => {
		if (typeof window !== 'undefined') {
			const urlParams = new URLSearchParams(window.location.search)
			const existingProjectFlag = urlParams.get('existingProject')
			const isExisting = existingProjectFlag === 'true'
			console.log(`AppContainer: Existing project flag: ${isExisting}`)
			setIsExistingProject(isExisting)
		}
	}, [])

	useEffect(() => {
		console.log(`AppContainer useEffect: initialProjectId=${initialProjectId}, state.currentProjectId=${state.currentProjectId}`);
		if (
			initialProjectId &&
			initialProjectId !== DEFAULT_PROJECT_ID &&
			initialProjectId !== state.currentProjectId
		) {
			console.log(`AppContainer: Calling setCurrentProject with ${initialProjectId}`);
			actions.setCurrentProject(initialProjectId)
			setHasInitializedProject(false) // 重置初始化标记
		}
	}, [actions, initialProjectId, state.currentProjectId])

	// 当项目切换完成且状态变为active时，标记为已初始化
	useEffect(() => {
		if (
			initialProjectId &&
			state.currentProjectId === initialProjectId &&
			state.projectStatus === "active" &&
			!hasInitializedProject
		) {
			console.log(`AppContainer: Project ${initialProjectId} is now active`);
			setHasInitializedProject(true)
		}
	}, [initialProjectId, state.currentProjectId, state.projectStatus, hasInitializedProject])

	// 处理URL参数中的experimentId，自动打开对应实验
	useEffect(() => {
		// 只有在项目已经加载完成后才处理实验ID
		if (!state.currentProjectId || state.currentProjectId === DEFAULT_PROJECT_ID) {
			return
		}

		// 从URL参数中获取experimentId
		if (typeof window !== 'undefined') {
			const urlParams = new URLSearchParams(window.location.search)
			const experimentId = urlParams.get('experimentId')

			if (experimentId) {
				console.log(`AppContainer: Found experimentId in URL: ${experimentId}`)

				// 延迟一下确保界面完全加载
				const timer = setTimeout(() => {
					// 发送事件打开实验视图
					eventBus.emit("canvas:open-experiment", {
						experimentId: experimentId,
						experimentName: `实验 ${experimentId}`,
						status: "unknown" // 状态会由实验视图自行获取
					})

					// 确保驾驶舱打开以显示实验
					eventBus.emit("ui:ensure-cockpit-open")

					// 清理URL参数，避免重复触发
					const newUrl = new URL(window.location.href)
					newUrl.searchParams.delete('experimentId')
					window.history.replaceState({}, '', newUrl.toString())
				}, 1000) // 延迟1秒确保界面完全初始化

				return () => clearTimeout(timer)
			}
		}
	}, [state.currentProjectId, eventBus])

	// 检查是否需要显示初始化对话框
	// 只有当是新创建的项目且没有标识为现有项目时才显示初始化对话框
	const shouldShowInitializing = !!(
		initialProjectId &&
		initialProjectId !== DEFAULT_PROJECT_ID &&
		!isExistingProject && // URL参数标识不是现有项目
		state.projectStatus !== "active" // 项目未激活
	)

	return <AppLayout showInitializingDialog={shouldShowInitializing} />
}
