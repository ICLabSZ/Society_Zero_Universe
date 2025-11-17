/** @format */
"use client"

import type { MonitorEventEntry } from "@/app/dashboard/pro/types/experiment-monitor"
import { MonitorEventItem } from "./monitor-event-item"

interface MonitorEventListProps {
	events: MonitorEventEntry[]
}

export function MonitorEventList({ events }: MonitorEventListProps) {
	return (
		<div className='h-full w-full overflow-y-auto'>
			<div className='space-y-2 p-2'>
				{events.map((entry, index) => (
					<div key={`${entry.timestamp}-${index}`} className='p-2 border border-gray-200 rounded-lg'>
						<MonitorEventItem entry={entry} />
					</div>
				))}
			</div>
		</div>
	)
}