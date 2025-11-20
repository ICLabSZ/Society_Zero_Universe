/** @format */
"use client"

import { EyeOff } from "lucide-react"
import type { VisualizerProps } from "./types"

/**
 * 默认可视化组件 - 当环境类型未匹配到特定可视化器时使用
 */
export function DefaultVisualizer({ nodes, links }: VisualizerProps) {
	return (
		<div className='flex h-full w-full items-center justify-center bg-gradient-to-br from-blue-50/50 to-slate-50/30 rounded-lg border border-blue-100/50'>
			<div className='text-center space-y-6'>
				<div className='relative inline-flex items-center justify-center'>
					<div className='absolute inset-0 rounded-full bg-blue-100/20 blur-xl scale-150'></div>
					<EyeOff className='relative h-16 w-16 text-blue-500/30' />
				</div>
				<div className='space-y-3'>
					<p className='text-2xl font-semibold text-gray-700'>无需可视化</p>
					<p className='text-base text-gray-500 max-w-sm mx-auto'>
						当前环境类型不需要特殊的可视化展示
					</p>
				</div>
			</div>
		</div>
	)
}
