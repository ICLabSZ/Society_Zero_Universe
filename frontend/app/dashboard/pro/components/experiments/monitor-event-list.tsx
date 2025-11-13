/** @format */
"use client"

import AutoSizer from "react-virtualized-auto-sizer"
import { FixedSizeList as List, type ListChildComponentProps } from "react-window"

import type { MonitorEventEntry } from "@/app/dashboard/pro/types/experiment-monitor"
import { MonitorEventItem } from "./monitor-event-item"

const ITEM_HEIGHT = 160

interface ItemData {
	events: MonitorEventEntry[]
}

const Row = ({ index, style, data }: ListChildComponentProps<ItemData>) => {
	const entry = data.events[index]
	return (
		<div style={style} className='p-2'>
			<MonitorEventItem entry={entry} />
		</div>
	)
}

interface MonitorEventListProps {
	events: MonitorEventEntry[]
}

export function MonitorEventList({ events }: MonitorEventListProps) {
	return (
		<div className='h-full w-full'>
			<AutoSizer>
				{({ height, width }) => (
					<List
						height={height}
						width={width}
						itemCount={events.length}
						itemSize={ITEM_HEIGHT}
						itemData={{ events }}
					>
						{Row}
					</List>
				)}
			</AutoSizer>
		</div>
	)
}

