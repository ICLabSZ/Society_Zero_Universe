/** @format */

"use client"

import { useEffect, useMemo, useState } from "react"
import { Loader2, ScrollText, CheckCircle2, ChevronDown } from "lucide-react"

import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"

import { getSchedule, listSchedules } from "@/app/dashboard/pro/lib/api/schedules"
import { ExperimentNotebook } from "@/app/dashboard/pro/components/experiments/experiment-notebook"
import { buildNotebookPreview } from "@/app/dashboard/pro/lib/notebook-preview-builder"

import type { ScheduleSummary, ScheduleSpec } from "@/src/types/schedules"
import type { AgentSet } from "@/app/dashboard/pro/types/agents"
import type { EnvAssetDetail } from "@/src/types/environments"

export interface ExperimentSelections {
	schedule?: string
	steps: number
}

export interface LogicPreviewEntry {
	moduleName: string
	code?: string
	error?: string
}

export interface ExperimentReviewData {
	schedule: ScheduleSpec
	agentSet: AgentSet | null
	environment: EnvAssetDetail | null
	logics: LogicPreviewEntry[]
}

interface ExperimentWorkflowModalProps {
	projectId: string
	isOpen: boolean
	step: "select" | "review"
	selections: ExperimentSelections
	onSelectionChange: (field: keyof ExperimentSelections, value: string | number) => void
	onClose: () => void
	onNext: () => void
	onBack: () => void
	onConfirm: () => void
	onTrialRun?: () => void
	isPreparing: boolean
	isSubmitting: boolean
	assetPreviewLoading: boolean
	assetPreviewError: string | null
	reviewData: ExperimentReviewData | null
	isMobile?: boolean
}

const STEP_LABELS: Record<ExperimentWorkflowModalProps["step"], string> = {
	select: "选择实验流程",
	review: "速览确认",
}

