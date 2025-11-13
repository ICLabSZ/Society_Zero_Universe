/** @format */
"use client"

import { useEffect, useRef, useState } from "react"
import { SigmaContainer } from "@react-sigma/core"
import type { RoundRobinVisualizerProps, RoundInfo } from "./types"
import { PairingGraphLoader } from "./PairingGraphLoader"
import { RoundTimeline } from "./RoundTimeline"
import { RoundControls } from "./RoundControls"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { GraphEvents } from "../graph-sigma/GraphEvents"

/**
 * RoundRobinVisualizer核心组件
 *
 * 包含所有的WebGL相关逻辑，通过动态导入避免SSR问题
 */
export function RoundRobinVisualizerCore(props: RoundRobinVisualizerProps) {
	const { nodes, links, interaction } = props
	const [viewMode, setViewMode] = useState<'pairing' | 'timeline' | 'messages'>('pairing')
	const [roundInfo, setRoundInfo] = useState<RoundInfo | undefined>()
	const [isMounted, setIsMounted] = useState(false)
	const containerRef = useRef<HTMLDivElement>(null)
	const [dimensions, setDimensions] = useState({ width: 0, height: 0 })

	// 客户端挂载标志
	useEffect(() => {
		setIsMounted(true)
	}, [])

	// 计算容器尺寸
	useEffect(() => {
		if (!isMounted || !containerRef.current) return

		const updateDimensions = () => {
			if (containerRef.current) {
				const rect = containerRef.current.getBoundingClientRect()
				const measuredWidth = props.width || rect.width || 800  // 提供默认宽度
				const measuredHeight = props.height || rect.height || 600 // 提供默认高度

				// 确保最小尺寸
				const finalWidth = Math.max(measuredWidth, 300)
				const finalHeight = Math.max(measuredHeight, 400)

				setDimensions({ width: finalWidth, height: finalHeight })
			}
		}

		// 初始尺寸
		updateDimensions()

		// 监听resize
		const handleResize = () => {
			setTimeout(updateDimensions, 100) // 防抖
		}

		window.addEventListener('resize', handleResize)
		return () => {
			window.removeEventListener('resize', handleResize)
		}
	}, [isMounted, props.width, props.height])

	// 从props中提取roundInfo（如果有的话）
	useEffect(() => {
		// 这里可以根据实际的数据源来设置roundInfo
		// 可能来自props.roundInfo，或者从nodes/links中推断
		if (props.roundInfo) {
			setRoundInfo(props.roundInfo)
			return
		}

		if (nodes.length >= 2) {
			const inferredRoundInfo = inferRoundInfo(nodes)
			setRoundInfo(inferredRoundInfo)
		} else {
			setRoundInfo(undefined)
		}
	}, [props.roundInfo, nodes])

	// 处理轮次推进
	const handleRoundAdvance = () => {
		if (roundInfo && roundInfo.currentRound < roundInfo.totalRounds) {
			const nextRound = roundInfo.currentRound + 1
			setRoundInfo({
				...roundInfo,
				currentRound: nextRound,
			})
		}
	}

	// 处理轮次选择
	const handleRoundSelect = (round: number) => {
		if (roundInfo) {
			setRoundInfo({
				...roundInfo,
				currentRound: round,
			})
		}
	}

	// 处理轮次后退
	const handleRoundBackward = () => {
		if (roundInfo && roundInfo.currentRound > 1) {
			const prevRound = roundInfo.currentRound - 1
			setRoundInfo({
				...roundInfo,
				currentRound: prevRound,
			})
		}
	}

	// 检查是否可以导航
	const canAdvance = roundInfo ? roundInfo.currentRound < roundInfo.totalRounds : false
	const canGoBack = roundInfo ? roundInfo.currentRound > 1 : false

	if (!isMounted) {
		return (
			<div className="w-full h-full flex items-center justify-center">
				<div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
			</div>
		)
	}

	return (
		<div className="w-full h-full flex flex-col">
			{/* 轮次控制面板 */}
			{roundInfo && (
				<RoundControls
					currentRound={roundInfo.currentRound}
					totalRounds={roundInfo.totalRounds}
					onAdvance={handleRoundAdvance}
					onBackward={handleRoundBackward}
					onSelect={handleRoundSelect}
					canAdvance={canAdvance}
					canGoBack={canGoBack}
					roundInfo={roundInfo}
				/>
			)}

			{/* 主要内容区域 */}
			<div className="flex-1 min-h-0">
				<Tabs
					value={viewMode}
					onValueChange={(value) => setViewMode(value as 'pairing' | 'timeline' | 'messages')}
					className="h-full flex flex-col"
				>
					{/* <TabsList className="grid w-full grid-cols-3 h-auto">
						<TabsTrigger value="pairing">配对图</TabsTrigger>
						<TabsTrigger value="timeline">时间线</TabsTrigger>
						<TabsTrigger value="messages">消息流</TabsTrigger>
					</TabsList> */}

				<TabsContent value="pairing" className="flex-1 mt-4 min-h-0 relative">
						<div
							ref={containerRef}
							className="w-full h-full"
							style={{ minHeight: '400px' }} // 确保最小高度
						>
							{dimensions.width > 0 && dimensions.height > 0 ? (
								<SigmaContainer
									settings={{
										allowInvalidContainer: true, // 允许无效容器，修复高度错误
									}}
								>
								<PairingGraphLoader
									nodes={nodes}
									links={links}
									interaction={interaction}
									roundInfo={roundInfo}
									width={dimensions.width}
									height={dimensions.height}
								/>
								<GraphEvents
									interaction={interaction}
									nodes={nodes}
								/>
							</SigmaContainer>
							) : (
								<div className="w-full h-full flex items-center justify-center bg-muted/10">
									<div className="text-center space-y-2">
										<div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary mx-auto"></div>
										<p className="text-sm text-muted-foreground">正在加载图形...</p>
									</div>
								</div>
							)}

							{/* 调试信息（仅开发环境显示） */}
							{process.env.NODE_ENV === 'development' && (
								<div className="absolute top-2 left-2 text-xs bg-black/70 text-white p-2 rounded font-mono">
									<div>W: {dimensions.width} × H: {dimensions.height}</div>
									{!isMounted && <div>Mounting...</div>}
								</div>
							)}
						</div>
					</TabsContent>

					<TabsContent value="timeline" className="flex-1 mt-4 min-h-0">
						<RoundTimeline
							nodes={nodes}
							roundInfo={roundInfo}
							width={dimensions.width}
							height={dimensions.height}
						/>
					</TabsContent>

					<TabsContent value="messages" className="flex-1 mt-4 min-h-0">
						<div className="w-full h-full flex items-center justify-center text-muted-foreground">
							<div className="text-center space-y-4">
								<div className="text-6xl">💬</div>
								<h3 className="text-lg font-medium">消息流模式</h3>
								<p className="text-sm">消息流视图正在开发中，敬请期待...</p>
								<p className="text-xs text-muted-foreground">当前可使用配对图和时间线视图查看实验数据</p>
							</div>
						</div>
					</TabsContent>
				</Tabs>
			</div>
		</div>
	)
}

/**
 * 从节点数据推断轮次信息
 */
function inferRoundInfo(nodeList: any[]): RoundInfo {
	const agentIds = nodeList.map(n => n.id).filter(Boolean)
	const totalRounds = Math.max(1, agentIds.length - 1)
	const half = agentIds.length / 2
	const schedule = []

	// 生成配对调度表
	for (let round = 0; round < totalRounds; round++) {
		const pairs = []
		for (let i = 0; i < half; i++) {
			const first = agentIds[i]
			const second = agentIds[agentIds.length - 1 - i]
			if (first && second && first !== second) {
				pairs.push([first, second])
			}
		}
		schedule.push(pairs)
	}

	return {
		currentRound: 1,
		totalRounds,
		pairingSchedule: schedule,
		roundActivePairs: { [1]: schedule[0] || [] },
		messageCounts: {}
	}
}