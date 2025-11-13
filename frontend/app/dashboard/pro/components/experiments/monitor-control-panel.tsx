/** @format */
"use client"

import { Loader2, RefreshCcw, PlugZap, Plug } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import type { ConnectionState } from "@/app/dashboard/pro/types/experiment-monitor"

interface MonitorControlPanelProps {
	isLive: boolean
	isLoading: boolean
	connectionState: ConnectionState
	canLoadMore: boolean
	isHistoryLoading?: boolean
	onReconnect: () => void
	onDisconnect: () => void
	onRefresh: () => void
	onClear: () => void
	onLoadMore: () => void
}

export function MonitorControlPanel({
	isLive,
	isLoading,
	connectionState,
	canLoadMore,
	isHistoryLoading = false,
	onReconnect,
	onDisconnect,
	onRefresh,
	onClear,
	onLoadMore,
}: MonitorControlPanelProps) {
	return (
		<Card>
			<CardHeader className='space-y-1'>
				<CardTitle className='text-sm font-medium'>连接与操作</CardTitle>
			</CardHeader>
			<CardContent className='space-y-3'>
				<div className='flex flex-wrap gap-2'>
					<Button size='sm' variant='outline' onClick={onRefresh} disabled={isLoading}>
						{isLoading ? (
							<Loader2 className='mr-2 h-4 w-4 animate-spin' />
						) : (
							<RefreshCcw className='mr-2 h-4 w-4' />
						)}
						刷新状态
					</Button>
					<Button
						size='sm'
						onClick={onReconnect}
						disabled={connectionState === "connecting" || isLoading}
					>
						<PlugZap className='mr-2 h-4 w-4' />重新连接
					</Button>
					<Button
						size='sm'
						variant='secondary'
						onClick={onDisconnect}
						disabled={connectionState !== "live" || isLoading}
					>
						<Plug className='mr-2 h-4 w-4' />断开
					</Button>
				</div>
				<Separator />
				<div className='flex flex-wrap gap-2'>
					<Button size='sm' variant='ghost' onClick={onClear}>
						清空事件列表
					</Button>
					<Button
						size='sm'
						variant='outline'
						onClick={onLoadMore}
						disabled={!canLoadMore || isHistoryLoading}
					>
						{isHistoryLoading ? (
							<>
								<Loader2 className='mr-2 h-4 w-4 animate-spin' />
								加载中...
							</>
						) : (
							"加载更多历史"
						)}
					</Button>
				</div>
			</CardContent>
		</Card>
	)
}
