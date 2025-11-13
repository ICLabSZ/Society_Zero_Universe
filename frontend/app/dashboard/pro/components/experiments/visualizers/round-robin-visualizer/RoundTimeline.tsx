/** @format */
"use client"

import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { Users, MessageSquare, CheckCircle } from "lucide-react"
import { cn } from "@/lib/utils"
import type { RoundCardProps, PairStatusProps, RoundInfo } from "./types"

/**
 * RoundTimeline - 轮次进度时间线组件
 *
 * 显示所有轮次的配对状态和进度信息
 */
export function RoundTimeline({
	roundInfo,
	onRoundSelect
}: {
	roundInfo?: RoundInfo
	onRoundSelect?: (round: number) => void
}) {
	if (!roundInfo) {
		return (
			<div className='flex items-center justify-center h-full text-muted-foreground'>
				暂无轮次信息
			</div>
		)
	}

	const safeTotalRounds = Math.max(roundInfo.totalRounds ?? 0, 0)
	const safeCurrentRound = Math.max(roundInfo.currentRound ?? 0, 0)
	const progressPercent =
		safeTotalRounds > 0
			? Math.min(100, Math.max(0, (safeCurrentRound / safeTotalRounds) * 100))
			: 0
	const completedRounds = safeCurrentRound > 0 ? safeCurrentRound - 1 : 0
	const remainingRounds = Math.max(safeTotalRounds - safeCurrentRound, 0)

	return (
		<div className='h-full overflow-y-auto p-4 space-y-4'>
			{/* 整体进度 */}
			<Card className='mb-6'>
				<CardHeader>
					<div className='flex items-center justify-between'>
						<h3 className='text-lg font-semibold'>实验进度</h3>
						<span className='text-sm text-muted-foreground'>
							第 {roundInfo.currentRound} / {roundInfo.totalRounds} 轮
						</span>
					</div>
				</CardHeader>
				<CardContent>
					<div className='space-y-3'>
						<Progress value={progressPercent} className='w-full' />
						<div className='flex justify-between text-sm text-muted-foreground'>
							<span>已完成 {completedRounds} 轮</span>
							<span>剩余 {remainingRounds} 轮</span>
						</div>
					</div>
				</CardContent>
			</Card>

			{/* 轮次列表 */}
			<div className='space-y-3'>
				{roundInfo.pairingSchedule?.map((round, index) => {
					const roundNum = index + 1
					const isActive = roundNum === roundInfo.currentRound
					const isCompleted = roundNum < roundInfo.currentRound
					const activePairs = roundInfo.roundActivePairs?.[roundNum] || []

					return (
						<RoundCard
							key={roundNum}
							round={roundNum}
							pairs={round}
							isActive={isActive}
							isCompleted={isCompleted}
							messageCounts={roundInfo.messageCounts || {}}
							activePairs={activePairs}
							onClick={() => onRoundSelect?.(roundNum)}
						/>
					)
				})}
			</div>
		</div>
	)
}

/**
 * RoundCard - 单个轮次卡片
 */
function RoundCard({
	round,
	pairs,
	isActive,
	isCompleted,
	messageCounts,
	activePairs,
	onClick
}: RoundCardProps) {
	const canonicalActivePairs = new Set(
		(activePairs || []).map(([agent1, agent2]) => makePairKey(agent1, agent2))
	)

	const totalMessages = pairs.reduce((sum, [agent1, agent2]) => {
		const pairKey = makePairKey(agent1, agent2)
		return sum + (messageCounts[pairKey] || 0)
	}, 0)

	const statusColor = isActive ? 'border-green-500 bg-green-50' :
		isCompleted ? 'border-blue-500 bg-blue-50' : 'border-gray-200 bg-gray-50'

	const statusBadge = isActive ? 'active' :
		isCompleted ? 'completed' : 'upcoming'

	return (
		<Card
			className={cn(
				'cursor-pointer transition-all hover:shadow-md',
				statusColor,
			)}
			onClick={onClick}
		>
			<CardHeader>
				<div className='flex items-center justify-between'>
					<div className='flex items-center space-x-2'>
						<h3 className='font-semibold'>第 {round} 轮</h3>
						<Badge variant={isActive ? 'default' : 'secondary'}>
							{statusBadge}
						</Badge>
					</div>
					<div className='flex items-center space-x-1 text-sm text-muted-foreground'>
						<Users className='h-4 w-4' />
						<span>{pairs.length} 组配对</span>
					</div>
				</div>
			</CardHeader>
			<CardContent>
				<div className='space-y-3'>
					{/* 配对状态列表 */}
					<div className='space-y-2'>
						{pairs.map(([agent1, agent2], idx) => {
							const pairKey = makePairKey(agent1, agent2)
							const messageCount = messageCounts[pairKey] || 0
							const pairActive = canonicalActivePairs.has(pairKey)

							return (
								<PairStatus
									key={idx}
									agent1={agent1}
									agent2={agent2}
									messageCount={messageCount}
									isActive={pairActive}
								/>
							)
						})}
					</div>

					{/* 统计信息 */}
					<div className='flex items-center justify-between pt-2 border-t'>
						<div className='flex items-center space-x-2 text-sm text-muted-foreground'>
							<MessageSquare className='h-4 w-4' />
							<span>{totalMessages} 条消息</span>
						</div>
						{isCompleted && (
							<CheckCircle className='h-4 w-4 text-green-500' />
						)}
					</div>
				</div>
			</CardContent>
		</Card>
	)
}

/**
 * PairStatus - 单个配对状态显示
 */
function PairStatus({ agent1, agent2, messageCount = 0, isActive = false }: PairStatusProps) {
	return (
		<div className={cn(
			'flex items-center justify-between p-2 rounded border',
			isActive ? 'border-green-500 bg-green-100' : 'border-gray-200'
		)}>
			<div className='flex items-center space-x-2'>
				<div className='w-2 h-2 rounded-full bg-blue-500' />
				<span className='text-sm font-medium'>{agent1}</span>
				<span className='text-muted-foreground'>↔</span>
				<span className='text-sm font-medium'>{agent2}</span>
				<div className='w-2 h-2 rounded-full bg-blue-500' />
			</div>
			<div className='text-sm text-muted-foreground'>
				{messageCount > 0 && (
					<div className='flex items-center space-x-1'>
						<MessageSquare className='h-3 w-3' />
						<span>{messageCount}</span>
					</div>
				)}
			</div>
		</div>
	)
}

function makePairKey(agent1: string, agent2: string): string {
	return [agent1, agent2].sort().join("__")
}
