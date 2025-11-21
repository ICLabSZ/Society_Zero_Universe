/** @format */

"use client"

import React, { useState, useRef, useEffect } from "react"
import {
	Play,
	CheckCircle,
	XCircle,
	Clock,
	AlertTriangle,
	X,
	ChevronDown,
	ChevronRight,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useEventBus } from "../../core/event-bus"
import { MarkdownRenderer } from "../../ui/markdown-renderer"

interface ActionComponentProps {
	tool?: string
	tool_name?: string
	input?: any
	tool_params?: Record<string, any>
	status?:
		| "pending"
		| "running"
		| "streaming"
		| "completed"
		| "success"
		| "error"
	result?: any
	error?: { message: string; type?: string }
	ui_hint?: "button" | "form" | "confirmation"
	required_params?: Array<{
		name: string
		type: string
		description: string
		required: boolean
	}>
	risk_level?: "low" | "medium" | "high"
	// 流式Action相关props
	action_id?: string
	stream_param?: string
	stream_content?: string
	stream_fields?: Record<string, string>
	request_id?: string
	is_stream_argument?: boolean
	hint?: string
}

type AssetType = "agents" | "environments" | "logics" | "schedules"

// 工具类型到资产类型的映射
const getAssetTypeFromTool = (toolName: string): AssetType | null => {
	const normalizedToolName = toolName.toLowerCase().replace(/[_-]/g, "")

	// 智能体相关工具
	if (normalizedToolName.includes("agent") ||
		normalizedToolName.includes("createagent") ||
		normalizedToolName.includes("updateagent") ||
		normalizedToolName.includes("deleteagent") ||
		normalizedToolName.includes("listagents")) {
		return "agents"
	}

	// 环境相关工具
	if (normalizedToolName.includes("environment") ||
		normalizedToolName.includes("createenvironment") ||
		normalizedToolName.includes("updateenvironment") ||
		normalizedToolName.includes("deleteenvironment") ||
		normalizedToolName.includes("listenvironments") ||
		normalizedToolName.includes("simulator") ||
		normalizedToolName.includes("simulation")) {
		return "environments"
	}

	// 逻辑相关工具
	if (normalizedToolName.includes("logic") ||
		normalizedToolName.includes("createlogic") ||
		normalizedToolName.includes("updatelogic") ||
		normalizedToolName.includes("deletelogic") ||
		normalizedToolName.includes("listlogics") ||
		normalizedToolName.includes("condition") ||
		normalizedToolName.includes("rule") ||
		normalizedToolName.includes("trigger")) {
		return "logics"
	}

	// 调度相关工具
	if (normalizedToolName.includes("schedule") ||
		normalizedToolName.includes("createschedule") ||
		normalizedToolName.includes("updateschedule") ||
		normalizedToolName.includes("deleteschedule") ||
		normalizedToolName.includes("listschedules") ||
		normalizedToolName.includes("workflow") ||
		normalizedToolName.includes("experiment") ||
		normalizedToolName.includes("pipeline")) {
		return "schedules"
	}

	return null
}

