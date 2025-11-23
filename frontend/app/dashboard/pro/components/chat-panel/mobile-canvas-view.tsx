/** @format */

"use client"

import { useEffect } from "react"
import { CanvasPanel } from "../canvas-panel/canvas-panel"
import { Button } from "@/components/ui/button"
import { ArrowLeft } from "lucide-react"
import { useEventBus } from "../core/event-bus"
import { useCurrentConversation } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { useSwipeGesture } from "../hooks/use-swipe-gesture"

interface MobileCanvasViewProps {
	viewType: "assets" | "experiments"
	onClose: () => void
}

export function MobileCanvasView({ viewType, onClose }: MobileCanvasViewProps) {
	const eventBus = useEventBus()
	const conversation = useCurrentConversation()

	// 添加右滑返回手势
	const swipeRef = useSwipeGesture({
		onSwipeRight: () => {
			console.log('MobileCanvasView: 检测到右滑手势，返回对话界面')
			onClose()
		}
	}, { threshold: 60, velocityThreshold: 0.2 })

	// 组件挂载时设置对应的视图模式
	useEffect(() => {
		if (viewType === "assets") {
			// 设置资产视图
			const navigationTimer = setTimeout(() => {
				try {
					eventBus.emit("canvas:set-navigation-mode", { mode: "assets" })
				} catch (error) {
					console.error("Failed to set navigation mode:", error)
				}
			}, 50)

			const assetTypeTimer = setTimeout(() => {
				try {
					eventBus.emit("canvas:set-asset-type", { assetType: "agents" })
				} catch (error) {
					console.error("Failed to set asset type:", error)
				}
			}, 60)

			const viewSwitchTimer = setTimeout(() => {
				try {
					eventBus.emit("canvas:switch-view", {
						tabId: "agents",
						type: "ProjectAssets",
						props: { assetType: "agents" },
					})
				} catch (error) {
					console.error("Failed to switch view:", error)
				}
			}, 70)

			return () => {
				clearTimeout(navigationTimer)
				clearTimeout(assetTypeTimer)
				clearTimeout(viewSwitchTimer)
			}
		} else if (viewType === "experiments") {
			// 设置实验视图
			const navigationTimer = setTimeout(() => {
				try {
					eventBus.emit("canvas:set-navigation-mode", { mode: "experiments" })
				} catch (error) {
					console.error("Failed to set navigation mode:", error)
				}
			}, 50)

			const viewSwitchTimer = setTimeout(() => {
				try {
					eventBus.emit("canvas:switch-view", {
						tabId: "experiments",
						type: "Experiments",
						props: {},
					})
				} catch (error) {
					console.error("Failed to switch view:", error)
				}
			}, 60)

			return () => {
				clearTimeout(navigationTimer)
				clearTimeout(viewSwitchTimer)
			}
		}
	}, [viewType, eventBus])

	// 组件卸载时重置导航模式
	useEffect(() => {
		return () => {
			// 重置导航模式为默认
			try {
				eventBus.emit("canvas:set-navigation-mode", { mode: "default" })
			} catch (error) {
				console.error("Failed to reset navigation mode:", error)
			}
		}
	}, [eventBus])

	// 添加键盘返回键支持
	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				onClose()
			}
		}

		window.addEventListener('keydown', handleKeyDown)
		return () => window.removeEventListener('keydown', handleKeyDown)
	}, [onClose])

	const getTitle = () => {
		switch (viewType) {
			case "assets":
				return "项目资产"
			case "experiments":
				return "项目实验"
			default:
				return ""
		}
	}

	return (
		<div ref={swipeRef} className="h-screen flex flex-col bg-background overflow-hidden" style={{ height: '100dvh' }}>
			{/* 顶部标题栏 */}
			<div className="flex-shrink-0 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/75 border-b border-border/20 px-4 py-3 safe-area-inset-top relative z-30 sticky top-0">
				<div className="flex items-center justify-between">
					<div className="flex items-center gap-3 min-w-0">
						{/* 返回按钮 - 增强可见性和交互 */}
						<Button
							variant="secondary"
							size="sm"
							onClick={(e) => {
								e.preventDefault()
								e.stopPropagation()
								console.log('MobileCanvasView: 返回按钮被点击')
								onClose()
							}}
							className="h-10 px-3 bg-primary text-primary-foreground hover:bg-primary/90 rounded-lg shadow-lg flex items-center gap-2 flex-shrink-0 active:scale-95 transition-all"
							title="返回对话"
							aria-label="返回对话"
						>
							<ArrowLeft className="w-4 h-4" />
							<span className="text-xs font-medium">返回对话</span>
						</Button>

						{/* 标题 */}
						<h2 className="text-lg font-semibold text-foreground truncate flex-1">
							{getTitle()}
						</h2>
					</div>

					{/* 对话标题 */}
					<div className="text-xs text-muted-foreground truncate max-w-[120px] ml-2">
						{conversation.title || "对话"}
					</div>
				</div>
			</div>

			{/* 主体内容区域 */}
			<div className="flex-1 min-h-0 overflow-hidden relative">
				{/* 左边缘返回提示 */}
				{/* <div className="absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-primary/5 to-transparent pointer-events-none z-10 flex items-start justify-center pt-20">
					<div className="text-[10px] text-primary/60 bg-background/90 px-1 py-1 rounded-r shadow-sm transform -rotate-90 origin-center" style={{ writingMode: 'vertical-rl' }}>
						右滑返回
					</div>
				</div> */}
				<CanvasPanel />
			</div>
		</div>
	)
}
