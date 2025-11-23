/** @format */

"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { FlaskConical, Trash2, Clock, Loader2, LayoutGrid, List, ArrowUp, ArrowDown } from "lucide-react"

import { useCurrentProject } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { useEventBus } from "@/app/dashboard/pro/components/core/event-bus"
import { createExperimentsAPI, type ExperimentSummary } from "@/app/dashboard/pro/lib/api/experiments"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useToast } from "@/hooks/use-toast"
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog"

type ExperimentStatus = "running" | "completed" | "failed" | "pending" | "paused" | "unknown"

interface ExperimentWithStatus extends ExperimentSummary {
	status?: ExperimentStatus
	isLoadingStatus?: boolean
}

const STATUS_VARIANTS: Record<
	ExperimentStatus,
	"default" | "secondary" | "outline" | "destructive" | "success"
> = {
	running: "success",
	completed: "secondary",
	failed: "destructive",
	pending: "outline",
	paused: "outline",
	unknown: "default",
}

const STATUS_BORDER_COLORS: Record<ExperimentStatus, string> = {
	running: "border-green-500",
	completed: "border-gray-500",
	failed: "border-red-500",
	pending: "border-yellow-500",
	paused: "border-blue-500",
	unknown: "border-gray-300",
}

const STATUS_LABELS: Record<ExperimentStatus, string> = {
	running: "运行中",
	completed: "已完成",
	failed: "失败",
	pending: "等待中",
	paused: "已暂停",
	unknown: "未知",
}

