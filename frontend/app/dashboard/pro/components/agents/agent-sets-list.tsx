/** @format */

"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { EmptyAgentSets } from "./empty-agent-sets"
import { ArchetypeDetail } from "./archetype-detail"
import { Label } from "@/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select"
import type { AgentInstance, AgentSet, AgentType } from "@/app/dashboard/pro/types/agents"
import type { ModelSummary } from "@/app/dashboard/pro/lib/api/models"
import { listModels } from "@/app/dashboard/pro/lib/api/models"
import { useToast } from "@/hooks/use-toast"
import { ChromaGrid } from "./chroma-grid"

interface AgentSetsListProps {
	sets: AgentSet[]
	isLoading: boolean
	onCreateSet: () => void
	onRequestEditDetails?: (setId: string) => void
	onDeleteSet: (setId: string) => void
	onDuplicateSet: (setId: string) => void
	onUpdateType: (
		setId: string,
		typeId: string,
		updates: Partial<AgentType>
	) => Promise<AgentType | null>
	onAddInstance: (setId: string, instance: AgentInstance) => Promise<void>
	onUpdateInstance: (
		setId: string,
		instanceId: string,
		updates: Partial<AgentInstance>
	) => Promise<void>
	onDeleteInstance: (setId: string, instanceId: string) => Promise<void>
	onUploadInstances: (
		setId: string,
		instances: AgentInstance[]
	) => Promise<void>
	onLoadMore?: () => void
	canLoadMore?: boolean
	selectedSetId?: string | null
	onSelectedSetChange?: (setId: string | null) => void
	highlightMessage?: string
}

