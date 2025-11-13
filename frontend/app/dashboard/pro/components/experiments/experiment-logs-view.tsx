/** @format */
"use client"

import { useCallback, useEffect, useMemo, useState } from "react"

import { createExperimentsAPI } from "@/app/dashboard/pro/lib/api/experiments"
import type {
	ExperimentLogRecord,
	ExperimentLogsResponse,
} from "@/app/dashboard/pro/types/experiment-logs"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

interface ExperimentLogsViewProps {
	projectId: string
	experimentId: string
}

const LOG_TYPES = [
	{ value: "runtime", label: "运行时日志", icon: "⏱️" },
	{ value: "schedule", label: "调度日志", icon: "📋" },
	{ value: "env", label: "环境日志", icon: "🌍" },
	{ value: "agent", label: "Agent 日志", icon: "🤖" },
	{ value: "llm", label: "LLM 调用", icon: "🧠" },
	{ value: "embedding", label: "Embedding", icon: "🔢" },
	{ value: "system", label: "系统日志", icon: "⚙️" },
] as const

const LEVEL_OPTIONS = [
	{ value: "", label: "所有级别" },
	{ value: "DEBUG", label: "DEBUG" },
	{ value: "INFO", label: "INFO" },
	{ value: "WARNING", label: "WARNING" },
	{ value: "ERROR", label: "ERROR" },
] as const

const levelColorMap: Record<string, string> = {
	DEBUG: "bg-slate-200 text-slate-700",
	INFO: "bg-blue-100 text-blue-800",
	WARNING: "bg-amber-100 text-amber-900",
	ERROR: "bg-red-100 text-red-800",
}

function formatTimestamp(value: string | undefined): string {
	if (!value) {
		return "-"
	}
	const date = new Date(value)
	if (Number.isNaN(date.getTime())) {
		return value
	}
	return date.toLocaleString()
}

function renderPayload(record: ExperimentLogRecord) {
	const { timestamp, level, event, ...rest } = record
	if (Object.keys(rest).length === 0) {
		return "{}"
	}
	return JSON.stringify(rest, null, 2)
}

