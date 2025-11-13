/** @format */
"use client"

import dynamic from "next/dynamic"

/**
 * GraphControls - 图控制面板
 *
 * 功能：
 * 1. 放大/缩小
 * 2. 重置视图
 * 3. 居中
 * 4. 适应窗口
 */
const GraphControlsCore = dynamic(
	() => import("./GraphControlsCore").then(mod => ({ default: mod.GraphControlsCore })),
	{
		ssr: false,
		loading: () => null
	}
)

export function GraphControls() {
	return <GraphControlsCore />
}