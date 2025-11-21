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
}

const STEP_LABELS: Record<ExperimentWorkflowModalProps["step"], string> = {
	select: "选择 Schedule",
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
}: ExperimentWorkflowModalProps) {
	const [scheduleOptions, setScheduleOptions] = useState<ScheduleSummary[]>([])
	const [isLoadingOptions, setIsLoadingOptions] = useState(false)
	const [loadError, setLoadError] = useState<string | null>(null)
	const [runningStepsCache, setRunningStepsCache] = useState<Record<string, string[]>>({})
	const [isLoadingSteps, setIsLoadingSteps] = useState(false)
	const [stepsError, setStepsError] = useState<string | null>(null)
	const [assetsOpen, setAssetsOpen] = useState(true)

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
		<ScrollArea className='h-72'>
			<div className='grid gap-3 sm:grid-cols-2'>
				{scheduleOptions.map((option) => {
					const isSelected = selections.schedule === option.name
					return (
						<button
							type='button'
							key={option.id}
							onClick={() => onSelectionChange("schedule", option.name)}
							className={cn(
								"rounded-lg border text-left transition-all hover:border-primary/60 hover:shadow-sm",
								isSelected ? "border-primary bg-primary/5 shadow-sm" : "border-border bg-card"
							)}
						>
							<div className='flex items-center justify-between px-4 pt-4'>
								<div className='flex items-center gap-2'>
									<ScrollText className='h-4 w-4 text-primary' />
									<span className='font-medium'>{option.name}</span>
								</div>
								{isSelected && <CheckCircle2 className='h-4 w-4 text-primary' />}
							</div>
							<div className='px-4 pb-4 pt-3 text-xs text-muted-foreground'>
								更新时间：{new Date(option.updated_at).toLocaleString()}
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
		<Card className='h-full'>
			<CardHeader>
				<CardTitle>运行步骤预览</CardTitle>
				<CardDescription>预览所选 Schedule 的运行流程。</CardDescription>
			</CardHeader>
			<CardContent>
				{!selectedScheduleName ? (
					<p className='text-sm text-muted-foreground'>请先在上方选择一个 Schedule。</p>
				) : isLoadingSteps ? (
					<div className='flex items-center gap-2 text-sm text-muted-foreground'>
						<Loader2 className='h-4 w-4 animate-spin' />
						<span>正在加载运行步骤...</span>
					</div>
				) : stepsError ? (
					<p className='text-sm text-destructive'>{stepsError}</p>
				) : selectedSteps.length > 0 ? (
					<ol className='space-y-2 text-sm text-muted-foreground'>
						{selectedSteps.map((stepText, index) => (
							<li key={`${selectedScheduleName}-step-${index}`} className='flex gap-3'>
								<span className='mt-0.5 inline-flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-medium text-primary'>
									{index + 1}
								</span>
								<span className='leading-6 text-foreground'>{stepText}</span>
							</li>
						))}
					</ol>
				) : (
					<p className='text-sm text-muted-foreground'>该 Schedule 尚未提供运行步骤描述。</p>
				)}
			</CardContent>
		</Card>
	)

	const renderStaticAssetsSection = (withinGrid: boolean) => (
		<Collapsible
			open={assetsOpen}
			onOpenChange={setAssetsOpen}
			className={cn(withinGrid ? "h-full" : undefined)}
		>
			<Card className={cn("transition-all", withinGrid ? "h-full" : undefined)}>
				<CardHeader className='flex flex-row items-start justify-between space-y-0'>
					<div>
						<CardTitle className="text-base font-semibold">使用的静态资产</CardTitle>
						<CardDescription className="text-sm">以下资产将在实验创建时被冻结为快照。</CardDescription>
					</div>
					<CollapsibleTrigger asChild>
						<Button variant='ghost' size='sm' className='h-8 px-2'>
							{assetsOpen ? "收起" : "展开"}
							<ChevronDown
								className={cn(
									"ml-1 h-4 w-4 transition-transform duration-200",
									assetsOpen ? "rotate-180" : "rotate-0"
								)}
							/>
						</Button>
					</CollapsibleTrigger>
				</CardHeader>
				<CollapsibleContent>
					<CardContent>
						{!selectedScheduleName ? (
							<p className='text-sm text-muted-foreground'>请先选择一个 Schedule。</p>
						) : assetLoading ? (
							<div className='flex h-24 items-center justify-center text-muted-foreground'>
								<Loader2 className='h-5 w-5 animate-spin' />
							</div>
						) : assetError ? (
							<p className='text-sm text-destructive'>{assetError}</p>
						) : assetList.length > 0 ? (
							<ul className='space-y-3 text-sm'>
								{assetList.map((entry) => (
									<li key={entry.label} className='rounded-md border border-dashed px-3 py-2'>
										<p className='text-xs font-medium uppercase tracking-wide text-muted-foreground'>
											{entry.label}
										</p>
										<div className='mt-1 flex flex-wrap gap-2'>
											{entry.items.map((item, idx) => (
												<span
													key={`${entry.label}-${idx}`}
													className='rounded-md bg-muted px-2 py-1 text-xs text-foreground'
												>
													{item}
												</span>
											))}
										</div>
									</li>
								))}
							</ul>
						) : (
							<p className='text-sm text-muted-foreground'>暂无资产信息。</p>
						)}
					</CardContent>
				</CollapsibleContent>
			</Card>
		</Collapsible>
	)

	const renderStepSelect = () => (
		<div className='space-y-6'>
			{isLoadingOptions ? (
				<div className='flex h-72 items-center justify-center text-muted-foreground'>
					<Loader2 className='h-5 w-5 animate-spin' />
				</div>
			) : scheduleOptions.length > 0 ? (
				renderScheduleCards()
			) : (
				<p className='text-sm text-muted-foreground'>暂无可用的 Schedule。</p>
			)}
			{loadError && <p className='text-sm text-destructive'>{loadError}</p>}
			<div className='grid gap-4 md:grid-cols-2'>
				{renderRunningStepsCard()}
				{renderStaticAssetsSection(true)}
			</div>
		</div>
	)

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

	const renderStepReview = () => (
		<div className='space-y-6'>
			{notebookPreview ? (
				<div className='max-h-[480px] overflow-hidden rounded-lg border'>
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
			) : null}

			<div className='grid gap-6 md:grid-cols-2'>
				{renderStaticAssetsSection(true)}
				<div className='space-y-2'>
					<Label htmlFor='experiment-steps-review'>实验步数</Label>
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
					/>
					<p className='text-xs text-muted-foreground'>
						请输入实验要运行的步数
					</p>
				</div>
			</div>
		</div>
	)

	return (
		<Dialog
			open={isOpen}
			onOpenChange={(open) => {
				if (!open) {
					onClose()
				}
			}}
		>
			<DialogContent className='sm:max-w-4xl bg-background text-foreground'>
				<DialogHeader>
					<p className='text-xs uppercase text-muted-foreground'>
						实验创建 · 第 {step === "select" ? "1" : "2"} 步
					</p>
					<DialogTitle>{STEP_LABELS[step]}</DialogTitle>
					<DialogDescription>
						{step === "select"
							? "请选择要运行的 Schedule。"
							: "确认关联资产与配置，无需再手动选择智能体与模拟空间。"}
					</DialogDescription>
				</DialogHeader>

				{step === "select" ? renderStepSelect() : renderStepReview()}

				<DialogFooter className='space-x-2'>
					{step === "review" && (
						<Button
							variant='outline'
							type='button'
							onClick={onBack}
							disabled={isSubmitting}
						>
							返回
						</Button>
					)}
					<Button
						variant='ghost'
						type='button'
						onClick={onClose}
						disabled={isSubmitting}
					>
						取消
					</Button>
				{step === "select" ? (
					<Button
						type='button'
						onClick={onNext}
						disabled={disableNext || isLoadingOptions || isPreparing}
					>
						{isPreparing ? (
							<>
								<Loader2 className='mr-2 h-4 w-4 animate-spin' />
								准备中
							</>
						) : (
							"下一步"
						)}
					</Button>
				) : (
					<>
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
									<Loader2 className='mr-2 h-4 w-4 animate-spin' />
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
	)
}
