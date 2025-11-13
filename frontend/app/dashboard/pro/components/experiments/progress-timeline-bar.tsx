/** @format */
"use client"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Slider } from "@/components/ui/slider"
import {
	ChevronLeft,
	ChevronRight,
	Play,
	Pause,
	SkipBack,
	SkipForward,
} from "lucide-react"
import type {
	MonitorSnapshotState,
	ProgressInfo,
} from "@/app/dashboard/pro/types/experiment-monitor"

interface ProgressTimelineBarProps {
	// 进度相关
	progress: ProgressInfo | null
	snapshot: MonitorSnapshotState | null

	// 时间轴相关
	currentStep: number
	maxStep: number
	isPlaying: boolean
	onStepChange: (step: number) => void
	onPlay: () => void
	onPause: () => void
	onNext: () => void
	onPrev: () => void
	onFirst: () => void
	onLast: () => void
	isBusy?: boolean
	loadingStep?: number
}

function formatDuration(seconds?: number): string {
	if (!seconds || !Number.isFinite(seconds)) {
		return "未知"
	}
	if (seconds < 60) {
		return `${seconds.toFixed(1)}s`
	}
	const minutes = seconds / 60
	if (minutes < 60) {
		return `${minutes.toFixed(1)}m`
	}
	const hours = minutes / 60
	return `${hours.toFixed(1)}h`
}

export function ProgressTimelineBar({
	progress,
	snapshot,
	currentStep,
	maxStep,
	isPlaying,
	onStepChange,
	onPlay,
	onPause,
	onNext,
	onPrev,
	onFirst,
	onLast,
	isBusy = false,
	loadingStep,
}: ProgressTimelineBarProps) {
	const canGoPrev = currentStep > 0
	const canGoNext = currentStep < maxStep
	const percent = progress?.progress_percent ?? 0

	// 计算成功率
	const snapshotData = snapshot?.snapshot as Record<string, unknown> | undefined
	const metricsData =
		(snapshot?.metrics as Record<string, unknown> | undefined) ??
		(snapshotData?.metrics as Record<string, unknown> | undefined)
	const executionSummary = metricsData?.execution_summary as
		| Record<string, unknown>
		| undefined
	const totalNodes = executionSummary?.total_nodes as number | undefined
	const successfulNodes = executionSummary?.successful_nodes as number | undefined
	const successRate =
		totalNodes && successfulNodes
			? ((successfulNodes / totalNodes) * 100).toFixed(0)
			: undefined

	// 已执行节点数
	const nodesExecuted = metricsData?.nodes_executed as number | undefined

	return (
		<Card>
			<CardContent className="pt-4 pb-4">
				<div className="grid grid-cols-1 lg:grid-cols-[auto_1fr_auto] gap-4 items-center">
					{/* 左侧：步骤信息 */}
					<div className="flex items-center gap-2">
						<div className="text-muted-foreground whitespace-nowrap">
							步骤 {currentStep}/{maxStep}
						</div>
						{isBusy && (
							<span className="text-xs text-muted-foreground">
								(加载中{loadingStep !== undefined ? `: ${loadingStep}` : ""})
							</span>
						)}
					</div>

					{/* 中间：滑块 + 进度 */}
					<div className="flex items-center gap-4">
						<div className="flex-1 px-2">
							<Slider
								value={[currentStep]}
								onValueChange={([v]) => onStepChange(v)}
								min={0}
								max={maxStep || 1}
								step={1}
								className="w-full bg-gray-500 dark:bg-gray-400"
								disabled={maxStep === 0 || isBusy}
							/>
						</div>
						<div className="text-sm font-medium text-muted-foreground whitespace-nowrap">
							{percent.toFixed(0)}%
						</div>
					</div>

					{/* 右侧：指标 + 控制按钮 */}
					<div className="flex items-center gap-4">
						{/* 关键指标 */}
						<div className="hidden lg:flex items-center gap-3 text-sm">
							{progress?.last_update_timestamp && (
								<div className="text-muted-foreground whitespace-nowrap">
									更新:{" "}
									{new Date(progress.last_update_timestamp).toLocaleTimeString()}
								</div>
							)}
							{successRate && (
								<div className="text-green-600 font-medium whitespace-nowrap">
									成功率 {successRate}%
								</div>
							)}
						</div>

						{/* 播放控制按钮 */}
						<div className="flex items-center gap-0.5">
							<Button
								size="icon"
								variant="ghost"
								className="h-8 w-8"
								onClick={onFirst}
								disabled={!canGoPrev || isBusy}
								title="跳到首步"
							>
								<SkipBack className="h-4 w-4" />
							</Button>

							<Button
								size="icon"
								variant="ghost"
								className="h-8 w-8"
								onClick={onPrev}
								disabled={!canGoPrev || isBusy}
								title="上一步"
							>
								<ChevronLeft className="h-4 w-4" />
							</Button>

							<Button
								size="icon"
								variant="default"
								className="h-8 w-8"
								onClick={isPlaying ? onPause : onPlay}
								disabled={maxStep === 0 || currentStep === maxStep || isBusy}
								title={isPlaying ? "暂停" : "播放"}
							>
								{isPlaying ? (
									<Pause className="h-4 w-4" />
								) : (
									<Play className="h-4 w-4" />
								)}
							</Button>

							<Button
								size="icon"
								variant="ghost"
								className="h-8 w-8"
								onClick={onNext}
								disabled={!canGoNext || isBusy}
								title="下一步"
							>
								<ChevronRight className="h-4 w-4" />
							</Button>

							<Button
								size="icon"
								variant="ghost"
								className="h-8 w-8"
								onClick={onLast}
								disabled={!canGoNext || isBusy}
								title="跳到末步"
							>
								<SkipForward className="h-4 w-4" />
							</Button>
						</div>
					</div>
				</div>
			</CardContent>
		</Card>
	)
}

