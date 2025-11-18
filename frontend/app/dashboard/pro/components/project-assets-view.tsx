/** @format */

"use client"

import { useState, useCallback, useEffect } from "react"
import { useEventBus } from "./core/event-bus"
import {
	Users,
	Globe,
	FileCode,
	Calendar,
	ChevronDown,
	ChevronUp
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"

// 导入现有的四个视图组件
import { AgentsView } from "./canvas-panel/views/agents-view"
import { EnvironmentsView } from "./canvas-panel/views/environments-view"
import { LogicsView } from "./canvas-panel/views/logics-view"
import { SchedulesView } from "./canvas-panel/views/schedules-view"

type AssetTabType = "agents" | "environments" | "logics" | "schedules"

interface AssetTab {
	id: AssetTabType
	title: string
	icon: React.ReactNode
	description: string
}

const ASSET_TABS: AssetTab[] = [
	{
		id: "agents",
		title: "智能体",
		icon: <Users className="w-4 h-4" />,
		description: "管理项目中的智能体和角色设定"
	},
	{
		id: "environments",
		title: "模拟空间",
		icon: <Globe className="w-4 h-4" />,
		description: "配置实验环境和模拟空间"
	},
	{
		id: "logics",
		title: "控制逻辑",
		icon: <FileCode className="w-4 h-4" />,
		description: "定义行为逻辑和控制规则"
	},
	{
		id: "schedules",
		title: "实验流程",
		icon: <Calendar className="w-4 h-4" />,
		description: "设计实验流程和时间安排"
	}
]

export function ProjectAssetsView() {
	const [activeTab, setActiveTab] = useState<AssetTabType>("agents")
	const [isCollapsed, setIsCollapsed] = useState(false)
	const eventBus = useEventBus()

	// 监听外部切换到特定资产标签的事件
	const handleSwitchToAssetTab = useCallback((data: { assetType?: AssetTabType }) => {
		if (data.assetType && ASSET_TABS.some(tab => tab.id === data.assetType)) {
			setActiveTab(data.assetType)
		}
	}, [])

	// 监听事件总线，保持对话界面的触发功能
	useEffect(() => {
		const unsubscribe = eventBus.on("project-assets:switch-tab", handleSwitchToAssetTab)
		return unsubscribe
	}, [eventBus, handleSwitchToAssetTab])

	const renderActiveContent = () => {
		switch (activeTab) {
			case "agents":
				return <AgentsView />
			case "environments":
				return <EnvironmentsView />
			case "logics":
				return <LogicsView />
			case "schedules":
				return <SchedulesView />
			default:
				return <AgentsView />
		}
	}

	return (
		<div className="h-full flex flex-col bg-background">
			{/* 顶部标签栏 */}
			<div className="flex-shrink-0 bg-background">
				{/* 折叠/展开按钮和ToggleGroup */}
				<div className="flex items-center justify-between px-2 py-1">
					{/* 折叠/展开按钮 */}
					<Button
						variant="ghost"
						size="sm"
						onClick={() => setIsCollapsed(!isCollapsed)}
						className="h-6 w-6 p-0"
					>
						{isCollapsed ? (
							<ChevronDown className="w-3 h-3" />
						) : (
							<ChevronUp className="w-3 h-3" />
						)}
					</Button>

					{/* 标签选项卡 - 折叠时隐藏，靠右对齐 */}
					{!isCollapsed && (
						<ToggleGroup
							type="single"
							value={activeTab}
							onValueChange={(value) => {
								if (value) setActiveTab(value as AssetTabType)
							}}
							className="bg-muted p-1 rounded-md"
						>
							{ASSET_TABS.map((tab) => (
								<ToggleGroupItem
									key={tab.id}
									value={tab.id}
									aria-label={tab.title}
									className="gap-1.5 data-[state=on]:bg-background hover:bg-muted-foreground/10 text-xs h-8"
									title={tab.description}
								>
									{tab.icon}
									<span className="hidden sm:inline">{tab.title}</span>
								</ToggleGroupItem>
							))}
						</ToggleGroup>
					)}
				</div>
			</div>

			{/* 内容区域 */}
			<div className="flex-1 overflow-hidden">
				{isCollapsed ? (
					// 折叠状态显示简化的标签选择
					<div className="h-full flex flex-col p-4 space-y-4">
						<div className="grid grid-cols-2 gap-4">
							{ASSET_TABS.map((tab) => (
								<Button
									key={tab.id}
									variant="outline"
									onClick={() => {
										setActiveTab(tab.id)
										setIsCollapsed(false)
									}}
									className="h-16 p-3 flex flex-col items-center justify-center gap-2 hover:bg-muted"
								>
									{tab.icon}
									<span className="text-xs font-medium">{tab.title}</span>
								</Button>
							))}
						</div>
					</div>
				) : (
					// 展开状态显示完整内容
					<div className="h-full overflow-auto">
						{renderActiveContent()}
					</div>
				)}
			</div>
		</div>
	)
}

// 导出类型供外部使用
export type { AssetTabType }