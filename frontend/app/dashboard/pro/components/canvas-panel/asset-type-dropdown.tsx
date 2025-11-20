/** @format */

"use client"

import { useState, useCallback, useEffect } from "react"
import {
	Users,
	Globe,
	FileCode,
	Calendar,
	ChevronDown
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useEventBus } from "../core/event-bus"

export type AssetTabType = "agents" | "environments" | "logics" | "schedules"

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

interface AssetTypeDropdownProps {
	activeType: AssetTabType
	onTypeChange: (type: AssetTabType) => void
}

export function AssetTypeDropdown({ activeType, onTypeChange }: AssetTypeDropdownProps) {
	const [isOpen, setIsOpen] = useState(false)
	const eventBus = useEventBus()

	const handleTypeChange = useCallback((type: AssetTabType) => {
		onTypeChange(type)
		setIsOpen(false)
	}, [onTypeChange])

	// 监听外部切换到特定资产标签的事件
	useEffect(() => {
		const unsubscribe = eventBus.on("project-assets:switch-tab", (data: { assetType?: AssetTabType }) => {
			if (data.assetType && ASSET_TABS.some(tab => tab.id === data.assetType)) {
				onTypeChange(data.assetType)
			}
		})
		return unsubscribe
	}, [eventBus, onTypeChange])

	const currentTab = ASSET_TABS.find(tab => tab.id === activeType) || ASSET_TABS[0]

	return (
		<div className="flex items-center gap-2 px-3 py-2">
			<span className="text-sm font-medium text-muted-foreground">项目资产</span>
			<DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
				<DropdownMenuTrigger asChild>
					<Button
						variant="ghost"
						className="h-8 px-3 text-sm font-medium hover:bg-accent/50 transition-colors"
					>
						{currentTab.icon}
						<span className="ml-2">{currentTab.title}</span>
						<ChevronDown className="ml-2 h-4 w-4 shrink-0" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					className="w-48 rounded-lg border-border/60 bg-background/95 backdrop-blur-sm"
					align="start"
					sideOffset={8}
				>
					{ASSET_TABS.map((tab) => (
						<DropdownMenuItem
							key={tab.id}
							onClick={() => handleTypeChange(tab.id)}
							className={`flex items-center gap-3 px-3 py-2 text-sm cursor-pointer transition-colors ${
								activeType === tab.id
									? "bg-primary/10 text-primary"
									: "hover:bg-accent/50"
							}`}
						>
							{tab.icon}
							<div className="flex flex-col">
								<span className="font-medium">{tab.title}</span>
								<span className="text-xs text-muted-foreground">{tab.description}</span>
							</div>
						</DropdownMenuItem>
					))}
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	)
}

// 导出类型和常量供外部使用
export { ASSET_TABS }
export type { AssetTab }