/** @format */
"use client"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import type {
	ConnectionState,
	ExperimentStatusResponse,
	MonitorSnapshotState,
} from "@/app/dashboard/pro/types/experiment-monitor"
import { cn } from "@/lib/utils"

interface MonitorHeaderProps {
	experimentId: string
	experimentName?: string
	status: ExperimentStatusResponse | null
	isLive: boolean
	connectionState: ConnectionState
	snapshot: MonitorSnapshotState | null
}

const STATUS_VARIANTS: Record<string, "default" | "secondary" | "outline" | "destructive" | "success"> = {
	running: "success",
	completed: "secondary",
	failed: "destructive",
	pending: "outline",
	paused: "outline",
	unknown: "default",
}

export function MonitorHeader({
	experimentId,
	experimentName,
	status,
	isLive,
	connectionState,
	snapshot,
}: MonitorHeaderProps) {
	const statusText = status?.status ?? "unknown"
	const variant = STATUS_VARIANTS[statusText] ?? "default"
	const socketPath = status?.socket_path ?? status?.requested_socket_path
	const CONNECTION_LABEL: Record<ConnectionState, string> = {
		live: "实时连接中",
		connecting: "正在连接",
		disconnected: "离线",
	}
	const connectionTone =
		connectionState === "live"
			? "bg-emerald-500/10 text-emerald-500"
			: connectionState === "connecting"
				? "bg-blue-500/10 text-blue-500"
				: "bg-amber-500/10 text-amber-600"

	return (
		<Card>
			<CardContent className='flex flex-col gap-3 pt-6 md:flex-row md:items-center md:justify-between'>
				<div className='space-y-1'>
					<div className='flex items-center gap-2'>
						<h1 className='text-xl font-semibold tracking-tight'>
							{experimentName || experimentId}
						</h1>
						<Badge variant={variant}>{statusText}</Badge>
					</div>
					<p className='text-sm text-muted-foreground'>
						实验 ID：{experimentId}
					</p>
					{snapshot ? (
						<p className='text-xs text-muted-foreground'>
							最近快照：{snapshot.stepLabel}（更新于 {new Date(snapshot.lastUpdatedAt).toLocaleString()}）
						</p>
					) : (
						<p className='text-xs text-muted-foreground'>
							尚未生成快照，等待仿真运行写入
						</p>
					)}
				</div>
				<div className='flex flex-col gap-2 text-sm text-muted-foreground md:items-end'>
					<div className='flex items-center gap-2'>
						<span
							className={cn(
								"rounded-full px-2 py-0.5 text-xs font-medium",
								connectionTone,
							)}
						>
							{CONNECTION_LABEL[connectionState]}
						</span>
						{status?.socket_available === false && !isLive && (
							<span className='text-xs text-amber-600'>
								socket 未准备就绪
							</span>
						)}
					</div>
					{socketPath ? (
						<>
							<Separator className='hidden md:block' />
							<p className='text-xs md:text-right'>
								socket 路径：
								<span className='font-mono'>{socketPath}</span>
							</p>
						</>
					) : null}
				</div>
			</CardContent>
		</Card>
	)
}
