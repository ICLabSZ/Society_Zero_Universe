/** @format */
"use client"

import dynamic from "next/dynamic"
import type { NetworkNode, NetworkLink } from "../types"

interface GraphLoaderProps {
	nodes: NetworkNode[]
	links: NetworkLink[]
	selectedNodeId?: string | null
}

/**
 * GraphLoader - 负责加载和布局图数据
 *
 * 功能：
 * 1. 将 nodes/links 转换为 Graphology 图对象
 * 2. 应用圆形布局算法
 * 3. 设置节点和边的样式属性
 * 4. 处理选中节点的高亮效果
 */
const GraphLoaderCore = dynamic(
	() => import("./GraphLoaderCore").then(mod => ({ default: mod.GraphLoaderCore })),
	{
		ssr: false,
		loading: () => null
	}
)

export function GraphLoader(props: GraphLoaderProps) {
	return <GraphLoaderCore {...props} />
}