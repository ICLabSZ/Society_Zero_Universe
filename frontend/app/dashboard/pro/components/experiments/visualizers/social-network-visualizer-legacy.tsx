/** @format */
"use client"

import { useEffect, useRef, useState, useCallback } from "react"
import dynamic from "next/dynamic"
import type { VisualizerProps } from "./types"
import { Skeleton } from "@/components/ui/skeleton"

// 动态导入 2D 版本
const ForceGraph2D = dynamic(
	() => import("react-force-graph").then((mod) => ({
		default: mod.default
	})),
	{
		ssr: false,
		loading: () => <Skeleton className='h-full w-full' />,
	}
)

// 使用 dynamic 导入，并禁用 SSR
const DynamicForceGraph = dynamic(
  () => import('react-force-graph-2d').then((mod) => mod.default), // 注意：某些库可能需要 .then(mod => mod.ForceGraph2D)
  {
    ssr: false, // <-- 这是关键
    loading: () => <p>Loading graph...</p> // （可选）添加一个加载提示
  }
);

/**
 * 社交网络可视化组件（旧版本 - react-force-graph）
 *
 * ⚠️ 此文件已废弃，仅作为备份保留
 * 请使用 SocialNetworkVisualizer（基于 React Sigma）
 *
 * 使用 react-force-graph 渲染社交网络图，支持：
 * - 节点点击选择
 * - 自定义节点渲染（canvas）
 * - 有向边显示
 */
export function SocialNetworkVisualizerLegacy({
	nodes,
	links,
	interaction,
	width,
	height,
}: VisualizerProps) {
	const [isMounted, setIsMounted] = useState(false)
	const containerRef = useRef<HTMLDivElement>(null)
	const [dimensions, setDimensions] = useState({ width: 0, height: 0 })

	// 客户端挂载标志
	useEffect(() => {
		setIsMounted(true)
	}, [])

	// 计算容器尺寸
	useEffect(() => {
		if (!containerRef.current) return

		const updateDimensions = () => {
			if (containerRef.current) {
				setDimensions({
					width: width || containerRef.current.clientWidth,
					height: height || containerRef.current.clientHeight,
				})
			}
		}

		updateDimensions()
		window.addEventListener("resize", updateDimensions)
		return () => window.removeEventListener("resize", updateDimensions)
	}, [width, height])

	// 节点点击处理
	const handleNodeClick = useCallback(
		(node: any) => {
			if (interaction?.onNodeSelect && node.id) {
				interaction.onNodeSelect(String(node.id))
			}
		},
		[interaction]
	)

	// 自定义节点渲染
	const paintNode = useCallback(
		(node: any, ctx: CanvasRenderingContext2D, globalScale: number) => {
			if (typeof node.x !== "number" || typeof node.y !== "number") return

			const label = node.name || node.id
			const fontSize = 12 / globalScale
			ctx.font = `${fontSize}px Sans-Serif`

			const isSelected = node.id === interaction?.selectedNodeId

			// 绘制节点圆圈
			const nodeSize = node.size || 5
			ctx.fillStyle = node.color || "rgba(59, 130, 246, 0.8)" // blue-500
			ctx.beginPath()
			ctx.arc(node.x, node.y, nodeSize, 0, 2 * Math.PI)
			ctx.fill()

			// 选中状态高亮
			if (isSelected) {
				ctx.strokeStyle = "rgba(234, 179, 8, 1)" // yellow-500
				ctx.lineWidth = 2 / globalScale
				ctx.stroke()

				// 光晕效果
				ctx.fillStyle = "rgba(234, 179, 8, 0.2)"
				ctx.beginPath()
				ctx.arc(node.x, node.y, nodeSize * 2, 0, 2 * Math.PI)
				ctx.fill()
			}

			// 绘制标签
			const textWidth = ctx.measureText(label).width
			const bckgDimensions = [textWidth, fontSize].map((n) => n + fontSize * 0.4)

			ctx.fillStyle = "rgba(255, 255, 255, 0.9)"
			ctx.fillRect(
				node.x - bckgDimensions[0] / 2,
				node.y + nodeSize + 2,
				bckgDimensions[0],
				bckgDimensions[1]
			)

			ctx.textAlign = "center"
			ctx.textBaseline = "middle"
			ctx.fillStyle = "rgba(0, 0, 0, 0.8)"
			ctx.fillText(label, node.x, node.y + nodeSize + 2 + fontSize / 2)
		},
		[interaction?.selectedNodeId]
	)

	if (!isMounted) {
		return (
			<div ref={containerRef} className='h-full w-full'>
				<Skeleton className='h-full w-full' />
			</div>
		)
	}

	return (
		<div ref={containerRef} className='h-full w-full bg-muted/10'>
			{dimensions.width > 0 && dimensions.height > 0 && (
				<DynamicForceGraph
					width={dimensions.width}
					height={dimensions.height}
					graphData={{ nodes, links }}
					nodeLabel='name'
					nodeAutoColorBy='group'
					linkDirectionalArrowLength={3.5}
					linkDirectionalArrowRelPos={1}
					linkDirectionalParticles={0}
					cooldownTicks={100}
					onNodeClick={handleNodeClick}
					nodeCanvasObject={paintNode}
				/>
			)}
		</div>
	)
}
