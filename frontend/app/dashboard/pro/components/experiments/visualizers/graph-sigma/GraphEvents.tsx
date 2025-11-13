/** @format */
"use client"

import dynamic from "next/dynamic"
import type { NodeInteraction } from "../types"

interface GraphEventsProps {
	interaction?: NodeInteraction
}

/**
 * GraphEvents - 处理图的交互事件
 *
 * 功能：
 * 1. 节点点击 → 触发选中回调
 * 2. 节点 hover → 修改鼠标样式
 * 3. 背景点击 → 取消选中
 * 4. 双击节点 → 聚焦到该节点
 *
 * 动态导入以避免SSR问题
 */
const GraphEventsCore = dynamic(
	() => import("./GraphEventsCore").then(mod => ({ default: mod.GraphEventsCore })),
	{
		ssr: false,
		loading: () => null // GraphEvents不需要loading状态，直接返回null
	}
)

export function GraphEvents({ interaction }: GraphEventsProps) {
	return <GraphEventsCore interaction={interaction} />
}