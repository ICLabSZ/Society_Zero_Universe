/** @format */

"use client"

import { useState } from "react"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@/components/ui/accordion"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select"
import { PropertyEditor } from "./property-editor"
import { SchemaEditor } from "./schema-editor"
import { ReasoningStagesEditor } from "./ReasoningStagesEditor"
import type { AgentType, AgentReasoningStage } from "@/app/dashboard/pro/types/agents"
import type { ModelSummary } from "@/app/dashboard/pro/lib/api/models"

interface TypeConfigEditorProps {
	type: AgentType
	onUpdate: (updates: Partial<AgentType>) => void
	availableModels?: ModelSummary[]
}

export function TypeConfigEditor({ type, onUpdate, availableModels }: TypeConfigEditorProps) {
	// 保留HEAD分支的本地状态管理，提供更好的用户体验
	const [localState, setLocalState] = useState<Record<string, any>>(() => {
		// 从 schema 初始化默认值
		const initial: Record<string, any> = {}
		Object.entries(type.state_schema.properties).forEach(([key, schema]) => {
			if (schema.type === "number" || schema.type === "integer") {
				initial[key] = schema.minimum ?? 0
			} else if (schema.type === "boolean") {
				initial[key] = false
			} else if (schema.type === "string") {
				initial[key] = ""
			}
		})
		return initial
	})

	const handleSchemaChange = (
		properties: Record<string, any>,
		required: string[]
	) => {
		onUpdate({
			state_schema: {
				...type.state_schema,
				properties,
				required,
			},
		})
	}

	// 保留HEAD分支的完整状态管理逻辑
	const handleStateValueChange = (key: string, value: any) => {
		setLocalState((prev) => ({ ...prev, [key]: value }))
		// 同步更新default_state（实际应用中可能需要防抖）
		const newDefaultState: Record<string, any> = { ...(type.default_state || {}), [key]: value }
		onUpdate({ default_state: newDefaultState })
	}

	const handleReasoningStagesChange = (stages: AgentReasoningStage[]) => {
		onUpdate({ reasoning_stages: stages })
	}

	const modelOptions = Array.isArray(availableModels) ? availableModels : []

	return (
		<div className="space-y-6 min-w-0 max-w-full">
			<Accordion type="multiple" defaultValue={["basic"]}>
				<AccordionItem value="basic">
					<AccordionTrigger>基础信息</AccordionTrigger>
					<AccordionContent className="space-y-3 pt-3 px-1">
						<div className="space-y-2">
							<Label htmlFor="type-name">类型名称</Label>
							<Input
								id="type-name"
								value={type.name}
								onChange={(e) => onUpdate({ name: e.target.value })}
								className="w-full min-w-0"
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="archetype">Archetype</Label>
							<Input
								id="archetype"
								value={type.archetype}
								disabled
								className="bg-muted w-full min-w-0"
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor={`type-model-${type.id}`}>
								智能体引擎
							</Label>
							<div className="space-y-2">
								<Select
									value={type.model ?? ""}
									onValueChange={(value) => {
										onUpdate({ model: value.length > 0 ? value : undefined })
									}}
								>
									<SelectTrigger id={`type-model-${type.id}`} className="w-full min-w-0">
										<SelectValue placeholder="请选择模型（留空使用默认）" />
									</SelectTrigger>
									<SelectContent>
										{modelOptions.map((model) => (
											<SelectItem key={model.modelId} value={model.modelId}>
												{model.name}
												{model.metadata?.source === "builtin" && " (系统默认)"}
												{model.metadata?.source === "provided" && " (平台提供)"}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
						</div>
					</AccordionContent>
				</AccordionItem>

				<AccordionItem value="persona">
					<AccordionTrigger>角色画像</AccordionTrigger>
					<AccordionContent className="pt-3 px-1">
						<Textarea
							placeholder="描述这个类型的智能体的角色、性格、行为特征..."
							value={type.persona}
							onChange={(e) => onUpdate({ persona: e.target.value })}
							rows={6}
							className="w-full min-w-0 resize-y"
						/>
						<p className="text-xs text-muted-foreground mt-2">
							这是该类型所有实例的公共画像，可以在具体实例中覆盖
						</p>
					</AccordionContent>
				</AccordionItem>

				<AccordionItem value="schema">
					<AccordionTrigger>字段定义</AccordionTrigger>
					<AccordionContent className="pt-3 px-1">
						<SchemaEditor
							properties={type.state_schema.properties}
							required={type.state_schema.required || []}
							onChange={handleSchemaChange}
						/>
					</AccordionContent>
				</AccordionItem>

				<AccordionItem value="default-state">
					<AccordionTrigger>
						默认 State 值（可选）
					</AccordionTrigger>
					<AccordionContent className="space-y-3 pt-3 px-1">
						{Object.entries(type.state_schema.properties).map(([key, schema]) => (
							<PropertyEditor
								key={key}
								name={key}
								schema={schema}
								value={localState[key]}
								onChange={(v) => handleStateValueChange(key, v)}
							/>
						))}
						{Object.keys(type.state_schema.properties).length === 0 && (
							<p className="text-sm text-muted-foreground text-center py-4">
								请先在"State Schema"中定义字段
							</p>
						)}
					</AccordionContent>
				</AccordionItem>

				<AccordionItem value="reasoning-stages">
					<AccordionTrigger>推理阶段</AccordionTrigger>
					<AccordionContent className="pt-3 px-1">
						<ReasoningStagesEditor
							stages={type.reasoning_stages || []}
							onChange={handleReasoningStagesChange}
						/>
						<p className="text-xs text-muted-foreground mt-4">
							定义该类型 Agent 的默认认知流程。如果不设置，将使用全局默认配置。
						</p>
					</AccordionContent>
				</AccordionItem>
			</Accordion>
		</div>
	)
}
