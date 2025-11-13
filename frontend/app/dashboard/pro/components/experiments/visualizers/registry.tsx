/** @format */

import React from "react"
import type { ComponentType } from "react"
import type { VisualizerProps } from "./types"
import { DefaultVisualizer } from "./default-visualizer"
import dynamic from "next/dynamic"

// 动态导入社交网络可视化器，避免SSR问题
const SocialNetworkVisualizer = dynamic(
	() => import("./social-network-visualizer-legacy").then(mod => ({ default: mod.SocialNetworkVisualizerLegacy })),
	{
		ssr: false,
		loading: () => <div className="w-full h-full flex items-center justify-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>
	}
)

// 暂时使用默认可视化器代替 round-robin
const RoundRobinVisualizer = DefaultVisualizer

/**
 * 可视化器注册表
 *
 * 将环境类型映射到对应的可视化组件
 * 使用动态导入避免SSR问题
 */
export const visualizerRegistry = new Map<
	string,
	ComponentType<VisualizerProps>
>([
	["social_network", SocialNetworkVisualizer],
	["round_robin_conversation", RoundRobinVisualizer],
	// 未来可以添加其他环境类型的可视化器
	// ["other_env", OtherVisualizer],
])

/**
 * 根据环境类型获取对应的可视化组件
 *
 * @param envType - 环境类型字符串
 * @returns 可视化组件，如果未找到则返回默认可视化器
 */
export function getVisualizer(
	envType?: string | null
): ComponentType<VisualizerProps> {
	if (!envType) {
		return DefaultVisualizer
	}

	return visualizerRegistry.get(envType) || DefaultVisualizer
}
