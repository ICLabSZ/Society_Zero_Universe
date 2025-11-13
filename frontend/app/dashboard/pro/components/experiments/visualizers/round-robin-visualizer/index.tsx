/** @format */
"use client"

import dynamic from "next/dynamic"
import type { RoundRobinVisualizerProps } from "./types"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * RoundRobinVisualizer - RoundRobin对话环境的可视化主组件
 *
 * 整合多个子组件：
 * - PairingGraphLoader: 配对关系图
 * - RoundTimeline: 轮次时间线
 * - RoundControls: 控制面板
 *
 * 支持多视图模式切换：
 * - pairing: 配对关系图模式
 * - timeline: 时间线模式
 * - messages: 消息流模式（预留）
 *
 * 动态导入以禁用 SSR，避免WebGL在服务器端渲染时的问题
 */
const RoundRobinVisualizerCore = dynamic(
	() => import("./RoundRobinVisualizerCore").then(mod => ({ default: mod.RoundRobinVisualizerCore })),
	{
		ssr: false,
		loading: () => <Skeleton className='h-full w-full' />
	}
)

export function RoundRobinVisualizer(props: RoundRobinVisualizerProps) {
	return <RoundRobinVisualizerCore {...props} />
}