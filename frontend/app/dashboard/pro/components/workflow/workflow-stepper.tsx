/** @format */

"use client"

import React from "react"

import { useEffect, useMemo, useState, useCallback } from "react"

import { useEventBus } from "@/app/dashboard/pro/components/core/event-bus"
import { Button } from "@/components/ui/button"
import { useToast } from "@/hooks/use-toast"
import { triggerWorkflowNext } from "@/app/dashboard/pro/lib/api-client"
import clsx from "clsx"

interface WorkflowStateSummary {
	id: string
	name: string
}

interface WorkflowActionButton {
	text: string
	message: string
	description?: string
}

interface WorkflowRuntimePayload {
	session_id?: string
	workflowId?: string
	workflowName?: string
	workflow: string
	description?: string
	current_state: WorkflowStateSummary
	history: string[]
	instructions: string
	all_states: WorkflowStateSummary[]
	action_button?: WorkflowActionButton
}

export function WorkflowStepper() {
	const eventBus = useEventBus()
	const { toast } = useToast()
	const [workflow, setWorkflow] = useState<WorkflowRuntimePayload | null>(null)
	const [isLoading, setIsLoading] = useState(false)

	useEffect(() => {
		const unsubscribe = eventBus.on("workflow:state-changed", (payload) => {
			if (!payload || typeof payload !== "object") {
				setWorkflow(null)
				return
			}
			setWorkflow(payload as WorkflowRuntimePayload)
		})
		return unsubscribe
	}, [eventBus])

	const steps = useMemo(() => {
		if (!workflow) {
			return []
		}
		const historySet = new Set(workflow.history ?? [])
		return workflow.all_states.map((state) => {
			const isCurrent = state.id === workflow.current_state.id
			const isCompleted = historySet.has(state.id) && !isCurrent
			return {
				...state,
				isCurrent,
				isCompleted,
			}
		})
	}, [workflow])

	const handleActionClick = useCallback(async () => {
		if (!workflow?.action_button) {
			return
		}

		// 获取 projectId 和 conversationId
		// 从 URL 或者 context 中获取，这里假设通过 eventBus 获取
		const projectId = (window as any).__PROJECT_ID__ || "default"
		const conversationId = (window as any).__CONVERSATION_ID__

		if (!conversationId) {
			toast({
				title: "错误",
				description: "未找到当前会话 ID",
				variant: "destructive",
			})
			return
		}

		setIsLoading(true)

		try {
			// 调用新 API
			const newStatePayload = await triggerWorkflowNext(projectId, {
				conversationId,
			})

			// 触发事件，更新 UI
			eventBus.emit("workflow:state-changed", newStatePayload)

			toast({
				title: "状态已更新",
				description: `已进入 ${newStatePayload.current_state.name} 阶段`,
			})
		} catch (error: any) {
			console.error("Failed to trigger workflow next:", error)
			toast({
				title: "状态转换失败",
				description: error?.response?.data?.detail || "请重试",
				variant: "destructive",
			})
		} finally {
			setIsLoading(false)
		}
	}, [eventBus, workflow, toast])

	if (!workflow) {
		return null
	}

	return (
		<div className='border-t bg-background/95 p-3'>
			<div className='flex items-center justify-between flex-wrap gap-x-6 gap-y-2'>
				{/* Left: Workflow Title */}
				<div>
					<p className='text-xs text-muted-foreground'>引导式实验流程</p>
					<h3 className='font-semibold text-sm'>{workflow.workflowName || workflow.workflow}</h3>
				</div>

				{/* Center: Stepper */}
				{steps.length > 0 && (
					<ol className='flex items-center justify-center gap-2 text-xs'>
						{steps.map((step, index) => (
							<React.Fragment key={step.id}>
								{index > 0 && (
									<div
										className={clsx(
											"h-0.5 rounded-full w-8", // 使用固定宽度
											step.isCompleted
												? "bg-primary/50"
												: "bg-border"
										)}
									/>
								)}
								<li
									className={clsx(
										"px-2.5 py-1 rounded-full border whitespace-nowrap flex-shrink-0",
										step.isCurrent
											? "bg-primary/10 border-primary text-primary font-semibold"
											: step.isCompleted
											? "bg-muted border-muted-foreground/30 text-muted-foreground"
											: "border-dashed border-muted-foreground/50 text-muted-foreground"
									)}
								>
									{step.name}
								</li>
							</React.Fragment>
						))}
					</ol>
				)}

				{/* Right: Action Button */}
				<div>
					{workflow.action_button && (
						<Button
							size='sm'
							variant='outline'
							onClick={handleActionClick}
							disabled={isLoading}
						>
							{isLoading ? "处理中..." : workflow.action_button.text}
						</Button>
					)}
				</div>
			</div>
		</div>
	)
}
