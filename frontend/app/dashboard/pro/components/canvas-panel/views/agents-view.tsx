/** @format */

"use client"

import { useEffect, useState } from "react"
import { useAgentsState } from "@/hooks/use-agents-state"
import { AgentSetsList } from "@/app/dashboard/pro/components/agents/agent-sets-list"
import { AgentsProcessingOverlay } from "@/app/dashboard/pro/components/agents/processing-overlay"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useEventBus } from "@/app/dashboard/pro/components/core/event-bus"

interface HighlightInfo {
	resourceId: string | null
	paths: string[]
	message: string
}

const HIGHLIGHT_CLEAR_DELAY = 4000

function formatHighlightMessage(paths: string[]): string {
	if (paths.length === 0) {
		return ""
	}
	const readable = paths.map((path) => {
		if (!path.startsWith("/")) {
			return path
		}
		const parts = path
			.split("/")
			.filter(Boolean)
		if (parts.length === 0) {
			return path
		}
		const [root, indexRaw, ...rest] = parts
		const index = Number(indexRaw)
		if (root === "types") {
			const label = Number.isFinite(index) ? `类型 #${index + 1}` : "类型"
			return rest.length > 0 ? `${label} → ${rest.join(".")}` : label
		}
		if (root === "agents") {
			const label = Number.isFinite(index) ? `实例 #${index + 1}` : "实例"
			return rest.length > 0 ? `${label} → ${rest.join(".")}` : label
		}
		return parts.join(" → ")
	})
	return readable.join("、")
}

