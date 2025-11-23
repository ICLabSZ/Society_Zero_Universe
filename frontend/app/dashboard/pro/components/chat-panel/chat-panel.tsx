/** @format */

"use client"

import { useState, useEffect } from "react"
import { CompactConversationStream } from "./compact-conversation-stream"
import { ConversationHeader } from "./conversation-header"
import { EnhancedInputController } from "./enhanced-input-controller"
import { WorkflowStepper } from "../workflow/workflow-stepper"
import { CanvasPanel } from "../canvas-panel/canvas-panel"
import { MobileFloatingMenu } from "./mobile-floating-menu"
import { MobileChatView } from "./mobile-chat-view"
import { MobileCanvasView } from "./mobile-canvas-view"
import { ChatControllerProvider } from "./contexts/chat-controller-context"
import { Button } from "@/components/ui/button"
import { FlaskConical, FolderOpen, ListTodo, X, ChevronRight, Menu, ArrowLeft } from "lucide-react"
import { useEventBus } from "../core/event-bus"
import { useAppStateContext, useCurrentConversation } from "@/app/dashboard/pro/components/contexts/app-state-context"
import {
	ResizablePanelGroup,
	ResizablePanel,
	ResizableHandle,
} from "@/components/ui/resizable"
import type { ImperativePanelHandle } from "react-resizable-panels"
import { useRef } from "react"
import { useSwipeGesture } from "../hooks/use-swipe-gesture"


