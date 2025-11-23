/** @format */

"use client"

import type React from "react"
import { useState, useEffect } from "react"
import { Plus, X, Code, Terminal, FileText, Circle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useEventBus } from "../core/event-bus"

// 检测移动端的hook
const useIsMobile = () => {
	const [isMobile, setIsMobile] = useState(false)

	useEffect(() => {
		const checkMobile = () => {
			setIsMobile(window.innerWidth < 768)
		}

		checkMobile()
		window.addEventListener('resize', checkMobile)
		return () => window.removeEventListener('resize', checkMobile)
	}, [])

	return isMobile
}

interface Tab {
	id: string
	title: string
	type: string
	icon: React.ReactNode
	props: Record<string, any>
	hasUnsavedChanges?: boolean
	isRunning?: boolean
}

export function TabBar() {
	const isMobile = useIsMobile()
	const [tabs, setTabs] = useState<Tab[]>([
		{
			id: "1",
			title: "Welcome",
			type: "MarkdownEditor",
			icon: <FileText className='w-3 h-3' />,
			props: {
				content:
					"# Welcome to the Canvas\n\nThis is your workspace for deep content operations.",
			},
		},
	])
	const [activeTab, setActiveTab] = useState("1")
	const [draggedTab, setDraggedTab] = useState<string | null>(null)
	const [contextMenu, setContextMenu] = useState<{
		x: number
		y: number
		tabId: string
	} | null>(null)
	const eventBus = useEventBus()

	useEffect(() => {
		const unsubscribe = eventBus.on("canvas:open-file", (data) => {
			// Check if tab already exists
			const existingTab = tabs.find(
				(tab) => tab.props.filename === data.filename
			)
			if (existingTab) {
				setActiveTab(existingTab.id)
				return
			}

			const newTab: Tab = {
				id: Date.now().toString(),
				title: data.filename,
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
		const handleClickOutside = () => setContextMenu(null)
		document.addEventListener("click", handleClickOutside)
		return () => document.removeEventListener("click", handleClickOutside)
	}, [])

	const closeTab = (tabId: string) => {
		setTabs((prev) => prev.filter((tab) => tab.id !== tabId))
		if (activeTab === tabId) {
			const remainingTabs = tabs.filter((tab) => tab.id !== tabId)
			setActiveTab(remainingTabs.length > 0 ? remainingTabs[0].id : "")
		}
		setContextMenu(null)
	}

	const closeOtherTabs = (keepTabId: string) => {
		setTabs((prev) => prev.filter((tab) => tab.id === keepTabId))
		setActiveTab(keepTabId)
		setContextMenu(null)
	}

	const closeRightTabs = (fromTabId: string) => {
		const fromIndex = tabs.findIndex((tab) => tab.id === fromTabId)
		setTabs((prev) => prev.slice(0, fromIndex + 1))
		setContextMenu(null)
	}

	const copyFilePath = (tabId: string) => {
		const tab = tabs.find((t) => t.id === tabId)
		if (tab?.props.filename) {
			navigator.clipboard.writeText(tab.props.filename)
		}
		setContextMenu(null)
	}

	const addTab = () => {
		const newTab: Tab = {
			id: Date.now().toString(),
			title: "Terminal",
			type: "Terminal",
			icon: <Terminal className='w-3 h-3' />,
			props: {},
			isRunning: true,
		}

		setTabs((prev) => [...prev, newTab])
		setActiveTab(newTab.id)
	}

	const handleDragStart = (e: React.DragEvent, tabId: string) => {
		setDraggedTab(tabId)
		e.dataTransfer.effectAllowed = "move"
	}

	const handleDragOver = (e: React.DragEvent) => {
		e.preventDefault()
		e.dataTransfer.dropEffect = "move"
	}

	const handleDrop = (e: React.DragEvent, targetTabId: string) => {
		e.preventDefault()
		if (!draggedTab || draggedTab === targetTabId) return

		const draggedIndex = tabs.findIndex((tab) => tab.id === draggedTab)
		const targetIndex = tabs.findIndex((tab) => tab.id === targetTabId)

		const newTabs = [...tabs]
		const [draggedTabData] = newTabs.splice(draggedIndex, 1)
		newTabs.splice(targetIndex, 0, draggedTabData)

		setTabs(newTabs)
		setDraggedTab(null)
	}

	const handleContextMenu = (e: React.MouseEvent, tabId: string) => {
		e.preventDefault()
		setContextMenu({ x: e.clientX, y: e.clientY, tabId })
	}

	return (
		<>
			<div className={`${isMobile ? 'h-16' : 'h-12'} border-b border-border flex items-center bg-card relative`}>
				<div className='flex-1 flex items-center overflow-x-auto'>
					{tabs.map((tab) => (
						<div
							key={tab.id}
							draggable={!isMobile}
							onDragStart={isMobile ? undefined : (e) => handleDragStart(e, tab.id)}
							onDragOver={isMobile ? undefined : handleDragOver}
							onDrop={isMobile ? undefined : (e) => handleDrop(e, tab.id)}
							onContextMenu={(e) => handleContextMenu(e, tab.id)}
							className={`${
								isMobile
									? `flex flex-col items-center justify-center gap-1 px-2 py-1 text-xs cursor-pointer border-r border-border group relative min-w-[60px] max-w-[80px]`
									: `flex items-center gap-2 px-3 py-2 text-sm cursor-pointer border-r border-border group relative`
							} ${
								activeTab === tab.id
									? "bg-background text-foreground"
									: "text-muted-foreground hover:text-foreground hover:bg-accent"
							} ${draggedTab === tab.id ? "opacity-50" : ""}`}
							onClick={() => setActiveTab(tab.id)}
						>
							<div className={`flex items-center ${isMobile ? 'flex-col gap-1' : 'gap-1'}`}>
								<div className='relative'>
									{tab.icon}
									{tab.isRunning && (
										<Circle className='absolute -top-1 -right-1 w-2 h-2 text-green-500 fill-current animate-pulse' />
									)}
									{tab.hasUnsavedChanges && (
										<Circle className='absolute -top-1 -right-1 w-2 h-2 text-yellow-500 fill-current' />
									)}
								</div>
								{!isMobile && (
									<span className='whitespace-nowrap'>
										{tab.title}
									</span>
								)}
							</div>
							{isMobile && (
								<span className='text-[10px] text-center leading-tight truncate w-full'>
									{tab.title.length > 8 ? tab.title.slice(0, 8) + '...' : tab.title}
								</span>
							)}
							{!isMobile && tabs.length > 1 && (
								<Button
									variant='ghost'
									size='sm'
									className='h-4 w-4 p-0 opacity-0 group-hover:opacity-100 hover:bg-accent ml-1'
									onClick={(e) => {
										e.stopPropagation()
										closeTab(tab.id)
									}}
								>
									<X className='w-3 h-3' />
								</Button>
							)}
						</div>
					))}
				</div>
				<Button
					variant='ghost'
					size='sm'
					className='h-8 w-8 p-0 text-muted-foreground hover:text-foreground hover:bg-accent mx-1'
					onClick={addTab}
				>
					<Plus className='w-4 h-4' />
				</Button>
			</div>

			{/* Context Menu */}
			{contextMenu && (
				<div
					className='fixed bg-[#252525] border border-[#333] rounded-lg shadow-lg py-1 z-50 min-w-[160px]'
					style={{ left: contextMenu.x, top: contextMenu.y }}
				>
					<button
						className='w-full px-3 py-1 text-sm text-[#E0E0E0] hover:bg-[#333] text-left'
						onClick={() => closeTab(contextMenu.tabId)}
					>
						Close
					</button>
					<button
						className='w-full px-3 py-1 text-sm text-[#E0E0E0] hover:bg-[#333] text-left'
						onClick={() => closeOtherTabs(contextMenu.tabId)}
					>
						Close Others
					</button>
					<button
						className='w-full px-3 py-1 text-sm text-[#E0E0E0] hover:bg-[#333] text-left'
						onClick={() => closeRightTabs(contextMenu.tabId)}
					>
						Close to the Right
					</button>
					<hr className='border-[#333] my-1' />
					<button
						className='w-full px-3 py-1 text-sm text-[#E0E0E0] hover:bg-[#333] text-left'
						onClick={() => copyFilePath(contextMenu.tabId)}
					>
						Copy File Path
					</button>
				</div>
			)}
		</>
	)
}
