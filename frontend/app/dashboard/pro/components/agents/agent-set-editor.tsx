"use client"

import { useState, useEffect } from "react"
import {
	ResizableHandle,
	ResizablePanel,
	ResizablePanelGroup,
} from "@/components/ui/resizable"
import { BreadcrumbNav } from "./breadcrumb-nav"
import { ArchetypeSidebar } from "./archetype-sidebar"
import { ArchetypeDetail } from "./archetype-detail"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select"
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip"
import { Undo2, Redo2 } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import type { AgentSet, AgentType, AgentInstance } from "@/app/dashboard/pro/types/agents"
import type { ModelSummary } from "@/app/dashboard/pro/lib/api/models"
import { listModels } from "@/app/dashboard/pro/lib/api/models"
import { ScrollArea } from "@/app/dashboard/pro/components/ui/scroll-area"

type AgentSetEditorEditableProps = {
	set: AgentSet
	onBack: () => void
	onAddType: (type: AgentType) => Promise<void>
	onUpdateType: (
		typeId: string,
		updates: Partial<AgentType>
	) => Promise<AgentType | null>
	onDeleteType: (typeId: string) => Promise<void>
	onAddInstance: (instance: AgentInstance) => Promise<void>
	onUpdateInstance: (
		instanceId: string,
		updates: Partial<AgentInstance>
	) => Promise<void>
	onDeleteInstance: (instanceId: string) => Promise<void>
	onUploadInstances: (instances: AgentInstance[]) => Promise<void>
	onUndo: () => void
	onRedo: () => void
	canUndo: boolean
	canRedo: boolean
	onLoadMoreTypes?: () => void
	onLoadMoreAgents?: () => void
	canLoadMoreTypes?: boolean
	canLoadMoreAgents?: boolean
	isReadOnly?: false
}

type AgentSetEditorReadonlyProps = {
	set: AgentSet
	isReadOnly: true
}

type AgentSetEditorProps = AgentSetEditorEditableProps | AgentSetEditorReadonlyProps

