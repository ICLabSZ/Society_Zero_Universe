/** @format */

"use client"

import { useState } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { TypeConfigEditor } from "./type-config-editor"
import { InstanceTable } from "./instance-table"
import { InstanceEditor } from "./instance-editor"
import { InstanceUploadDialog } from "./instance-upload-dialog"
import type { AgentType, AgentInstance } from "@/app/dashboard/pro/types/agents"
import type { ModelSummary } from "@/app/dashboard/pro/lib/api/models"

interface ArchetypeDetailProps {
	type: AgentType
	instances: AgentInstance[]
	onUpdateType: (updates: Partial<AgentType>) => void
	onAddInstance: (instance: AgentInstance) => Promise<void>
	onUpdateInstance: (
		instanceId: string,
		updates: Partial<AgentInstance>
	) => Promise<void>
	onDeleteInstance: (instanceId: string) => Promise<void>
	onUploadInstances: (instances: AgentInstance[]) => Promise<void>
	availableModels?: ModelSummary[]
}

export function ArchetypeDetail({
	type,
	instances,
	onUpdateType,
	onAddInstance,
	onUpdateInstance,
	onDeleteInstance,
	onUploadInstances,
	availableModels,
}: ArchetypeDetailProps) {
	const instanceCount = instances.filter((i) => i.type === type.id).length
	const modelOptions = Array.isArray(availableModels) ? availableModels : []

	const [showInstanceEditor, setShowInstanceEditor] = useState(false)
	const [showUploadDialog, setShowUploadDialog] = useState(false)
	const [editingInstance, setEditingInstance] = useState<AgentInstance | null>(
		null
	)

	const handleAddInstance = () => {
		setEditingInstance(null)
		setShowInstanceEditor(true)
	}

	const handleEditInstance = (instance: AgentInstance) => {
		setEditingInstance(instance)
		setShowInstanceEditor(true)
	}

	const handleSaveInstance = (instance: AgentInstance) => {
		const action = editingInstance
			? onUpdateInstance(instance.id, instance)
			: onAddInstance(instance)

		void action.catch((error) => {
			console.error("Failed to save instance:", error)
		})
	}

	const handleUploadInstances = (newInstances: AgentInstance[]) => {
		return onUploadInstances(newInstances).catch((error) => {
			console.error("Failed to upload instances:", error)
			throw error
		})
	}

	const handleDownloadTemplate = () => {
		const template = [
			{
				id: "example_1",
				persona: "示例 Persona...",
				model: type.model || "",
				state: Object.keys(type.state_schema.properties).reduce((acc, key) => {
					const schema = type.state_schema.properties[key]
					if (schema.type === "number" || schema.type === "integer") {
						acc[key] = schema.minimum ?? 0
					} else if (schema.type === "boolean") {
						acc[key] = false
					} else if (schema.type === "string") {
						acc[key] = "示例文本"
					} else {
						acc[key] = null
					}
					return acc
				}, {} as Record<string, any>),
			},
		]

		const blob = new Blob([JSON.stringify(template, null, 2)], {
			type: "application/json",
		})
		const url = URL.createObjectURL(blob)
		const a = document.createElement("a")
		a.href = url
		a.download = `${type.id}_template.json`
		a.click()
		URL.revokeObjectURL(url)
	}

	return (
		<div className="h-full flex flex-col">
			<Tabs defaultValue="config" className="flex-1 flex flex-col">
				<div className="border-b px-2 sm:px-6 py-2 flex items-center overflow-x-auto">
					<TabsList className="inline-flex">
						<TabsTrigger value="config" className="text-sm px-3 py-1">类型</TabsTrigger>
						<TabsTrigger value="instances" className="text-sm px-3 py-1">
							列表 ({instanceCount})
						</TabsTrigger>
					</TabsList>
				</div>

		<TabsContent value="config" className="flex-1 overflow-auto px-2 sm:px-6 pt-4 pb-6">
			<div className="min-w-0 max-w-full">
				<TypeConfigEditor
					type={type}
					onUpdate={onUpdateType}
					availableModels={modelOptions}
				/>
			</div>
		</TabsContent>

				<TabsContent value="instances" className="flex-1 px-2 sm:px-6 pt-4 pb-6">
					<InstanceTable
						type={type}
						instances={instances}
						onAddInstance={handleAddInstance}
						onEditInstance={handleEditInstance}
						onDeleteInstance={(instanceId) => {
							void onDeleteInstance(instanceId).catch((error) => {
								console.error("Failed to delete instance:", error)
							})
						}}
						onUpload={() => setShowUploadDialog(true)}
						onDownloadTemplate={handleDownloadTemplate}
						availableModels={modelOptions}
					/>
				</TabsContent>
			</Tabs>

			<InstanceEditor
				open={showInstanceEditor}
				onClose={() => setShowInstanceEditor(false)}
				type={type}
				instance={editingInstance}
				onSave={handleSaveInstance}
				availableModels={modelOptions}
			/>

			<InstanceUploadDialog
				open={showUploadDialog}
				onClose={() => setShowUploadDialog(false)}
				typeId={type.id}
				onUpload={handleUploadInstances}
			/>
		</div>
	)
}