export function ExperimentWorkflowModal({
	projectId,
	isOpen,
	step,
	selections,
	onSelectionChange,
	onClose,
	onNext,
	onBack,
	onConfirm,
	onTrialRun,
	isPreparing,
	isSubmitting,
	assetPreviewLoading,
	assetPreviewError,
	reviewData,
	isMobile = false,
}: ExperimentWorkflowModalProps) {
	// 运行步骤详情对话框状态
	const [showStepsDialog, setShowStepsDialog] = useState(false)
	const [scheduleOptions, setScheduleOptions] = useState<ScheduleSummary[]>([])
	const [isLoadingOptions, setIsLoadingOptions] = useState(false)
	const [loadError, setLoadError] = useState<string | null>(null)
	const [runningStepsCache, setRunningStepsCache] = useState<Record<string, string[]>>({})
	const [isLoadingSteps, setIsLoadingSteps] = useState(false)
	const [stepsError, setStepsError] = useState<string | null>(null)
	const [assetsOpen, setAssetsOpen] = useState(false)
	const [showNotebookDialog, setShowNotebookDialog] = useState(false)

	useEffect(() => {
		setRunningStepsCache({})
		setStepsError(null)
		setIsLoadingSteps(false)
	}, [projectId])

	useEffect(() => {
		if (!isOpen || !projectId) {
			return
		}

		let cancelled = false
		const loadSchedules = async () => {
			setIsLoadingOptions(true)
			setLoadError(null)
			try {
				const schedules = await listSchedules(projectId)
				if (!cancelled) {
					setScheduleOptions(schedules ?? [])
				}
			} catch (error: any) {
				if (!cancelled) {
					setLoadError(error?.message ?? "加载 Schedule 列表失败")
				}
			} finally {
				if (!cancelled) {
					setIsLoadingOptions(false)
				}
			}
		}

		void loadSchedules()
		return () => {
			cancelled = true
		}
	}, [isOpen, projectId])

	useEffect(() => {
		const scheduleName = selections.schedule
		if (!isOpen || !projectId || !scheduleName) {
			setIsLoadingSteps(false)
			setStepsError(null)
			return
		}
		if (runningStepsCache[scheduleName]) {
			setIsLoadingSteps(false)
			setStepsError(null)
			return
		}

		let cancelled = false
		const loadSteps = async () => {
			setIsLoadingSteps(true)
			setStepsError(null)
			try {
				const schedule = await getSchedule(projectId, scheduleName)
				if (cancelled) return
				const steps = Array.isArray(schedule.running_steps) ? schedule.running_steps : []
				setRunningStepsCache((prev) => {
					if (prev[scheduleName]) {
						return prev
					}
					return { ...prev, [scheduleName]: steps }
				})
			} catch (error: any) {
				if (!cancelled) {
					setStepsError(error?.message ?? "加载运行步骤失败")
				}
			} finally {
				if (!cancelled) {
					setIsLoadingSteps(false)
				}
			}
		}

		void loadSteps()
		return () => {
			cancelled = true
		}
	}, [isOpen, projectId, selections.schedule, runningStepsCache])

	const disableNext = !selections.schedule

	const renderScheduleCards = () => (
		<ScrollArea className={cn(isMobile ? 'max-h-[50vh]' : 'h-72')}>
			<div className={cn('grid gap-2', isMobile ? 'grid-cols-1' : 'sm:grid-cols-2')}>
				{scheduleOptions.map((option) => {
					const isSelected = selections.schedule === option.name
					return (
						<button
							type='button'
							key={option.id}
							onClick={() => {
								onSelectionChange("schedule", option.name)
								if (isMobile) {
									setShowStepsDialog(true)
								}
							}}
							className={cn(
								"rounded-lg border text-left transition-all hover:border-primary/60 hover:shadow-sm",
								isSelected ? "border-primary bg-primary/5 shadow-sm" : "border-border bg-card",
								isMobile ? "p-3" : "p-4"
							)}
						>
							<div className='flex items-center justify-between'>
								<div className='flex items-center gap-2 min-w-0 flex-1'>
									<ScrollText className={cn('text-primary flex-shrink-0', isMobile ? 'h-3.5 w-3.5' : 'h-4 w-4')} />
									<span className={cn('font-medium truncate', isMobile ? 'text-sm' : 'text-base')}>{option.name}</span>
								</div>
								{isSelected && <CheckCircle2 className={cn('text-primary flex-shrink-0', isMobile ? 'h-3.5 w-3.5' : 'h-4 w-4')} />}
							</div>
							<div className={cn('text-xs text-muted-foreground', isMobile ? 'mt-1.5' : 'px-4 pb-4 pt-3')}>
								{isMobile ? (
									<>
										{new Date(option.updated_at).toLocaleDateString()}
										<span className="ml-2">{new Date(option.updated_at).toLocaleTimeString()}</span>
									</>
								) : (
									<>更新时间：{new Date(option.updated_at).toLocaleString()}</>
								)}
							</div>
						</button>
					)
				})}
			</div>
		</ScrollArea>
	)

	const selectedScheduleName = selections.schedule
	const selectedSteps = selectedScheduleName ? runningStepsCache[selectedScheduleName] ?? [] : []
	const assetLoading = step === "select" ? assetPreviewLoading : isPreparing
	const assetError = assetPreviewError

	const renderRunningStepsCard = () => (
		<Card className={cn(
			isMobile ? 'border-opacity-50' : 'h-full flex flex-col'
		)}>
			<CardHeader className={cn(
				'flex flex-row items-start justify-between space-y-0',
				isMobile ? 'px-3 py-2.5' : 'flex-shrink-0'
			)}>
				<div>
					<CardTitle className={cn(isMobile ? 'text-sm' : 'text-base')}>运行步骤预览</CardTitle>
					<CardDescription className={cn(isMobile ? 'text-xs mt-0.5' : 'text-sm')}>
						{isMobile ? '查看所选 Schedule 的运行流程' : '预览所选 实验流程的运行流程。'}
					</CardDescription>
				</div>
				{/* {isMobile ? null : (
					<Button variant="ghost" size="sm" onClick={() => setShowStepsDialog(true)}>
						查看详情
					</Button>
				)} */}
			</CardHeader>
			<CardContent className={cn(
				isMobile ? 'px-3 pb-3' : 'flex-1 overflow-y-auto'
			)}>
				{!selectedScheduleName ? (
					<p className={cn('text-muted-foreground', isMobile ? 'text-xs' : 'text-sm')}>请先在上方选择一个实验流程。</p>
				) : isLoadingSteps ? (
					<div className={cn('flex items-center gap-2 text-muted-foreground', isMobile ? 'text-xs' : 'text-sm')}>
						<Loader2 className={cn('animate-spin', isMobile ? 'h-3 w-3' : 'h-4 w-4')} />
						<span>{isMobile ? '加载中...' : '正在加载运行步骤...'}</span>
					</div>
				) : stepsError ? (
					<p className={cn('text-destructive', isMobile ? 'text-xs' : 'text-sm')}>{stepsError}</p>
				) : selectedSteps.length > 0 ? (
					<>
						{isMobile ? (
							<div className="space-y-2">
								<p className={cn('text-muted-foreground', 'text-xs')}>
									共 {selectedSteps.length} 个运行步骤
								</p>
								<Button
									variant="outline"
									size="sm"
									onClick={() => setShowStepsDialog(true)}
									className="w-full h-9 text-xs"
								>
									查看运行步骤详情
								</Button>
							</div>
						) : (
							<ol className={cn('space-y-2 text-muted-foreground', 'text-sm')}>
								{selectedSteps.map((stepText, index) => (
									<li key={`${selectedScheduleName}-step-${index}`} className='flex gap-3'>
										<span className={cn(
											'mt-0.5 inline-flex flex-shrink-0 items-center justify-center rounded-full bg-primary/10 font-medium text-primary',
											'h-6 w-6 text-xs'
										)}>
											{index + 1}
										</span>
										<span className='leading-6 text-foreground'>{stepText}</span>
									</li>
								))}
							</ol>
						)}
					</>
				) : (
					<p className={cn('text-muted-foreground', isMobile ? 'text-xs' : 'text-sm')}>该 Schedule 尚未提供运行步骤描述。</p>
				)}
			</CardContent>
		</Card>
	)

	const renderStaticAssetsSection = (withinGrid: boolean) => (
		<Collapsible
			open={assetsOpen}
			onOpenChange={setAssetsOpen}
		>
			<Card className={cn(
				"transition-all",
				withinGrid && "h-full flex flex-col",
				isMobile && 'border-opacity-50',
				!assetsOpen && (isMobile ? 'py-1' : 'py-2')
			)}>
				<CardHeader className={cn(
					'flex flex-row items-center justify-between space-y-0',
					isMobile ? 'px-3 py-2 items-center' : '',
					!isMobile && 'px-4 py-2'
				)}>
					<div>
						<CardTitle className={cn(
							"font-semibold",
							isMobile ? "text-xs" : "text-base"
						)}>使用的静态资产</CardTitle>
						{assetsOpen && (
							<CardDescription className={cn(isMobile ? "text-xs" : "text-sm")}>
								以下资产将在实验创建时被冻结为快照。
							</CardDescription>
						)}
					</div>
					<CollapsibleTrigger asChild>
						<Button variant='ghost' size='sm' className={cn(
							'h-8 px-2',
							isMobile && 'h-6 px-1 text-xs'
						)}>
							{assetsOpen ? "收起" : "展开"}
							<ChevronDown
								className={cn(
									"transition-transform duration-200",
									isMobile ? "ml-0 h-3 w-3" : "ml-1 h-4 w-4",
									assetsOpen ? "rotate-180" : "rotate-0"
								)}
							/>
						</Button>
					</CollapsibleTrigger>
				</CardHeader>
				<CollapsibleContent>
					<CardContent className={cn(isMobile ? 'px-3 pb-3 pt-0' : 'px-4 pb-4 pt-0')}>
						{!selectedScheduleName ? (
							<p className={cn('text-muted-foreground', isMobile ? 'text-xs' : 'text-sm')}>请先选择一个 Schedule。</p>
						) : assetLoading ? (
							<div className={cn(
								'flex items-center justify-center text-muted-foreground',
								isMobile ? 'h-12' : 'h-24'
							)}>
								<Loader2 className={cn('animate-spin', isMobile ? 'h-4 w-4' : 'h-5 w-5')} />
							</div>
						) : assetError ? (
							<p className={cn('text-destructive', isMobile ? 'text-xs' : 'text-sm')}>{assetError}</p>
						) : assetList.length > 0 ? (
							<ul className={cn('space-y-2', isMobile ? 'text-xs space-y-1' : 'text-sm')}>
								{assetList.map((entry) => (
									<li key={entry.label} className={cn(
										'rounded-md border border-dashed',
										isMobile ? 'px-2 py-0.5' : 'px-3 py-2'
									)}>
										<p className='text-xs font-medium uppercase tracking-wide text-muted-foreground'>
											{entry.label}
										</p>
										<div className={cn('mt-1 flex flex-wrap gap-1', isMobile ? 'gap-1' : 'gap-2')}>
											{entry.items.map((item, idx) => (
												<span
													key={`${entry.label}-${idx}`}
													className={cn(
														'rounded-md bg-muted px-2 py-1 text-foreground',
														isMobile ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-xs'
													)}
												>
													{item}
												</span>
											))}
										</div>
									</li>
								))}
							</ul>
						) : (
							<p className={cn('text-muted-foreground', isMobile ? 'text-xs' : 'text-sm')}>暂无资产信息。</p>
						)}
					</CardContent>
				</CollapsibleContent>
			</Card>
		</Collapsible>
	)

	const renderStepSelect = () => {
		const mainContent = (
			<div className={cn(isMobile ? 'space-y-3' : 'space-y-6')}>
				{isLoadingOptions ? (
					<div className={cn('flex items-center justify-center text-muted-foreground', isMobile ? 'h-24' : 'h-72')}>
						<Loader2 className={cn('animate-spin', isMobile ? 'h-4 w-4' : 'h-5 w-5')} />
					</div>
				) : scheduleOptions.length > 0 ? (
					renderScheduleCards()
				) : (
					<p className='text-sm text-muted-foreground text-center py-4'>暂无可用的 Schedule。</p>
				)}
				{loadError && <p className='text-sm text-destructive'>{loadError}</p>}
			</div>
		)

		const sectionsContent = (
			<div className={cn(
				'grid gap-3',
				isMobile ? 'grid-cols-1' : 'md:grid-cols-2'
			)}>
				{!isMobile && renderRunningStepsCard()}
				{renderStaticAssetsSection(true)}
			</div>
		)

		return (
			<div className={cn(isMobile ? 'space-y-2' : 'space-y-6')}>
				{mainContent}
				{sectionsContent}
			</div>
		)
	}

	const notebookPreview = useMemo(() => {
		if (!reviewData) {
			return null
		}
		try {
			return buildNotebookPreview({
				schedule: reviewData.schedule,
				agentSet: reviewData.agentSet,
				environment: reviewData.environment,
				steps: selections.steps,
				experimentName: reviewData.schedule.name ?? selections.schedule,
			})
		} catch (error) {
			console.error("构建实验记录本预览失败", error)
			return null
		}
	}, [reviewData, selections.steps, selections.schedule])

	const assetList = useMemo(() => {
		if (!reviewData) {
			return []
		}
		const dependencies = reviewData.schedule.dependencies ?? {}
		const entries: { label: string; items: string[] }[] = []

		const scheduleName =
			reviewData.schedule.name || selections.schedule || dependencies.agent_set || "未命名 Schedule"
		entries.push({ label: "Schedule", items: [scheduleName] })

		const agentSetName =
			reviewData.agentSet?.version?.name ||
			dependencies.agent_set ||
			"未选择 Agent Set"
		entries.push({ label: "Agent Set", items: [agentSetName] })

		const environmentName =
			reviewData.environment?.name ||
			dependencies.environment ||
			"未选择 Environment"
		entries.push({ label: "Environment", items: [environmentName] })

		const logicModules = reviewData.logics.map((logic) => logic.moduleName).filter(Boolean)
		entries.push({ label: "Logic 模块", items: logicModules.length ? logicModules : ["无声明"] })

		return entries
	}, [reviewData, selections.schedule])

	const renderStepReview = () => {
		const notebookContent = notebookPreview ? (
			isMobile ? (
				<Card
					className="border border-dashed border-border bg-card cursor-pointer hover:border-primary/60 transition-colors py-2"
					onClick={() => setShowNotebookDialog(true)}
				>
					<CardContent className="p-2">
						<div className="flex items-center justify-between">
							<div className="flex-1 min-w-0">
								<h4 className="text-xs font-medium text-foreground leading-tight">实验记录本预览</h4>
							</div>
							<ScrollText className="h-3 w-3 text-muted-foreground flex-shrink-0 ml-2" />
						</div>
					</CardContent>
				</Card>
			) : (
				<div className='overflow-hidden rounded-lg border max-h-[480px]'>
					<ScrollArea className='h-[480px] p-4'>
						<ExperimentNotebook
							initialNotebook={notebookPreview}
							compact
							showTechnicalDetails={false}
							showExportButton={false}
							fixedHeight={false}
						/>
					</ScrollArea>
				</div>
			)
		) : null

		const bottomContent = (
			<div className={cn(
				'grid gap-3',
				isMobile ? 'grid-cols-1 gap-4' : 'md:grid-cols-2'
			)}>
				{renderStaticAssetsSection(true)}
				<div className={cn('space-y-2', isMobile && 'px-1')}>
					<Label htmlFor='experiment-steps-review' className={cn(isMobile ? 'text-sm font-medium' : '')}>实验步数</Label>
					<Input
						id='experiment-steps-review'
						type='number'
						min={1}
						value={Number.isFinite(selections.steps) ? selections.steps : ""}
						onChange={(event) =>
							onSelectionChange(
								"steps",
								Number.parseInt(event.target.value, 10) || 0
							)
						}
						className={cn(isMobile && 'h-11')}
					/>
					<p className={cn('text-muted-foreground text-xs', isMobile && 'px-1')}>请输入实验要运行的步数</p>
				</div>
			</div>
		)

		return (
			<div className={cn(isMobile ? 'space-y-4' : 'space-y-6')}>
				{notebookContent}
				{bottomContent}
			</div>
		)
	}

	return (
		<>
			<Dialog
			open={isOpen}
			onOpenChange={(open) => {
				if (!open) {
					onClose()
				}
			}}
		>
				<DialogContent
				className={cn(
					isMobile
						? 'max-w-[95vw] w-[95vw] max-h-[80vh] min-h-[300px] p-0 flex flex-col'
						: 'sm:max-w-4xl max-h-[90vh]',
					"bg-background text-foreground flex flex-col"
				)}
				style={{
					marginTop: isMobile ? '0' : 'auto',
					paddingTop: isMobile ? 'env(safe-area-inset-top)' : '0',
				}}>
				{!isMobile && (
					<DialogHeader className="flex-shrink-0 px-6 pt-6 pb-2">
						<p className='text-xs uppercase text-muted-foreground'>
							实验创建 · 第 {step === "select" ? "1" : "2"} 步
						</p>
						<DialogTitle>{STEP_LABELS[step]}</DialogTitle>
						<DialogDescription>
							{step === "select"
								? "请选择要运行的实验流程"
								: "确认关联资产与配置，无需再手动选择智能体与模拟空间"}
						</DialogDescription>
					</DialogHeader>
				)}

				{isMobile && (
					<div className="flex-shrink-0 px-4 pt-4 pb-2 border-b">
						<p className='text-xs uppercase text-muted-foreground mb-1.5'>
							实验创建 · 第 {step === "select" ? "1" : "2"} 步
						</p>
						<h2 className="text-base font-semibold mb-1.5">{STEP_LABELS[step]}</h2>
						<p className="text-xs text-muted-foreground leading-relaxed">
							{step === "select"
								? "请选择要运行的实验流程"
								: "确认关联资产与配置，无需再手动选择智能体与模拟空间"}
						</p>
					</div>
				)}

				{/* 手机端内容滚动区域 */}
				{isMobile && (
					<div className="flex-1 overflow-y-auto px-4 py-3 min-h-0">
						{step === "select" ? renderStepSelect() : renderStepReview()}
					</div>
				)}

				{/* 桌面端内容区域，带滚动 */}
				{!isMobile && (
					<div className="flex-1 overflow-y-auto px-6 py-4 min-h-0">
						{step === "select" ? renderStepSelect() : renderStepReview()}
					</div>
				)}

				<DialogFooter className={cn(
					'flex flex-col space-y-2 sm:flex-row sm:space-y-0 sm:space-x-2',
					isMobile ? 'flex-shrink-0 gap-1 px-4 pb-6 pt-4 border-t' : 'flex-shrink-0 px-6 py-4 border-t'
				)}>
					{step === "select" && (
						<div className={cn('flex w-full sm:w-auto justify-between sm:space-x-2', isMobile ? 'gap-1' : '')}>
							<Button
								variant='ghost'
								type='button'
								onClick={onClose}
								disabled={isSubmitting}
								className={cn(isMobile ? 'px-3 py-1.5 h-8 text-xs flex-1' : '')}
							>
								取消
							</Button>
							<Button
								type='button'
								onClick={onNext}
								disabled={disableNext || isLoadingOptions || isPreparing}
								className={cn(isMobile ? 'px-3 py-1.5 h-8 text-xs flex-1' : '')}
							>
								{isPreparing ? (
									<>
										<Loader2 className={cn('animate-spin mr-1', isMobile ? 'h-3 w-3' : 'h-4 w-4')} />
										准备中
									</>
								) : (
									"下一步"
								)}
							</Button>
						</div>
					)}
					{step === "review" && (
						<>
							<Button
								variant='outline'
								type='button'
								onClick={onBack}
								disabled={isSubmitting}
								className={cn(isMobile ? 'px-2 py-1.5 h-8 text-xs' : '')}
							>
								返回
							</Button>
							<Button
								variant='ghost'
								type='button'
								onClick={onClose}
								disabled={isSubmitting}
								className={cn(isMobile ? 'px-2 py-1.5 h-8 text-xs' : '')}
							>
								取消
							</Button>
							{onTrialRun && (
								<Button
									variant='outline'
									type='button'
									onClick={onTrialRun}
									disabled={isSubmitting || disableNext}
								>
									Trial Run
								</Button>
							)}
							<Button
								type='button'
								onClick={onConfirm}
								disabled={isSubmitting || disableNext}
							>
								{isSubmitting ? (
									<>
										<Loader2 className='animate-spin mr-2 h-4 w-4' />
										创建中
									</>
								) : (
									"创建并运行"
								)}
							</Button>
						</>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>

		{/* 运行步骤详情对话框 */}
		{showStepsDialog && selectedScheduleName && (
			<Dialog open={showStepsDialog} onOpenChange={(open) => !open && setShowStepsDialog(false)}>
				<DialogContent
					onPointerDownOutside={(e) => e.preventDefault()}
					className={cn(
					isMobile
						? 'max-w-[92vw] w-[92vw] max-h-[70vh] min-h-[200px] p-0 [&>button:last-child]:hidden flex flex-col'
						: 'sm:max-w-2xl max-h-[80vh]',
					"bg-background text-foreground flex flex-col"
				)}>
					<div className={cn('flex flex-col space-y-1.5 text-center sm:text-left flex-shrink-0', isMobile ? 'px-4 pt-4 pb-2 border-b' : 'px-6 pt-6 pb-2')}>
						<DialogTitle className={cn(isMobile ? 'text-base font-semibold' : 'text-lg font-semibold')}>运行步骤详情</DialogTitle>
						<DialogDescription className={cn(isMobile && 'text-xs')}>
							Schedule "{selectedScheduleName}" 的详细运行步骤
						</DialogDescription>
					</div>

					<div className={cn(
						'overflow-y-auto',
						isMobile ? 'flex-1 px-4 py-3 min-h-0' : 'flex-1 p-4 min-h-0'
					)}>
						{isLoadingSteps ? (
							<div className="flex h-full items-center justify-center">
								<Loader2 className={cn("animate-spin text-muted-foreground", isMobile ? "h-6 w-6" : "h-8 w-8")} />
							</div>
						) : stepsError ? (
							<div className="flex h-full items-center justify-center">
								<p className={cn("text-destructive", isMobile ? "text-sm" : "text-base")}>
									{stepsError}
								</p>
							</div>
						) : selectedSteps.length > 0 ? (
							<ol className={cn(isMobile ? 'space-y-3' : 'space-y-4')}>
								{selectedSteps.map((stepText, index) => (
									<li key={`${selectedScheduleName}-step-${index}`} className={cn('flex gap-3 items-start', isMobile ? 'gap-2.5' : 'gap-4')}>
										<span className={cn(
											'mt-0.5 inline-flex flex-shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground font-medium',
											isMobile ? 'h-5 w-5 text-xs' : 'h-8 w-8 text-sm'
										)}>
											{index + 1}
										</span>
										<div className="flex-1">
											<span className={cn(isMobile ? 'text-sm leading-relaxed' : 'text-base leading-6')}>{stepText}</span>
										</div>
									</li>
								))}
							</ol>
						) : (
							<p className={cn('text-muted-foreground text-center', isMobile ? 'py-6 text-sm' : 'py-8')}>暂无运行步骤信息</p>
						)}
					</div>

					<DialogFooter className={cn('flex-shrink-0', isMobile ? 'px-4 pb-4 pt-3 border-t' : 'px-6 py-4 border-t')}>
						<Button
							variant="outline"
							onClick={(e) => {
								e.stopPropagation()
								setShowStepsDialog(false)
							}}
							className={cn(isMobile && 'w-full h-10')}
						>
							关闭
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		)}

		{/* 实验记录本对话框 */}
		{showNotebookDialog && notebookPreview && (
			<Dialog open={showNotebookDialog} onOpenChange={setShowNotebookDialog}>
				<DialogContent
					onPointerDownOutside={(e) => {
						e.preventDefault()
						e.stopPropagation()
					}}
					onEscapeKeyDown={(e) => {
						e.preventDefault()
						e.stopPropagation()
						setShowNotebookDialog(false)
					}}
					className={cn(
						isMobile
							? 'max-w-[95vw] w-[95vw] max-h-[80vh] min-h-[300px] p-0 flex flex-col [&>button:last-child]:hidden'
							: 'sm:max-w-4xl max-h-[85vh]',
						"bg-background text-foreground flex flex-col"
					)}
				>
					<div className={cn(
						'flex flex-col space-y-1.5 text-center sm:text-left flex-shrink-0',
						isMobile ? 'px-4 pt-4 pb-2 border-b' : 'px-6 pt-6 pb-2'
					)}>
						<DialogTitle className={cn(isMobile ? 'text-base font-semibold' : 'text-lg font-semibold')}>
							实验记录本预览
						</DialogTitle>
						<DialogDescription className={cn(isMobile && 'text-xs')}>
							查看完整的实验配置和参数
						</DialogDescription>
					</div>

					<div className={cn(
						'flex-1 overflow-y-auto min-h-0',
						isMobile ? 'px-4 py-3' : 'p-4'
					)}>
						<ExperimentNotebook
							initialNotebook={notebookPreview}
							compact={false}
							showTechnicalDetails={true}
							showExportButton={true}
							fixedHeight={false}
						/>
					</div>

					<DialogFooter className={cn(
						'flex-shrink-0',
						isMobile ? 'px-4 pb-4 pt-3 border-t' : 'px-6 py-4 border-t'
					)}>
						<Button
							variant="outline"
							onClick={(e) => {
								e.stopPropagation()
								e.preventDefault()
								setShowNotebookDialog(false)
							}}
							className={cn(isMobile && 'w-full h-10')}
						>
							关闭
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		)}
		</>
	)
}
