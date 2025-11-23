/** @format */

"use client"

import { useState, useEffect } from "react"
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
import { PropertyEditor } from "./property-editor"
import type { AgentInstance, AgentType } from "@/app/dashboard/pro/types/agents"
import type { ModelSummary } from "@/app/dashboard/pro/lib/api/models"

interface InstanceEditorProps {
	open: boolean
	onClose: () => void
	type: AgentType
	instance?: AgentInstance | null
	onSave: (instance: AgentInstance) => void
	availableModels?: ModelSummary[]
}

export function InstanceEditor({
	open,
	onClose,
	type,
	instance,
	onSave,
	availableModels,
}: InstanceEditorProps) {
	const [id, setId] = useState("")
	const [persona, setPersona] = useState("")
	const [state, setState] = useState<Record<string, any>>({})
	const [modelId, setModelId] = useState("")

	useEffect(() => {
		if (instance) {
			setId(instance.id)
			setPersona(instance.persona ?? "")
			setState(instance.state ?? {})
			setModelId(instance.model ?? "")
		} else {
			setId(`${type.id}_${Date.now()}`)
			setPersona("")
			setModelId(type.model ?? "")
			const initial: Record<string, any> = {}
			Object.entries(type.state_schema.properties).forEach(([key, schema]) => {
				if (schema.type === "number" || schema.type === "integer") {
					initial[key] = schema.minimum ?? 0
				} else if (schema.type === "boolean") {
					initial[key] = false
				} else if (schema.type === "string") {
					initial[key] = ""
				} else {
					initial[key] = null
				}
			})
			setState(initial)
		}
	}, [instance, type, open])

	const handleSave = () => {
		const trimmedModel = modelId.trim()
		const newInstance: AgentInstance = {
			id,
			type: type.id,
			persona,
			state,
			model: trimmedModel.length > 0 ? trimmedModel : undefined,
		}
		onSave(newInstance)
		onClose()
	}

	const modelDatalistId = `instance-models-${type.id}`
	const modelOptions = Array.isArray(availableModels) ? availableModels : []

	return (
		<Dialog open={open} onOpenChange={onClose}>
			<DialogContent className="max-w-xl w-[85vw] max-w-[85vw] max-h-[75vh] flex flex-col">
				<DialogHeader>
					<DialogTitle>{instance ? "编辑实例" : "添加实例"}</DialogTitle>
					<DialogDescription>
						配置智能体实例的 ID、Persona 和 State
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-6 py-4 overflow-y-auto flex-1 min-h-0">
					<div className="space-y-2">
						<Label htmlFor="instance-id">实例 ID</Label>
						<Input
							id="instance-id"
							value={id}
							onChange={(e) => setId(e.target.value)}
							placeholder="例如：user_1"
						/>
					</div>

					<div className="space-y-2">
						<Label htmlFor={`instance-model-${type.id}`}>
							模型 ID（可选）
						</Label>
						<Input
							id={`instance-model-${type.id}`}
							list={modelDatalistId}
							value={modelId}
							onChange={(event) => setModelId(event.target.value)}
							placeholder="留空将沿用类型或系统默认模型"
						/>
						<datalist id={modelDatalistId}>
							{modelOptions.map((model) => (
								<option key={model.modelId} value={model.modelId}>
									{model.name}
								</option>
							))}
						</datalist>
						<p className="text-xs text-muted-foreground">
							实例指定模型时优先级高于类型设置。
						</p>
					</div>

					<div className="space-y-2">
						<Label htmlFor="instance-persona">
							Persona（可选，留空则使用类型默认值）
						</Label>
						<Textarea
							id="instance-persona"
							value={persona}
							onChange={(e) => setPersona(e.target.value)}
							placeholder={type.persona || "输入该实例的特定 Persona..."}
							rows={4}
						/>
					</div>

					<div className="space-y-4">
						<h4 className="text-sm font-semibold">State</h4>
						{Object.entries(type.state_schema.properties).map(([key, schema]) => (
							<PropertyEditor
								key={key}
								name={key}
								schema={schema}
								value={state[key]}
								onChange={(v) =>
									setState((prev) => ({ ...prev, [key]: v }))
								}
							/>
						))}
						{Object.keys(type.state_schema.properties).length === 0 && (
							<p className="text-sm text-muted-foreground text-center py-4">
								该类型还没有定义 State 字段
							</p>
						)}
					</div>
				</div>

				<DialogFooter>
					<Button variant="outline" onClick={onClose}>
						取消
					</Button>
					<Button onClick={handleSave}>保存</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	)
}
