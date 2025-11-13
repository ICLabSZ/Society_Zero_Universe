/** @format */
"use client"

import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { Card, CardContent } from "@/components/ui/card"
import {
	ChevronLeft,
	ChevronRight,
	Play,
	Pause,
	SkipBack,
	SkipForward,
} from "lucide-react"

interface TimelineControlsProps {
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

/**
 * TimelineControls - 时间轴控制组件
 *
 * 功能：
 * - 步骤滑块导航
 * - 播放/暂停自动播放
 * - 上一步/下一步
 * - 跳到首步/末步
 */
export function TimelineControls({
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
}: TimelineControlsProps) {
	const canGoPrev = currentStep > 0
	const canGoNext = currentStep < maxStep
	const loadingLabel =
		isBusy && typeof loadingStep === "number"
			? `（加载中：${loadingStep}）`
			: isBusy
				? "（加载中）"
				: ""

	return (
		<Card>
			<CardContent className='p-4'>
				<div className='space-y-4'>
					{/* 步骤信息 */}
					<div className='flex items-center justify-between text-sm'>
						<span className='font-medium'>时间轴</span>
						<span className='text-muted-foreground'>
							步骤 {currentStep} / {maxStep} {loadingLabel}
						</span>
					</div>

					{/* 滑块 */}
					<div className='px-2'>
						<Slider
							value={[currentStep]}
							onValueChange={([v]) => onStepChange(v)}
							min={0}
							max={maxStep || 1}
							step={1}
							className='w-full'
							disabled={maxStep === 0 || isBusy}
						/>
					</div>

					{/* 控制按钮 */}
					<div className='flex items-center justify-center gap-1'>
						<Button
							size='icon'
							variant='ghost'
							onClick={onFirst}
							disabled={!canGoPrev || isBusy}
							title='跳到首步'
						>
							<SkipBack className='h-4 w-4' />
						</Button>

						<Button
							size='icon'
							variant='ghost'
							onClick={onPrev}
							disabled={!canGoPrev || isBusy}
							title='上一步'
						>
							<ChevronLeft className='h-4 w-4' />
						</Button>

						<Button
							size='icon'
							variant='default'
							onClick={isPlaying ? onPause : onPlay}
							disabled={maxStep === 0 || currentStep === maxStep || isBusy}
							title={isPlaying ? '暂停' : '播放'}
						>
							{isPlaying ? (
								<Pause className='h-4 w-4' />
							) : (
								<Play className='h-4 w-4' />
							)}
						</Button>

						<Button
							size='icon'
							variant='ghost'
							onClick={onNext}
							disabled={!canGoNext || isBusy}
							title='下一步'
						>
							<ChevronRight className='h-4 w-4' />
						</Button>

						<Button
							size='icon'
							variant='ghost'
							onClick={onLast}
							disabled={!canGoNext || isBusy}
							title='跳到末步'
						>
							<SkipForward className='h-4 w-4' />
						</Button>
					</div>
				</div>
			</CardContent>
		</Card>
	)
}