export function AgentSetsList({
	sets,
	isLoading,
	onCreateSet,
	onRequestEditDetails,
	onDeleteSet,
	onDuplicateSet,
	onUpdateType,
	onAddInstance,
	onUpdateInstance,
	onDeleteInstance,
	onUploadInstances,
	onLoadMore,
	canLoadMore,
	selectedSetId,
	onSelectedSetChange,
	highlightMessage,
}: AgentSetsListProps) {
	const hasItems = Array.isArray(sets) && sets.length > 0
	const { toast } = useToast()
	const [availableModels, setAvailableModels] = useState<ModelSummary[]>([])
	const [activeSelection, setActiveSelection] = useState<{
		setId: string
		typeId: string
	} | null>(null)
	const [activeSetId, setActiveSetId] = useState<string | null>(
		selectedSetId ?? null
	)

	useEffect(() => {
		if (selectedSetId && selectedSetId !== activeSetId) {
			setActiveSetId(selectedSetId)
			return
		}
		if (!selectedSetId && !activeSetId && sets.length > 0) {
			const defaultId = sets[0].version.id
			setActiveSetId(defaultId)
			onSelectedSetChange?.(defaultId)
		}
		if (sets.length === 0 && activeSetId) {
			setActiveSetId(null)
			onSelectedSetChange?.(null)
		}
	}, [selectedSetId, sets, activeSetId, onSelectedSetChange])

	// 加载可用模型
	useEffect(() => {
		let active = true
		listModels()
			.then((models) => {
				if (!active) return

				// 添加预设的"提供的模型"到列表中
				const providedModels: ModelSummary[] = [
					{
						modelId: "deepseek-v2",
						name: "DeepSeek-V2",
						type: "llm",
						baseUrl: "",
						model: "deepseek-chat",
						concurrency: null,
						timeout: null,
						metadata: { source: "provided" },
						hasApiKey: true,
					},
					{
						modelId: "qwen3-30b-moe",
						name: "Qwen3 30B MoE",
						type: "llm",
						baseUrl: "",
						model: "qwen3-30b",
						concurrency: null,
						timeout: null,
						metadata: { source: "provided" },
						hasApiKey: true,
					},
					{
						modelId: "llama3-70b-instruct",
						name: "Llama3-70B-Instruct",
						type: "llm",
						baseUrl: "",
						model: "llama3-70b-instruct",
						concurrency: null,
						timeout: null,
						metadata: { source: "provided" },
						hasApiKey: true,
					},
				]

				// 合并系统模型、用户模型和预设提供的模型
				const allModels = [...models, ...providedModels]
				setAvailableModels(allModels)
			})
			.catch((error) => {
				console.error("Failed to fetch model list:", error)
				toast({
					variant: "destructive",
					description: "获取模型列表失败，模型选择将无法提供建议。",
				})
			})
		return () => {
			active = false
		}
	}, [toast])

	const [editingType, setEditingType] = useState<AgentType | null>(null)
	const [isSaving, setIsSaving] = useState(false)
	const editingTypeRef = useRef<AgentType | null>(null)

	const activeSet = useMemo(() => {
		if (!activeSelection) return null
		return sets.find((item) => item.version.id === activeSelection.setId) ?? null
	}, [activeSelection, sets])

	const activeType = useMemo(() => {
		if (!activeSelection || !activeSet) return null
		return activeSet.types.find((type) => type.id === activeSelection.typeId) ?? null
	}, [activeSelection, activeSet])

	useEffect(() => {
		if (activeSelection && activeType) {
			setEditingType(JSON.parse(JSON.stringify(activeType)))
		} else {
			setEditingType(null)
		}
	}, [activeSelection, activeType])

	useEffect(() => {
		editingTypeRef.current = editingType
	}, [editingType])

	const renderLoadingSkeleton = () => (
		<div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
			{Array.from({ length: 3 }).map((_, index) => (
				<Skeleton key={index} className="h-48 rounded-lg" />
			))}
		</div>
	)

	const handleDialogClose = () => {
		setActiveSelection(null)
	}

	const selectedAgents = useMemo(() => {
		if (!activeSet || !editingType) return []
		return activeSet.agents.filter((agent) => agent.type === editingType.id)
	}, [activeSet, editingType])

	const handleLocalTypeUpdate = (updates: Partial<AgentType>) => {
		setEditingType((prev) => {
			if (!prev) return prev
			const next = { ...prev, ...updates }
			editingTypeRef.current = next
			return next
		})
	}

	const handleSaveChanges = async () => {
		const currentType = editingTypeRef.current

		if (!activeSet || !currentType || isSaving) {
			return
		}

		setIsSaving(true)
		try {
			const targetTypeId = activeSelection?.typeId ?? currentType.id
			const updatedType = await onUpdateType(
				activeSet.version.id,
				targetTypeId,
				currentType
			)
			if (updatedType) {
				setEditingType(JSON.parse(JSON.stringify(updatedType)))
			}
			toast({ description: "类型已保存" })
			handleDialogClose()
		} catch (error) {
			console.error("Failed to save type changes:", error)
			toast({
				variant: "destructive",
				description: "保存类型失败，请稍后重试。",
			})
		} finally {
			setIsSaving(false)
		}
	}

	const handleAddInstance = (instance: AgentInstance) => {
		if (!activeSet) {
			return Promise.resolve()
		}
		return onAddInstance(activeSet.version.id, instance).catch((error) => {
			console.error("Failed to add agent instance:", error)
			throw error
		})
	}

	const handleUpdateInstance = (instanceId: string, updates: Partial<AgentInstance>) => {
		if (!activeSet) {
			return Promise.resolve()
		}
		return onUpdateInstance(activeSet.version.id, instanceId, updates).catch(
			(error) => {
				console.error("Failed to update agent instance:", error)
				throw error
			}
		)
	}

	const handleDeleteInstance = (instanceId: string) => {
		if (!activeSet) {
			return Promise.resolve()
		}
		return onDeleteInstance(activeSet.version.id, instanceId).catch(
			(error) => {
				console.error("Failed to delete agent instance:", error)
				throw error
			}
		)
	}

	const handleUploadInstances = (instances: AgentInstance[]) => {
		if (!activeSet) {
			return Promise.resolve()
		}
		return onUploadInstances(activeSet.version.id, instances).catch(
			(error) => {
				console.error("Failed to upload agent instances:", error)
				throw error
			}
		)
	}

	return (
		<div className="h-full flex flex-col px-3 sm:px-6 pt-4 pb-6 space-y-6">
			{/* Header - 移除重复标题，父组件已包含 */}

			{highlightMessage && (
				<div className="rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-primary">
					最近更新：{highlightMessage}
				</div>
			)}

			{!hasItems && isLoading ? (
				renderLoadingSkeleton()
			) : hasItems && activeSetId ? (
				<div className="space-y-4">
					{(() => {
						const set = sets.find((s) => s.version.id === activeSetId)
						if (!set) return null

						return (
							<div>
								<div className="flex flex-col md:flex-row md:items-center gap-4 mb-6 pt-2">
									<Label htmlFor="logic-module-selector" className="text-sm font-medium whitespace-nowrap">当前智能体组:</Label>
									<Select
										value={activeSetId ?? undefined}
										onValueChange={(value) => {
											setActiveSetId(value)
											onSelectedSetChange?.(value)
										}}
									>
										<SelectTrigger className="w-full md:w-[300px]">
											<SelectValue placeholder="选择一个 Agent 集合..." />
										</SelectTrigger>
										<SelectContent>
											{sets.map((set) => (
												<SelectItem key={set.version.id} value={set.version.id}>
													{set.version.name}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
									<p className="text-sm text-muted-foreground flex-1">
										{set.version.description || "暂无描述"}
									</p>
								</div>
								{set.types.length > 0 ? (
									<div className="@container">
										<ChromaGrid
											items={set.types.map((type) => {
												const relatedAgents =
													set.agents.filter(
														(agent) => agent.type === type.id
													) ?? []
												return {
													title: type.name,
													subtitle:
														type.persona ||
														(type.archetype === "llm"
															? "LLM 智能体类型"
															: "规则智能体类型"),
													handle: <span className="text-sm font-medium" style={{ fontFamily: '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Source Han Sans SC", "Noto Sans CJK SC", "WenQuanYi Micro Hei", sans-serif' }}>共 {relatedAgents.length} 个智能体</span>,
													onClick: () =>
														setActiveSelection({
															setId: set.version.id,
															typeId: type.id,
														}),
												}
											})}
										/>
									</div>
								) : (
									<div className="rounded-lg border border-dashed border-muted-foreground/50 p-6 text-center text-sm text-muted-foreground">
										该 Agent 集合尚未配置智能体类型。
									</div>
								)}
							</div>
						)
					})()}
				</div>
			) : (
				<EmptyAgentSets onCreate={onCreateSet} />
			)}

			{canLoadMore && onLoadMore && (
				<div className="flex justify-center pt-2">
					<Button variant="outline" onClick={onLoadMore}>加载更多集合</Button>
				</div>
			)}

			{/* 为移动端底部添加额外空白 */}
			<div className="h-16 md:hidden"></div>

			<Dialog
				open={Boolean(activeSelection)}
				onOpenChange={(open) => {
					if (!open) {
						handleDialogClose()
					}
				}}
			>
				{editingType && (
					<DialogContent className="w-[85vw] max-w-[85vw] sm:max-w-3xl h-[80vh] max-h-[85vh] flex flex-col gap-3 sm:gap-6 bg-background px-2 sm:px-4 py-3 overflow-x-auto">
						<DialogHeader className="gap-4 pb-0">
							<div className="space-y-1">
								<DialogTitle>{editingType.name}</DialogTitle>
								{activeType && (
									<p className="text-sm text-muted-foreground">
										{editingType.archetype === "llm"
											? "LLM 智能体类型"
											: "规则智能体类型"}{" "}
										· 实例 {selectedAgents.length} 个
									</p>
								)}
							</div>
						</DialogHeader>

						<div className="flex-1 min-h-0 rounded-lg border bg-card overflow-y-auto px-1 sm:px-2">
							{activeSet && editingType ? (
								<ArchetypeDetail
									type={editingType}
									instances={activeSet.agents}
									onUpdateType={handleLocalTypeUpdate}
									onAddInstance={handleAddInstance}
									onUpdateInstance={handleUpdateInstance}
									onDeleteInstance={handleDeleteInstance}
									onUploadInstances={handleUploadInstances}
									availableModels={availableModels}
								/>
							) : (
								<div className="h-full flex items-center justify-center text-sm text-muted-foreground">
									未找到对应的类型信息
								</div>
							)}
						</div>
						<DialogFooter>
							<Button variant="outline" onClick={handleDialogClose} disabled={isSaving}>
								取消
							</Button>
							<Button onClick={handleSaveChanges} disabled={isSaving}>
								{isSaving ? "保存中..." : "保存"}
							</Button>
						</DialogFooter>
					</DialogContent>
				)}
			</Dialog>
		</div>
	)
}
