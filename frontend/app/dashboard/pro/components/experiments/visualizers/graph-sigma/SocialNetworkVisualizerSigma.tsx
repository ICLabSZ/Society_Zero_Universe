/** @format */
"use client"

import { useEffect, useRef, useState } from "react"
import { SigmaContainer } from "@react-sigma/core"
import type { VisualizerProps } from "../types"
import { GraphLoader } from "./GraphLoader"
import { GraphEvents } from "./GraphEvents"
import { GraphControls } from "./GraphControls"
import { Skeleton } from "@/components/ui/skeleton"
import "@react-sigma/core/lib/style.css"

const RESIZE_DEBOUNCE_MS = 120
const MAX_ZERO_RETRIES = 5

/**
 * SocialNetworkVisualizerSigma - 基于 React Sigma 的社交网络可视化组件
 *
 * 使用 React Sigma + Graphology 渲染社交网络图，特性：
 * - WebGL 高性能渲染
 * - 圆形布局（静态）
 * - 节点点击选择和高亮
 * - 有向边显示
 * - 完整的控制面板（缩放、居中、重置等）
 */
export function SocialNetworkVisualizerSigma({
	nodes,
	links,
	interaction,
	width,
	height,
}: VisualizerProps) {
	const [isMounted, setIsMounted] = useState(false)
	const containerRef = useRef<HTMLDivElement>(null)
	const [dimensions, setDimensions] = useState({ width: 0, height: 0 })
	const resizeObserverRef = useRef<ResizeObserver | null>(null)
	const resizeDebounceTimerRef = useRef<number | null>(null)
	const rafMeasureRef = useRef<number | null>(null)
	const zeroRetryRef = useRef(0)

	// 客户端挂载标志
	useEffect(() => {
		setIsMounted(true)
	}, [])

	// 计算容器尺寸：监听 ResizeObserver + window resize，避免初始 0 宽度
	useEffect(() => {
		if (!isMounted) return
		const element = containerRef.current
		if (!element) return

		const clearScheduledTasks = () => {
			if (resizeDebounceTimerRef.current !== null) {
				window.clearTimeout(resizeDebounceTimerRef.current)
				resizeDebounceTimerRef.current = null
			}
			if (rafMeasureRef.current !== null) {
				cancelAnimationFrame(rafMeasureRef.current)
				rafMeasureRef.current = null
			}
		}

		const applyDimensions = (nextWidth: number, nextHeight: number) => {
			setDimensions((current) => {
				if (
					current.width === nextWidth &&
					current.height === nextHeight
				) {
					return current
				}
				return { width: nextWidth, height: nextHeight }
			})
		}

		const measure = () => {
			rafMeasureRef.current = null
			resizeDebounceTimerRef.current = null
			if (!containerRef.current) return

			// 增强的尺寸检测
			const rect = containerRef.current.getBoundingClientRect()
			const measuredWidth = typeof width === "number" ? width : rect.width
			const measuredHeight = typeof height === "number" ? height : rect.height

			// 确保最小尺寸
			const finalWidth = Math.max(measuredWidth, 300)
			const finalHeight = Math.max(measuredHeight, 400)

			if (finalWidth === 0 || finalHeight === 0) {
				if (zeroRetryRef.current < MAX_ZERO_RETRIES) {
					zeroRetryRef.current += 1
					rafMeasureRef.current = requestAnimationFrame(measure)
				} else {
					// 重试失败，使用默认尺寸
					applyDimensions(800, 600)
				}
				return
			}

			zeroRetryRef.current = 0
			applyDimensions(finalWidth, finalHeight)
		}

		const scheduleMeasure = (useDebounce = true) => {
			zeroRetryRef.current = 0
			if (rafMeasureRef.current !== null) {
				cancelAnimationFrame(rafMeasureRef.current)
				rafMeasureRef.current = null
			}
			if (useDebounce) {
				if (resizeDebounceTimerRef.current !== null) {
					window.clearTimeout(resizeDebounceTimerRef.current)
				}
				resizeDebounceTimerRef.current = window.setTimeout(() => {
					rafMeasureRef.current = requestAnimationFrame(measure)
				}, RESIZE_DEBOUNCE_MS)
			} else {
				rafMeasureRef.current = requestAnimationFrame(measure)
			}
		}

		scheduleMeasure(false)

		if (typeof ResizeObserver !== "undefined") {
			resizeObserverRef.current = new ResizeObserver(() =>
				scheduleMeasure(true)
			)
			resizeObserverRef.current.observe(element)
		}

		const handleWindowResize = () => scheduleMeasure(true)
		window.addEventListener("resize", handleWindowResize)

		const handleVisibility = () => scheduleMeasure(false)
		document.addEventListener("visibilitychange", handleVisibility)

		return () => {
			clearScheduledTasks()
			zeroRetryRef.current = 0
			resizeObserverRef.current?.disconnect()
			resizeObserverRef.current = null
			window.removeEventListener("resize", handleWindowResize)
			document.removeEventListener("visibilitychange", handleVisibility)
		}
	}, [height, isMounted, width])

	if (!isMounted) {
		return (
			<div ref={containerRef} className='h-full w-full'>
				<Skeleton className='h-full w-full' />
			</div>
		)
	}

	return (
		<div
			ref={containerRef}
			className='relative h-full w-full bg-muted/10'
			style={{ minHeight: '400px' }} // 确保最小高度
		>
			{dimensions.width > 0 && dimensions.height > 0 && (
				<SigmaContainer
					style={{
						width: dimensions.width,
						height: Math.max(dimensions.height, 400), // 确保最小高度
					}}
					settings={{
						// 渲染设置
						renderEdgeLabels: false,
						defaultNodeColor: "rgba(59, 130, 246, 0.8)",
						defaultEdgeColor: "#999",
						labelFont: "Sans-Serif",
						labelSize: 12,
						labelWeight: "normal",
						labelColor: { color: "rgba(0, 0, 0, 0.8)" },

						// 性能优化
						hideEdgesOnMove: false,
						hideLabelsOnMove: false,
						renderLabels: true,

						// 交互设置
						enableEdgeEvents: false,
						minCameraRatio: 0.1,
						maxCameraRatio: 10,

						// 修复：允许无效容器，避免高度错误
						allowInvalidContainer: true,
					}}
				>
					<GraphLoader
						nodes={nodes}
						links={links}
						selectedNodeId={interaction?.selectedNodeId}
					/>
					<GraphEvents interaction={interaction} />
					<GraphControls />
				</SigmaContainer>
			)}

			{/* 添加调试信息（开发环境） */}
			{process.env.NODE_ENV === 'development' && (
				<div className="absolute top-2 left-2 text-xs bg-black/50 text-white p-1 rounded z-10">
					W: {dimensions.width} × H: {dimensions.height}
					{zeroRetryRef.current > 0 && ` (Retry: ${zeroRetryRef.current})`}
				</div>
			)}
		</div>
	)
}