export function ActionComponent({
	tool,
	tool_name,
	input,
	tool_params,
	status = "running",
	result,
	error,
	ui_hint = "button",
	required_params = [],
	risk_level = "low",
	action_id,
	stream_param,
	stream_content,
	stream_fields,
	request_id,
	hint,
}: ActionComponentProps) {
	// 兼容新旧格式
	const displayName = tool || tool_name || "unknown_tool"
	const displayParams = tool_params || (input ? { input } : {})
	const [showConfirmation, setShowConfirmation] = useState(false)
	const [showForm, setShowForm] = useState(false)
	const [formData, setFormData] = useState<Record<string, string>>({})
	const streamContentRef = useRef<HTMLDivElement | null>(null)
	const eventBus = useEventBus()

	// 判断是否为流式Action
	const streamEntries = (() => {
		if (stream_fields && Object.keys(stream_fields).length > 0) {
			return Object.entries(stream_fields)
		}
		if (stream_param && typeof stream_content === "string") {
			return [[stream_param, stream_content] as [string, string]]
		}
		return [] as Array<[string, string]>
	})()

	const isStreamingAction = Boolean(action_id && streamEntries.length > 0)

	// 折叠状态管理
	const [isCollapsed, setIsCollapsed] = useState(false)
	const [hasInitialized, setHasInitialized] = useState(false)
	const autoTriggerRef = useRef(false)

	// 只在组件首次挂载时设置初始折叠状态
	useEffect(() => {
		if (!hasInitialized) {
			setIsCollapsed(!isStreamingAction)
			setHasInitialized(true)
		}
	}, [isStreamingAction, hasInitialized])

	// 流式内容自动滚动到底部
	useEffect(() => {
		if (streamContentRef.current && status === "streaming") {
			streamContentRef.current.scrollTop =
				streamContentRef.current.scrollHeight
		}
	}, [streamEntries, status])

	// 流式Action完成后自动折叠
	useEffect(() => {
		if (isStreamingAction && status === "completed") {
			const timer = setTimeout(() => {
				setIsCollapsed(true)
			}, 1000) // 1秒后自动折叠
			return () => clearTimeout(timer)
		}
	}, [status, isStreamingAction])

	// 当Action完成时，自动触发相应的资产界面显示
	useEffect(() => {
		if (status === "pending" || status === "running" || status === "streaming") {
			autoTriggerRef.current = false
			return
		}

		if ((status === "completed" || status === "success") && !autoTriggerRef.current) {
			const assetType = getAssetTypeFromTool(displayName)
			if (assetType) {
				autoTriggerRef.current = true
				console.log(`Action完成: ${displayName}, 自动切换到${assetType}界面`)

					const timer = setTimeout(() => {
						triggerAssetView(assetType)
					}, 1500)

				return () => clearTimeout(timer)
			}
		}
	}, [status, displayName, eventBus])

	const triggerAssetView = (assetType: AssetType) => {
		eventBus.emit("canvas:set-navigation-mode", {
			mode: "assets",
			assetType,
		})

		setTimeout(() => {
			eventBus.emit("canvas:set-asset-type", { assetType })

			setTimeout(() => {
				eventBus.emit("canvas:switch-view", {
					tabId: assetType,
					type: "ProjectAssets",
					props: { assetType },
				})
			}, 50)
		}, 50)
	}

	const getStatusIcon = () => {
		switch (status) {
			case "pending":
				return <Clock className='w-4 h-4 text-chart-4' />
			case "running":
				return (
					<div className='w-4 h-4 border-2 border-chart-2 border-t-transparent rounded-full animate-spin' />
				)
			case "streaming":
				return (
					<div className='flex items-center gap-1'>
						<div className='w-4 h-4 border-2 border-chart-2 border-t-transparent rounded-full animate-spin' />
						<span className='text-xs text-chart-2'>
							Streaming...
						</span>
					</div>
				)
			case "completed":
			case "success":
				return <CheckCircle className='w-4 h-4 text-chart-2' />
			case "error":
				return <XCircle className='w-4 h-4 text-destructive' />
		}
	}

	const getRiskColor = () => {
		switch (risk_level) {
			case "high":
				return "text-destructive border-destructive"
			case "medium":
				return "text-chart-4 border-chart-4"
			default:
				return "text-primary border-primary"
		}
	}

	const handleExecute = () => {
		if (risk_level === "high" || ui_hint === "confirmation") {
			setShowConfirmation(true)
			return
		}

		if (required_params.length > 0) {
			setShowForm(true)
			return
		}

		executeAction()
	}

	
	const executeAction = () => {
		const finalParams = { ...displayParams, ...formData }
		eventBus.emit("action:execute", {
			tool_name: displayName,
			tool_params: finalParams,
		})

		// If it's a file creation, open it in canvas
		if (displayName === "create_file" && finalParams.filename) {
			eventBus.emit("canvas:open-file", {
				filename: finalParams.filename,
				content: finalParams.content || "",
			})
		}

		// 自动触发资产界面显示
		const assetType = getAssetTypeFromTool(displayName)
		if (assetType) {
			console.log(`检测到资产相关工具: ${displayName}, 自动切换到${assetType}界面`)

			// 延迟触发，确保action执行完成后再切换界面
			setTimeout(() => {
				triggerAssetView(assetType)
			}, 300) // 等待action执行完成
		}

		setShowConfirmation(false)
		setShowForm(false)
	}

	const handleFormSubmit = (e: React.FormEvent) => {
		e.preventDefault()
		executeAction()
	}

	return (
		<div className='bg-card rounded-lg border border-border p-1 w-full max-w-lg transition-all duration-200'>
			<div className='flex items-center justify-between'>
				<div className='flex items-center gap-1 min-w-0'>
					<button
						onClick={() => setIsCollapsed(!isCollapsed)}
						className='p-1 hover:bg-accent rounded transition-colors flex-shrink-0'
					>
						{isCollapsed ? (
							<ChevronRight className='w-4 h-4 text-muted-foreground' />
						) : (
							<ChevronDown className='w-4 h-4 text-muted-foreground' />
						)}
                    </button>
                    {/* 这里将前面的icon隐藏起来了 */}
					{/* <Settings className='w-4 h-4 text-primary flex-shrink-0' /> */}
					<div className='flex flex-col min-w-0'>
						<span className='font-medium text-foreground truncate'>
							{hint ? hint : displayName.replace(/_/g, " ")}
						</span>
						{hint && (
							<span className='text-xs text-muted-foreground truncate'>
								{displayName.replace(/_/g, " ")}
							</span>
						)}
					</div>
					<div className="flex-shrink-0">{getStatusIcon()}</div>
					{risk_level === "high" && (
						<AlertTriangle className='w-4 h-4 text-destructive flex-shrink-0' />
					)}
				</div>
				{status === "pending" && !isCollapsed && (
					<Button
						size='sm'
						onClick={handleExecute}
						className={`${getRiskColor()} bg-transparent border hover:bg-opacity-10`}
					>
						<Play className='w-3 h-3 mr-1' />
						Execute
					</Button>
				)}
			</div>

			{/* 可折叠内容区域 */}
			<div
				className={`transition-all duration-200 overflow-hidden ${
					isCollapsed ? "max-h-0 opacity-0 pt-0" : "max-h-none opacity-100 pt-3"
				}`}
			>
				<div
					className='grid items-start gap-x-2 gap-y-1.5 text-sm pl-8'
					style={{ gridTemplateColumns: 'auto 1fr' }}
				>
					{Object.entries(displayParams).map(([key, value]) => {
						const stringValue = typeof value === "string" ? value : JSON.stringify(value);
						return (
							<React.Fragment key={key}>
								<span
									className='text-muted-foreground font-medium min-w-0 truncate'
									style={{ maxWidth: '160px' }}
									title={key}
								>
									{key}:
								</span>
								<span
									className='text-foreground font-mono min-w-0 truncate'
									title={stringValue}
								>
									{stringValue}
								</span>
							</React.Fragment>
						)
					})}
				</div>

				{/* Confirmation Dialog */}
				{showConfirmation && (
					<div className='mt-4 p-4 bg-muted border border-destructive/50 rounded-lg'>
						<div className='flex items-center gap-2 mb-3'>
							<AlertTriangle className='w-5 h-5 text-destructive' />
							<span className='font-medium text-destructive'>
								Confirm High-Risk Action
							</span>
						</div>
						<p className='text-sm text-foreground mb-4'>
							This action may have significant consequences. Are
							you sure you want to proceed?
						</p>
						<div className='flex gap-2'>
							<Button
								size='sm'
								onClick={executeAction}
								variant='destructive'
							>
								Yes, Execute
							</Button>
							<Button
								size='sm'
								variant='outline'
								onClick={() => setShowConfirmation(false)}
							>
								Cancel
							</Button>
						</div>
					</div>
				)}

				{/* Inline Form */}
				{showForm && (
					<form
						onSubmit={handleFormSubmit}
						className='mt-4 p-4 bg-muted border border-border rounded-lg'
					>
						<div className='flex items-center justify-between'>
							<span className='font-medium text-foreground'>
								Additional Parameters Required
							</span>
							<Button
								type='button'
								variant='ghost'
								size='sm'
								onClick={() => setShowForm(false)}
								className='h-6 w-6 p-0'
							>
								<X className='w-3 h-3' />
							</Button>
						</div>
						<div className='space-y-3'>
							{required_params.map((param) => (
								<div key={param.name}>
									<Label
										htmlFor={param.name}
										className='text-sm text-foreground'
									>
										{param.name}{" "}
										{param.required && (
											<span className='text-destructive'>
												*
											</span>
										)}
									</Label>
									<Input
										id={param.name}
										type={param.type}
										placeholder={param.description}
										value={formData[param.name] || ""}
										onChange={(e) =>
											setFormData((prev) => ({
												...prev,
												[param.name]: e.target.value,
											}))
										}
										className='mt-1'
										required={param.required}
									/>
								</div>
							))}
						</div>
						<div className='flex gap-2 mt-4'>
							<Button
								type='submit'
								size='sm'
							>
								Execute with Parameters
							</Button>
							<Button
								type='button'
								size='sm'
								variant='outline'
								onClick={() => setShowForm(false)}
							>
								Cancel
							</Button>
						</div>
					</form>
				)}

				{/* 流式内容显示 */}
				{streamEntries.length > 0 && (
					<div className='mt-3 pt-3 border-t border-border space-y-2'>
						{streamEntries.map(([field, value], idx) => (
							<div key={field} className='space-y-1'>
								<div className='text-sm text-muted-foreground flex items-center gap-2'>
									<span>Streaming {field}</span>
									{idx === 0 && status === "streaming" && (
										<span className='text-xs text-chart-2'>实时更新</span>
									)}
								</div>
								<div
									ref={idx === 0 ? streamContentRef : null}
									className='text-sm text-foreground font-mono bg-muted p-2 rounded max-h-32 overflow-y-auto whitespace-pre-wrap break-words'
								>
									{value}
									{status === "streaming" && idx === 0 && (
										<span className='animate-pulse text-chart-2'>|
										</span>
									)}
								</div>
							</div>
						))}
					</div>
				)}

				{result && (
					<div className='mt-3 pt-3 border-t border-border'>
						<div className='text-sm text-muted-foreground mb-1'>
							Result:
						</div>
						<div className='text-sm text-foreground bg-muted p-2 rounded max-h-32 overflow-y-auto'>
							{typeof result === "string" ? (
								<MarkdownRenderer content={result} />
							) : (
								<pre className='whitespace-pre-wrap break-words font-mono'>
									{JSON.stringify(result, null, 2)}
								</pre>
							)}
						</div>
					</div>
				)}

				{error && status === 'error' && (
					<div className='mt-3 pt-3 border-t border-destructive/50'>
						<div className='text-sm text-destructive mb-1 font-semibold'>
							Error: {error.type || 'Execution Failed'}
						</div>
						<div className='text-sm text-destructive/90 bg-destructive/10 p-2 rounded max-h-32 overflow-y-auto'>
							<pre className='whitespace-pre-wrap break-words font-mono'>
								{error.message}
							</pre>
						</div>
					</div>
				)}
			</div>
		</div>
	)
}
