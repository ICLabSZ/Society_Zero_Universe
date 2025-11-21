/** @format */

"use client"

import { useState, useEffect } from "react"
import { CompactConversationStream } from "./compact-conversation-stream"
import { ConversationHeader } from "./conversation-header"
import { EnhancedInputController } from "./enhanced-input-controller"
import { WorkflowStepper } from "../workflow/workflow-stepper"
import { CanvasPanel } from "../canvas-panel/canvas-panel"
import { MobileFloatingMenu } from "./mobile-floating-menu"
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
	const [currentView, setCurrentView] = useState<"assets" | "experiments" | null>(null)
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
		const unsubscribe = eventBus.on("canvas:tab-closed", () => {
			// 当标签被关闭时，重置视图状态
			setCurrentView(null)
			// 驾驶舱关闭时，恢复左边栏默认状态
			if (isMobile) {
				setChatPanelHidden(false)
				setChatPanelCollapsed(false)
			}
		})

		// 监听驾驶舱状态变化
		const unsubscribeCockpit = eventBus.on("cockpit:visibility-changed", (data: { visible: boolean }) => {
			if (!data.visible) {
				setCurrentView(null)
				// 驾驶舱关闭时，恢复左边栏默认状态
				if (isMobile) {
					setChatPanelHidden(false)
					setChatPanelCollapsed(false)
				}
			}
		})

		return () => {
			unsubscribe?.()
			unsubscribeCockpit?.()
		}
	}, [eventBus, isMobile])

	const handleShowAssets = () => {
		try {
			if (showCockpit && currentView === "assets") {
				// 如果驾驶舱已打开且当前显示的是资产视图，则隐藏驾驶舱
				setShowCockpit(false)
				setCurrentView(null)
				// 重置导航模式为默认
				eventBus.emit("canvas:set-navigation-mode", { mode: "default" })
			} else {
				// 否则显示资产视图
				setShowCockpit(true)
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
		} catch (error) {
			console.error("Error in handleShowAssets:", error)
			// 发生错误时重置状态
			setShowCockpit(false)
			setCurrentView(null)
		}
	}

	const handleShowExperiments = () => {
		if (showCockpit && currentView === "experiments") {
			// 如果驾驶舱已打开且当前显示的是实验视图，则隐藏驾驶舱
			setShowCockpit(false)
			setCurrentView(null)
			// 重置导航模式为默认
			eventBus.emit("canvas:set-navigation-mode", { mode: "default" })
		} else {
			// 否则显示实验视图
			setShowCockpit(true)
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

	return (
		<ChatControllerProvider>
		<div ref={swipeRef} className='h-full bg-background overflow-hidden'>
							{showCockpit ? (
				isMobile ? (
					// 移动端：侧边栏+主内容布局
					<div className='h-full flex'>
						{/* 左侧对话面板 - 支持三种状态：展开、收缩、隐藏 */}
						{!chatPanelHidden ? (
							<div
								className={`relative bg-background border-r border-border/30 transition-all duration-300 flex-shrink-0 ${
									chatPanelCollapsed ? 'w-12' : 'w-80 max-w-[85vw]'
								}`}
							>
								{!chatPanelCollapsed ? (
									// 展开的对话面板
									<div className='h-full flex flex-col overflow-hidden'>
										{/* 对话头部 - 紧凑版 */}
										<div className='flex-shrink-0 bg-background/70 backdrop-blur-sm border-b border-border/20 px-3 py-2 safe-area-inset-top'>
											<div className='flex items-center justify-between'>
												<span className='text-xs font-medium text-muted-foreground truncate px-1'>
													{conversation.title || '对话'}
												</span>
												<div className='flex items-center gap-1'>
													{/* 收缩按钮 */}
													<Button
														variant='ghost'
														size='sm'
														onClick={() => setChatPanelCollapsed(true)}
														className='h-8 w-8 p-0 text-muted-foreground hover:text-foreground hover:bg-primary/10 transition-colors'
														title='收缩对话'
													>
														<ArrowLeft className='w-4 h-4' />
													</Button>
													<Button
														variant='ghost'
														size='sm'
														onClick={() => setShowCockpit(false)}
														className='h-6 w-6 p-0 text-muted-foreground hover:text-foreground'
														title='关闭驾驶舱'
													>
														<X className='w-3 h-3' />
													</Button>
												</div>
											</div>
										</div>

										{/* 对话内容区域 */}
										<div className='flex-1 min-h-0 overflow-y-auto overscroll-contain'>
											<CompactConversationStream />
										</div>

										{/* 输入区域 - 超紧凑版 */}
										<div className='flex-shrink-0 space-y-2 px-3 py-3 bg-background/95 backdrop-blur border-t border-border/20 safe-area-inset-bottom'>
											{/* 操作按钮区域 - 极简版 */}
											<div className='flex justify-center'>
												<div className='inline-flex items-center justify-center rounded-full border border-primary/20 shadow-sm'>
													{/* 资产按钮 */}
													<Button
														variant='ghost'
														size='sm'
														onClick={handleShowAssets}
														className={`gap-1 transition-all duration-200 rounded-l-full rounded-r-none px-2 py-1 text-[10px] font-medium h-6 ${
															currentView === "assets"
																? "bg-primary/10 text-primary"
																: "text-primary hover:bg-primary/10"
														}`}
													>
														<FolderOpen className='w-3 h-3' />
														<span>资产</span>
													</Button>

													{/* 创建按钮 */}
													<Button
														variant='default'
														size='sm'
														className='gap-1 bg-[#61CBF4] hover:bg-[#4BB5E3] text-primary-foreground transition-all duration-200 rounded-none px-2 py-1 text-[10px] font-medium h-6'
														onClick={() => eventBus.emit("experiments:open-workflow")}
													>
														<FlaskConical className='w-3 h-3' />
														<span>创建</span>
													</Button>

													{/* 实验按钮 */}
													<Button
														variant='ghost'
														size='sm'
														onClick={handleShowExperiments}
														className={`gap-1 transition-all duration-200 rounded-r-full rounded-l-none px-2 py-1 text-[10px] font-medium h-6 ${
															currentView === "experiments"
																? "bg-primary/10 text-primary"
																: "text-primary hover:bg-primary/10"
														}`}
													>
														<ListTodo className='w-3 h-3' />
														<span>实验</span>
													</Button>
												</div>
											</div>

											<EnhancedInputController />
										</div>
									</div>
								) : (
									// 收缩的对话面板
									<div className='h-full flex flex-col items-center justify-center py-4 safe-area-inset-top'>
										{/* 展开按钮 */}
										<div className='flex-shrink-0 mb-3'>
											<Button
												variant='ghost'
												size='sm'
												onClick={() => setChatPanelCollapsed(false)}
												className='h-12 w-12 p-0 text-muted-foreground hover:text-foreground hover:bg-primary/10 transition-colors rounded-lg'
												title='展开对话'
											>
												<ChevronRight className='w-6 h-6' />
											</Button>
										</div>

										{/* 垂直文字 */}
										<div className='text-xs text-muted-foreground writing-mode-vertical mb-4 flex-shrink-0'>
											对话
										</div>

										{/* 隐藏按钮 */}
										<div className='flex-shrink-0'>
											<Button
												variant='ghost'
												size='sm'
												onClick={() => setChatPanelHidden(true)}
												className='h-8 w-8 p-0 text-muted-foreground hover:text-foreground hover:bg-destructive/10 text-destructive hover:text-destructive transition-colors rounded-lg'
												title='隐藏面板'
											>
												<X className='w-4 h-4' />
											</Button>
										</div>
									</div>
								)}
							</div>
						) : null}

						{/* 右侧主内容区域 */}
						<div className='flex-1 min-w-0 relative'>
							{(chatPanelCollapsed || chatPanelHidden) && (
								// 对话面板收缩或隐藏时显示的三线菜单按钮
								<div className='absolute left-3 top-3 z-10 safe-area-inset-top safe-area-inset-left'>
									{chatPanelHidden ? (
										// 完全隐藏时显示三线菜单
										<Button
											variant='default'
											size='sm'
											onClick={() => {
												setChatPanelHidden(false)
												setChatPanelCollapsed(true)
											}}
											className='h-12 w-12 p-0 bg-primary text-primary-foreground hover:bg-primary/90 border-2 border-primary/30 shadow-lg transition-colors'
											title='显示菜单'
										>
											<Menu className='w-6 h-6' />
										</Button>
									) : (
										// 收缩时显示展开按钮
										<Button
											variant='default'
											size='sm'
											onClick={() => setChatPanelCollapsed(false)}
											className='h-10 w-10 p-0 bg-primary text-primary-foreground hover:bg-primary/90 shadow-lg transition-colors'
											title='展开对话'
										>
											<ChevronRight className='w-5 h-5' />
										</Button>
									)}
								</div>
							)}

							<CanvasPanel />
						</div>
					</div>
				) : (
					// 桌面端：水平分割布局
					<ResizablePanelGroup
						direction='horizontal'
						className='h-full'
					>
						{/* 左侧对话面板 */}
						<ResizablePanel
							defaultSize={60}
							minSize={40}
							className='min-w-0'
						>
							<div className='h-full flex justify-center overflow-hidden'>
								<div className='relative h-full w-full max-w-full flex flex-col overflow-hidden'>
									{/* 对话头部 */}
									<div className='flex-shrink-0 w-full'>
										<ConversationHeader />
									</div>

									{/* 对话内容区域 */}
									<div className='flex-1 min-h-0 overflow-y-auto overscroll-contain'>
										<CompactConversationStream />
									</div>

									{/* 输入区域 */}
									<div className='flex-shrink-0 w-full space-y-3 px-4 pb-6 pt-4 bg-background backdrop-blur supports-[backdrop-filter]:bg-background/75 border-t border-border/30'>
										{/* 操作按钮区域 */}
										<div className='flex justify-center'>
											<div className='inline-flex items-center justify-center rounded-full border border-primary/20 shadow-sm'>
												{/* 查看项目资产按钮 */}
												<Button
													variant='ghost'
													size='lg'
													onClick={handleShowAssets}
													className={`gap-3 transition-all duration-200 rounded-l-full rounded-r-none px-6 py-3 text-base font-medium ${
														currentView === "assets"
															? "bg-primary/10 text-primary"
															: "text-primary hover:bg-primary/10"
													}`}
												>
													<FolderOpen className='w-5 h-5' />
													<span>
														{currentView === "assets"
															? "隐藏资产"
															: "项目资产"}
													</span>
												</Button>

												{/* 创建实验按钮 */}
												<Button
													variant='default'
													size='lg'
													className='gap-3 bg-[#61CBF4] hover:bg-[#4BB5E3] text-primary-foreground transition-all duration-200 rounded-none px-8 py-3 text-base font-medium'
													onClick={() =>
														eventBus.emit("experiments:open-workflow")
													}
												>
													<FlaskConical className='w-5 h-5' />
													<span>创建实验</span>
												</Button>

												{/* 查看项目实验按钮 */}
												<Button
													variant='ghost'
													size='lg'
													onClick={handleShowExperiments}
													className={`gap-3 transition-all duration-200 rounded-r-full rounded-l-none px-6 py-3 text-base font-medium ${
														currentView === "experiments"
															? "bg-primary/10 text-primary"
															: "text-primary hover:bg-primary/10"
													}`}
												>
													<ListTodo className='w-5 h-5' />
													<span>
														{currentView === "experiments"
															? "隐藏实验"
															: "项目实验"}
													</span>
												</Button>
											</div>
										</div>

										{/* WorkflowStepper 暂时注释掉 */}
										{/* <WorkflowStepper /> */}

										<EnhancedInputController />
									</div>
								</div>
							</div>
						</ResizablePanel>

						{/* 可调整的分割线 */}
						<ResizableHandle className='w-2 bg-slate-200 hover:bg-slate-400 transition-colors border-l-2 border-r-2 border-transparent hover:border-slate-500' withHandle />

						{/* 右侧驾驶舱面板 */}
						<ResizablePanel
							ref={cockpitPanelRef}
							defaultSize={cockpitSize}
							minSize={30}
							maxSize={70}
							onResize={(size) => setCockpitSize(size)}
						>
							<CanvasPanel />
						</ResizablePanel>
					</ResizablePanelGroup>
				)
			) : (
				// 不显示驾驶舱时的纯对话界面
				<div className='h-full flex justify-center overflow-hidden'>
					<div className='relative h-full w-full max-w-full sm:max-w-[50vw] flex flex-col overflow-hidden'>
						<div className='flex-shrink-0 w-full'>
							<ConversationHeader />
						</div>
						<div className='flex-1 min-h-0 overflow-y-auto overscroll-contain'>
							<CompactConversationStream />
						</div>
						<div className='flex-shrink-0 w-full space-y-3 px-3 sm:px-4 pb-6 pt-4 bg-background backdrop-blur supports-[backdrop-filter]:bg-background/75 border-t border-border/30'>
							{/* 操作按钮区域 */}
							<div className='flex justify-center'>
								<div className='inline-flex items-center justify-center rounded-full border border-primary/20 shadow-sm'>
									{/* 查看项目资产按钮 */}
									<Button
										variant='ghost'
										size='sm'
										onClick={handleShowAssets}
										className='gap-2 sm:gap-3 text-primary hover:bg-primary/10 transition-all duration-200 rounded-r-none rounded-l-full px-3 sm:px-6 py-2 sm:py-3 text-xs sm:text-base font-medium h-8 sm:h-auto'
									>
										<FolderOpen className='w-3 h-3 sm:w-5 sm:h-5' />
										<span className='hidden sm:inline'>项目资产</span>
										<span className='sm:hidden'>资产</span>
									</Button>

									{/* 创建实验按钮 */}
									<Button
										variant='default'
										size='sm'
										className='gap-2 sm:gap-3 bg-[#61CBF4] hover:bg-[#4BB5E3] text-primary-foreground transition-all duration-200 rounded-none px-4 sm:px-8 py-2 sm:py-3 text-xs sm:text-base font-medium h-8 sm:h-auto'
										onClick={() => eventBus.emit("experiments:open-workflow")}
									>
										<FlaskConical className='w-3 h-3 sm:w-5 sm:h-5' />
										<span className='hidden sm:inline'>创建实验</span>
										<span className='sm:hidden'>创建</span>
									</Button>

									{/* 查看项目实验按钮 */}
									<Button
										variant='ghost'
										size='sm'
										onClick={handleShowExperiments}
										className='gap-2 sm:gap-3 text-primary hover:bg-primary/10 transition-all duration-200 rounded-l-none rounded-r-full px-3 sm:px-6 py-2 sm:py-3 text-xs sm:text-base font-medium h-8 sm:h-auto'
									>
										<ListTodo className='w-3 h-3 sm:w-5 sm:h-5' />
										<span className='hidden sm:inline'>项目实验</span>
										<span className='sm:hidden'>实验</span>
									</Button>
								</div>
							</div>

							{/* WorkflowStepper 暂时注释掉 */}
							{/* <WorkflowStepper /> */}

							<EnhancedInputController />
						</div>
					</div>
				</div>
			)}

			{/* 移动端浮动菜单 - 当左边栏完全隐藏时显示 */}
			{isMobile && chatPanelHidden && showCockpit && (
				<MobileFloatingMenu
					isVisible={true}
					onExpandChat={() => {
						setChatPanelHidden(false)
						setChatPanelCollapsed(false)
					}}
					onShowAssets={handleShowAssets}
					onCreateExperiment={() => eventBus.emit("experiments:open-workflow")}
					onShowExperiments={handleShowExperiments}
					currentView={currentView}
				/>
			)}
		</div>
	</ChatControllerProvider>
	)
}
