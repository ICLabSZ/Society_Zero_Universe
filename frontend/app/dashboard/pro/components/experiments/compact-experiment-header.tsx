/** @format */
"use client"

import { Badge } from "@/components/ui/badge"
import {
	HoverCard,
	HoverCardContent,
	HoverCardTrigger,
} from "@/components/ui/hover-card"
import type {
	ConnectionState,
	ExperimentStatusResponse,
	MonitorSnapshotState,
} from "@/app/dashboard/pro/types/experiment-monitor"
import { cn } from "@/lib/utils"

interface CompactExperimentHeaderProps {
	experimentId: string
	experimentName?: string
	status: ExperimentStatusResponse | null
	connectionState: ConnectionState
	snapshot: MonitorSnapshotState | null
}

const STATUS_VARIANTS: Record<
	string,
	"default" | "secondary" | "outline" | "destructive" | "success"
> = {
	running: "success",
	completed: "secondary",
	failed: "destructive",
	pending: "outline",
	paused: "outline",
	unknown: "default",
}

const CONNECTION_COLORS: Record<ConnectionState, string> = {
	live: "bg-emerald-500",
	connecting: "bg-blue-500",
	disconnected: "bg-amber-500",
}

const CONNECTION_LABELS: Record<ConnectionState, string> = {
	live: "实时连接中",
	connecting: "正在连接",
	disconnected: "离线",
}

export function CompactExperimentHeader({
	experimentId,
	experimentName,
	status,
	connectionState,
	snapshot,
}: CompactExperimentHeaderProps) {
	const statusText = status?.status ?? "unknown"
	const variant = STATUS_VARIANTS[statusText] ?? "default"
	const socketPath = status?.socket_path ?? status?.requested_socket_path
	const connectionColor = CONNECTION_COLORS[connectionState]
	const connectionLabel = CONNECTION_LABELS[connectionState]

	return (
		<div className="flex items-center gap-2">
			{/* 实验状态 */}
			<HoverCard openDelay={200}>
				<HoverCardTrigger asChild>
					<Badge variant={variant} className="cursor-help">
						{statusText}
					</Badge>
				</HoverCardTrigger>
				<HoverCardContent className="w-96" align="end">
					<div className="space-y-2 text-sm">
						<div>
							<span className="text-muted-foreground">实验名称：</span>
							<span className="font-medium">{experimentName || experimentId}</span>
						</div>
						<div>
							<span className="text-muted-foreground">实验 ID：</span>
							<span className="font-mono text-xs">{experimentId}</span>
						</div>
						{snapshot ? (
							<div>
								<span className="text-muted-foreground">最近快照：</span>
								<span>{snapshot.stepLabel}</span>
								<div className="text-xs text-muted-foreground mt-1">
									更新于 {new Date(snapshot.lastUpdatedAt).toLocaleString()}
								</div>
							</div>
						) : (
							<div className="text-muted-foreground">
								尚未生成快照，等待仿真运行写入
							</div>
						)}
						{socketPath && (
							<div>
								<span className="text-muted-foreground">Socket 路径：</span>
								<div className="font-mono text-xs mt-1 break-all">
									{socketPath}
								</div>
							</div>
						)}
					</div>
				</HoverCardContent>
			</HoverCard>

			{/* 连接状态点 */}
			<HoverCard openDelay={100}>
				<HoverCardTrigger asChild>
					<div className="flex items-center gap-2 cursor-help">
						<div
							className={cn(
								"h-2.5 w-2.5 rounded-full animate-pulse",
								connectionColor
							)}
						/>
					</div>
				</HoverCardTrigger>
				<HoverCardContent className="w-auto" align="end">
					<div className="text-sm">
						<div className="font-medium">{connectionLabel}</div>
						{status?.socket_available === false && (
							<div className="text-xs text-amber-600 mt-1">
								Socket 未准备就绪
							</div>
						)}
					</div>
				</HoverCardContent>
			</HoverCard>
		</div>
	)
}