export function AgentsView() {
	const {
		sets,
		isLoading,
		hasMoreSets,
		loadMoreSets,
		createSet,
		deleteSet,
		updateSetDetails,
		duplicateSet,
		updateType,
		addInstance,
		updateInstance,
		deleteInstance,
		uploadInstances,
	} = useAgentsState()
	const eventBus = useEventBus()
	const safeSets = Array.isArray(sets) ? sets : []

	const [selectedSetId, setSelectedSetId] = useState<string | null>(null)
	const [showCreateDialog, setShowCreateDialog] = useState(false)
	const [showEditDetailsDialog, setShowEditDetailsDialog] = useState(false)
	const [editingSetId, setEditingSetId] = useState<string | null>(null)
	const [newSetName, setNewSetName] = useState("")
	const [newSetDescription, setNewSetDescription] = useState("")
	const [highlightInfo, setHighlightInfo] = useState<HighlightInfo | null>(null)

	useEffect(() => {
		const unsubscribe = eventBus.on(
			"agents:focus",
			(data: { resourceId?: string; groupId?: string } | undefined) => {
			const targetId = data?.resourceId || data?.groupId
			if (!targetId) {
				return
			}
			setSelectedSetId(targetId)
		}
		)
		return unsubscribe
	}, [eventBus])

	useEffect(() => {
		const unsubscribe = eventBus.on(
			"agents:highlight",
			(
				data:
					| {
						resourceId?: string
						changedPaths?: string[]
					}
					| undefined
			) => {
				const targetId = data?.resourceId
				if (targetId) {
					setSelectedSetId(targetId)
				}
				if (Array.isArray(data?.changedPaths) && data.changedPaths.length > 0) {
					setHighlightInfo({
						resourceId: targetId ?? null,
						paths: data.changedPaths,
						message: formatHighlightMessage(data.changedPaths),
					})
				}
			}
		)
		return unsubscribe
	}, [eventBus])

	useEffect(() => {
		if (!highlightInfo) {
			return
		}
		const timer = window.setTimeout(() => {
			setHighlightInfo(null)
		}, HIGHLIGHT_CLEAR_DELAY)
		return () => window.clearTimeout(timer)
	}, [highlightInfo])

	const handleCreateSet = async () => {
		if (!newSetName.trim()) return

		try {
			const setId = await createSet(newSetName, newSetDescription)
			setNewSetName("")
			setNewSetDescription("")
			setShowCreateDialog(false)

			setSelectedSetId(setId)
		} catch (error) {
			console.error("Failed to create agent set:", error)
		}
	}

	const handleDeleteSet = (setId: string) => {
		if (confirm("确定要删除这个 Agent Set 吗？")) {
			void deleteSet(setId).catch((error) => {
				console.error("Failed to delete agent set:", error)
			})
		}
	}

	const handleDuplicateSet = (setId: string) => {
		void duplicateSet(setId).catch((error) => {
			console.error("Failed to duplicate agent set:", error)
		})
	}

	const handleEditSetDetails = (setId: string) => {
		const set = safeSets.find((item) => item.version.id === setId)
		if (set) {
			setEditingSetId(setId)
			setNewSetName(set.version.name)
			setNewSetDescription(set.version.description || "")
			setShowEditDetailsDialog(true)
		}
	}

	const handleSaveSetDetails = () => {
		if (!editingSetId || !newSetName.trim()) return

		void updateSetDetails(editingSetId, {
			name: newSetName,
			description: newSetDescription,
		})
			.then(() => {
				setNewSetName("")
				setNewSetDescription("")
				setEditingSetId(null)
				setShowEditDetailsDialog(false)
			})
			.catch((error) => {
				console.error("Failed to update agent set details:", error)
			})
	}

    const renderListView = () => (
      <>
        <AgentSetsList
          sets={safeSets}
          isLoading={isLoading}
          onCreateSet={() => setShowCreateDialog(true)}
		  onRequestEditDetails={handleEditSetDetails}
          onDeleteSet={handleDeleteSet}
          onDuplicateSet={handleDuplicateSet}
          onUpdateType={(setId, typeId, updates) =>
            updateType(setId, typeId, updates)
          }
          onAddInstance={(setId, instance) =>
            addInstance(setId, instance)
          }
          onUpdateInstance={(setId, instanceId, updates) =>
            updateInstance(setId, instanceId, updates)
          }
          onDeleteInstance={(setId, instanceId) =>
            deleteInstance(setId, instanceId)
          }
          onUploadInstances={(setId, instances) =>
            uploadInstances(setId, instances)
          }
          onLoadMore={loadMoreSets}
          canLoadMore={hasMoreSets}
		  selectedSetId={selectedSetId}
		  onSelectedSetChange={setSelectedSetId}
		  highlightMessage={
				highlightInfo &&
				(!highlightInfo.resourceId ||
					highlightInfo.resourceId === selectedSetId)
					? highlightInfo.message
					: undefined
		  }
        />

				<Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
					<DialogContent>
						<DialogHeader>
							<DialogTitle>新建 Agent Set</DialogTitle>
							<DialogDescription>
								创建一个新的智能体配置组，可以包含多个类型和实例
							</DialogDescription>
						</DialogHeader>
						<div className="space-y-4 py-4">
							<div className="space-y-2">
								<Label htmlFor="name">名称</Label>
								<Input
									id="name"
									placeholder="例如：普通参与者配置 v1"
									value={newSetName}
									onChange={(e) => setNewSetName(e.target.value)}
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="description">描述（可选）</Label>
								<Textarea
									id="description"
									placeholder="描述这个 Agent Set 的用途..."
									value={newSetDescription}
									onChange={(e) =>
										setNewSetDescription(e.target.value)
									}
									rows={3}
								/>
							</div>
						</div>
						<DialogFooter>
							<Button
								variant="outline"
								onClick={() => setShowCreateDialog(false)}
							>
								取消
							</Button>
							<Button onClick={handleCreateSet} disabled={isLoading}>
								创建
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>

				<Dialog
					open={showEditDetailsDialog}
					onOpenChange={setShowEditDetailsDialog}
				>
					<DialogContent>
						<DialogHeader>
							<DialogTitle>编辑 Agent Set 信息</DialogTitle>
							<DialogDescription>
								修改Agent Set的名称和描述
							</DialogDescription>
						</DialogHeader>
						<div className="space-y-4 py-4">
							<div className="space-y-2">
								<Label htmlFor="edit-name">名称</Label>
								<Input
									id="edit-name"
									placeholder="例如：普通参与者配置 v1"
									value={newSetName}
									onChange={(e) => setNewSetName(e.target.value)}
								/>
							</div>
							<div className="space-y-2">
								<Label htmlFor="edit-description">描述（可选）</Label>
								<Textarea
									id="edit-description"
									placeholder="描述这个 Agent Set 的用途..."
									value={newSetDescription}
									onChange={(e) =>
										setNewSetDescription(e.target.value)
									}
									rows={3}
								/>
							</div>
						</div>
						<DialogFooter>
							<Button
								variant="outline"
								onClick={() => setShowEditDetailsDialog(false)}
							>
								取消
							</Button>
							<Button onClick={handleSaveSetDetails} disabled={isLoading}>
								保存
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
		</>
	)

	return (
		<div className="h-full flex flex-col bg-background">
			<div className="px-3 sm:px-6 pt-6 pb-2 flex-shrink-0">
				<div>
					<h2 className="text-2xl font-bold">智能体(Agent set)</h2>
					<p className="text-muted-foreground text-sm">模拟实验中所需的智能体集合</p>
				</div>
			</div>

			<div className="flex-1 min-h-0 overflow-auto">
				{renderListView()}
			</div>

			{/* 为移动端底部添加额外空白 */}
			<div className="h-20 md:hidden flex-shrink-0"></div>

			<AgentsProcessingOverlay />
		</div>
	)
}
