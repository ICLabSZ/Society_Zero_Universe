/** @format */

"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog"
import { Plus } from "lucide-react"
import type { JSONSchemaProperty } from "@/app/dashboard/pro/types/agents"
import { createEmptySchema, TYPE_LABELS } from "@/app/dashboard/pro/lib/schema-utils"
import { moveArrayItem } from "@/app/dashboard/pro/lib/object-path-utils"

interface ObjectPropertiesEditorProps {
	schema: JSONSchemaProperty
	path: (string | number)[]
	level: number
	onUpdate: (path: (string | number)[], newSchema: JSONSchemaProperty) => void
	onDelete: (path: (string | number)[]) => void
}

/**
 * 对象属性编辑器
 * 递归渲染对象的所有子属性
 */
export function ObjectPropertiesEditor({
	schema,
	path,
	level,
	onUpdate,
	onDelete,
}: ObjectPropertiesEditorProps) {
	const [showAddDialog, setShowAddDialog] = useState(false)
	const [newPropertyName, setNewPropertyName] = useState("")
	const [newPropertyType, setNewPropertyType] = useState<JSONSchemaProperty["type"]>("string")

	const properties = schema.properties || {}
	const required = schema.required || []
	const propertyKeys = Object.keys(properties)

	// 添加新属性
	const handleAddProperty = () => {
		const trimmed = newPropertyName.trim()
		if (!trimmed) return

		if (properties[trimmed]) {
			alert("该属性已存在")
			return
		}

		const newProperties = {
			...properties,
			[trimmed]: createEmptySchema(newPropertyType),
		}

		onUpdate(path, {
			...schema,
			properties: newProperties,
		})

		setNewPropertyName("")
		setNewPropertyType("string")
		setShowAddDialog(false)
	}

	// 删除属性
	const handleDeleteProperty = (propKey: string) => {
		const newProperties = { ...properties }
		delete newProperties[propKey]

		// 同时从 required 中移除
		const newRequired = required.filter((r) => r !== propKey)

		onUpdate(path, {
			...schema,
			properties: newProperties,
			required: newRequired.length > 0 ? newRequired : undefined,
		})
	}

	// 更新子属性的 Schema
	const handleSubPropertyUpdate = (
		propKey: string,
		newSubSchema: JSONSchemaProperty
	) => {
		const newProperties = {
			...properties,
			[propKey]: newSubSchema,
		}

		onUpdate(path, {
			...schema,
			properties: newProperties,
		})
	}

	// 切换必填状态
	const handleToggleRequired = (propKey: string, isRequired: boolean) => {
		let newRequired = [...required]

		if (isRequired) {
			if (!newRequired.includes(propKey)) {
				newRequired.push(propKey)
			}
		} else {
			newRequired = newRequired.filter((r) => r !== propKey)
		}

		onUpdate(path, {
			...schema,
			required: newRequired.length > 0 ? newRequired : undefined,
		})
	}

	// 置顶属性
	const handleMoveUp = (propKey: string) => {
		const index = propertyKeys.indexOf(propKey)
		if (index <= 0) return

		const newKeys = moveArrayItem(propertyKeys, index, 0)
		const newProperties: Record<string, JSONSchemaProperty> = {}
		newKeys.forEach((key) => {
			newProperties[key] = properties[key]
		})

		onUpdate(path, {
			...schema,
			properties: newProperties,
		})
	}

	return (
		<div className="space-y-2 min-w-0 max-w-full">
			<div className="flex items-center justify-between flex-wrap gap-2">
				<Label className="text-sm font-medium whitespace-nowrap">对象属性</Label>
				<Button
					type="button"
					size="sm"
					variant="outline"
					onClick={() => setShowAddDialog(true)}
					className="whitespace-nowrap"
				>
					<Plus className="h-4 w-4 mr-2" />
					添加属性
				</Button>
			</div>

			{propertyKeys.length === 0 ? (
				<p className="text-sm text-muted-foreground text-center py-8 border-2 border-dashed rounded-lg">
					该对象还没有属性，点击"添加属性"开始定义
				</p>
			) : (
				<div className="space-y-2 pl-0.5 sm:pl-2 min-w-0 max-w-full overflow-x-auto pb-2">
					<div className="min-w-[320px] max-w-full space-y-2">
						{propertyKeys.map((propKey, index) => {
							// 动态导入 SchemaField 以避免循环依赖
							// 我们需要在这里延迟导入
							const SchemaField =
								require("./schema-field").SchemaField

							return (
								<div key={propKey} className="min-w-0 max-w-full">
									<SchemaField
										path={[...path, "properties", propKey]}
										fieldKey={propKey}
										schema={properties[propKey]}
										parentRequired={required}
										canDelete={true}
										canMoveUp={index > 0}
										level={level + 1}
										onUpdate={(
											subPath: (string | number)[],
											newSchema: JSONSchemaProperty
										) => {
											// 只更新这个子属性
											handleSubPropertyUpdate(propKey, newSchema)
										}}
										onDelete={() => handleDeleteProperty(propKey)}
										onToggleRequired={handleToggleRequired}
										onMoveUp={() => handleMoveUp(propKey)}
									/>
								</div>
							)
						})}
					</div>
				</div>
			)}

			{/* 添加属性对话框 */}
			<Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
				<DialogContent className="max-w-[95vw] sm:max-w-lg max-h-[90vh] overflow-y-auto">
					<DialogHeader>
						<DialogTitle>添加对象属性</DialogTitle>
						<DialogDescription>
							定义新属性的名称和类型
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-4 py-4">
						<div className="space-y-2">
							<Label htmlFor="property-name">属性名</Label>
							<Input
								id="property-name"
								placeholder="例如：age, address, email"
								value={newPropertyName}
								onChange={(e) => setNewPropertyName(e.target.value)}
								onKeyDown={(e) => {
									if (e.key === "Enter") {
										e.preventDefault()
										handleAddProperty()
									}
								}}
								className="w-full min-w-0"
							/>
						</div>
						<div className="space-y-2">
							<Label htmlFor="property-type">类型</Label>
							<Select
								value={newPropertyType}
								onValueChange={(v) =>
									setNewPropertyType(v as JSONSchemaProperty["type"])
								}
							>
								<SelectTrigger id="property-type" className="w-full min-w-0">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{Object.entries(TYPE_LABELS).map(([type, label]) => (
										<SelectItem key={type} value={type}>
											{label.zh}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>
					</div>
					<DialogFooter>
						<Button
							variant="outline"
							onClick={() => setShowAddDialog(false)}
						>
							取消
						</Button>
						<Button onClick={handleAddProperty}>添加</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	)
}
