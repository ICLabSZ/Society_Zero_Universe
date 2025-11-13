/** @format */
"use client"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import type { MonitorEventEntry } from "@/app/dashboard/pro/types/experiment-monitor"

function stringifyPayload(payload: Record<string, unknown>): string {
	try {
		return JSON.stringify(payload, null, 2)
	} catch (error) {
		return String(payload)
	}
}

export function MonitorEventItem({ entry }: { entry: MonitorEventEntry }) {
	const event = entry.message.payload.event ?? {}
	const eventType =
		typeof event === "object" && event && "event_type" in event
			? String((event as Record<string, unknown>).event_type)
			: "UNKNOWN"
	const stepId = entry.message.payload.step_id ?? "-"
	const nodeId = entry.message.payload.node_id ?? "-"
	const publishedAt = entry.message.published_at
	const sourceBadge =
		entry.source === "live"
			? {
					label: "实时",
					className:
						"border-emerald-500/30 bg-emerald-500/10 text-emerald-600",
				}
			: {
					label: "历史",
					className:
						"border-slate-400/40 bg-slate-100 text-slate-600 dark:bg-slate-800/60",
				}

	return (
		<Card className='h-full overflow-hidden'>
			<CardContent className='flex h-full flex-col gap-2 p-4'>
				<div className='flex flex-wrap items-center gap-2 text-xs text-muted-foreground'>
					<Badge variant='outline' className='uppercase tracking-wide'>
						{eventType}
					</Badge>
					<Badge variant='outline' className={sourceBadge.className}>
						{sourceBadge.label}
					</Badge>
					<span>
						步：<span className='font-medium text-foreground'>{stepId}</span>
					</span>
					{nodeId && nodeId !== "-" ? (
						<span>
							节点：
							<span className='font-medium text-foreground'>{nodeId}</span>
						</span>
					) : null}
					{publishedAt ? (
						<span>
							时间：
							<span className='font-medium text-foreground'>
								{new Date(publishedAt).toLocaleString()}
							</span>
						</span>
					) : null}
				</div>
				<pre className='flex-1 overflow-hidden rounded-md bg-muted px-3 py-2 text-xs leading-relaxed text-muted-foreground'>
					{stringifyPayload(event as Record<string, unknown>).slice(0, 2000)}
				</pre>
				<div className='flex flex-wrap items-center gap-3 text-[10px] text-muted-foreground'>
					{entry.message.payload.log_file ? (
						<span className='font-mono'>
							日志：{entry.message.payload.log_file}
						</span>
					) : null}
					{typeof entry.message.payload.log_offset === "number" ? (
						<span>偏移：{entry.message.payload.log_offset}</span>
					) : null}
				</div>
			</CardContent>
		</Card>
	)
}
