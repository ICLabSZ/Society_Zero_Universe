/** @format */
"use client"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select"

export interface MonitorFilters {
	eventType: string
	stepId: string
	nodeId: string
	search: string
	source: "all" | "live" | "history"
}

interface MonitorFilterPanelProps {
	filters: MonitorFilters
	onFiltersChange: (filters: MonitorFilters) => void
	onReset: () => void
}

export function MonitorFilterPanel({
	filters,
	onFiltersChange,
	onReset,
}: MonitorFilterPanelProps) {
	const handleChange = (field: keyof MonitorFilters, value: string) => {
		onFiltersChange({
			...filters,
			[field]: value,
		})
	}

	return (
		<Card>
			<CardHeader className='space-y-1'>
				<CardTitle className='text-sm font-medium'>事件过滤</CardTitle>
			</CardHeader>
			<CardContent className='space-y-4'>
				<div className='space-y-2'>
					<Label htmlFor='monitor-filter-event-type'>事件类型</Label>
					<Input
						id='monitor-filter-event-type'
						placeholder='例如 STATE_CHANGE'
						value={filters.eventType}
						onChange={(event) => handleChange("eventType", event.target.value)}
					/>
				</div>
				<div className='grid gap-3 sm:grid-cols-2'>
					<div className='space-y-2'>
						<Label htmlFor='monitor-filter-step'>Step ID</Label>
						<Input
							id='monitor-filter-step'
							placeholder='step_000123'
							value={filters.stepId}
							onChange={(event) => handleChange("stepId", event.target.value)}
						/>
					</div>
					<div className='space-y-2'>
						<Label htmlFor='monitor-filter-node'>节点 ID</Label>
						<Input
							id='monitor-filter-node'
							placeholder='node_01'
							value={filters.nodeId}
							onChange={(event) => handleChange("nodeId", event.target.value)}
						/>
					</div>
				</div>
				<div className='space-y-2'>
					<Label htmlFor='monitor-filter-search'>关键字搜索</Label>
					<Input
						id='monitor-filter-search'
						placeholder='匹配 event payload / metadata'
						value={filters.search}
						onChange={(event) => handleChange("search", event.target.value)}
					/>
				</div>
				<div className='space-y-2'>
					<Label>来源</Label>
					<Select
						value={filters.source}
						onValueChange={(value) =>
							handleChange("source", value as MonitorFilters["source"])
						}
					>
						<SelectTrigger>
							<SelectValue placeholder='全部事件' />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value='all'>全部</SelectItem>
							<SelectItem value='live'>仅实时</SelectItem>
							<SelectItem value='history'>仅历史</SelectItem>
						</SelectContent>
					</Select>
				</div>
				<Button variant='ghost' size='sm' onClick={onReset}>
					重置筛选
				</Button>
			</CardContent>
		</Card>
	)
}