export function ChatPanel() {
	const eventBus = useEventBus()
	const { state } = useAppStateContext()
	const conversation = useCurrentConversation()
	const [currentView, setCurrentView] = useState<"chat" | "assets" | "experiments">("chat")
	const [showCockpit, setShowCockpit] = useState(false) // 控制驾驶舱显示状态
	const [cockpitSize, setCockpitSize] = useState(40) // 驾驶舱大小
	const [isMobile, setIsMobile] = useState(false) // 检测是否为移动端
	const [chatPanelCollapsed, setChatPanelCollapsed] = useState(false) // 手机端对话面板收缩状态
	const [chatPanelHidden, setChatPanelHidden] = useState(false) // 手机端对话面板完全隐藏状态
	const cockpitPanelRef = useRef<ImperativePanelHandle>(null)

	// 检测是否为移动端
	useEffect(() => {
		const checkMobile = () => {
			setIsMobile(window.innerWidth < 768)
		}

		checkMobile()
		window.addEventListener('resize', checkMobile)
		return () => window.removeEventListener('resize', checkMobile)
	}, [])

<<<<<<< HEAD
	// 滑动手势处理
	const swipeHandlers = {
		onSwipeLeft: () => {
			if (isMobile) {
				// 向左滑动 - 展开或切换
				if (chatPanelHidden) {
					// 隐藏→收缩
					setChatPanelHidden(false)
					setChatPanelCollapsed(true)
				} else if (chatPanelCollapsed) {
					// 收缩→展开
					setChatPanelCollapsed(false)
				} else if (!showCockpit) {
					// 打开资产视图
					handleShowAssets()
				} else if (currentView === "chat") {
					// 对话→资产
					handleShowAssets()
				}
			}
		},
		onSwipeRight: () => {
			if (isMobile) {
				// 向右滑动 - 收缩或隐藏
				if (!chatPanelCollapsed && !chatPanelHidden) {
					// 展开→收缩
					setChatPanelCollapsed(true)
				} else if (chatPanelCollapsed && !chatPanelHidden) {
					// 收缩→隐藏
					setChatPanelHidden(true)
				} else if (showCockpit && currentView !== "chat") {
					// 资产→对话
					setCurrentView("chat")
				} else if (showCockpit) {
					// 关闭驾驶舱
					setShowCockpit(false)
					setCurrentView(null)
				}
			}
		}
	}

	const swipeRef = useSwipeGesture(swipeHandlers, {
		threshold: 30, // 降低距离阈值，让滑动更容易触发
		velocityThreshold: 0.1, // 降低速度阈值
		disabled: !isMobile
	})

	// 监听驾驶舱关闭事件，重置当前视图状态
	useEffect(() => {
		const unsubscribe = eventBus.on("canvas:tab-closed", (data: { closedTabId?: string; remainingTabs?: string[] }) => {
			// 检查是否还有动态标签存在
			const hasRemainingTabs = data?.remainingTabs && data.remainingTabs.length > 0

			// 如果是实验相关的标签被关闭，应该停留在项目管理界面
			const isExperimentTab = data?.closedTabId?.startsWith("experiment-")

			// 当标签被关闭时，需要考虑以下情况：
			// 1. 如果还有其他动态标签，保持当前视图
			// 2. 如果关闭的是实验标签，应该停留在实验管理界面
			// 3. 只有在没有其他内容且不是管理界面的情况下才回到对话界面
			if (hasRemainingTabs || isExperimentTab) {
				// 不切换到对话界面，保持当前的管理界面
				return
			}

			// 其他情况下回到对话界面
			setCurrentView("chat")
		})

		// 监听驾驶舱状态变化
		const unsubscribeCockpit = eventBus.on("cockpit:visibility-changed", (data: { visible: boolean }) => {
			if (!data.visible) {
				setCurrentView("chat")
			}
		})

		return () => {
			unsubscribe?.()
			unsubscribeCockpit?.()
		}
	}, [eventBus])

	const handleShowAssets = () => {
		if (isMobile) {
			// 移动端：切换到资产视图
<<<<<<< HEAD
			setShowCockpit(true)
=======
>>>>>>> d88b57b55ebe6b45fc5b02c0e8b8b5a6a3b2caf5
			setCurrentView("assets")
		} else {
			// 桌面端：保持原有逻辑
			if (currentView === "assets") {
				setCurrentView("chat")
<<<<<<< HEAD
				setShowCockpit(false)
				eventBus.emit("canvas:set-navigation-mode", { mode: "default" })
			} else {
				setShowCockpit(true)
=======
				eventBus.emit("canvas:set-navigation-mode", { mode: "default" })
			} else {
>>>>>>> d88b57b55ebe6b45fc5b02c0e8b8b5a6a3b2caf5
				setCurrentView("assets")
				// 使用更可靠的时序控制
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

				// 清理函数，防止内存泄漏
				return () => {
					clearTimeout(navigationTimer)
					clearTimeout(assetTypeTimer)
					clearTimeout(viewSwitchTimer)
				}
			}
		}
	}

	const handleShowExperiments = () => {
		if (isMobile) {
			// 移动端：切换到实验视图
<<<<<<< HEAD
			setShowCockpit(true)
=======
>>>>>>> d88b57b55ebe6b45fc5b02c0e8b8b5a6a3b2caf5
			setCurrentView("experiments")
		} else {
			// 桌面端：保持原有逻辑
			if (currentView === "experiments") {
				setCurrentView("chat")
<<<<<<< HEAD
				setShowCockpit(false)
				eventBus.emit("canvas:set-navigation-mode", { mode: "default" })
			} else {
				setShowCockpit(true)
=======
				eventBus.emit("canvas:set-navigation-mode", { mode: "default" })
			} else {
>>>>>>> d88b57b55ebe6b45fc5b02c0e8b8b5a6a3b2caf5
				setCurrentView("experiments")
				// 延迟设置导航模式，确保 CanvasPanel 组件已经渲染
				setTimeout(() => {
					eventBus.emit("canvas:set-navigation-mode", { mode: "experiments" })
				}, 50)

				// 发送视图切换事件
				setTimeout(() => {
					eventBus.emit("canvas:switch-view", {
						tabId: "experiments",
						type: "Experiments",
						props: {},
					})
				}, 60)
			}
		}
	}

	return (
		<ChatControllerProvider>
<<<<<<< HEAD
			<div ref={swipeRef} className="h-full w-full bg-background overflow-hidden">
				{isMobile ? (
					// 移动端：简单的视图切换，但支持手势交互
=======
			<div className="h-full w-full bg-background overflow-hidden">
				{isMobile ? (
					// 移动端：简单的视图切换
>>>>>>> d88b57b55ebe6b45fc5b02c0e8b8b5a6a3b2caf5
					currentView === "chat" ? (
						<MobileChatView
							onShowAssets={handleShowAssets}
							onShowExperiments={handleShowExperiments}
<<<<<<< HEAD
							// 注入本地的状态管理
							chatPanelCollapsed={chatPanelCollapsed}
							chatPanelHidden={chatPanelHidden}
							setChatPanelCollapsed={setChatPanelCollapsed}
							setChatPanelHidden={setChatPanelHidden}
							showCockpit={showCockpit}
							setShowCockpit={setShowCockpit}
=======
>>>>>>> d88b57b55ebe6b45fc5b02c0e8b8b5a6a3b2caf5
						/>
					) : (
						<MobileCanvasView
							viewType={currentView}
							onClose={() => setCurrentView("chat")}
<<<<<<< HEAD
							// 注入本地的状态管理
							showCockpit={showCockpit}
							setShowCockpit={setShowCockpit}
=======
>>>>>>> d88b57b55ebe6b45fc5b02c0e8b8b5a6a3b2caf5
						/>
					)
				) : (
					// 桌面端：根据视图状态决定布局
<<<<<<< HEAD
					showCockpit ? (
=======
					currentView !== "chat" ? (
>>>>>>> d88b57b55ebe6b45fc5b02c0e8b8b5a6a3b2caf5
						// 显示资产/实验时的分割布局
						<ResizablePanelGroup
							direction="horizontal"
							className="h-full"
						>
							{/* 左侧对话面板 */}
							<ResizablePanel
								defaultSize={60}
								minSize={40}
								className="min-w-0"
							>
								<div className="h-full flex justify-center overflow-hidden">
									<div className="relative h-full w-full max-w-full flex flex-col overflow-hidden">
										{/* 对话头部 */}
										<div className="flex-shrink-0 w-full">
											<ConversationHeader />
										</div>

										{/* 对话内容区域 */}
										<div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 sm:px-3 md:px-4 py-2">
											<CompactConversationStream />
										</div>

										{/* 输入区域 */}
										<div className="flex-shrink-0 w-full space-y-3 px-4 pb-6 pt-4 bg-background backdrop-blur supports-[backdrop-filter]:bg-background/75 border-t border-border/30">
											{/* 操作按钮区域 */}
											<div className="flex justify-center">
												<div className="inline-flex items-center justify-center rounded-full border border-primary/10 shadow-xs bg-background/80 backdrop-blur-sm">
													{/* 查看项目资产按钮 */}
													<Button
														variant="ghost"
														size="lg"
														onClick={handleShowAssets}
														className={`gap-2 transition-all duration-200 rounded-l-full rounded-r-none px-5 py-2.5 text-sm font-medium ${
															currentView === "assets"
																? "bg-primary/90 text-primary-foreground"
																: "text-primary hover:bg-primary/10"
														} border-r border-primary/10 h-8 min-h-8`}
													>
														<FolderOpen className="w-4 h-4" />
														<span className="font-medium">
															{currentView === "assets"
																? "隐藏资产"
																: "项目资产"}
														</span>
													</Button>

													{/* 创建实验按钮 */}
													<Button
														variant="ghost"
														size="lg"
														className="gap-2 bg-primary hover:bg-primary/90 text-primary-foreground transition-all duration-200 rounded-none px-6 py-2.5 text-sm font-semibold h-8 min-h-8"
														onClick={() =>
															eventBus.emit("experiments:open-workflow")
														}
													>
														<FlaskConical className="w-4 h-4" />
														<span className="font-semibold">创建实验</span>
													</Button>

													{/* 查看项目实验按钮 */}
													<Button
														variant="ghost"
														size="lg"
														onClick={handleShowExperiments}
														className={`gap-2 transition-all duration-200 rounded-r-full rounded-l-none px-5 py-2.5 text-sm font-medium ${
															currentView === "experiments"
																? "bg-primary/90 text-primary-foreground"
																: "text-primary hover:bg-primary/10"
														} h-8 min-h-8`}
													>
														<ListTodo className="w-4 h-4" />
														<span className="font-medium">
															{currentView === "experiments"
																? "隐藏实验"
																: "项目实验"}
														</span>
													</Button>
												</div>
											</div>

											<EnhancedInputController />
										</div>
									</div>
								</div>
							</ResizablePanel>

							{/* 右侧驾驶舱面板 */}
							<>
								{/* 可调整的分割线 */}
								<ResizableHandle className="w-2 bg-slate-200 hover:bg-slate-400 transition-colors border-l-2 border-r-2 border-transparent hover:border-slate-500" withHandle />
								<ResizablePanel
									ref={cockpitPanelRef}
									defaultSize={40}
									minSize={30}
									maxSize={70}
								>
									<CanvasPanel />
								</ResizablePanel>
							</>
						</ResizablePanelGroup>
					) : (
						// 纯对话模式：居中显示，限制宽度为60%
						<div className="h-full flex justify-center overflow-hidden px-4">
							<div className="relative h-full w-full max-w-[60%] flex flex-col overflow-hidden">
								{/* 对话头部 */}
								<div className="flex-shrink-0 w-full">
									<ConversationHeader />
								</div>

								{/* 对话内容区域 */}
								<div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-2 sm:px-3 md:px-4 py-2">
									<CompactConversationStream />
								</div>

								{/* 输入区域 */}
								<div className="flex-shrink-0 w-full space-y-3 px-3 sm:px-4 pb-6 pt-4 bg-background backdrop-blur supports-[backdrop-filter]:bg-background/75 border-t border-border/30">
									{/* 操作按钮区域 */}
									<div className="flex justify-center max-w-3xl mx-auto">
										<div className="inline-flex items-center justify-center rounded-full border border-primary/10 shadow-xs bg-background/80 backdrop-blur-sm">
											{/* 查看项目资产按钮 */}
											<Button
												variant="ghost"
												size="sm"
												onClick={handleShowAssets}
												className="gap-1 sm:gap-2 text-primary hover:bg-primary/10 hover:text-primary transition-all duration-200 rounded-r-none rounded-l-full px-2.5 sm:px-6 py-1.5 sm:py-3 text-xs sm:text-sm font-medium h-6 min-h-6 sm:h-auto sm:min-h-auto border-r border-primary/10"
											>
												<FolderOpen className="w-3 h-3 sm:w-4 sm:h-4" />
												<span className="hidden sm:inline font-medium">项目资产</span>
												<span className="sm:hidden font-medium">资产</span>
											</Button>

											{/* 创建实验按钮 */}
											<Button
												variant="ghost"
												size="sm"
												className="gap-1 sm:gap-2 bg-primary hover:bg-primary/90 text-primary-foreground transition-all duration-200 rounded-none px-3 sm:px-8 py-1.5 sm:py-3 text-xs sm:text-sm font-semibold h-6 min-h-6 sm:h-auto sm:min-h-auto"
												onClick={() => eventBus.emit("experiments:open-workflow")}
											>
												<FlaskConical className="w-3 h-3 sm:w-4 sm:h-4" />
												<span className="hidden sm:inline font-semibold">创建实验</span>
												<span className="sm:hidden font-semibold">创建</span>
											</Button>

											{/* 查看项目实验按钮 */}
											<Button
												variant="ghost"
												size="sm"
												onClick={handleShowExperiments}
												className="gap-1 sm:gap-2 text-primary hover:bg-primary/10 hover:text-primary transition-all duration-200 rounded-l-none rounded-r-full px-2.5 sm:px-6 py-1.5 sm:py-3 text-xs sm:text-sm font-medium h-6 min-h-6 sm:h-auto sm:min-h-auto"
											>
												<ListTodo className="w-3 h-3 sm:w-4 sm:h-4" />
												<span className="hidden sm:inline font-medium">项目实验</span>
												<span className="sm:hidden font-medium">实验</span>
											</Button>
										</div>
									</div>

									{/* 输入控制器包装器，设置最大宽度 */}
									<div className="max-w-4xl mx-auto w-full">
										<EnhancedInputController />
									</div>
								</div>
							</div>
						</div>
					)
				)}
			</div>
		</ChatControllerProvider>
	)
}