export function ExperimentLogsView({
	projectId,
	experimentId,
}: ExperimentLogsViewProps) {
	const experimentsApi = useMemo(
		() => createExperimentsAPI(projectId),
		[projectId]
	)

	const [logType, setLogType] = useState<(typeof LOG_TYPES)[number]["value"]>(
		"runtime"
	)
	const [level, setLevel] = useState<string>("")
	const [eventFilter, setEventFilter] = useState<string>("")
	const [agentId, setAgentId] = useState<string | null>(null)
	const [agentOptions, setAgentOptions] = useState<string[]>([])
	const [logsResponse, setLogsResponse] = useState<ExperimentLogsResponse | null>(null)
	const [isLoading, setIsLoading] = useState<boolean>(false)
	const [error, setError] = useState<string | null>(null)

	const effectiveAgentId =
		logType === "agent" ? agentId ?? agentOptions[0] ?? null : null

	const fetchAgentList = useCallback(async () => {
		try {
			const response = await experimentsApi.listAgentLogs(experimentId)
			const agents = Array.isArray(response.agents) ? response.agents : []
			setAgentOptions(agents)
			if (agents.length > 0) {
				if (!agentId || !agents.includes(agentId)) {
					setAgentId(agents[0])
				}
			}
			if (agents.length === 0) {
				setAgentId(null)
			}
		} catch (err) {
			console.error("Failed to load agent log list", err)
			setAgentOptions([])
		}
	}, [experimentId, experimentsApi, agentId])

	const fetchLogs = useCallback(async () => {
		if (logType === "agent" && !effectiveAgentId) {
			setLogsResponse({
				total: 0,
				offset: 0,
				limit: 0,
				log_type: "agent",
				log_file: "",
				agent_id: undefined,
				logs: [],
			})
			return
		}

		setIsLoading(true)
		setError(null)
		try {
			const response = await experimentsApi.fetchLogs(experimentId, logType, {
				level: level || undefined,
				event: eventFilter.trim() || undefined,
				agentId: effectiveAgentId ?? undefined,
				limit: 200,
				offset: 0,
			})
			setLogsResponse(response)
		} catch (err) {
			console.error("Failed to load experiment logs", err)
			setError(
				err instanceof Error
					? err.message
					: "加载日志失败，请稍后重试"
			)
		} finally {
			setIsLoading(false)
		}
	}, [
		effectiveAgentId,
		eventFilter,
		experimentId,
		experimentsApi,
		level,
		logType,
	])

	useEffect(() => {
		if (logType === "agent") {
			void fetchAgentList()
		}
	}, [fetchAgentList, logType])

	useEffect(() => {
		void fetchLogs()
	}, [fetchLogs])

	const records: ExperimentLogRecord[] = logsResponse?.logs ?? []

	return (
		<div className='flex h-full flex-col gap-4 overflow-hidden p-4'>
			<div className='rounded-lg border bg-white p-4 shadow-sm'>
				<div className='mb-3 flex flex-wrap gap-2'>
					{LOG_TYPES.map((type) => (
						<Button
							key={type.value}
							variant={logType === type.value ? "default" : "secondary"}
							size='sm'
							onClick={() => setLogType(type.value)}
						>
							<span className='mr-2'>{type.icon}</span>
							{type.label}
						</Button>
					))}
				</div>

				<div className='flex flex-wrap items-center gap-3'>
					<Select
						value={level}
						onValueChange={(value) => setLevel(value)}
					>
						<SelectTrigger className='w-40'>
							<SelectValue placeholder='日志级别' />
						</SelectTrigger>
						<SelectContent>
							{LEVEL_OPTIONS.map((option) => (
								<SelectItem key={option.value} value={option.value}>
									{option.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>

					<Input
						value={eventFilter}
						onChange={(event) => setEventFilter(event.target.value)}
						placeholder='事件类型过滤'
						className='w-56'
					/>

					{logType === "agent" ? (
						<Select
							value={effectiveAgentId ?? ""}
							onValueChange={(value) => {
								setAgentId(value)
							}}
						>
							<SelectTrigger className='w-48'>
								<SelectValue placeholder='选择 Agent' />
							</SelectTrigger>
							<SelectContent>
								{agentOptions.length === 0 ? (
									<SelectItem value='' disabled>
										暂无 Agent 日志
									</SelectItem>
								) : (
									agentOptions.map((agent) => (
										<SelectItem key={agent} value={agent}>
											{agent}
										</SelectItem>
									))
								)}
							</SelectContent>
						</Select>
					) : null}

					<Button variant='outline' onClick={() => void fetchLogs()}>
						刷新
					</Button>
				</div>
			</div>

			<div className='flex-1 overflow-hidden rounded-lg border bg-white shadow-sm'>
				<div className='flex items-center justify-between border-b px-4 py-2'>
					<div className='text-sm text-muted-foreground'>
						{isLoading
							? "加载中..."
							: `共 ${logsResponse?.total ?? 0} 条记录`}
					</div>
					{logsResponse?.log_file ? (
						<div className='text-xs text-muted-foreground'>
							{logsResponse.log_file}
						</div>
					) : null}
				</div>

				{error ? (
					<div className='p-6 text-sm text-red-600'>{error}</div>
				) : (
					<ScrollArea className='h-full'>
						<div className='divide-y'>
							{records.length === 0 && !isLoading ? (
								<div className='p-6 text-sm text-muted-foreground'>
									暂无日志记录
								</div>
							) : (
								records.map((record, index) => (
									<LogRecordItem key={`${record.timestamp}-${index}`} record={record} />
								))
							)}
						</div>
					</ScrollArea>
				)}
			</div>
		</div>
	)
}

interface LogRecordItemProps {
	record: ExperimentLogRecord
}

function LogRecordItem({ record }: LogRecordItemProps) {
	const normalizedLevel =
		typeof record.level === "string"
			? record.level.toUpperCase()
			: String(record.level)
	const badgeClass =
		levelColorMap[normalizedLevel] ?? "bg-gray-200 text-gray-800"
	return (
		<div className='px-4 py-3'>
			<div className='flex flex-wrap items-center justify-between gap-2'>
				<Badge
					variant='secondary'
					className={cn("font-mono text-xs", badgeClass)}
				>
					{normalizedLevel}
				</Badge>
				<div className='text-xs text-muted-foreground'>
					{formatTimestamp(record.timestamp)}
				</div>
			</div>
			<div className='mt-1 text-sm font-semibold'>{record.event}</div>
			<pre className='mt-2 whitespace-pre-wrap break-words rounded-md bg-slate-50 p-3 text-xs text-slate-800'>
				{renderPayload(record)}
			</pre>
		</div>
	)
}
