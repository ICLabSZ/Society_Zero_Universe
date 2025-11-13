/** @format */
"use client"

import { useState } from "react"
import { useSigma } from "@react-sigma/core"
import { Button } from "@/components/ui/button"
import {
	ZoomIn,
	ZoomOut,
	Maximize2,
	RotateCcw,
	Focus,
	SkipForward,
	ChevronLeft,
	ChevronRight,
} from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import type { RoundInfo } from "./types"

/**
 * RoundControls - RoundRobin专用控制面板
 *
 * 功能：
 * 1. 图形控制（缩放、居中、重置）
 * 2. 轮次控制（推进、跳转）
 * 3. 视图模式切换
 */
export function RoundControls({
	roundInfo,
	onRoundAdvance,
	onRoundSelect,
	viewMode,
	onViewModeChange
}: {
	roundInfo?: RoundInfo
	onRoundAdvance?: () => void
	onRoundSelect?: (round: number) => void
	viewMode?: 'pairing' | 'timeline' | 'messages'
	onViewModeChange?: (mode: 'pairing' | 'timeline' | 'messages') => void
}) {
	const sigma = useSigma()
	const [showRoundSelector, setShowRoundSelector] = useState(false)

	// 图形控制
	const handleZoomIn = () => {
		const camera = sigma.getCamera()
		camera.animatedZoom({ duration: 300 })
	}

	const handleZoomOut = () => {
		const camera = sigma.getCamera()
		camera.animatedUnzoom({ duration: 300 })
	}

	const handleCenter = () => {
		const graph = sigma.getGraph()
		const camera = sigma.getCamera()

		// 计算所有节点的平均位置
		let sumX = 0
		let sumY = 0
		let count = 0

		graph.forEachNode((node) => {
			const x = graph.getNodeAttribute(node, "x") as number | undefined
			const y = graph.getNodeAttribute(node, "y") as number | undefined
			if (typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)) {
				sumX += x
				sumY += y
				count++
			}
		})

		if (count > 0) {
			camera.animate(
				{ x: sumX / count, y: sumY / count },
				{ duration: 300 }
			)
		}
	}

	const handleFitView = () => {
		const graph = sigma.getGraph()
		const camera = sigma.getCamera()

		if (graph.order === 0) return

		let minX = Infinity
		let maxX = -Infinity
		let minY = Infinity
		let maxY = -Infinity

		// 计算边界
		graph.forEachNode((node) => {
			const x = graph.getNodeAttribute(node, "x") as number | undefined
			const y = graph.getNodeAttribute(node, "y") as number | undefined
			if (typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)) {
				minX = Math.min(minX, x)
				maxX = Math.max(maxX, x)
				minY = Math.min(minY, y)
				maxY = Math.max(maxY, y)
			}
		})

		const centerX = (minX + maxX) / 2
		const centerY = (minY + maxY) / 2
		const width = maxX - minX
		const height = maxY - minY
		const ratioBase = Math.max(width, height)
		const ratio = ratioBase > 0 ? ratioBase * 1.3 : undefined

		camera.animate(
			{
				x: centerX,
				y: centerY,
				...(ratio ? { ratio: ratio / 100 } : {}),
			},
			{ duration: 300 }
		)
	}

	const handleReset = () => {
		const camera = sigma.getCamera()
		camera.animate({ x: 0.5, y: 0.5, ratio: 1, angle: 0 }, { duration: 300 })
	}

	// 轮次控制
	const handleAdvanceRound = () => {
		onRoundAdvance?.()
	}

	const handlePrevRound = () => {
		if (roundInfo && roundInfo.currentRound > 1) {
			onRoundSelect?.(roundInfo.currentRound - 1)
		}
	}

	const handleNextRound = () => {
		if (roundInfo && roundInfo.currentRound < roundInfo.totalRounds) {
			onRoundSelect?.(roundInfo.currentRound + 1)
		}
	}

	// 视图模式切换
	const viewModes = [
		{ value: 'pairing', label: '配对图', icon: Focus },
		{ value: 'timeline', label: '时间线', icon: Maximize2 },
		{ value: 'messages', label: '消息流', icon: RotateCcw },
	]

	return (
		<div className='absolute right-4 top-4 z-10 flex flex-col gap-3'>
			{/* 图形控制 */}
			<Card>
				<CardContent className='p-2 space-y-1'>
					<div className='text-xs text-muted-foreground mb-2'>图形控制</div>
					<div className='flex flex-col gap-1'>
						<Button
							size='icon'
							variant='secondary'
							onClick={handleZoomIn}
							title='放大'
						>
							<ZoomIn className='h-4 w-4' />
						</Button>
						<Button
							size='icon'
							variant='secondary'
							onClick={handleZoomOut}
							title='缩小'
						>
							<ZoomOut className='h-4 w-4' />
						</Button>
						<Button
							size='icon'
							variant='secondary'
							onClick={handleCenter}
							title='居中'
						>
							<Focus className='h-4 w-4' />
						</Button>
						<Button
							size='icon'
							variant='secondary'
							onClick={handleFitView}
							title='适应窗口'
						>
							<Maximize2 className='h-4 w-4' />
						</Button>
						<Button
							size='icon'
							variant='secondary'
							onClick={handleReset}
							title='重置视图'
						>
							<RotateCcw className='h-4 w-4' />
						</Button>
					</div>
				</CardContent>
			</Card>

			{/* 轮次控制 */}
			<Card>
				<CardContent className='p-2 space-y-3'>
					<div className='text-xs text-muted-foreground mb-2'>轮次控制</div>

					{/* 当前轮次显示 */}
					{roundInfo && (
						<div className='text-center mb-3 p-2 bg-muted rounded'>
							<div className='text-lg font-semibold'>第 {roundInfo.currentRound} 轮</div>
							<div className='text-xs text-muted-foreground'>
								共 {roundInfo.totalRounds} 轮
							</div>
						</div>
					)}

					{/* 轮次导航 */}
					<div className='flex justify-center space-x-2'>
						<Button
							size='sm'
							variant='outline'
							onClick={handlePrevRound}
							disabled={!roundInfo || roundInfo.currentRound <= 1}
						>
							<ChevronLeft className='h-4 w-4' />
						</Button>
						<Button
							size='sm'
							onClick={() => setShowRoundSelector(!showRoundSelector)}
						>
							跳转轮次
						</Button>
						<Button
							size='sm'
							variant='outline'
							onClick={handleNextRound}
							disabled={!roundInfo || roundInfo.currentRound >= roundInfo.totalRounds}
						>
							<ChevronRight className='h-4 w-4' />
						</Button>
					</div>

					{/* 轮次选择器 */}
					{showRoundSelector && roundInfo && (
						<div className='mt-3 p-2 bg-muted rounded'>
							<div className='text-xs text-muted-foreground mb-2'>快速跳转</div>
							<div className='grid grid-cols-3 gap-1'>
								{Array.from({ length: roundInfo.totalRounds }, (_, i) => i + 1).map((round) => (
									<Button
										key={round}
										size='sm'
										variant={round === roundInfo.currentRound ? 'default' : 'outline'}
										onClick={() => {
											onRoundSelect?.(round)
											setShowRoundSelector(false)
										}}
									>
										{round}
									</Button>
								))}
							</div>
						</div>
					)}

					{/* 推进按钮 */}
					<Button
						className='w-full mt-3'
						onClick={handleAdvanceRound}
						disabled
						title='实验调度负责推进轮次，此处仅为占位控制'
					>
						<SkipForward className='h-4 w-4 mr-2' />
						推进到下一轮
					</Button>
				</CardContent>
			</Card>

			{/* 视图模式切换 */}
			<Card>
				<CardContent className='p-2 space-y-2'>
					<div className='text-xs text-muted-foreground mb-2'>视图模式</div>
					<div className='flex flex-col gap-1'>
						{viewModes.map((mode) => (
							<Button
								key={mode.value}
								size='sm'
								variant={viewMode === mode.value ? 'default' : 'outline'}
								onClick={() => onViewModeChange?.(mode.value as any)}
								className='justify-start'
							>
								<mode.icon className='h-4 w-4 mr-2' />
								{mode.label}
							</Button>
						))}
					</div>
				</CardContent>
			</Card>
		</div>
	)
}
