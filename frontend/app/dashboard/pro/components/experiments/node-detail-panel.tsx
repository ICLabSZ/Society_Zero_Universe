/** @format */
"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { Separator } from "@/components/ui/separator"
import { Badge } from "@/components/ui/badge"
import { X, History } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@/components/ui/accordion"

interface DiffChange {
	target: { type: string; id?: string }
	path: string[]
	operation: string
	old_value: unknown
	new_value: unknown
	event_id?: string
	stepNumber: number
	timestamp?: string
}

interface NodeDetailPanelProps {
	nodeId: string
	nodeData?: Record<string, unknown>
	changeHistory?: DiffChange[]
	onClose?: () => void
	className?: string
	scrollable?: boolean
}

/**
 * 节点详情面板
 *
 * 展示选中节点的详细信息
 */
export function NodeDetailPanel({
	nodeId,
	nodeData,
	changeHistory,
	onClose,
	className,
	scrollable = true,
}: NodeDetailPanelProps) {
	// 提取节点的关键属性
	const type = nodeData?.type as string | undefined
	const archetype = nodeData?.archetype as string | undefined
	const state = nodeData?.state as Record<string, unknown> | undefined

	// 格式化时间戳
	const formatTimestamp = (timestamp?: string) => {
		if (!timestamp) return "未知时间"
		try {
			return new Date(timestamp).toLocaleString("zh-CN", {
				month: "2-digit",
				day: "2-digit",
				hour: "2-digit",
				minute: "2-digit",
				second: "2-digit",
			})
		} catch {
			return timestamp
		}
	}

	// 格式化值（简短显示）
	const formatValue = (value: unknown): string => {
		if (value === null || value === undefined) return "null"
		if (typeof value === "object") {
			const str = JSON.stringify(value)
			return str.length > 50 ? str.substring(0, 47) + "..." : str
		}
		const str = String(value)
		return str.length > 50 ? str.substring(0, 47) + "..." : str
	}

	return (
		<Card
			className={cn(
				"flex flex-col",
				scrollable ? "h-full overflow-hidden" : "",
				className
			)}
		>
			<CardHeader className='flex flex-row items-center justify-between space-y-0 pb-4'>
				<CardTitle className='text-sm font-medium'>节点详情</CardTitle>
				{onClose && (
					<Button
						variant='ghost'
						size='icon'
						className='h-6 w-6'
						onClick={onClose}
					>
						<X className='h-4 w-4' />
					</Button>
				)}
			</CardHeader>
			<CardContent
				className={cn(
					"space-y-4",
					scrollable ? "flex-1 overflow-auto" : ""
				)}
			>
				{/* 节点ID */}
				<div>
					<p className='text-xs text-muted-foreground mb-1'>节点 ID</p>
					<p className='text-sm font-mono break-all'>{nodeId}</p>
				</div>

				<Separator />

				{/* 节点类型 */}
				{type && (
					<div>
						<p className='text-xs text-muted-foreground mb-1'>类型</p>
						<Badge variant='secondary'>{type}</Badge>
					</div>
				)}

				{/* 节点架构 */}
				{archetype && (
					<div>
						<p className='text-xs text-muted-foreground mb-1'>架构</p>
						<Badge variant='outline'>{archetype}</Badge>
					</div>
				)}

				{/* 节点状态 */}
				{state && Object.keys(state).length > 0 && (
					<div>
						<p className='text-xs text-muted-foreground mb-2'>状态</p>
						<div className='space-y-2'>
							{Object.entries(state).map(([key, value]) => (
								<div
									key={key}
									className='flex justify-between items-start gap-2'
								>
									<span className='text-xs text-muted-foreground flex-shrink-0'>
										{key}:
									</span>
									<span className='text-xs font-mono text-right break-all'>
										{typeof value === "object"
											? JSON.stringify(value)
											: String(value)}
									</span>
								</div>
							))}
						</div>
					</div>
				)}

				{/* 变化历史 */}
				{changeHistory && changeHistory.length > 0 && (
					<>
						<Separator />
						<div>
							<div className='flex items-center gap-2 mb-2'>
								<History className='h-3 w-3 text-muted-foreground' />
								<p className='text-xs text-muted-foreground'>
									变化历史 ({changeHistory.length})
								</p>
							</div>
							<Accordion type='single' collapsible className='w-full'>
								{changeHistory
									.slice()
									.reverse() // 最新的在上面
									.map((change, index) => (
										<AccordionItem
											key={`${change.stepNumber}-${index}`}
											value={`change-${change.stepNumber}-${index}`}
										>
											<AccordionTrigger className='text-xs py-2'>
												<div className='flex items-center gap-2'>
													<Badge variant='outline' className='text-[10px]'>
														Step {change.stepNumber}
													</Badge>
													<span className='text-muted-foreground'>
														{change.path.join(".")}
													</span>
												</div>
											</AccordionTrigger>
											<AccordionContent>
												<div className='space-y-2 text-xs'>
													{/* 时间戳 */}
													{change.timestamp && (
														<div className='text-muted-foreground'>
															{formatTimestamp(change.timestamp)}
														</div>
													)}

													{/* 操作类型 */}
													<div className='flex items-center gap-2'>
														<span className='text-muted-foreground'>操作:</span>
														<Badge
															variant={
																change.operation === "update"
																	? "default"
																	: change.operation === "add"
																		? "secondary"
																		: "destructive"
															}
															className='text-[10px]'
														>
															{change.operation}
														</Badge>
													</div>

													{/* 路径 */}
													<div>
														<span className='text-muted-foreground'>路径: </span>
														<span className='font-mono'>
															{change.path.join(".")}
														</span>
													</div>

													{/* 值变化 */}
													<div className='space-y-1'>
														<div className='flex items-start gap-2'>
															<span className='text-muted-foreground flex-shrink-0'>
																旧值:
															</span>
															<span className='font-mono text-red-600 dark:text-red-400 break-all'>
																{formatValue(change.old_value)}
															</span>
														</div>
														<div className='flex items-start gap-2'>
															<span className='text-muted-foreground flex-shrink-0'>
																新值:
															</span>
															<span className='font-mono text-green-600 dark:text-green-400 break-all'>
																{formatValue(change.new_value)}
															</span>
														</div>
													</div>

													{/* 事件 ID */}
													{change.event_id && (
														<div className='text-[10px] text-muted-foreground'>
															Event: {change.event_id}
														</div>
													)}
												</div>
											</AccordionContent>
										</AccordionItem>
									))}
							</Accordion>
						</div>
					</>
				)}

				{/* 原始数据（调试用） */}
				{nodeData && (
					<details className='text-xs'>
						<summary className='cursor-pointer text-muted-foreground hover:text-foreground'>
							原始数据
						</summary>
						<pre className='mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 text-[10px] leading-relaxed'>
							{JSON.stringify(nodeData, null, 2)}
						</pre>
					</details>
				)}

				{!nodeData && (
					<p className='text-sm text-muted-foreground'>暂无详细信息</p>
				)}
			</CardContent>
		</Card>
	)
}
