/** @format */
"use client"

import { useEffect, useState, useCallback, useMemo } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Slider } from "@/components/ui/slider"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog"
import {
	Copy,
	Loader2,
	User,
	CheckCircle2,
	XCircle,
	Container,
	FileText,
	Download,
} from "lucide-react"
import { cn } from "@/lib/utils"
import type { AgentSet, AgentType } from "@/app/dashboard/pro/types/agents"
import { createExperimentsAPI } from "@/app/dashboard/pro/lib/api/experiments"
import { createAgentSetsAPI } from "@/app/dashboard/pro/lib/api/agents-api"
import { apiPrefix } from "@/app/dashboard/pro/lib/api-client"

interface ExecutionFlowViewProps {
	projectId: string
	experimentId: string
	currentStep: number
	maxStep?: number
	onStepChange?: (step: number) => void
}

interface ExecutionData {
	agent_id: string
	status: "success" | "error"
	inputs: Record<string, unknown>  // 注意：checkpoint 中使用的是 inputs（复数）
	output: Record<string, unknown>
	error_message?: string | null
	execution_time?: number
	metadata?: Record<string, unknown>
	raw_output?: Record<string, unknown>
	value?: Record<string, unknown>
}

interface OperatorData {
	id: string
	type: string
	executions?: ExecutionData[]
	outputs?: ExecutionData[]  // 实际数据中outputs字段
	status_summary?: {
		success?: number
		error?: number
		partial?: number
	}
}

interface NodeData {
	id: string
	operators: Record<string, OperatorData>
}

interface CheckpointData {
	step: number
	metrics?: {
		step_flow_nodes?: Record<string, NodeData>
		jmespath_root?: {
			nodes?: Record<string, NodeData>
		}
	}
	observation_data?: {
		step_flow?: {
			nodes?: Record<string, NodeData>
		}
	}
	step_metrics?: {
		step_flow_nodes?: Record<string, NodeData>
	}
}

