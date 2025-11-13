/** @format */
"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import type {
	MonitorSnapshotState,
	ProgressInfo,
} from "@/app/dashboard/pro/types/experiment-monitor"

interface MonitorProgressProps {
	progress: ProgressInfo | null
	snapshot: MonitorSnapshotState | null
}

function formatDuration(seconds?: number): string {
	if (!seconds || !Number.isFinite(seconds)) {
		return "未知"
	}
	if (seconds < 60) {
		return `${seconds.toFixed(1)} 秒`
	}
	const minutes = seconds / 60
	if (minutes < 60) {
		return `${minutes.toFixed(1)} 分钟`
	}
	const hours = minutes / 60
	return `${hours.toFixed(1)} 小时`
}

export function MonitorProgress({ progress, snapshot }: MonitorProgressProps) {
	const percent = progress?.progress_percent ?? 0

	return (
		<Card>
			<CardHeader className='pb-2'>
				<CardTitle className='text-sm font-medium'>
					仿真进度
				</CardTitle>
			</CardHeader>
			<CardContent className='space-y-3'>
				<div className='flex items-center justify-between text-sm'>
					<span className='text-muted-foreground'>
						当前步数：
						<span className='font-medium text-foreground'>
							{progress?.current_step ?? snapshot?.stepNumber ?? 0}
						</span>
					</span>
					<span className='text-muted-foreground'>
						总步数：
						<span className='font-medium text-foreground'>
							{progress?.total_steps ?? "未知"}
						</span>
					</span>
				</div>
				<Progress value={Math.min(100, Math.max(0, percent))} />
				<div className='grid gap-2 text-xs text-muted-foreground md:grid-cols-3'>
					<div>
						<p>平均单步耗时</p>
						<p className='font-medium text-foreground'>
							{formatDuration(
								progress?.average_step_duration_ms
									? progress.average_step_duration_ms / 1000
									: undefined
							)}
						</p>
					</div>
					<div>
						<p>预计剩余时间</p>
						<p className='font-medium text-foreground'>
							{formatDuration(progress?.estimated_remaining_seconds)}
						</p>
					</div>
					<div>
						<p>更新时间</p>
						<p className='font-medium text-foreground'>
							{progress?.last_update_timestamp
								? new Date(progress.last_update_timestamp).toLocaleString()
								: "--"}
						</p>
					</div>
				</div>
			</CardContent>
		</Card>
	)
}

