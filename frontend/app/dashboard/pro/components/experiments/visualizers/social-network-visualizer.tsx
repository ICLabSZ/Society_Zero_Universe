/** @format */
"use client"

import dynamic from "next/dynamic"
import type { VisualizerProps } from "./types"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * 社交网络可视化组件
 *
 * 使用 React Sigma + Graphology 渲染社交网络图，支持：
 * - WebGL 高性能渲染
 * - 圆形布局（静态）
 * - 节点点击选择和高亮
 * - 有向边显示
 * - 完整的控制面板（缩放、居中、重置等）
 *
 * 动态导入以禁用 SSR（Sigma 依赖浏览器环境）
 */
const SocialNetworkVisualizerSigma = dynamic(
	() =>
		import("./graph-sigma").then((mod) => ({
			default: mod.SocialNetworkVisualizerSigma,
		})),
	{
		ssr: false,
		loading: () => <Skeleton className='h-full w-full' />,
	}
)

export function SocialNetworkVisualizer(props: VisualizerProps) {
	return <SocialNetworkVisualizerSigma {...props} />
}