// 简化版进度条，用于数据界面 - 仅显示步骤和滑块
export function SimpleProgressBar({
	currentStep,
	maxStep,
	onStepChange,
	isBusy = false,
}: {
	currentStep: number
	maxStep: number
	onStepChange: (step: number) => void
	isBusy?: boolean
}) {
	return (
		<Card>
			<CardContent className="py-3 px-4">
				<div className="flex items-center gap-4">
					{/* 步骤信息 */}
					<div className="text-sm text-muted-foreground whitespace-nowrap">
						步骤 {currentStep}/{maxStep}
					</div>

					{/* 滑块 */}
					<div className="flex-1">
						<Slider
							value={[currentStep]}
							onValueChange={([v]) => onStepChange(v)}
							min={0}
							max={maxStep || 1}
							step={1}
							className="w-full"
							disabled={maxStep === 0 || isBusy}
						/>
					</div>
				</div>
			</CardContent>
		</Card>
	)
}

// 简化版进度条，用于数据界面
export function CompactProgressBar({
	currentStep,
	maxStep,
	isPlaying,
	onStepChange,
	onPlay,
	onPause,
	onNext,
	onPrev,
	onFirst,
	onLast,
	isBusy = false,
}: Omit<ProgressTimelineBarProps, "progress" | "snapshot" | "loadingStep">) {
	const canGoPrev = currentStep > 0
	const canGoNext = currentStep < maxStep

	return (
		<Card>
			<CardContent className="py-3 px-4">
				<div className="flex items-center gap-4">
					{/* 步骤信息 */}
					<div className="text-sm text-muted-foreground whitespace-nowrap">
						步骤 {currentStep}/{maxStep}
					</div>

					{/* 滑块 */}
					<div className="flex-1">
						<Slider
							value={[currentStep]}
							onValueChange={([v]) => onStepChange(v)}
							min={0}
							max={maxStep || 1}
							step={1}
							className="w-full"
							disabled={maxStep === 0 || isBusy}
						/>
					</div>

					{/* 播放控制按钮 */}
					<div className="flex items-center gap-0.5">
						<Button
							size="icon"
							variant="ghost"
							className="h-7 w-7"
							onClick={onFirst}
							disabled={!canGoPrev || isBusy}
							title="跳到首步"
						>
							<SkipBack className="h-3.5 w-3.5" />
						</Button>

						<Button
							size="icon"
							variant="ghost"
							className="h-7 w-7"
							onClick={onPrev}
							disabled={!canGoPrev || isBusy}
							title="上一步"
						>
							<ChevronLeft className="h-3.5 w-3.5" />
						</Button>

						<Button
							size="icon"
							variant="default"
							className="h-7 w-7"
							onClick={isPlaying ? onPause : onPlay}
							disabled={maxStep === 0 || currentStep === maxStep || isBusy}
							title={isPlaying ? "暂停" : "播放"}
						>
							{isPlaying ? (
								<Pause className="h-3.5 w-3.5" />
							) : (
								<Play className="h-3.5 w-3.5" />
							)}
						</Button>

						<Button
							size="icon"
							variant="ghost"
							className="h-7 w-7"
							onClick={onNext}
							disabled={!canGoNext || isBusy}
							title="下一步"
						>
							<ChevronRight className="h-3.5 w-3.5" />
						</Button>

						<Button
							size="icon"
							variant="ghost"
							className="h-7 w-7"
							onClick={onLast}
							disabled={!canGoNext || isBusy}
							title="跳到末步"
						>
							<SkipForward className="h-3.5 w-3.5" />
						</Button>
					</div>
				</div>
			</CardContent>
		</Card>
	)
}
