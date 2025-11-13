/** @format */
"use client"

import type { VisualizerProps } from "./types"

/**
 * 默认可视化组件 - 当环境类型未匹配到特定可视化器时使用
 */
export function DefaultVisualizer({ nodes, links }: VisualizerProps) {
	return (
		<div className='flex h-full w-full items-center justify-center bg-muted/20'>
			<div className='text-center space-y-4'>
				<div className='text-4xl text-muted-foreground'>📊</div>
				<div className='space-y-2'>
					<p className='text-lg font-medium'>可视化暂不可用</p>
					<p className='text-sm text-muted-foreground'>
						当前环境类型尚未实现可视化组件
					</p>
					<p className='text-xs text-muted-foreground'>
						检测到 {nodes.length} 个环节, {links.length} 条连接
					</p>
				</div>
			</div>
		</div>
	)
}
