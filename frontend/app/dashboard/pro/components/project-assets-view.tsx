/** @format */

"use client"

import { useState, useCallback, useEffect } from "react"
import { useEventBus } from "./core/event-bus"
import type { AssetTabType } from "./canvas-panel/asset-type-dropdown"

// 导入现有的四个视图组件
import { AgentsView } from "./canvas-panel/views/agents-view"
import { EnvironmentsView } from "./canvas-panel/views/environments-view"
import { LogicsView } from "./canvas-panel/views/logics-view"
import { SchedulesView } from "./canvas-panel/views/schedules-view"

interface ProjectAssetsViewProps {
	assetType?: AssetTabType
}

export function ProjectAssetsView({ assetType }: ProjectAssetsViewProps) {
	const [activeTab, setActiveTab] = useState<AssetTabType>(assetType || "agents")
	const eventBus = useEventBus()

	// 当外部传入的assetType改变时，更新内部状态
	useEffect(() => {
		if (assetType && assetType !== activeTab) {
			setActiveTab(assetType)
		}
	}, [assetType, activeTab])

	// 监听资产类型切换事件
	useEffect(() => {
		const unsubscribe = eventBus.on("canvas:set-asset-type", (data: { assetType: AssetTabType }) => {
			setActiveTab(data.assetType)
		})

		return unsubscribe
	}, [eventBus])

	// 监听外部切换到特定资产标签的事件（保持向后兼容）
	const handleSwitchToAssetTab = useCallback((data: { assetType?: AssetTabType }) => {
		if (data.assetType && data.assetType !== activeTab) {
			setActiveTab(data.assetType)
		}
	}, [activeTab])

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
			{/* 内容区域 - 直接显示内容，不显示下拉菜单 */}
			<div className="flex-1 overflow-auto">
				{renderActiveContent()}
			</div>
		</div>
	)
}

// 导出类型供外部使用
export type { AssetTabType }