export function AgentSetEditor(props: AgentSetEditorProps) {
	if (props.isReadOnly) {
		return <AgentSetReadOnlyView set={props.set} />
	}

	const {
		set,
		onBack,
		onAddType,
		onUpdateType: handleTypeUpdate,
		onDeleteType,
		onAddInstance: handleAddInstanceRequest,
		onUpdateInstance: handleUpdateInstanceRequest,
		onDeleteInstance: handleDeleteInstanceRequest,
		onUploadInstances: handleUploadInstancesRequest,
		onUndo,
		onRedo,
		canUndo,
		canRedo,
		onLoadMoreTypes,
		onLoadMoreAgents,
		canLoadMoreTypes,
		canLoadMoreAgents,
	} = props
	const { toast } = useToast()
	const [selectedTypeId, setSelectedTypeId] = useState<string | null>(
		set.types[0]?.id || null
	)
	const [showAddTypeDialog, setShowAddTypeDialog] = useState(false)
	const [newTypeName, setNewTypeName] = useState("")
	const [newTypeArchetype, setNewTypeArchetype] = useState<"llm" | "rule">(
		"llm"
	)
	const [availableModels, setAvailableModels] = useState<ModelSummary[]>([])

	useEffect(() => {
		let active = true
		listModels()
			.then((models) => {
				if (!active) {
					return
				}
				setAvailableModels(models)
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

	const selectedType = set.types.find((t) => t.id === selectedTypeId)

	useEffect(() => {
		const handleKeyDown = (e: KeyboardEvent) => {
			const target = e.target as HTMLElement
			if (
				target.tagName === "INPUT" ||
				target.tagName === "TEXTAREA" ||
				target.isContentEditable
			) {
				return
			}

			const isMac = navigator.platform.toUpperCase().includes("MAC")
			const modKey = isMac ? e.metaKey : e.ctrlKey

			if (modKey && e.key === "z" && !e.shiftKey) {
				e.preventDefault()
				if (canUndo) {
					onUndo()
					toast({ description: "已撤销操作", duration: 2000 })
				}
			}

			if ((modKey && e.key === "z" && e.shiftKey) || (modKey && e.key === "y")) {
				e.preventDefault()
				if (canRedo) {
					onRedo()
					toast({ description: "已重做操作", duration: 2000 })
				}
			}
		}

		window.addEventListener("keydown", handleKeyDown)
		return () => window.removeEventListener("keydown", handleKeyDown)
	}, [canUndo, canRedo, onUndo, onRedo, toast])

	const handleTypePersonaUpdate = (updates: Partial<AgentType>) => {
		if (!selectedType) {
			return
		}

		void handleTypeUpdate(selectedType.id, updates)
			.then((updated) => {
				if (updated && updated.id !== selectedTypeId) {
					setSelectedTypeId(updated.id)
				}
			})
			.catch((error) => {
				console.error("Failed to update type:", error)
				toast({
					variant: "destructive",
					description: "更新类型失败，请稍后重试。",
				})
			})
	}

	const handleAddInstance = async (instance: AgentInstance) => {
		try {
			await handleAddInstanceRequest(instance)
		} catch (error) {
			console.error("Failed to add instance:", error)
			toast({
				variant: "destructive",
				description: "添加实例失败，请稍后重试。",
			})
			throw error
		}
	}

	const handleUpdateInstance = async (
		instanceId: string,
		updates: Partial<AgentInstance>
) => {
		try {
			await handleUpdateInstanceRequest(instanceId, updates)
		} catch (error) {
			console.error("Failed to update instance:", error)
			toast({
				variant: "destructive",
				description: "更新实例失败，请稍后重试。",
			})
			throw error
		}
	}

	const handleDeleteInstance = async (instanceId: string) => {
		try {
			await handleDeleteInstanceRequest(instanceId)
		} catch (error) {
			console.error("Failed to delete instance:", error)
			toast({
				variant: "destructive",
				description: "删除实例失败，请稍后重试。",
			})
			throw error
		}
	}

	const handleUploadInstances = async (instances: AgentInstance[]) => {
		try {
			await handleUploadInstancesRequest(instances)
		} catch (error) {
			console.error("Failed to upload instances:", error)
			toast({
				variant: "destructive",
				description: "批量上传失败，请稍后重试。",
			})
			throw error
		}
	}

	const handleAddType = () => {
		if (!newTypeName.trim()) return

		const newType: AgentType = {
			id: `type_${Date.now()}`,
			name: newTypeName,
			archetype: newTypeArchetype,
			persona: "",
			model: undefined,
			state_schema: {
				type: "object",
				properties: {},
				required: [],
			},
        }

			void onAddType(newType)
				.then(() => {
					setSelectedTypeId(newType.id)
				setNewTypeName("")
				setShowAddTypeDialog(false)
			})
			.catch((error) => {
				console.error("Failed to add type:", error)
				toast({
					variant: "destructive",
					description: "添加类型失败，请稍后重试。",
				})
			})
    }

    // 顶部“加载更多”入口 + 统计
    const MoreControls = () => {
        const loadedTypes = set.types?.length ?? 0
        const totalTypes = set.counts?.types ?? loadedTypes
        const loadedAgents = set.agents?.length ?? 0
        const totalAgents = set.counts?.agents ?? loadedAgents
        return (
            <div className="flex flex-wrap gap-3 items-center py-2 text-sm">
                <div className="text-muted-foreground">
                    类型 已加载 {loadedTypes}/{totalTypes}
                </div>
                <div className="text-muted-foreground">
                    实例 已加载 {loadedAgents}/{totalAgents}
                </div>
                <div className="flex gap-2 ml-auto">
                    {canLoadMoreTypes && (
                        <Button variant="outline" size="sm" onClick={onLoadMoreTypes}>加载更多类型</Button>
                    )}
                    {canLoadMoreAgents && (
                        <Button variant="outline" size="sm" onClick={onLoadMoreAgents}>加载更多实例</Button>
                    )}
                </div>
            </div>
        )
    }

	const handleDeleteType = (typeId: string) => {
		if (!confirm("确定要删除这个类型吗？相关的实例也会被删除。")) {
			return
		}

		void onDeleteType(typeId)
			.then(() => {
				if (selectedTypeId === typeId) {
					setSelectedTypeId(set.types[0]?.id || null)
				}
			})
			.catch((error) => {
				console.error("Failed to delete type:", error)
				toast({
					variant: "destructive",
					description: "删除类型失败，请稍后重试。",
				})
			})
	}

	return (
		<div className="h-full flex flex-col">
			<div className="border-b px-6 py-4 flex items-center justify-between">
				<BreadcrumbNav
					groupName="Agents"
					versionName={set.version.name}
					typeName={selectedType?.name}
					onNavigateToGroups={onBack}
					onNavigateToVersion={() => setSelectedTypeId(null)}
				/>

				<div className="flex items-center gap-1">
					<TooltipProvider>
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									variant="ghost"
									size="sm"
									onClick={() => {
										onUndo()
										toast({ description: "已撤销操作", duration: 2000 })
									}}
									disabled={!canUndo}
									className="h-8 w-8 p-0"
								>
									<Undo2 className="h-4 w-4" />
								</Button>
							</TooltipTrigger>
							<TooltipContent>
								<p>撤销 (⌘Z)</p>
							</TooltipContent>
						</Tooltip>
					</TooltipProvider>

					<TooltipProvider>
						<Tooltip>
							<TooltipTrigger asChild>
								<Button
									variant="ghost"
									size="sm"
									onClick={() => {
										onRedo()
										toast({ description: "已重做操作", duration: 2000 })
									}}
									disabled={!canRedo}
									className="h-8 w-8 p-0"
								>
									<Redo2 className="h-4 w-4" />
								</Button>
							</TooltipTrigger>
							<TooltipContent>
								<p>重做 (⌘⇧Z)</p>
							</TooltipContent>
						</Tooltip>
					</TooltipProvider>
				</div>
		</div>

			{/* 顶部增量加载控制 */}
			<div className="px-6">
				<MoreControls />
			</div>

			<div className="flex-1 overflow-hidden overflow-x-auto">
				{set.types.length === 0 ? (
					<div className="h-full flex items-center justify-center">
						<div className="text-center space-y-4">
							<p className="text-muted-foreground">还没有智能体类型</p>
							<Button onClick={() => setShowAddTypeDialog(true)}>
								添加第一个类型
							</Button>
						</div>
					</div>
				) : (
					<ResizablePanelGroup direction="horizontal">
						<ResizablePanel defaultSize={25} minSize={15} maxSize={35}>
							<ArchetypeSidebar
								types={set.types}
								instances={set.agents}
								selectedTypeId={selectedTypeId}
								onSelectType={setSelectedTypeId}
								onAddType={() => setShowAddTypeDialog(true)}
								onDeleteType={handleDeleteType}
							/>
						</ResizablePanel>

						<ResizableHandle withHandle />

						<ResizablePanel defaultSize={75}>
							{selectedType ? (
				<ArchetypeDetail
					type={selectedType}
					instances={set.agents}
					onUpdateType={handleTypePersonaUpdate}
					onAddInstance={handleAddInstance}
					onUpdateInstance={handleUpdateInstance}
					onDeleteInstance={handleDeleteInstance}
					onUploadInstances={handleUploadInstances}
					availableModels={availableModels}
				/>
							) : (
								<div className="h-full flex items-center justify-center text-muted-foreground">
									请选择一个类型
								</div>
							)}
						</ResizablePanel>
					</ResizablePanelGroup>
				)}
			</div>

			<Dialog open={showAddTypeDialog} onOpenChange={setShowAddTypeDialog}>
				<DialogContent className="max-w-md w-[85vw] max-w-[85vw] max-h-[75vh] flex flex-col">
					<DialogHeader>
						<DialogTitle>添加智能体类型</DialogTitle>
						<DialogDescription>
							创建一个新的智能体类型，可以定义公共的状态和画像
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-4 py-4 flex-1 overflow-y-auto min-h-0">
						<div className="space-y-2">
							<Label htmlFor="type-name">类型名称</Label>
							<Input
								id="type-name"
								placeholder="例如：普通用户"
								value={newTypeName}
								onChange={(e) => setNewTypeName(e.target.value)}
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="archetype">Archetype</Label>
							<Select
								value={newTypeArchetype}
								onValueChange={(v) =>
									setNewTypeArchetype(v as "llm" | "rule")
								}
							>
								<SelectTrigger id="archetype">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="llm">LLM</SelectItem>
									<SelectItem value="rule">Rule</SelectItem>
								</SelectContent>
							</Select>
						</div>
					</div>
					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => setShowAddTypeDialog(false)}
						>
							取消
						</Button>
						<Button onClick={handleAddType}>创建</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	)
}

function AgentSetReadOnlyView({ set }: { set: AgentSet }) {
	const version = set.version ?? { id: "", name: "", description: "" }
	const types = Array.isArray(set.types) ? set.types : []
	const agents = Array.isArray(set.agents) ? set.agents : []

	return (
		<div className='space-y-6 p-4'>
			<div className='space-y-2'>
				<div className='inline-block rounded-md bg-muted/50 px-3 py-1.5'>
					<p className='text-xs uppercase text-muted-foreground tracking-wide font-medium'>基础信息</p>
				</div>
				<div className='rounded-md border bg-card px-3 py-2 text-sm'>
					<p className='font-medium'>{version.name || "未命名 Agent Set"}</p>
					<p className='text-xs text-muted-foreground mt-1'>ID：{version.id || "-"}</p>
					{version.description && (
						<p className='text-xs text-muted-foreground mt-2 leading-relaxed'>
							{version.description}
						</p>
					)}
				</div>
			</div>

			<div className='space-y-2'>
				<div className='inline-block rounded-md bg-muted/50 px-3 py-1.5'>
					<p className='text-xs uppercase text-muted-foreground tracking-wide font-medium'>类型 ({types.length})</p>
				</div>
				<ScrollArea className='max-h-48 rounded-md border bg-card'>
					<div className='divide-y divide-border'>
						{types.length === 0 ? (
							<p className='p-4 text-sm text-muted-foreground'>暂无类型定义。</p>
						) : (
							types.map((type) => (
								<div key={`type-${type.id}`} className='space-y-1 p-3 text-sm'>
									<p className='font-medium'>{type.name || type.id}</p>
									<p className='text-xs text-muted-foreground'>ID：{type.id}</p>
									<p className='text-xs text-muted-foreground'>Archetype：{type.archetype}</p>
							{type.persona && (
								<p className='text-xs text-muted-foreground'>Persona：{type.persona}</p>
							)}
							{type.model && (
								<p className='text-xs text-muted-foreground'>Model：{type.model}</p>
							)}
						</div>
					))
				)}
			</div>
		</ScrollArea>
			</div>

			<div className='space-y-2'>
				<div className='inline-block rounded-md bg-muted/50 px-3 py-1.5'>
					<p className='text-xs uppercase text-muted-foreground tracking-wide font-medium'>智能体 ({agents.length})</p>
				</div>
				<ScrollArea className='max-h-48 rounded-md border bg-card'>
					<div className='divide-y divide-border'>
						{agents.length === 0 ? (
							<p className='p-4 text-sm text-muted-foreground'>暂无具体智能体。</p>
						) : (
							agents.map((agent) => (
								<div key={`agent-${agent.id}`} className='space-y-1 p-3 text-sm'>
									<p className='font-medium'>{agent.id}</p>
									<p className='text-xs text-muted-foreground'>类型：{agent.type}</p>
									{agent.persona && (
										<p className='text-xs text-muted-foreground'>Persona：{agent.persona}</p>
									)}
									{agent.model && (
										<p className='text-xs text-muted-foreground'>Model：{agent.model}</p>
									)}
								</div>
							))
						)}
					</div>
				</ScrollArea>
			</div>
		</div>
	)
}
