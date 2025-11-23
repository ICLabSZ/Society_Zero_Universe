/** @format */

"use client"

import { Label } from "@/components/ui/label"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select"
import type { JSONSchemaProperty } from "@/app/dashboard/pro/types/agents"
import { TYPE_LABELS, createEmptySchema } from "@/app/dashboard/pro/lib/schema-utils"

interface ArrayItemsEditorProps {
	schema: JSONSchemaProperty
	path: (string | number)[]
	level: number
	onUpdate: (path: (string | number)[], newSchema: JSONSchemaProperty) => void
	onDelete: (path: (string | number)[]) => void
}

/**
 * 数组子项编辑器
 * 定义数组中每个元素的类型结构
 */
export function ArrayItemsEditor({
	schema,
	path,
	level,
	onUpdate,
	onDelete,
}: ArrayItemsEditorProps) {
	const items = schema.items || createEmptySchema("string")

	// 处理子项类型变更
	const handleItemsTypeChange = (newType: JSONSchemaProperty["type"]) => {
		const newItems = createEmptySchema(newType)
		onUpdate(path, {
			...schema,
			items: newItems,
		})
	}

	// 处理子项 Schema 更新
	const handleItemsUpdate = (
		subPath: (string | number)[],
		newItemsSchema: JSONSchemaProperty
	) => {
		onUpdate(path, {
			...schema,
			items: newItemsSchema,
		})
	}

	return (
		<div className="space-y-3">
			<div className="space-y-1.5">
				<Label className="text-xs text-muted-foreground">数组元素类型</Label>
				<Select value={items.type} onValueChange={handleItemsTypeChange}>
					<SelectTrigger>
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
				<p className="text-xs text-muted-foreground">
					数组中的所有元素都将是 <strong>{TYPE_LABELS[items.type].zh}</strong>{" "}
					类型
				</p>
			</div>

			{/* 如果数组元素是对象类型，递归渲染其结构 */}
			{items.type === "object" && (
				<div className="pl-1 sm:pl-2 space-y-2">
					<Label className="text-xs text-muted-foreground font-medium">
						数组元素的对象结构：
					</Label>
					{/* 动态导入 SchemaField */}
					{(() => {
						const SchemaField = require("./schema-field").SchemaField
						return (
							<SchemaField
								path={[...path, "items"]}
								fieldKey="[元素]"
								schema={items}
								canDelete={false}
								canMoveUp={false}
								level={level + 1}
								onUpdate={handleItemsUpdate}
								onDelete={() => {}}
							/>
						)
					})()}
				</div>
			)}

			{/* 如果数组元素是数组类型（嵌套数组），递归渲染 */}
			{items.type === "array" && (
				<div className="pl-1 sm:pl-2 space-y-2">
					<Label className="text-xs text-muted-foreground font-medium">
						嵌套数组的元素配置：
					</Label>
					<ArrayItemsEditor
						schema={items}
						path={[...path, "items"]}
						level={level + 1}
						onUpdate={handleItemsUpdate}
						onDelete={() => {}}
					/>
				</div>
			)}
		</div>
	)
}