export function ExecutionFlowView({
	projectId,
	experimentId,
	currentStep,
	maxStep = 0,
	onStepChange,
}: ExecutionFlowViewProps) {
	const [checkpointData, setCheckpointData] = useState<CheckpointData | null>(null)
	const [isLoading, setIsLoading] = useState(false)
	const [error, setError] = useState<string | null>(null)
	const [expandedExecutions, setExpandedExecutions] = useState<Set<string>>(new Set())
	const [isExportingCurrent, setIsExportingCurrent] = useState(false)
	const [isExportingAll, setIsExportingAll] = useState(false)

	// 对话框状态
	const [dialogOpen, setDialogOpen] = useState(false)
	const [dialogContent, setDialogContent] = useState<{
		type: 'input' | 'output' | 'error'
		data: Record<string, unknown>
		agentId: string
	} | null>(null)

	// 动画状态
	const [animatingExecutions, setAnimatingExecutions] = useState<Set<string>>(new Set())

	// 智能体集合相关状态
	const [agentSet, setAgentSet] = useState<AgentSet | null>(null)
	const [agentTypeMap, setAgentTypeMap] = useState<Map<string, AgentType>>(new Map())
	const [isLoadingAgentSet, setIsLoadingAgentSet] = useState(false)

	// 加载智能体集合数据
	const loadAgentSetData = useCallback(async () => {
		if (!projectId || !experimentId) return

		setIsLoadingAgentSet(true)

		try {
			// 获取实验记录本来找到智能体集合信息
			const experimentsAPI = createExperimentsAPI(projectId)
			const notebook = await experimentsAPI.getNotebookSummary(experimentId)

			const agentSetName = notebook.experiment_meta.agent_set_name
			if (!agentSetName) {
				console.warn("实验记录本中未找到智能体集合名称")
				return
			}

			// 通过智能体集合名称获取集合详情
			const agentSetsAPI = createAgentSetsAPI(projectId)
			const summaries = await agentSetsAPI.listSummaries(0, 100)
			const targetSummary = summaries.find(summary => summary.name === agentSetName)

			if (!targetSummary) {
				console.warn(`未找到名为 "${agentSetName}" 的智能体集合`)
				return
			}

			// 获取完整的智能体集合数据
			const agentSetData = await agentSetsAPI.getSet(targetSummary.id)
			setAgentSet(agentSetData)

			// 建立 agent_id 到 type 的映射
			const typeMap = new Map<string, AgentType>()
			agentSetData.types.forEach(type => {
				// 为每个类型的所有智能体实例建立映射
				const agentsOfType = agentSetData.agents.filter(agent => agent.type === type.id)
				agentsOfType.forEach(agent => {
					typeMap.set(agent.id, type)
				})
			})
			setAgentTypeMap(typeMap)

		} catch (error) {
			console.error("加载智能体集合数据失败:", error)
		} finally {
			setIsLoadingAgentSet(false)
		}
	}, [projectId, experimentId])

	// 加载 checkpoint 数据
	const loadCheckpointData = useCallback(async () => {
		if (!projectId || !experimentId) return

		setIsLoading(true)
		setError(null)

		try {
			// 构造文件路径：data/projects/{projectId}/sandbox/experiments/{experimentId}/results/checkpoints/checkpoint_{step}.json
			const stepStr = String(currentStep)
			const response = await fetch(
				`${apiPrefix}/projects/${projectId}/experiments/${experimentId}/checkpoints/${stepStr}`
			)

			if (!response.ok) {
				throw new Error(`加载 checkpoint 失败: ${response.status}`)
			}

			const data = await response.json()
			setCheckpointData(data)
		} catch (err) {
			console.error("加载 checkpoint 数据失败:", err)
			setError(err instanceof Error ? err.message : "加载数据失败")
		} finally {
			setIsLoading(false)
		}
	}, [projectId, experimentId, currentStep])

	useEffect(() => {
		loadCheckpointData()
	}, [loadCheckpointData])

	// 加载智能体集合数据
	useEffect(() => {
		loadAgentSetData()
	}, [loadAgentSetData])

	// 折叠/展开控制（带动画）
	const toggleExecution = (executionId: string) => {
		setExpandedExecutions(prev => {
			const next = new Set(prev)
			const isExpanding = !next.has(executionId)

			if (isExpanding) {
				next.add(executionId)
			} else {
				next.delete(executionId)
			}

			// 添加动画状态
			setAnimatingExecutions(animating => {
				const newAnimating = new Set(animating)
				newAnimating.add(executionId)
				return newAnimating
			})

			// 动画结束后移除动画状态
			setTimeout(() => {
				setAnimatingExecutions(animating => {
					const newAnimating = new Set(animating)
					newAnimating.delete(executionId)
					return newAnimating
				})
			}, 300) // 动画持续时间

			return next
		})
	}

	// 提取智能体ID的缩写标识符
	const getAgentShortId = useCallback((agentId: string) => {
		// 特殊系统ID直接返回
		if (agentId === 'environment' || agentId === 'global') {
			return agentId
		}

		// 按 _ 分割，取最后一个字段作为缩写
		const parts = agentId.split('_')
		if (parts.length > 1) {
			const lastPart = parts[parts.length - 1]
			// 如果最后一个字段是数字（如 agent_1），直接使用
			if (/^\d+$/.test(lastPart)) {
				return lastPart
			}
			// 如果是字母数字组合，如果太长则截取前6个字符
			if (lastPart.length > 6) {
				return lastPart.substring(0, 6)
			}
			return lastPart
		}

		// 如果没有下划线，且ID较长，截取前6个字符
		if (agentId.length > 8) {
			return agentId.substring(0, 6)
		}

		return agentId
	}, [])

	// 获取智能体显示名称
	const getAgentDisplayName = useCallback((agentId: string) => {
		const agentType = agentTypeMap.get(agentId)
		const shortId = getAgentShortId(agentId)

		if (agentType) {
			return `${agentType.name} (${shortId})`
		}

		// 如果没有找到类型，显示完整ID
		return agentId
	}, [agentTypeMap, getAgentShortId])

	// 获取智能体完整显示名称（包含完整ID）
	const getAgentFullDisplayName = useCallback((agentId: string) => {
		const agentType = agentTypeMap.get(agentId)

		if (agentType) {
			return `${agentType.name} (${agentId})`
		}

		return agentId
	}, [agentTypeMap])

	// 打开对话框显示输入/输出
	const openDialog = (type: 'input' | 'output', data: Record<string, unknown>, agentId: string) => {
		setDialogContent({ type, data, agentId })
		setDialogOpen(true)
	}

	// 复制 JSON
	const copyToClipboard = async (data: unknown) => {
		const jsonStr = JSON.stringify(data, null, 2)

		try {
			// 优先使用现代的 clipboard API
			if (navigator.clipboard && window.isSecureContext) {
				await navigator.clipboard.writeText(jsonStr)
			} else {
				// 降级到传统的复制方法
				const textArea = document.createElement('textarea')
				textArea.value = jsonStr
				textArea.style.position = 'fixed'
				textArea.style.left = '-999999px'
				textArea.style.top = '-999999px'
				document.body.appendChild(textArea)
				textArea.focus()
				textArea.select()

				// 尝试执行复制命令
				const successful = document.execCommand('copy')
				document.body.removeChild(textArea)

				if (!successful) {
					throw new Error('复制失败')
				}
			}
		} catch (err) {
			console.error('复制失败:', err)
			// 作为最后手段，显示文本让用户手动复制
			alert('复制失败，请手动复制：\n\n' + jsonStr.substring(0, 200) + (jsonStr.length > 200 ? '...' : ''))
		}
	}

	const downloadMarkdown = (content: string, filename: string) => {
		const blob = new Blob([content], { type: "text/markdown;charset=utf-8" })
		const url = URL.createObjectURL(blob)
		const link = document.createElement("a")
		link.href = url
		link.download = filename
		document.body.appendChild(link)
		link.click()
		document.body.removeChild(link)
		URL.revokeObjectURL(url)
	}

	const formatStepMarkdown = useCallback(
		(stepNumber: number, data: CheckpointData | null, errorMessage?: string) => {
			const sections: string[] = [`## 步骤 ${stepNumber}`]

			if (errorMessage) {
				sections.push(`加载失败：${errorMessage}`)
				return sections.join("\n\n")
			}

			// 获取节点数据 - 适配实际checkpoint结构（与主显示区域保持一致）
			const nodes = data?.metrics?.step_flow_nodes ||
								data?.observation_data?.step_flow?.nodes ||
								data?.step_metrics?.step_flow_nodes ||
								data?.metrics?.jmespath_root?.nodes ||
								{}
			const nodeKeys = Object.keys(nodes)

			if (nodeKeys.length === 0) {
				sections.push("暂无执行流数据。")
				return sections.join("\n\n")
			}

			// 计算此步骤的错误统计
			let stepTotalExecutions = 0
			let stepErrorCount = 0
			const stepErrorTypes: Record<string, number> = {}

			nodeKeys.forEach(nodeKey => {
				const node = nodes[nodeKey]
				const operators = node.operators || {}
				Object.values(operators).forEach(operator => {
					const executions = operator.outputs || operator.executions || []
					executions.forEach(execution => {
						stepTotalExecutions++
						if (execution.status === "error") {
							stepErrorCount++
							const errorMsg = execution.error_message || "未知错误"
							const errorTypeInfo = getErrorTypeInfo(errorMsg)
							stepErrorTypes[errorTypeInfo.type] = (stepErrorTypes[errorTypeInfo.type] || 0) + 1
						}
					})
				})
			})

			// 添加错误统计摘要
			if (stepTotalExecutions > 0) {
				sections.push("### 📊 执行统计")
				sections.push(`- **总执行数**: ${stepTotalExecutions}`)
				sections.push(`- **成功数**: ${stepTotalExecutions - stepErrorCount}`)
				sections.push(`- **失败数**: ${stepErrorCount}`)
				sections.push(`- **成功率**: ${((stepTotalExecutions - stepErrorCount) / stepTotalExecutions * 100).toFixed(1)}%`)

				if (stepErrorCount > 0) {
					sections.push("\n### ❌ 错误类型分布")
					Object.entries(stepErrorTypes).forEach(([errorType, count]) => {
						const errorTypeExample = Object.entries(getErrorTypeInfo("timeout")).find(([key, value]) => key === "type")?.[1] || getErrorTypeInfo("")
						const icon = getErrorTypeInfo(errorType.toLowerCase()).icon
						sections.push(`- **${icon} ${errorType}**: ${count} 次`)
					})
				}
				sections.push("") // 空行分隔
			}

			nodeKeys.forEach((nodeKey) => {
				const node = nodes[nodeKey]
				const nodeLabel = node?.id ?? nodeKey
				sections.push(`### 环节 ${nodeLabel}`)

				const operators = node?.operators ?? {}
				const operatorKeys = Object.keys(operators)

				if (operatorKeys.length === 0) {
					sections.push("此环节暂无操作记录。")
					return
				}

				operatorKeys.forEach((operatorKey) => {
					const operator = operators[operatorKey]
					if (!operator) return

					sections.push(
						`#### 操作 ${operator.id ?? operatorKey}${operator.type ? `（${operator.type}）` : ""}`
					)

					const executions = operator.outputs || operator.executions || []
					if (executions.length === 0) {
						sections.push("暂无执行记录。")
						return
					}

					executions.forEach((execution, execIndex) => {
						const statusLabel = execution.status === "success" ? "成功" : "失败"
						const agentDisplayName = execution.agent_id ? getAgentDisplayName(execution.agent_id) : "未知"
						const headerParts = [
							`执行 ${execIndex + 1}`,
							`Agent ${agentDisplayName}`,
							`状态 ${statusLabel}`,
						]

						sections.push(`##### ${headerParts.join(" | ")}`)

						// 使用辅助函数获取标准化的数据
						const standardExecution = getExecutionData(execution)

						// 输入数据
						sections.push("**输入**")
						sections.push(
							"```json\n" +
								JSON.stringify(standardExecution.inputs ?? {}, null, 2) +
								"\n```"
						)

						// 错误信息（仅失败的执行显示）
						if (execution.status === "error" && standardExecution.error_message) {
							const errorTypeInfo = getErrorTypeInfo(standardExecution.error_message)
							sections.push(`**${errorTypeInfo.icon} 错误信息 (${errorTypeInfo.type})**`)
							sections.push("```")
							sections.push(standardExecution.error_message.trim())
							sections.push("```")

							// 如果仍有输出数据，也导出
							if (standardExecution.output && Object.keys(standardExecution.output).length > 0) {
								sections.push("**部分输出**")
								sections.push(
									"```json\n" +
										JSON.stringify(standardExecution.output, null, 2) +
										"\n```"
								)
							}
						} else {
							// 输出数据（仅成功的执行）
							sections.push("**输出**")
							sections.push(
								"```json\n" +
									JSON.stringify(standardExecution.output ?? {}, null, 2) +
									"\n```"
							)
						}

						// 获取智能体类型信息
						const agentType = agentTypeMap.get(standardExecution.agent_id)

						if (agentType || standardExecution.agent_id) {
							sections.push("**智能体信息**")

							// 完整ID
							sections.push(`- **完整ID**: \`${standardExecution.agent_id}\``)

							// 模型信息（如果存在）
							if (agentType?.model) {
								sections.push(`- **使用模型**: \`${agentType.model}\``)
							}

							// Persona（如果存在）
							if (agentType?.persona) {
								sections.push("- **角色设定**:")
								sections.push("```")
								sections.push(agentType.persona.trim())
								sections.push("```")
							}

							sections.push("") // 空行分隔
						}
					})
				})
			})

			return sections.join("\n\n")
		},
		[agentTypeMap, getAgentDisplayName]
	)

	const fetchCheckpointForStep = useCallback(
		async (step: number): Promise<CheckpointData> => {
			const stepStr = String(step)
			const response = await fetch(
				`${apiPrefix}/projects/${projectId}/experiments/${experimentId}/checkpoints/${stepStr}`
			)

			if (!response.ok) {
				throw new Error(`HTTP ${response.status}`)
			}

			return (await response.json()) as CheckpointData
		},
		[projectId, experimentId]
	)

	const handleExportCurrentStep = useCallback(async () => {
		setIsExportingCurrent(true)

		try {
			let data = checkpointData
			let exportError: string | undefined

			if (!data) {
				try {
					data = await fetchCheckpointForStep(currentStep)
				} catch (err) {
					exportError = err instanceof Error ? err.message : "未知错误"
				}
			}

			const content = [
				"# 执行流导出",
				`项目 ID：${projectId}`,
				`实验 ID：${experimentId}`,
				"",
				formatStepMarkdown(currentStep, data ?? null, exportError),
			].join("\n\n")

			const filename = `execution-flow-step-${String(currentStep).padStart(3, "0")}.md`
			downloadMarkdown(content, filename)
		} catch (err) {
			console.error("导出当前步骤失败:", err)
		} finally {
			setIsExportingCurrent(false)
		}
	}, [
		checkpointData,
		currentStep,
		experimentId,
		fetchCheckpointForStep,
		formatStepMarkdown,
		projectId,
	])

	const handleExportAllSteps = useCallback(async () => {
		if (maxStep <= 0) return

		setIsExportingAll(true)

		try {
			const sections: string[] = []

			for (let step = 0; step <= maxStep; step++) {
				let data: CheckpointData | null = null
				let stepError: string | undefined

				if (step === currentStep && checkpointData) {
					data = checkpointData
				} else {
					try {
						data = await fetchCheckpointForStep(step)
					} catch (err) {
						stepError = err instanceof Error ? err.message : "未知错误"
					}
				}

				sections.push(formatStepMarkdown(step, data, stepError))
			}

			const content = [
				"# 执行流导出",
				`项目 ID：${projectId}`,
				`实验 ID：${experimentId}`,
				`步骤范围：0 - ${maxStep}`,
				"",
				sections.join("\n\n---\n\n"),
			].join("\n\n")

			const filename = `execution-flow-all-steps.md`
			downloadMarkdown(content, filename)
		} catch (err) {
			console.error("导出全部步骤失败:", err)
		} finally {
			setIsExportingAll(false)
		}
	}, [
		checkpointData,
		currentStep,
		experimentId,
		fetchCheckpointForStep,
		formatStepMarkdown,
		maxStep,
		projectId,
	])

	// 获取节点数据 - 适配实际checkpoint结构
	const nodes = checkpointData?.metrics?.step_flow_nodes ||
								checkpointData?.observation_data?.step_flow?.nodes ||
								checkpointData?.step_metrics?.step_flow_nodes ||
								checkpointData?.metrics?.jmespath_root?.nodes ||
								{}

	
	const nodeKeys = Object.keys(nodes)

	// 智能计算刻度间隔
	const getTickInterval = (max: number): number => {
		if (max <= 10) return 1
		if (max <= 20) return 2
		if (max <= 50) return 5
		if (max <= 100) return 10
		if (max <= 200) return 20
		if (max <= 500) return 50
		return Math.ceil(max / 10)
	}

	const tickInterval = maxStep > 0 ? getTickInterval(maxStep) : 1
	const ticks = maxStep > 0
		? Array.from({ length: Math.floor(maxStep / tickInterval) + 1 }, (_, i) => i * tickInterval)
		: []
	if (maxStep > 0 && ticks[ticks.length - 1] !== maxStep) {
		ticks.push(maxStep)
	}
	// 辅助函数：适配不同的数据格式
	const getExecutionData = useCallback((execution: ExecutionData) => {
		return {
			inputs: execution.inputs || {},
			output: execution.output || execution.raw_output || execution.value || {},
			status: execution.status,
			agent_id: execution.agent_id,
			error_message: execution.error_message,
			execution_time: execution.execution_time,
			metadata: execution.metadata
		}
	}, [])

	// 获取错误类型信息
	const getErrorTypeInfo = useCallback((errorMessage: string) => {
		const msg = errorMessage.toLowerCase()

		if (msg.includes("timeout") || msg.includes("超时")) {
			return {
				type: "超时错误",
				icon: "⏱️",
				color: "orange",
				bgClass: "bg-orange-50",
				borderClass: "border-orange-200",
				textClass: "text-orange-700"
			}
		} else if (msg.includes("connection") || msg.includes("网络") || msg.includes("network")) {
			return {
				type: "网络错误",
				icon: "🌐",
				color: "blue",
				bgClass: "bg-blue-50",
				borderClass: "border-blue-200",
				textClass: "text-blue-700"
			}
		} else if (msg.includes("permission") || msg.includes("权限") || msg.includes("auth")) {
			return {
				type: "权限错误",
				icon: "🔒",
				color: "yellow",
				bgClass: "bg-yellow-50",
				borderClass: "border-yellow-200",
				textClass: "text-yellow-700"
			}
		} else if (msg.includes("format") || msg.includes("格式") || msg.includes("parse")) {
			return {
				type: "格式错误",
				icon: "📋",
				color: "purple",
				bgClass: "bg-purple-50",
				borderClass: "border-purple-200",
				textClass: "text-purple-700"
			}
		} else {
			return {
				type: "其他错误",
				icon: "❌",
				color: "red",
				bgClass: "bg-red-50",
				borderClass: "border-red-200",
				textClass: "text-red-700"
			}
		}
	}, [])

	const canChangeStep = typeof onStepChange === "function"

	// 计算错误统计
	const errorStats = useMemo(() => {
		let totalExecutions = 0
		let errorCount = 0
		const errorTypes: Record<string, number> = {}

		nodeKeys.forEach(nodeKey => {
			const node = nodes[nodeKey]
			const operators = node.operators || {}

			Object.values(operators).forEach(operator => {
				const executions = operator.outputs || operator.executions || []
				executions.forEach(execution => {
					totalExecutions++
					if (execution.status === "error") {
						errorCount++
						const errorMsg = execution.error_message || "未知错误"
						// 简单的错误分类
						if (errorMsg.includes("timeout") || errorMsg.includes("超时")) {
							errorTypes["超时错误"] = (errorTypes["超时错误"] || 0) + 1
						} else if (errorMsg.includes("connection") || errorMsg.includes("网络") || errorMsg.includes("network")) {
							errorTypes["网络错误"] = (errorTypes["网络错误"] || 0) + 1
						} else if (errorMsg.includes("permission") || errorMsg.includes("权限") || errorMsg.includes("auth")) {
							errorTypes["权限错误"] = (errorTypes["权限错误"] || 0) + 1
						} else if (errorMsg.includes("format") || errorMsg.includes("格式") || errorMsg.includes("parse")) {
							errorTypes["格式错误"] = (errorTypes["格式错误"] || 0) + 1
						} else {
							errorTypes["其他错误"] = (errorTypes["其他错误"] || 0) + 1
						}
					}
				})
			})
		})

		return {
			totalExecutions,
			errorCount,
			successCount: totalExecutions - errorCount,
			errorRate: totalExecutions > 0 ? (errorCount / totalExecutions * 100).toFixed(1) : "0",
			errorTypes
		}
	}, [nodeKeys, nodes])

	return (
		<div className="flex h-full min-h-0 flex-col">
			{/* 步骤控制与导出 */}
			<div className='flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 rounded-lg border bg-muted/30 px-3 sm:px-4 py-3 mx-3 sm:mx-6 mt-4 sm:mt-6 mb-3 sm:mb-4 shrink-0'>
				{/* 步骤信息 */}
				<div className='text-sm text-muted-foreground whitespace-nowrap'>
					步骤 {currentStep}/{maxStep}
				</div>

				{/* 滑块 + 刻度线 */}
				{canChangeStep ? (
					<div className='flex-1 relative'>
						<Slider
							value={[currentStep]}
							onValueChange={([v]) => onStepChange?.(v)}
							min={0}
							max={maxStep || 1}
							step={1}
							className='w-full [&_[data-slot=slider-track]]:h-2.5 bg-gray-500 dark:bg-gray-400'
							disabled={maxStep === 0 || isLoading}
						/>
						{/* 刻度线（在轨道内部） */}
						<div className='absolute top-1/2 -translate-y-1/2 left-0 right-0 h-2.5 flex items-center pointer-events-none'>
							{ticks.map((tick) => {
								const position = maxStep > 0 ? (tick / maxStep) * 100 : 0
								return (
									<div
										key={tick}
										className='absolute h-full flex items-center'
										style={{ left: `${position}%` }}
									>
										<div className='w-0.5 h-2 bg-background/70' />
									</div>
								)
							})}
						</div>
					</div>
				) : (
					<div className='flex-1' />
				)}

				<div className='flex flex-col sm:flex-row items-center gap-2 sm:gap-2 whitespace-nowrap'>
					<Button
						variant='outline'
						size='sm'
						className='gap-1 sm:gap-2 text-xs sm:text-sm w-full sm:w-auto'
						onClick={handleExportCurrentStep}
						disabled={isExportingCurrent}
					>
						{isExportingCurrent ? (
							<Loader2 className='h-3 w-3 sm:h-3.5 sm:w-3.5 animate-spin' />
						) : (
							<FileText className='h-3 w-3 sm:h-3.5 sm:w-3.5' />
						)}
						<span className='hidden sm:inline'>导出当前步骤</span>
						<span className='sm:hidden'>导出当前</span>
					</Button>
					<Button
						variant='outline'
						size='sm'
						className='gap-1 sm:gap-2 text-xs sm:text-sm w-full sm:w-auto'
						onClick={handleExportAllSteps}
						disabled={isExportingAll || maxStep <= 0}
					>
						{isExportingAll ? (
							<Loader2 className='h-3 w-3 sm:h-3.5 sm:w-3.5 animate-spin' />
						) : (
							<Download className='h-3 w-3 sm:h-3.5 sm:w-3.5' />
						)}
						<span className='hidden sm:inline'>导出全部步骤</span>
						<span className='sm:hidden'>导出全部</span>
					</Button>
				</div>
			</div>

			{/* 内容区域 */}
			{isLoading ? (
				<div className="flex items-center justify-center flex-1">
					<div className="text-center space-y-3 sm:space-y-4">
						<Loader2 className="h-6 w-6 sm:h-8 sm:w-8 animate-spin text-primary mx-auto" />
						<p className="text-sm text-muted-foreground">加载执行流数据...</p>
					</div>
				</div>
			) : error ? (
				<div className="px-3 sm:px-6">
					<Alert variant="destructive">
						<AlertDescription className="text-sm">{error}</AlertDescription>
					</Alert>
				</div>
			) : nodeKeys.length === 0 ? (
				<div className="px-3 sm:px-6">
					<Alert>
						<AlertDescription className="text-sm">步骤 {currentStep} 暂无执行流数据</AlertDescription>
					</Alert>
				</div>
			) : (
				<div className="flex-1 min-h-0 overflow-y-auto">
					<div className="p-3 sm:p-6 pt-0 w-full min-w-0">
						<div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-4 sm:mb-6 gap-2 w-full">
							<h2 className="text-lg sm:text-xl font-semibold">
								步骤 {currentStep} 执行流
							</h2>
						</div>

						{/* 垂直流程图 - 糖葫芦式 */}
						<div className="space-y-4 sm:space-y-6 md:space-y-8 w-full min-w-0">
							{nodeKeys.map((nodeKey, nodeIndex) => {
								const node = nodes[nodeKey]
								// 使用nodeKey作为主要标识符，因为checkpoint中可能没有node.id
								const nodeId = node.id || nodeKey

								// 生成更友好的环节显示名称
								const getNodeDisplayName = (id: string) => {
									const nameMap: Record<string, string> = {
										'reset_env': '重置环境',
										'post_message': '发布消息',
										'measure_reactions': '测量反应',
										'free_discussion': '自由讨论',
										'final_assessment': '最终评估'
									}
									return nameMap[id] || id
								}
								const nodeDisplayName = getNodeDisplayName(nodeId)

								// 添加调试信息
								console.log(`节点 ${nodeKey}:`, {
									node,
									nodeId,
									nodeDisplayName,
									operatorsKeys: Object.keys(node.operators || {})
								})

								const operators = node.operators || {}
								const operatorKeys = Object.keys(operators)

								return (
									<div key={nodeKey} className="relative">
								{/* 环节背景框（第一层） */}
								<div className="bg-slate-50/80 dark:bg-slate-900/30 rounded-xl p-3 sm:p-4 lg:p-6 border border-slate-200 dark:border-slate-800 relative w-full min-w-0">
									{/* 环节标注 */}
									<div className="absolute top-2 sm:top-3 left-2 sm:left-3 px-2 sm:px-3 py-1 bg-slate-200 dark:bg-slate-700 rounded text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300">
	环节: {nodeDisplayName}
									</div>

									<div className="space-y-3 sm:space-y-4 lg:space-y-6 mt-6 sm:mt-8">
										{operatorKeys.map((operatorKey, opIndex) => {
											const operator = operators[operatorKey]
											// 生成更友好的操作显示名称
											const getOperatorDisplayName = (operator: any) => {
												if (operator.name) {
													// 从完整的函数名生成友好名称
													const fullName = operator.name
													const nameMap: Record<string, string> = {
														'alien_message_reaction.reset_experiment': '重置实验',
														'alien_message_reaction.post_alien_message': '发布外星消息',
														'alien_message_reaction.measure_reaction': '测量反应',
														'alien_message_reaction.free_discussion': '自由讨论',
														'alien_message_reaction.final_assessment': '最终评估'
													}
													return nameMap[fullName] || fullName.split('.').pop() || operator.id
												}
												return operator.id
											}
											const operatorDisplayName = getOperatorDisplayName(operator)
											// 适配实际数据结构：优先使用outputs，其次是executions
											const executions = operator.outputs || operator.executions || []

											return (
												<div key={operatorKey} className="relative">
													{/* 操作背景框（第二层） */}
													<div className="bg-white/60 dark:bg-slate-800/40 rounded-lg p-3 sm:p-4 lg:p-5 border border-slate-300 dark:border-slate-700 relative w-full min-w-0">
														{/* 操作标注（左上角） */}
														<div className="absolute top-2 sm:top-3 left-2 sm:left-3 px-2 sm:px-3 py-1 bg-blue-100 dark:bg-blue-900/50 rounded text-xs sm:text-sm font-semibold text-blue-700 dark:text-blue-300">
						操作: {operatorDisplayName}
														</div>

														{/* 类型标注（左上角，操作标注下方） */}
														<div className="absolute top-10 sm:top-14 left-2 sm:left-3 px-1 sm:px-2 py-0.5 bg-purple-100 dark:bg-purple-900/50 rounded text-xs text-purple-700 dark:text-purple-300">
															{operator.type}
														</div>

														{/* 执行流 - 糖葫芦式 */}
														<div className="space-y-8 sm:space-y-8 lg:space-y-10 mt-16 sm:mt-20 lg:mt-22 pb-6 sm:pb-4 lg:pb-6 w-full min-w-0">
															{executions.map((execution, execIndex) => {
																const executionId = `${nodeKey}-${operatorKey}-${execIndex}`
																const isExpanded = expandedExecutions.has(executionId)
																const isSuccess = execution.status === "success"

																// 判断是否为 environment
																const isEnvironment = execution.agent_id?.toLowerCase().includes('environment')

																return (
																	<div key={execIndex} className="relative">
																		{/* 连接线（如果不是第一个） */}
																		{execIndex > 0 && (
																			<div className="absolute left-1/2 -translate-x-1/2 -top-8 sm:-top-8 lg:-top-10 w-0.5 h-8 sm:h-8 lg:h-10 bg-gradient-to-b from-slate-300 to-slate-400 dark:from-slate-600 dark:to-slate-500 z-0" />
																		)}

																		{/* 执行节点容器 */}
																		<div className="flex items-center gap-2 sm:gap-4 lg:gap-6 justify-center w-full">
																			{/* 输入框 */}
																			<div className="flex-1 sm:flex-1 min-w-[100px] sm:min-w-[120px]">
																				<div className="relative">
																					<div
																						className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-lg p-2 sm:p-3 text-xs cursor-pointer hover:bg-blue-100 dark:hover:bg-blue-950/50 transition-colors"
																						onClick={() => openDialog('input', getExecutionData(execution).inputs, execution.agent_id)}
																					>
																						<div className="flex items-center justify-between mb-1">
																							<span className="font-semibold text-xs text-blue-700 dark:text-blue-300 truncate">收到指示</span>
																							<Button
																								size="sm"
																								variant="ghost"
																								className="h-4 w-4 p-0 flex-shrink-0"
																								onClick={(e) => {
																									e.stopPropagation()
																									copyToClipboard(getExecutionData(execution).inputs)
																								}}
																							>
																								<Copy className="h-2.5 w-2.5" />
																							</Button>
																						</div>
																						<div className="text-[10px] text-muted-foreground">
																							点击查看
																						</div>
																					</div>
																					{/* 箭头指向圆形 */}
																					<div className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-full w-8 sm:w-12 h-0.5 bg-blue-300 dark:bg-blue-700">
																						<div className="absolute right-0 top-1/2 -translate-y-1/2 w-0 h-0 border-t-4 border-t-transparent border-b-4 border-b-transparent border-l-4 border-l-blue-300 dark:border-l-blue-700" />
																					</div>
																				</div>
																			</div>

																			{/* 中心圆形节点（山楂） */}
																			<div
																				className="relative cursor-pointer group"
																				onClick={() => toggleExecution(executionId)}
																			>
																				{/* 外圆环 - 状态指示 */}
																				<div className={cn(
																					"w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center transition-all duration-200",
																					isSuccess
																						? "bg-green-500/20 ring-4 ring-green-500/40 hover:ring-green-500/60"
																						: "bg-red-500/20 ring-4 ring-red-500/40 hover:ring-red-500/60",
																					animatingExecutions.has(executionId) ? "scale-110" : "scale-100 hover:scale-105"
																				)}>
																					{/* 内圆 - Agent */}
																					<div className={cn(
																						"w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center font-medium text-xs text-white shadow-lg transition-all duration-200",
																						isSuccess ? "bg-green-600" : "bg-red-600",
																						animatingExecutions.has(executionId) ? "scale-95" : "scale-100"
																					)}>
																						{isEnvironment ? (
																							<Container className="h-6 w-6" />
																						) : (
																							<User className="h-6 w-6" />
																						)}
																					</div>
																				</div>

																				{/* Agent名称（在圆下方） */}
																				<div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 whitespace-nowrap z-10">
																					<div className="text-xs font-medium text-center bg-white/80 dark:bg-slate-900/80 px-1 rounded" title={getAgentFullDisplayName(execution.agent_id)}>
																						{getAgentDisplayName(execution.agent_id)}
																					</div>
																				</div>

																				{/* 状态图标（在圆内右上角） */}
																				<div className="absolute -top-1 -right-1">
																					{isSuccess ? (
																						<CheckCircle2 className="h-5 w-5 text-green-600 bg-white dark:bg-slate-900 rounded-full" />
																					) : (
																						<XCircle className="h-5 w-5 text-red-600 bg-white dark:bg-slate-900 rounded-full" />
																					)}
																				</div>
																			</div>

																			{/* 输出框/错误框 */}
																			<div className="flex-1 sm:flex-1 min-w-[100px] sm:min-w-[120px]">
																				<div className="relative">
																					{/* 箭头从圆形指出 */}
																					<div className={cn(
																						"absolute left-0 top-1/2 -translate-y-1/2 -translate-x-full w-8 sm:w-12 h-0.5",
																						isSuccess ? "bg-purple-300 dark:bg-purple-700" : "bg-red-300 dark:bg-red-700"
																					)}>
																						<div className={cn(
																							"absolute right-0 top-1/2 -translate-y-1/2 w-0 h-0 border-t-4 border-t-transparent border-b-4 border-b-transparent border-l-4",
																							isSuccess ? "border-l-purple-300 dark:border-l-purple-700" : "border-l-red-300 dark:border-l-red-700"
																						)} />
																					</div>
																					<div
																						className={cn(
																							"rounded-lg p-2 sm:p-3 text-xs cursor-pointer transition-colors border",
																							isSuccess
																								? "bg-purple-50 dark:bg-purple-950/30 border-purple-200 dark:border-purple-800 hover:bg-purple-100 dark:hover:bg-purple-950/50"
																								: "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 hover:bg-red-100 dark:hover:bg-red-950/50"
																						)}
																						onClick={() => {
																							const data = getExecutionData(execution)
																							const content = isSuccess ? data.output : { error: data.error_message, output: data.output }
																							openDialog(isSuccess ? 'output' : 'error', content, execution.agent_id)
																						}}
																					>
																						<div className="flex items-center justify-between mb-1">
																							<span className={cn(
																								"font-semibold text-xs truncate",
																								isSuccess ? "text-purple-700 dark:text-purple-300" : "text-red-700 dark:text-red-300"
																							)}>
																								{isSuccess ? "发出响应" : "执行错误"}
																							</span>
																							<Button
																								size="sm"
																								variant="ghost"
																								className="h-4 w-4 p-0 flex-shrink-0"
																								onClick={(e) => {
																									e.stopPropagation()
																									const data = getExecutionData(execution)
																									const content = isSuccess ? data.output : { error: data.error_message, output: data.output }
																									copyToClipboard(content)
																								}}
																							>
																								<Copy className="h-2.5 w-2.5" />
																							</Button>
																						</div>
																						<div className="text-[10px] text-muted-foreground">
																							{isSuccess ? "点击查看" : "点击查看"}
																						</div>
																						{/* 错误预览 */}
																						{/* {!isSuccess && (() => {
																							const execData = getExecutionData(execution)
																							return execData.error_message ? (
																								<div className="mt-1 space-y-1">
																									<div className="flex items-center gap-1 flex-wrap">
																										<span className="text-[8px] flex-shrink-0">
																											{getErrorTypeInfo(execData.error_message).icon}
																										</span>
																										<span className="text-[8px] font-medium text-red-600 dark:text-red-400 truncate">
																											{getErrorTypeInfo(execData.error_message).type}
																										</span>
																									</div>
																									<div className="text-[8px] text-red-600 dark:text-red-400 line-clamp-1 overflow-hidden">
																										{execData.error_message}
																									</div>
																								</div>
																							) : null
																						})()} */}
																					</div>
																				</div>
																			</div>
																		</div>

																		{/* 展开的详细信息（点击圆形时显示，带动画） */}
																		<div
																			className={cn(
																				"overflow-hidden transition-all duration-300 ease-in-out",
																				isExpanded ? "opacity-100" : "opacity-0 h-0"
																			)}
																			style={{
																				maxHeight: isExpanded ? "1000px" : "0px",
																				marginTop: isExpanded ? "25px" : "0px"
																			}}
																		>
																			<div className="space-y-3 pl-4 border-l-2 border-slate-200 w-full min-w-0">
																				{/* 智能体信息 */}
																				{(() => {
																					const agentType = agentTypeMap.get(execution.agent_id)
																					return agentType ? (
																						<div className={cn(
																							"transition-all duration-300 ease-in-out",
																							animatingExecutions.has(executionId) ? "transform translate-y-2 opacity-0" : "transform translate-y-0 opacity-100"
																						)}>
																							<div className="text-xs bg-gray-200 p-3 rounded border border-gray-300 space-y-3">
																								{/* 完整ID */}
																								<div className="flex items-center justify-between">
																									<span className="font-medium text-black">完整ID:</span>
																									<div className="flex items-center gap-2">
																										<span className="font-mono text-black bg-gray-100  px-1 rounded text-xs">{execution.agent_id}</span>
																									</div>
																								</div>

																								{/* 模型信息 */}
																								{agentType.model && (
																									<div className="flex items-center justify-between">
																										<span className="font-medium text-black">使用模型:</span>
																										<span className="font-mono text-black bg-gray-100 px-1 rounded text-xs">{agentType.model}</span>
																									</div>
																								)}

																								{/* Persona */}
																								{agentType.persona && (
																									<div>
																										<span className="font-medium text-black block mb-2">角色设定:</span>
																										<div className="p-3 bg-white rounded border border-gray-100 max-h-40 overflow-y-auto">
																											<p className="text-xs leading-relaxed text-gray-700 whitespace-pre-wrap">
																												{agentType.persona}
																											</p>
																										</div>
																									</div>
																								)}
																							</div>

																							{/* 错误信息（仅失败的执行显示） */}
																							{!isSuccess && (() => {
																								const execData = getExecutionData(execution)
																								if (!execData.error_message) return null

																								const errorTypeInfo = getErrorTypeInfo(execData.error_message)
																								return (
																									<div className={cn(
																										"mt-3 transition-all duration-300 ease-in-out",
																										animatingExecutions.has(executionId) ? "transform translate-y-2 opacity-0" : "transform translate-y-0 opacity-100"
																									)}>
																										<div className={cn(
																											"text-xs p-3 rounded border space-y-2",
																											errorTypeInfo.bgClass,
																											errorTypeInfo.borderClass
																										)}>
																											<div className="flex items-center gap-2 mb-2">
																												<span className="text-base">{errorTypeInfo.icon}</span>
																												<XCircle className="h-4 w-4 text-red-600" />
																												<span className={cn("font-semibold", errorTypeInfo.textClass)}>
																													{errorTypeInfo.type}
																												</span>
																											</div>
																											<div className="p-2 bg-white rounded border border-gray-100 max-h-32 overflow-y-auto">
																												<p className="text-xs leading-relaxed text-gray-700 whitespace-pre-wrap font-mono">
																													{execData.error_message}
																												</p>
																											</div>
																											{/* 仍有输出数据 */}
																											{execData.output && Object.keys(execData.output).length > 0 && (
																												<div className="mt-2">
																													<span className={cn("font-medium block mb-1", errorTypeInfo.textClass)}>
																														部分输出:
																													</span>
																													<Button
																														size="sm"
																														variant="outline"
																														className={cn(
																															"h-6 text-xs px-2 py-1 hover:opacity-80",
																															errorTypeInfo.borderClass,
																															errorTypeInfo.bgClass
																														)}
																														onClick={() => openDialog('output', execData.output, execution.agent_id)}
																													>
																														查看输出数据
																													</Button>
																												</div>
																											)}
																										</div>
																									</div>
																								)
																							})()}
																						</div>
																					) : null
																				})()}
																			</div>
																		</div>
																	</div>
																)
															})}
														</div>
													</div>
												</div>
											)
										})}
									</div>
								</div>

								{/* 环节之间的连接线 */}
								{nodeIndex < nodeKeys.length - 1 && (
									<div className="flex justify-center my-4">
										<div className="w-0.5 h-8 bg-gradient-to-b from-slate-400 to-slate-300 dark:from-slate-600 dark:to-slate-700" />
									</div>
								)}
							</div>
						)
					})}
				</div>
					</div>
				</div>
			)}

			{/* 输入/输出/错误详情对话框 */}
			<Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
				<DialogContent
					className="overflow-hidden flex flex-col bg-white dark:bg-slate-800 max-w-[90vw] sm:max-w-[85vw] md:max-w-[80vw] w-auto min-w-[300px] max-h-[80vh] min-h-[200px]"
				>
					<DialogHeader className="pb-2 sm:pb-4 flex-shrink-0">
						<DialogTitle className="text-base sm:text-xl flex items-center gap-2 flex-wrap pr-2">
							{dialogContent?.type === 'input' ? '收到指示' :
							 dialogContent?.type === 'error' ? (
								<>
									<XCircle className="h-4 w-4 sm:h-5 sm:w-5 text-red-600 flex-shrink-0" />
									<span className="truncate">执行错误</span>
								</>
							 ) : <span className="truncate">发出响应</span>}
						</DialogTitle>
						<DialogDescription className="text-xs sm:text-base truncate">
							Agent: {dialogContent?.agentId}
						</DialogDescription>
					</DialogHeader>
					<div className="flex-1 overflow-hidden min-h-0 mt-2 sm:mt-4">
						<div className="bg-muted/30 rounded-lg p-2 sm:p-3 h-full flex flex-col max-h-[50vh] sm:max-h-[60vh]">
							<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-0 mb-2 sm:mb-3 flex-shrink-0">
								<span className="text-sm sm:text-base font-semibold truncate">
									{dialogContent?.type === 'input' ? '输入数据' :
									 dialogContent?.type === 'error' ? '错误信息' : '输出数据'}
								</span>
								<Button
									size="sm"
									variant="outline"
									onClick={() => dialogContent && copyToClipboard(dialogContent.data)}
									className="w-full sm:w-auto flex-shrink-0"
								>
									<Copy className="h-3.5 w-3.5 sm:mr-2 flex-shrink-0" />
									<span className="hidden sm:inline">复制</span>
									<span className="sm:hidden">Copy</span>
								</Button>
							</div>
							{/* 内容区域 - 确保垂直和水平滚动 */}
							<div className="flex-1 min-h-[100px] overflow-auto rounded border bg-background">
								<div className="min-w-max max-w-full">
									<pre className="text-xs sm:text-sm p-2 sm:p-4 font-mono whitespace-pre">
										{dialogContent && JSON.stringify(dialogContent.data, null, 2)}
									</pre>
								</div>
							</div>
						</div>
					</div>
				</DialogContent>
			</Dialog>
		</div>
	)
}
