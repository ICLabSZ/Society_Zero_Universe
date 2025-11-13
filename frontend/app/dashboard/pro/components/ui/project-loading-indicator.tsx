/** @format */

"use client"

import { useState, useEffect } from "react"
import { Loader2, CheckCircle, AlertCircle, Folder } from "lucide-react"
import { Progress } from "@/components/ui/progress"

interface LoadingStep {
	id: string
	label: string
	status: "pending" | "loading" | "completed" | "error"
	progress?: number
}

interface ProjectLoadingIndicatorProps {
	isVisible: boolean
	projectName: string
	onComplete?: () => void
}

export function ProjectLoadingIndicator({
	isVisible,
	projectName,
	onComplete,
}: ProjectLoadingIndicatorProps) {
	const [steps, setSteps] = useState<LoadingStep[]>([
		{ id: "init", label: "初始化项目", status: "pending" },
		{ id: "conversations", label: "加载对话历史", status: "pending" },
		{ id: "files", label: "同步文件系统", status: "pending" },
		{ id: "sandbox", label: "准备沙箱环境", status: "pending" },
	])

	const [currentStepIndex, setCurrentStepIndex] = useState(0)
	const [overallProgress, setOverallProgress] = useState(0)

	// 模拟加载进度
	useEffect(() => {
		if (!isVisible) {
			// 重置状态
			setSteps(prev => prev.map(step => ({ ...step, status: "pending", progress: 0 })))
			setCurrentStepIndex(0)
			setOverallProgress(0)
			return
		}

		const simulateLoading = async () => {
			for (let i = 0; i < steps.length; i++) {
				// 设置当前步骤为加载中
				setCurrentStepIndex(i)
				setSteps(prev => prev.map((step, index) => 
					index === i 
						? { ...step, status: "loading", progress: 0 }
						: step
				))

				// 模拟步骤进度
				for (let progress = 0; progress <= 100; progress += 10) {
					await new Promise(resolve => setTimeout(resolve, 50))
					setSteps(prev => prev.map((step, index) => 
						index === i 
							? { ...step, progress }
							: step
					))
					
					// 更新总体进度
					const stepProgress = (i * 100 + progress) / steps.length
					setOverallProgress(stepProgress)
				}

				// 标记步骤完成
				setSteps(prev => prev.map((step, index) => 
					index === i 
						? { ...step, status: "completed", progress: 100 }
						: step
				))
			}

			// 所有步骤完成后稍等一下再调用完成回调
			setTimeout(() => {
				onComplete?.()
			}, 500)
		}

		simulateLoading()
	}, [isVisible, steps.length, onComplete])

	if (!isVisible) return null

	return (
		<div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center">
			<div className="bg-card border border-border rounded-lg p-6 w-96 shadow-lg">
				{/* 头部 */}
				<div className="flex items-center gap-3 mb-6">
					<div className="p-2 bg-primary/10 rounded-lg">
						<Folder className="w-5 h-5 text-primary" />
					</div>
					<div>
						<h3 className="font-semibold text-foreground">切换项目</h3>
						<p className="text-sm text-muted-foreground">{projectName}</p>
					</div>
				</div>

				{/* 总体进度 */}
				<div className="mb-6">
					<div className="flex items-center justify-between mb-2">
						<span className="text-sm font-medium text-foreground">加载进度</span>
						<span className="text-sm text-muted-foreground">{Math.round(overallProgress)}%</span>
					</div>
					<Progress value={overallProgress} className="h-2" />
				</div>

				{/* 步骤列表 */}
				<div className="space-y-3">
					{steps.map((step, index) => (
						<div key={step.id} className="flex items-center gap-3">
							{/* 状态图标 */}
							<div className="flex-shrink-0">
								{step.status === "pending" && (
									<div className="w-5 h-5 rounded-full border-2 border-muted bg-background" />
								)}
								{step.status === "loading" && (
									<Loader2 className="w-5 h-5 text-primary animate-spin" />
								)}
								{step.status === "completed" && (
									<CheckCircle className="w-5 h-5 text-green-500" />
								)}
								{step.status === "error" && (
									<AlertCircle className="w-5 h-5 text-destructive" />
								)}
							</div>

							{/* 步骤信息 */}
							<div className="flex-1 min-w-0">
								<div className="flex items-center justify-between">
									<span className={`text-sm font-medium ${
										step.status === "completed" 
											? "text-green-600" 
											: step.status === "loading"
											? "text-primary"
											: step.status === "error"
											? "text-destructive"
											: "text-muted-foreground"
									}`}>
										{step.label}
									</span>
									{step.status === "loading" && step.progress !== undefined && (
										<span className="text-xs text-muted-foreground">
											{step.progress}%
										</span>
									)}
								</div>
								
								{/* 步骤进度条 */}
								{step.status === "loading" && step.progress !== undefined && (
									<div className="mt-1">
										<Progress value={step.progress} className="h-1" />
									</div>
								)}
							</div>
						</div>
					))}
				</div>

				{/* 底部提示 */}
				<div className="mt-6 pt-4 border-t border-border">
					<p className="text-xs text-muted-foreground text-center">
						正在为您准备项目环境，请稍候...
					</p>
				</div>
			</div>
		</div>
	)
}