export function ExperimentsView() {
	const { projectId } = useCurrentProject()
	const eventBus = useEventBus()
	const { toast } = useToast()

	const api = useMemo(() => {
		if (!projectId) {
			return null
		}
		try {
			return createExperimentsAPI(projectId)
		} catch (error) {
			console.error("创建 ExperimentsAPI 失败:", error)
			return null
		}
	}, [projectId])

	const [experiments, setExperiments] = useState<ExperimentWithStatus[]>([])
	const [isLoading, setIsLoading] = useState(false)
	const [deletingId, setDeletingId] = useState<string | null>(null)
	const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
	const [experimentToDelete, setExperimentToDelete] = useState<ExperimentWithStatus | null>(null)
	const [viewMode, setViewMode] = useState<"card" | "list">("card")
	const [sortKey, setSortKey] = useState<"status" | "createdAt" | null>(null)
	const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc")

	const handleSort = (key: "status" | "createdAt") => {
		if (sortKey === key) {
			setSortDirection(sortDirection === "asc" ? "desc" : "asc")
		} else {
			setSortKey(key)
			setSortDirection("asc")
		}
	}

	const sortedExperiments = useMemo(() => {
		if (!sortKey) {
			return experiments
		}

		return [...experiments].sort((a, b) => {
			let aValue: any
			let bValue: any

			if (sortKey === "status") {
				aValue = a.status || "unknown"
				bValue = b.status || "unknown"
			} else if (sortKey === "createdAt") {
				aValue = new Date((a.metadata as any)?.created_at || 0).getTime()
				bValue = new Date((b.metadata as any)?.created_at || 0).getTime()
			}

			if (aValue < bValue) {
				return sortDirection === "asc" ? -1 : 1
			}
			if (aValue > bValue) {
				return sortDirection === "asc" ? 1 : -1
			}
			return 0
		})
	}, [experiments, sortKey, sortDirection])

	const loadExperiments = useCallback(async () => {
		if (!api) return
		setIsLoading(true)
		try {
			const list = await api.listExperiments()
			// 初始化实验，状态设为 loading
			const experimentsWithStatus: ExperimentWithStatus[] = list.map(exp => ({
				...exp,
				status: "unknown" as ExperimentStatus,
				isLoadingStatus: true,
			}))
			setExperiments(experimentsWithStatus)

			// 异步加载每个实验的状态（不阻塞UI显示）
			Promise.all(
				experimentsWithStatus.map(async (exp) => {
					try {
						const statusResponse = await api.getMonitoringStatus(exp.experiment_id)
						return {
							experiment_id: exp.experiment_id,
							status: statusResponse.status as ExperimentStatus,
						}
					} catch (error) {
						console.error(`加载实验 ${exp.experiment_id} 状态失败:`, error)
						return {
							experiment_id: exp.experiment_id,
							status: "unknown" as ExperimentStatus,
						}
					}
				})
			).then(statusResults => {
				// 更新状态
				setExperiments(prev =>
					prev.map(exp => {
						const statusResult = statusResults.find(r => r.experiment_id === exp.experiment_id)
						return {
							...exp,
							status: statusResult?.status || "unknown",
							isLoadingStatus: false,
						}
					})
				)
			})
		} catch (error: any) {
			console.error("加载项目实验失败:", error)
			toast({
				variant: "destructive",
				description: error?.message ?? "加载项目实验失败",
			})
		} finally {
			setIsLoading(false)
		}
	}, [api, toast])

	useEffect(() => {
		if (!api) {
			setExperiments([])
			return
		}
		void loadExperiments()
	}, [api, loadExperiments])

	useEffect(() => {
		const unsubscribe = eventBus.on("experiments:refresh", () => {
			void loadExperiments()
		})
		return unsubscribe
	}, [eventBus, loadExperiments])

	const handleCardClick = (experiment: ExperimentSummary) => {
		console.log('🔗 实验管理页面：点击实验卡片，设置来源标记')

		// 多重方式设置来源标记
		if (typeof window !== 'undefined' && typeof sessionStorage !== 'undefined') {
			sessionStorage.setItem('experimentViewSource', 'management-page')
			console.log('✅ 已设置 sessionStorage 标记: management-page')

			// 立即验证是否设置成功
			const verify = sessionStorage.getItem('experimentViewSource')
			console.log('验证 sessionStorage 标记:', verify)
		}

		// 通过 URL 参数传递来源信息
		const currentUrl = new URL(window.location.href)
		currentUrl.searchParams.set('from', 'management')
		console.log('设置 URL 参数:', currentUrl.toString())

		// Emit the existing event that EnhancedTabBar listens to.
		// This event already contains the "activate or create" logic.
		eventBus.emit("canvas:open-experiment", {
			experimentId: experiment.experiment_id,
			experimentName: experiment.metadata?.experiment_name,
			status: "unknown", // The detail view will be responsible for fetching the latest status
			from: 'management-page' // 额外通过事件传递来源信息
		})
	}

	const handleDeleteClick = (experiment: ExperimentSummary, e: React.MouseEvent) => {
		e.stopPropagation() // 阻止卡片点击事件
		setExperimentToDelete(experiment)
		setDeleteDialogOpen(true)
	}

	const confirmDelete = async () => {
		if (!api || !experimentToDelete) return

		setDeletingId(experimentToDelete.experiment_id)
		try {
			await api.deleteExperiment(experimentToDelete.experiment_id)
			toast({
				description: `实验 "${experimentToDelete.metadata?.experiment_name || experimentToDelete.experiment_id}" 已删除`,
			})
			// 刷新列表
			await loadExperiments()
			// 通知其他组件实验已删除
			eventBus.emit("experiments:refresh", {})
		} catch (error: any) {
			console.error("删除实验失败:", error)
			toast({
				variant: "destructive",
				description: error?.message ?? "删除实验失败",
			})
		} finally {
			setDeletingId(null)
			setDeleteDialogOpen(false)
			setExperimentToDelete(null)
		}
	}

	const formatDate = (dateString: string | undefined) => {
		if (!dateString) return "未知"
		try {
			const date = new Date(dateString)
			return date.toLocaleString("zh-CN", {
				year: "numeric",
				month: "2-digit",
				day: "2-digit",
				hour: "2-digit",
				minute: "2-digit",
			})
		} catch {
			return "未知"
		}
	}

	return (
		<div className='h-full p-3 md:p-4'>
			<div className='flex items-center justify-between mb-3 md:mb-4'>
				<div className="flex items-center gap-3 md:gap-4">
					<h1 className='text-xl md:text-2xl font-bold'>项目实验</h1>
					{/* 只在桌面端显示视图切换按钮 */}
					<div className="hidden sm:flex items-center gap-1 rounded-md bg-gray-100 p-1 dark:bg-gray-800">
						<Button
							variant={viewMode === 'card' ? 'secondary' : 'ghost'}
							size="sm"
							className="h-7"
							onClick={() => setViewMode('card')}
						>
							<LayoutGrid className="h-4 w-4" />
						</Button>
						<Button
							variant={viewMode === 'list' ? 'secondary' : 'ghost'}
							size="sm"
							className="h-7"
							onClick={() => setViewMode('list')}
						>
							<List className="h-4 w-4" />
						</Button>
					</div>
				</div>
				<Button
					variant='ghost'
					size='icon'
					onClick={loadExperiments}
					disabled={isLoading}
				>
					{/* <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} /> */}
				</Button>
			</div>
		<ScrollArea className='h-[calc(100%-4rem)]'>
				{experiments.length === 0 ? (
					<div className='flex h-full items-center justify-center text-sm text-muted-foreground'>
						<p>暂无实验，可在聊天中让AI创建。</p>
					</div>
				) : (
					<>
						{/* 卡片视图 - 手机端始终显示，桌面端根据选择显示 */}
						<div className={`${viewMode === "card" ? "block" : "hidden sm:block"} grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4`}>
							{sortedExperiments.map((exp) => (
								<Card
									key={exp.experiment_id}
									className={`cursor-pointer transition-all relative group border-l-4 hover:shadow-md ${
										STATUS_BORDER_COLORS[exp.status || "unknown"]
									}`}
									onClick={() => handleCardClick(exp)}
								>
									<CardHeader className='pb-3'>
										<CardTitle className='truncate flex items-center gap-2'>
											<FlaskConical className='h-4 w-4' />
											{exp.metadata?.experiment_name ?? exp.experiment_id}
										</CardTitle>
									</CardHeader>
									<CardContent className='space-y-2'>
										{/* 状态徽章 */}
										<div className='flex items-center gap-2'>
											{exp.isLoadingStatus ? (
												<div className='flex items-center gap-1 text-xs text-muted-foreground'>
													<Loader2 className='h-3 w-3 animate-spin' />
													<span>加载状态中...</span>
												</div>
											) : (
												<Badge variant={STATUS_VARIANTS[exp.status || "unknown"]}>
													{STATUS_LABELS[exp.status || "unknown"]}
												</Badge>
											)}
										</div>
										<p className='text-sm text-muted-foreground truncate'>
											ID: {exp.experiment_id}
										</p>
										<div className='flex items-center gap-1 text-xs text-muted-foreground'>
											<Clock className='h-3 w-3' />
											<span>
												{formatDate((exp.metadata as any)?.created_at)}
											</span>
										</div>
										<Button
											variant='ghost'
											size='sm'
											className='absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity'
											onClick={(e) => handleDeleteClick(exp, e)}
											disabled={deletingId === exp.experiment_id}
										>
											<Trash2 className='h-4 w-4 text-destructive' />
										</Button>
									</CardContent>
								</Card>
							))}
						</div>

						{/* 列表视图 - 仅在桌面端且选择列表模式时显示 */}
						{viewMode === "list" && (
							<div className="hidden sm:block border rounded-md">
								{/* 表头 */}
								<div
									className="grid items-center gap-4 px-4 py-2 text-sm font-medium text-muted-foreground border-b bg-muted/30"
									style={{ gridTemplateColumns: '2fr 2fr 120px 180px 60px' }}
								>
									<div>名称</div>
									<div>ID</div>
									<div
										className="flex items-center gap-1 cursor-pointer select-none"
										onClick={() => handleSort('status')}
									>
										状态
										{sortKey === 'status' && (
											sortDirection === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />
										)}
									</div>
									<div
										className="flex items-center gap-1 cursor-pointer select-none"
										onClick={() => handleSort('createdAt')}
									>
										创建时间
										{sortKey === 'createdAt' && (
											sortDirection === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />
										)}
									</div>
									<div className="text-center">操作</div>
								</div>

								{/* 表格内容 */}
								<div className="divide-y">
									{sortedExperiments.map((exp) => (
										<div
											key={exp.experiment_id}
											className="group grid items-center gap-4 px-4 py-3 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors"
											style={{ gridTemplateColumns: '2fr 2fr 120px 180px 60px' }}
											onClick={() => handleCardClick(exp)}
										>
											<div className="font-semibold truncate">
												{exp.metadata?.experiment_name ?? exp.experiment_id}
											</div>
											<div className="text-sm text-muted-foreground truncate font-mono">
												{exp.experiment_id}
											</div>
											<div className="flex items-center">
												{exp.isLoadingStatus ? (
													<div className='flex items-center gap-1 text-xs text-muted-foreground'>
														<Loader2 className='h-3 w-3 animate-spin' />
														<span>加载中</span>
													</div>
												) : (
													<Badge variant={STATUS_VARIANTS[exp.status || "unknown"]}>
														{STATUS_LABELS[exp.status || "unknown"]}
													</Badge>
												)}
											</div>
											<div className="text-sm text-muted-foreground">
												{formatDate((exp.metadata as any)?.created_at)}
											</div>
											<div className="flex items-center justify-center">
												<Button
													variant="ghost"
													size="icon"
													className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity"
													onClick={(e) => handleDeleteClick(exp, e)}
												>
													<Trash2 className="h-4 w-4 text-destructive" />
												</Button>
											</div>
										</div>
									))}
								</div>
							</div>
						)}
					</>
				)}
			</ScrollArea>

			{/* 删除确认对话框 */}
			<AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
				<AlertDialogContent className="bg-slate-100 dark:bg-gray-800 max-w-sm mx-4">
					<AlertDialogHeader>
						<AlertDialogTitle>确认删除实验</AlertDialogTitle>
						<AlertDialogDescription>
							你确定要删除实验 "{experimentToDelete?.metadata?.experiment_name || experimentToDelete?.experiment_id}" 吗？
							此操作将永久删除实验的所有数据，无法恢复。
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>取消</AlertDialogCancel>
						<AlertDialogAction
							onClick={confirmDelete}
							className='bg-destructive text-destructive-foreground hover:bg-destructive/90'
						>
							确认删除
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	)
}
