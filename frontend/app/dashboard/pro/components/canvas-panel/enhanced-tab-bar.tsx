/** @format */

"use client"

import type React from "react"
import { useState, useEffect, useRef } from "react"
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
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip"
import { useEventBus } from "../core/event-bus"
import { useTabHistory } from "./tab-history-manager"
import { ModelManagementDialog } from "../modals/model-management-dialog"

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
	const [modelDialogOpen, setModelDialogOpen] = useState(false)

	const eventBus = useEventBus()
	const { history, currentIndex, projectId } = useTabHistory()
	const { theme, setTheme } = useTheme()
	const didRestoreForProject = useRef<string | null>(null)
	const activeProjectRef = useRef(projectId)

	useEffect(() => {
		if (activeProjectRef.current !== projectId) {
			setTabs([])
			setActiveTab(null)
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

		const defaultTabId = "agents"
		didRestoreForProject.current = projectId
		eventBus.emit("canvas:switch-view", {
			tabId: defaultTabId,
			type: "Agents",
			props: {},
		})
		setActiveTab(defaultTabId)
	}, [eventBus, history, currentIndex, projectId])

	// Fixed zone tabs (always visible)
	const fixedTabs = [
		{
			id: "agents",
			title: "智能体",
			icon: <Users className='w-4 h-4' />,
			type: "Agents",
		},
		{
			id: "environment",
			title: "模拟空间",
			icon: <Globe className='w-4 h-4' />,
			type: "Environment",
		},
        {
            id: "logics",
            title: "控制逻辑",
            icon: <FileCode className='w-4 h-4' />,
            type: "Logics",
        },
		{
			id: "schedule",
			title: "实验流程",
			icon: <Calendar className='w-4 h-4' />,
			type: "Schedule",
		},
		{
			id: "experiments",
			title: "项目实验",
			icon: <FlaskConical className='w-4 h-4' />,
			type: "Experiments",
		},
		// {
		// 	id: "data",
		// 	title: "Data",
		// 	icon: <Database className='w-4 h-4' />,
		// 	type: "Data",
		// },
	]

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
		eventBus.emit("canvas:switch-view", {
			tabId,
			type,
			props: tabs.find((tab) => tab.id === tabId)?.props || {},
		})
	}

	const scrollTabs = (direction: "left" | "right") => {
		// TODO: Implement tab scrolling logic
	}

	const toggleTheme = () => {
		setTheme(theme === "dark" ? "light" : "dark")
	}

	const dynamicTabs = tabs.filter(
		(tab) => !["agents", "environment", "schedule", "logics", "data"].includes(tab.id)
	)

	return (
		<>
			<div className='h-11 flex items-end bg-muted text-sm'>
				{/* Left: Fixed Zone */}
				<div className='flex items-end gap-1 px-1'>
					<TooltipProvider>
						{fixedTabs.map((tab) => (
							<Tooltip key={tab.id}>
								<TooltipTrigger asChild>
									<button
										onClick={() => handleTabClick(tab.id, tab.type)}
										className={`flex items-center gap-1.5 px-3 transition-colors rounded-t-md ${
											activeTab === tab.id
												? "h-10 bg-background text-primary"
												: "h-9 bg-muted-foreground/10 hover:bg-muted-foreground/20 text-muted-foreground hover:text-foreground"
										}`}
									>
										{tab.icon}
										<span className="text-xs font-medium">{tab.title}</span>
									</button>
								</TooltipTrigger>
								<TooltipContent side='bottom'>
									<p>{tab.title}</p>
								</TooltipContent>
							</Tooltip>
						))}
					</TooltipProvider>
				</div>

				{/* Center: Dynamic Zone */}
				<div className='flex-1 flex items-end gap-1 overflow-hidden'>
					{/* Scroll Controls */}
					{canScrollLeft && (
						<Button
							variant='ghost'
							size='sm'
							onClick={() => scrollTabs("left")}
							className='h-8 w-6 p-0 text-muted-foreground hover:text-foreground shrink-0 self-center'
						>
							<ChevronLeft className='w-3 h-3' />
						</Button>
					)}

					{/* Dynamic Tabs */}
					<div className='flex items-end gap-1 overflow-hidden'>
						{dynamicTabs.map((tab) => (
							<div
								key={tab.id}
								onClick={() => handleTabClick(tab.id, tab.type)}
								className={`flex items-center gap-2 px-3 transition-colors cursor-pointer group min-w-0 max-w-48 rounded-t-md ${
									activeTab === tab.id
										? "h-10 bg-background text-foreground"
										: "h-9 bg-muted-foreground/10 hover:bg-muted-foreground/20 text-muted-foreground hover:text-foreground"
								}`}
							>
								<div className='flex items-center gap-1 shrink-0'>
									{tab.icon}
									{tab.isRunning && (
										<Circle className='w-2 h-2 text-green-500 fill-current animate-pulse' />
									)}
									{tab.hasUnsavedChanges && (
										<Circle className='w-2 h-2 text-yellow-500 fill-current' />
									)}
								</div>
								<span className='truncate text-xs'>{tab.title}</span>
								<Button
									variant='ghost'
									size='sm'
									className='h-4 w-4 p-0 opacity-0 group-hover:opacity-100 hover:bg-accent shrink-0'
									onClick={(e) => closeTab(tab.id, e)}
								>
									<X className='w-3 h-3' />
								</Button>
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
									className='h-8 w-6 p-0 text-muted-foreground hover:text-foreground shrink-0'
								>
									<MoreHorizontal className='w-3 h-3' />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent className='bg-card border-border text-foreground'>
								{dynamicTabs.slice(5).map((tab) => (
									<DropdownMenuItem
										key={tab.id}
										onClick={() => handleTabClick(tab.id, tab.type)}
										className='hover:bg-accent cursor-pointer'
									>
										<div className='flex items-center gap-2'>
											{tab.icon}
											<span className='text-xs'>{tab.title}</span>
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
							className='h-8 w-6 p-0 text-muted-foreground hover:text-foreground shrink-0'
						>
							<ChevronRight className='w-3 h-3' />
						</Button>
					)}
				</div>

				{/* Right: Action Zone */}
				<div className='flex items-center gap-2 px-2 border-l border-border'>
					{/* 创建实验按钮 */}
					<Button
						variant='default'
						size='sm'
						className='gap-1'
						onClick={() => eventBus.emit("experiments:open-workflow")}
					>
						<FlaskConical className='w-4 h-4' />
						<span>创建实验</span>
					</Button>

					{/* Settings Menu (previously User Avatar Menu) */}
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<Button
								variant='ghost'
								size='sm'
								className='h-8 w-8 p-0 rounded-md hover:bg-accent'
								title='Settings'
							>
								<Settings className='w-4 h-4' />
							</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent
							className='w-48 bg-card border-border text-foreground bg-white dark:bg-slate-800'
							align='end'
						>
							<div className='px-2 py-1.5 text-xs text-muted-foreground font-medium'>
								SETTINGS
							</div>
							<DropdownMenuItem
								onClick={() => setModelDialogOpen(true)}
								className='hover:bg-accent cursor-pointer'
							>
								<span className='text-sm'>模型管理</span>
							</DropdownMenuItem>
							<DropdownMenuSeparator />
							<DropdownMenuItem
								onClick={toggleTheme}
								className='hover:bg-accent cursor-pointer'
							>
								{theme === "dark" ? (
									<Sun className='w-3 h-3 mr-2' />
								) : (
									<Moon className='w-3 h-3 mr-2' />
								)}
								<span className='text-sm'>
									{theme === "dark" ? "Light Mode" : "Dark Mode"}
								</span>
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				</div>
			</div>
			<ModelManagementDialog
				open={modelDialogOpen}
				onOpenChange={setModelDialogOpen}
			/>
		</>
	)
}
