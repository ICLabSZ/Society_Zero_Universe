/** @format */

"use client"

import type React from "react"
import { useState, useEffect, useRef, useMemo } from "react"
import { useTheme } from "next-themes"
import {
	X,
	Code,
	Terminal,
	Circle,
	ChevronLeft,
	ChevronRight,
	MoreHorizontal,
	Settings,
	Sun,
	Moon,
	Users,
	Globe,
	Calendar,
	FileCode,
	FlaskConical,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useEventBus } from "../core/event-bus"
import { useTabHistory } from "./tab-history-manager"
// import { ModelManagementDialog } from "../modals/model-management-dialog" // 已移除 - 使用我的模型页面

interface Tab {
	id: string
	title: string
	type: string
	icon: React.ReactNode
	props: Record<string, any>
	hasUnsavedChanges?: boolean
	isRunning?: boolean
}

export function EnhancedTabBar() {
    const [tabs, setTabs] = useState<Tab[]>([
		// {
		// 	id: "welcome",
		// 	title: "Welcome",
		// 	type: "EnhancedWelcome",
		// 	icon: <LayoutGrid className='w-3 h-3' />,
		// 	props: {},
		// },
		// {
		// 	id: "markdown-demo",
		// 	title: "README.md",
		// 	type: "MarkdownEditor",
		// 	icon: <FileText className='w-3 h-3' />,
		// 	props: {
		// 		content:
		// 			"# Project Documentation\n\nThis is a sample markdown file for testing the editor.",
		// 	},
		// },
		// {
		// 	id: "code-demo",
		// 	title: "App.tsx",
		// 	type: "CodeEditor",
		// 	icon: <Code className='w-3 h-3' />,
		// 	props: {
		// 		content:
		// 			"import React from 'react'\n\nfunction App() {\n  return <div>Hello World</div>\n}",
		// 		filename: "App.tsx",
		// 	},
		// },
		// {
		// 	id: "terminal-demo",
		// 	title: "Terminal",
		// 	type: "Terminal",
		// 	icon: <Terminal className='w-3 h-3' />,
		// 	props: {},
		// 	isRunning: true,
		// },
	])
	// 默认激活 Agents 页签
	const [activeTab, setActiveTab] = useState<string | null>(null)
	const [scrollPosition, setScrollPosition] = useState(0)
	const [canScrollLeft, setCanScrollLeft] = useState(false)
	const [canScrollRight, setCanScrollRight] = useState(false)
	const [isSplitView, setIsSplitView] = useState(false)
	const [navigationMode, setNavigationMode] = useState<"assets" | "experiments" | "default">("default") // 新增导航模式状态
	const [currentAssetType, setCurrentAssetType] = useState<"agents" | "environments" | "logics" | "schedules">("agents") // 当前选中的资产类型

		// const [modelDialogOpen, setModelDialogOpen] = useState(false) // 已移除 - 使用我的模型页面

	const eventBus = useEventBus()
	const { history, currentIndex, projectId } = useTabHistory()
	const { theme, setTheme } = useTheme()
	const didRestoreForProject = useRef<string | null>(null)
	const activeProjectRef = useRef(projectId)
	const [isMobile, setIsMobile] = useState(false)
	const [mounted, setMounted] = useState(false)

	// 检测是否为移动端和确保组件已挂载
	useEffect(() => {
		const checkMobile = () => {
			setIsMobile(window.innerWidth < 640)
		}

		checkMobile()
		setMounted(true)
		window.addEventListener('resize', checkMobile)
		return () => window.removeEventListener('resize', checkMobile)
	}, [])

	useEffect(() => {
		if (activeProjectRef.current !== projectId) {
			setTabs([])
			setActiveTab(null)
			setNavigationMode("default") // 重置导航模式为默认
			setCurrentAssetType("agents") // 重置资产类型
			activeProjectRef.current = projectId
			didRestoreForProject.current = null
		}
	}, [projectId])

	useEffect(() => {
		const unsubscribe = eventBus.on(
			"canvas:activate-tab",
			(data: { tabId?: string; viewType?: string; props?: Record<string, unknown> }) => {
				if (!data?.tabId) {
					return
				}

				// 特殊处理 project-assets 虚拟标签
				if (data.tabId === "project-assets" && data.props?.assetType) {
					const assetType = data.props.assetType as "agents" | "environments" | "logics" | "schedules"

					// 1. 设置导航模式为 assets
					setNavigationMode("assets")

					// 2. 设置当前资产类型
					setCurrentAssetType(assetType)

					// 3. 激活对应的具体标签
					setActiveTab(assetType)

					// 4. 触发视图切换
					eventBus.emit("canvas:switch-view", {
						tabId: assetType,
						type: "ProjectAssets", // 仍然使用 ProjectAssets 视图
						props: data.props ?? {},
					})
					return
				}

				setActiveTab(data.tabId)
				if (data.viewType) {
					eventBus.emit("canvas:switch-view", {
						tabId: data.tabId,
						type: data.viewType,
						props: data.props ?? {},
					})
				}
			},
		)

		return unsubscribe
	}, [eventBus])

	// 监听导航模式切换事件
	useEffect(() => {
		const unsubscribe = eventBus.on(
			"canvas:set-navigation-mode",
			(data: { mode: "assets" | "experiments" | "default"; assetType?: "agents" | "environments" | "logics" | "schedules" }) => {
				setNavigationMode(data.mode)
				// 切换到资产模式时，清除实验相关的动态标签
				if (data.mode === "assets") {
					if (data.assetType) {
						setCurrentAssetType(data.assetType)
					}
					setTabs((prev) => prev.filter((tab) => !tab.id.startsWith("experiment-")))
					if (activeTab?.startsWith("experiment-")) {
						setActiveTab(data.assetType ?? currentAssetType)
					}
				} else if (data.mode === "experiments") {
					setActiveTab(null)
				}
			}
		)

		return () => {
			unsubscribe?.()
		}
	}, [eventBus, activeTab, currentAssetType])

	
	// 监听资产类型切换事件
	useEffect(() => {
		const unsubscribe = eventBus.on("canvas:set-asset-type", (data: { assetType: "agents" | "environments" | "logics" | "schedules" }) => {
			setCurrentAssetType(data.assetType)
		})

		return unsubscribe
	}, [eventBus])

	// 监听关闭标签事件
	useEffect(() => {
		const unsubscribe = eventBus.on("canvas:close-tab", (data: { tabId: string }) => {
			setTabs((prev) => prev.filter((tab) => tab.id !== data.tabId))
			// 如果关闭的是当前激活的标签，清除激活状态
			if (activeTab === data.tabId) {
				setActiveTab(null)
			}
		})

		return unsubscribe
	}, [eventBus, activeTab])

	// On initial load, restore the last view from history
	useEffect(() => {
		if (didRestoreForProject.current === projectId) {
			return
		}

		if (history.length > 0 && currentIndex >= 0 && currentIndex < history.length) {
			const lastView = history[currentIndex]
			if (lastView) {
				didRestoreForProject.current = projectId
				eventBus.emit("canvas:switch-view", {
					tabId: lastView.tabId,
					type: lastView.viewType,
					props: lastView.props,
				})
				setActiveTab(lastView.tabId)
				return
			}
		}

		// 不再默认加载项目资产，等待用户主动点击
		didRestoreForProject.current = projectId
	}, [eventBus, history, currentIndex, projectId])

	// 在assets模式下，确保当前资产类型的标签被激活
	useEffect(() => {
		if (navigationMode === "assets") {
			console.log("Assets模式，设置激活标签为:", currentAssetType)
			setActiveTab(currentAssetType)
		}
	}, [navigationMode, currentAssetType])

	// 确保导航模式一致性：当activeTab是资产类型时，强制切换到assets模式
	useEffect(() => {
		const assetTabs = ["agents", "environments", "logics", "schedules"]
		if (assetTabs.includes(activeTab || "") && navigationMode !== "assets") {
			setNavigationMode("assets")
		}
	}, [activeTab, navigationMode])

	// 确保实验模式下主页标签始终存在
	useEffect(() => {
		if (navigationMode === "experiments" && activeTab?.startsWith("experiment-")) {
			// 当激活实验标签时，确保主页标签不被移除
			// 这里不需要强制操作，因为主页标签是fixedTabs的一部分
		}
	}, [navigationMode, activeTab])

	// 确保导航模式正确性：当导航模式变化时，检查并调整activeTab
	useEffect(() => {
		const assetTabs = ["agents", "environments", "logics", "schedules"]

		if (navigationMode === "assets" && !assetTabs.includes(activeTab || "")) {
			setActiveTab("agents")
		}

		if (navigationMode === "experiments") {
			// 在实验模式下，主页标签始终存在
			// 如果激活的不是主页标签且不是实验标签，则激活主页标签
			if (activeTab !== "experiments-home" && !activeTab?.startsWith("experiment-")) {
				setActiveTab("experiments-home")
			}
		}

		if (navigationMode === "default") {
			setActiveTab(null)
		}
	}, [navigationMode, activeTab, tabs])

	const isCompactTabLayout = mounted && isMobile

	// Fixed zone tabs - 根据导航模式动态生成
	const fixedTabs = useMemo(() => {
		switch (navigationMode) {
			case "assets":
				// 资产模式：显示四个资产类型标签
				return [
					{
						id: "agents",
						title: "智能体",
						icon: <Users className='w-4 h-4' />,
						type: "ProjectAssets",
					},
					{
						id: "environments",
						title: "模拟空间",
						icon: <Globe className='w-4 h-4' />,
						type: "ProjectAssets",
					},
					{
						id: "logics",
						title: "控制逻辑",
						icon: <FileCode className='w-4 h-4' />,
						type: "ProjectAssets",
					},
					{
						id: "schedules",
						title: "实验流程",
						icon: <Calendar className='w-4 h-4' />,
						type: "ProjectAssets",
					},
				]
			case "experiments":
				// 实验模式：显示主页标签
				return [
					{
						id: "experiments-home",
						title: "项目实验",
						icon: <FlaskConical className='w-4 h-4' />,
						type: "ExperimentsHome",
					},
				]
			case "default":
			default:
				// 默认模式：只显示动态标签（实验标签等），不显示固定的项目资产和项目实验标签
				return []
		}
	}, [navigationMode])

	useEffect(() => {
		const unsubscribe = eventBus.on("canvas:open-file", (data) => {
			const existingTab = tabs.find(
				(tab) => tab.props.filename === data.filename
			)
			if (existingTab) {
				setActiveTab(existingTab.id)
				return
			}

			const newTab: Tab = {
				id: Date.now().toString(),
				title: data.filename.split("/").pop() || data.filename,
				type:
					data.filename.endsWith(".tsx") ||
					data.filename.endsWith(".ts")
						? "CodeEditor"
						: "MarkdownEditor",
				icon: <Code className='w-3 h-3' />,
				props: { content: data.content, filename: data.filename },
			}

			setTabs((prev) => [...prev, newTab])
			setActiveTab(newTab.id)
		})

		return unsubscribe
	}, [eventBus, tabs])

	useEffect(() => {
		const unsubscribe = eventBus.on(
			"canvas:open-experiment",
			(data: { experimentId?: string; experimentName?: string; status?: string } | undefined) => {
				if (!data?.experimentId) {
					return
				}
				const tabId = `experiment-${data.experimentId}`
				const resolvedName =
					typeof data.experimentName === "string" && data.experimentName.trim()
						? data.experimentName.trim()
						: data.experimentId

				// 当打开具体实验时，保持实验模式以显示主页标签
				// eventBus.emit("canvas:set-navigation-mode", { mode: "default" })

				setTabs((prev) => {
					const existing = prev.find((tab) => tab.id === tabId)
					if (existing) {
						return prev.map((tab) =>
							tab.id === tabId
								? {
										...tab,
										title: resolvedName,
										isRunning: data.status === "running" ? true : tab.isRunning,
										props: {
											...tab.props,
											experimentId: data.experimentId,
											experimentName: resolvedName,
										},
								  }
								: tab
						)
					}
					const newTab: Tab = {
						id: tabId,
						title: resolvedName,
						type: "ExperimentView",
						icon: <FlaskConical className='w-3 h-3' />,
						props: {
							experimentId: data.experimentId,
							experimentName: resolvedName,
						},
						isRunning: data.status === "running",
					}
					return [...prev, newTab]
				})

				setActiveTab(tabId)
				eventBus.emit("canvas:switch-view", {
					tabId,
					type: "ExperimentView",
					props: {
						experimentId: data.experimentId,
						experimentName: resolvedName,
					},
				})
			}
		)

		return unsubscribe
	}, [eventBus])

	const closeTab = (tabId: string, e?: React.MouseEvent) => {
		e?.stopPropagation()

		const remainingTabIds = tabs
			.filter((tab) => tab.id !== tabId)
			.map((tab) => tab.id)

		// 发送标签关闭事件，包含剩余标签信息
		eventBus.emit("canvas:tab-closed", {
			closedTabId: tabId,
			remainingTabs: remainingTabIds,
		})

		setTabs((prev) => prev.filter((tab) => tab.id !== tabId))

		// 不在这里设置 activeTab，让历史管理器处理
	}

	const addTerminal = () => {
		const newTab: Tab = {
			id: `terminal-${Date.now()}`,
			title: "Terminal",
			type: "Terminal",
			icon: <Terminal className='w-3 h-3' />,
			props: {},
			isRunning: true,
		}

		setTabs((prev) => [...prev, newTab])
		setActiveTab(newTab.id)
	}

	const handleTabClick = (tabId: string, type: string) => {
		setActiveTab(tabId)

		// 如果是资产模式下的标签点击，更新资产类型
		if (navigationMode === "assets" && ["agents", "environments", "logics", "schedules"].includes(tabId)) {
			const assetType = tabId as "agents" | "environments" | "logics" | "schedules"
			setCurrentAssetType(assetType)
			eventBus.emit("canvas:set-asset-type", { assetType })
		}

		// 如果点击实验主页标签，切换到实验列表视图
		if (tabId === "experiments-home") {
			eventBus.emit("canvas:switch-view", {
				tabId: "experiments-home",
				type: "Experiments",
				props: {},
			})
		} else {
			eventBus.emit("canvas:switch-view", {
				tabId,
				type,
				props: tabs.find((tab) => tab.id === tabId)?.props || {},
			})
		}
	}

	const scrollTabs = (direction: "left" | "right") => {
		// TODO: Implement tab scrolling logic
	}

	const toggleTheme = () => {
		setTheme(theme === "dark" ? "light" : "dark")
	}

	const dynamicTabs = tabs.filter(
		(tab) => !["project-assets", "experiments", "data"].includes(tab.id)
	)

	return (
		<>
			<div className='h-10 sm:h-12 flex items-center bg-gradient-to-r from-slate-50 to-gray-50 dark:from-slate-900 dark:to-slate-800 border-b border-slate-200 dark:border-slate-700 shadow-sm'>
				{/* Left: Fixed Zone */}
				<div className='flex items-center gap-1 px-3 overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]'>
					{fixedTabs.map((tab) => (
						<button
							key={tab.id}
							onClick={() => handleTabClick(tab.id, tab.type)}
							className={`group relative flex ${isCompactTabLayout ? "flex-col items-center justify-center gap-1 px-2 py-1.5 min-w-[60px] max-w-[75px]" : "items-center gap-2 px-4 py-2"} rounded-t-lg transition-all duration-200 ${
								activeTab === tab.id
									? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-600 border-b-white dark:border-b-slate-800 -mb-px shadow-lg shadow-slate-200/20 dark:shadow-black/20"
									: "bg-transparent hover:bg-slate-100/50 dark:hover:bg-slate-700/30 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent hover:border-slate-200/50 dark:hover:border-slate-600/30"
							}`}
						>
							{/* 移动端隐藏图标，只显示缩写文字 */}
							{isCompactTabLayout ? (
								<div className="flex flex-col items-center justify-center">
									<span className={`text-[10px] font-bold transition-all duration-200 ${
										activeTab === tab.id
											? "text-blue-600 dark:text-blue-400"
											: "text-slate-500 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200"
									}`}>
										{tab.id === "experiments-home" ? "实验" :
										 tab.id === "agents" ? "智能体" :
										 tab.id === "environments" ? "环境" :
										 tab.id === "logics" ? "逻辑" :
										 tab.id === "schedules" ? "流程" : tab.title.slice(0, 2)}
									</span>
								</div>
							) : (
								<>
									<div className={`relative z-10 transition-all duration-200 ${
										activeTab === tab.id
											? "text-blue-600 dark:text-blue-400 scale-110"
											: "text-slate-500 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200"
									}`}>
										{tab.icon}
									</div>
									<span className={`text-[11px] sm:text-sm font-medium transition-all duration-200 ${
										activeTab === tab.id
											? "text-slate-900 dark:text-slate-100 font-semibold"
											: "text-slate-600 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-slate-100"
									}`}>{tab.title}</span>
								</>
							)}
							{activeTab === tab.id && (
								<div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 dark:bg-blue-400 rounded-t-lg"></div>
							)}
						</button>
					))}
				</div>

				{/* Center: Dynamic Zone */}
				<div className='hidden sm:flex flex-1 items-center gap-1 overflow-hidden'>
					{/* Scroll Controls */}
					{canScrollLeft && (
						<Button
							variant='ghost'
							size='sm'
							onClick={() => scrollTabs("left")}
							className='h-8 w-8 p-0 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg shrink-0 self-center transition-all duration-200'
						>
							<ChevronLeft className='w-4 h-4' />
						</Button>
					)}

					{/* Dynamic Tabs */}
					<div className='flex items-center gap-2 overflow-hidden'>
						{dynamicTabs.map((tab) => (
							<div
								key={tab.id}
								onClick={() => handleTabClick(tab.id, tab.type)}
								className={`group relative flex items-center gap-2 px-3 py-2 transition-all duration-200 cursor-pointer min-w-0 max-w-52 ${
									activeTab === tab.id
										? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-600 border-b-white dark:border-b-slate-800 -mb-px shadow-lg shadow-slate-200/20 dark:shadow-black/20 rounded-t-lg h-11"
										: "bg-slate-50/50 dark:bg-slate-700/20 hover:bg-slate-100/70 dark:hover:bg-slate-600/40 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent hover:border-slate-200/50 dark:hover:border-slate-600/30 rounded-lg h-10"
								}`}
							>
								<div className='flex items-center gap-1.5 shrink-0'>
									<div className={`transition-all duration-200 ${
										activeTab === tab.id
											? "text-blue-600 dark:text-blue-400"
											: "text-slate-500 dark:text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200"
									}`}>
										{tab.icon}
									</div>
									{tab.isRunning && (
										<div className='relative'>
											<Circle className='w-2 h-2 text-green-500 fill-current animate-pulse' />
											<div className='absolute inset-0 w-2 h-2 text-green-500/30 rounded-full animate-ping'></div>
										</div>
									)}
									{tab.hasUnsavedChanges && (
										<div className='relative'>
											<Circle className='w-2 h-2 text-yellow-500 fill-current' />
											<div className='absolute inset-0 w-2 h-2 text-yellow-500/30 rounded-full animate-pulse'></div>
										</div>
									)}
								</div>
								<span className={`truncate text-xs font-medium transition-all duration-200 ${
									activeTab === tab.id
										? "text-slate-900 dark:text-slate-100 font-semibold"
										: "text-slate-600 dark:text-slate-300 group-hover:text-slate-900 dark:group-hover:text-slate-100"
								}`}>{tab.title}</span>
								<Button
									variant='ghost'
									size='sm'
									className='h-5 w-5 p-0 opacity-0 group-hover:opacity-100 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0 transition-all duration-200'
									onClick={(e) => closeTab(tab.id, e)}
								>
									<X className='w-3 h-3' />
								</Button>
								{activeTab === tab.id && (
									<div className="absolute bottom-0 left-0 right-0 h-0.5 bg-blue-600 dark:bg-blue-400 rounded-t-lg"></div>
								)}
							</div>
						))}
					</div>

					{/* Overflow Menu */}
					{canScrollRight && (
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button
									variant='ghost'
									size='sm'
									className='h-8 w-8 p-0 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg shrink-0 transition-all duration-200'
								>
									<MoreHorizontal className='w-4 h-4' />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent className='bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 rounded-lg shadow-xl backdrop-blur-sm'>
								{dynamicTabs.slice(5).map((tab) => (
									<DropdownMenuItem
										key={tab.id}
										onClick={() => handleTabClick(tab.id, tab.type)}
										className='hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer rounded-md transition-colors'
									>
										<div className='flex items-center gap-3'>
											<div className="text-slate-500 dark:text-slate-400">
												{tab.icon}
											</div>
											<div className="flex items-center gap-2">
												<span className='text-sm font-medium text-slate-700 dark:text-slate-200'>{tab.title}</span>
												{tab.isRunning && (
													<div className='relative'>
														<Circle className='w-2 h-2 text-green-500 fill-current animate-pulse' />
														<div className='absolute inset-0 w-2 h-2 text-green-500/30 rounded-full animate-ping'></div>
													</div>
												)}
											</div>
										</div>
									</DropdownMenuItem>
								))}
							</DropdownMenuContent>
						</DropdownMenu>
					)}

					{canScrollRight && (
						<Button
							variant='ghost'
							size='sm'
							onClick={() => scrollTabs("right")}
							className='h-8 w-8 p-0 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-lg shrink-0 transition-all duration-200'
						>
							<ChevronRight className='w-4 h-4' />
						</Button>
					)}
				</div>

				{/* 移动端简化标签区 */}
				<div className='flex sm:hidden items-center gap-1 px-2 py-1.5 overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]'>
					{dynamicTabs.map((tab) => {
						// 截取实验名称，只显示前10个字符
						const truncatedTitle = tab.title.length > 10
							? tab.title.substring(0, 10) + "..."
							: tab.title

						const handleBackToExperiments = (e: React.MouseEvent) => {
							e.preventDefault()
							e.stopPropagation()

							// 先删除当前实验标签
							closeTab(tab.id)

							// 延迟一下再切换视图，确保标签删除完成
							setTimeout(() => {
								// 切换到实验模式
								eventBus.emit("canvas:set-navigation-mode", { mode: "experiments" })
								// 激活项目实验标签
								setActiveTab("experiments-home")
								// 切换到实验列表视图
								eventBus.emit("canvas:switch-view", {
									tabId: "experiments-home",
									type: "Experiments",
									props: {},
								})
							}, 50)
						}

						return (
							<div
								key={tab.id}
								role='button'
								tabIndex={0}
								onClick={() => handleTabClick(tab.id, tab.type)}
								onKeyDown={(event) => {
									if (event.key === "Enter" || event.key === " ") {
										event.preventDefault()
										handleTabClick(tab.id, tab.type)
									}
								}}
								className={`group relative flex items-center justify-center gap-1 px-2 py-1.5 min-w-[70px] max-w-[90px] rounded-lg border transition-all duration-200 ${
									activeTab === tab.id
										? "bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-600 shadow-sm"
										: "bg-slate-50/60 dark:bg-slate-800/30 text-slate-600 dark:text-slate-300 border-slate-200/60 dark:border-slate-600/50"
								}`}
							>
								{/* 只显示运行状态，移除图标 */}
								{tab.isRunning && (
									<div className='relative'>
										<Circle className='w-2 h-2 text-green-500 fill-current animate-pulse flex-shrink-0' />
										<div className='absolute inset-0 w-2 h-2 text-green-500/30 rounded-full animate-ping'></div>
									</div>
								)}
								<span className='text-[10px] font-medium text-center truncate w-full leading-tight'>
									{truncatedTitle}
								</span>
								{/* 返回按钮 - 只在激活状态下显示 */}
								{activeTab === tab.id && (
									<Button
										variant='ghost'
										size='icon'
										className='absolute -top-1 -right-1 h-4 w-4 rounded-full bg-blue-500 text-white hover:bg-blue-600 p-0 shadow-md'
										onClick={handleBackToExperiments}
										title="返回项目实验列表"
									>
										<X className='w-2.5 h-2.5' />
									</Button>
								)}
							</div>
						)
					})}
				</div>

				{/* Right: Action Zone */}
				<div className='hidden sm:flex items-center gap-2 px-2 border-l border-border'>
					{/* 创建实验按钮已移动到对话面板输入框上方 */}
				</div>
			</div>
		</>
	)
}
