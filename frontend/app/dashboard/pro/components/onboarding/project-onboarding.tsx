/** @format */

"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select"
import { useToast } from "@/hooks/use-toast"
import { LoadingDialog } from "@/components/ui/loading-dialog"
import { DEFAULT_MODEL_PRESETS, type ModelPreset } from "@/app/dashboard/pro/lib/model-presets"
import type { ModelSummary } from "@/app/dashboard/pro/lib/api/models"
import { listModels } from "@/app/dashboard/pro/lib/api/models"

interface ProjectOnboardingProps {
	initialProjectName: string
	initialModelId?: string | null
	onSubmit: (payload: { projectName: string; modelId: string }) => Promise<void> | void
	onCancel?: () => void
	isSubmitting?: boolean
	existingProjects?: Array<{ id: string; name: string }>
}

const iconForProvider = (provider?: string | null): string => {
	const normalized = provider?.toLowerCase() ?? ""
	if (normalized.includes("openai") || normalized.includes("gpt")) return "🧠"
	if (normalized.includes("anthropic") || normalized.includes("claude")) return "🎭"
	if (normalized.includes("meta") || normalized.includes("llama")) return "🦙"
	if (normalized.includes("google") || normalized.includes("gemini")) return "🤖"
	return "🤖"
}

const summarizeModel = (summary: ModelSummary): ModelPreset => ({
	id: summary.modelId,
	name: summary.name || summary.model || summary.modelId,
	provider: summary.metadata?.provider?.toString() || summary.type || "LLM",
	icon: iconForProvider(summary.metadata?.provider?.toString() || summary.type),
})

export function ProjectOnboarding({ initialProjectName, initialModelId, onSubmit, onCancel, isSubmitting = false, existingProjects = [] }: ProjectOnboardingProps) {
	const { toast } = useToast()
	const [projectName, setProjectName] = useState(initialProjectName)
	const [modelOptions, setModelOptions] = useState<ModelPreset[]>(DEFAULT_MODEL_PRESETS)
	const [selectedModelId, setSelectedModelId] = useState<string>(() => {
		const fallback = DEFAULT_MODEL_PRESETS[0]?.id ?? ""
		return initialModelId || fallback
	})
	const [loadingModels, setLoadingModels] = useState(false)
	const [localSubmitting, setLocalSubmitting] = useState(false)
	const [formError, setFormError] = useState<string | null>(null)
	const [nameError, setNameError] = useState<string | null>(null)
	const hasLoadedModelsRef = useRef(false)

	const resolvedModels = useMemo(() => {
		if (!modelOptions.length) {
			return DEFAULT_MODEL_PRESETS
		}
		return modelOptions
	}, [modelOptions])

	useEffect(() => {
		if (initialModelId) {
			setSelectedModelId(initialModelId)
		}
	}, [initialModelId])

	// 实时检查项目名称是否重复
	useEffect(() => {
		if (projectName.trim()) {
			const isDuplicate = existingProjects.some(project =>
				project.name === projectName.trim()
			)
			if (isDuplicate) {
				setNameError("项目名称重复，请使用不同的名称。")
			} else {
				setNameError(null)
			}
		} else {
			setNameError(null)
		}
	}, [projectName, existingProjects])

	useEffect(() => {
		if (hasLoadedModelsRef.current) {
			return
		}
		hasLoadedModelsRef.current = true
		let cancelled = false
		const loadModels = async () => {
			try {
				setLoadingModels(true)
				const summaries = await listModels()
				if (cancelled) return
				if (summaries.length === 0) {
					setModelOptions(DEFAULT_MODEL_PRESETS)
					return
				}
				const mapped = summaries.map(summarizeModel)
				setModelOptions(mapped)
				if (
					!mapped.some((model) => model.id === selectedModelId)
				) {
					const nextId = initialModelId && mapped.some((model) => model.id === initialModelId)
						? initialModelId
						: mapped[0]?.id ?? DEFAULT_MODEL_PRESETS[0]?.id ?? ""
					setSelectedModelId(nextId)
				}
			} catch (error: any) {
				if (!cancelled) {
					console.warn("加载模型列表失败:", error)
					toast({
						title: "模型列表获取失败",
						description: error?.message ?? "将使用默认模型列表。",
					})
				}
			} finally {
				if (!cancelled) {
					setLoadingModels(false)
				}
			}
		}
		void loadModels()
		return () => {
			cancelled = true
		}
	}, [initialModelId, toast])

	const handleSubmit = async () => {
		const trimmedName = projectName.trim()
		if (!trimmedName) {
			toast({ variant: "destructive", description: "请填写项目名称。" })
			return
		}
		if (!selectedModelId) {
			toast({ variant: "destructive", description: "请选择一个模型。" })
			return
		}
		try {
			setLocalSubmitting(true)
			setFormError(null)
			await onSubmit({ projectName: trimmedName, modelId: selectedModelId })
		} catch (error: any) {
			const message = error?.message ?? "初始化项目失败，请稍后重试。"
			setFormError(message)
			toast({
				variant: "destructive",
				title: "创建项目失败",
				description: message,
			})
		} finally {
			setLocalSubmitting(false)
		}
	}

	const dialogContent = (
		<div className='space-y-6'>
			<div className='space-y-2'>
				<Label htmlFor='project-name'>项目名称</Label>
				<Input
					id='project-name'
					value={projectName}
					onChange={(event) => setProjectName(event.target.value)}
					placeholder='例如：社区策略调研'
					maxLength={60}
				/>
			</div>
			{/* <div className='space-y-2'>
				<Label htmlFor='model-selector'>默认模型</Label>
				<Select
					value={selectedModelId}
					onValueChange={setSelectedModelId}
					disabled={loadingModels}
				>
					<SelectTrigger id='model-selector'>
						<SelectValue placeholder='选择一个模型' />
					</SelectTrigger>
					<SelectContent>
						{resolvedModels.map((model) => (
							<SelectItem key={model.id} value={model.id}>
								<span className='mr-2'>{model.icon}</span>
								{model.name}
								<span className='ml-2 text-xs text-muted-foreground'>
									{model.provider}
								</span>
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				{loadingModels && (
					<p className='text-xs text-muted-foreground'>正在同步模型列表...</p>
				)}
			</div> */}
			{nameError && (
				<div className='rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive'>
					{nameError}
				</div>
			)}
			{formError && (
				<div className='rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive'>
					{formError}
				</div>
			)}
			<div className='flex items-center justify-end gap-2 pt-4'>
				{/* {onCancel && (
					<Button
						variant='outline'
						onClick={() => {
							console.log("🔍 返回我的项目按钮被点击");
							console.log("🔍 onCancel函数:", onCancel);
							onCancel();
						}}
						disabled={isSubmitting || localSubmitting}
					>
						返回"我的项目"
					</Button>
				)} */}
				<Button onClick={handleSubmit} disabled={isSubmitting || localSubmitting || !projectName.trim() || !!nameError}>
					{isSubmitting || localSubmitting ? "创建中..." : "创建项目"}
				</Button>
			</div>
		</div>
	)

	return (
		<LoadingDialog
			open={true}
			title="创建新项目"
			description="请为项目命名，项目创建成功后将自动跳转到项目页面。"
			onClose={onCancel}
		>
			{dialogContent}
		</LoadingDialog>
	)
}
