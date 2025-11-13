/** @format */

"use client"

import { useCallback } from "react"
import type { JSONSchemaProperty } from "@/app/dashboard/pro/types/agents"

interface SchemaEditorProps {
	properties: Record<string, JSONSchemaProperty>
	required: string[]
	onChange: (
		properties: Record<string, JSONSchemaProperty>,
		required: string[]
	) => void
}

/**
 * Schema 编辑器
 * 使用 SchemaField 递归组件来编辑整个 State Schema
 */
export function SchemaEditor({
	properties,
	required,
	onChange,
}: SchemaEditorProps) {
	const propertyKeys = Object.keys(properties)

	// 包装 Schema 为顶层 object 以便使用 ObjectPropertiesEditor
	const wrappedSchema: JSONSchemaProperty = {
		type: "object",
		properties,
		required: required.length > 0 ? required : undefined,
	}

	// 处理 Schema 更新
	const handleSchemaUpdate = useCallback(
		(path: (string | number)[], newSchema: JSONSchemaProperty) => {
			// path 应该是 [] (顶层) 或 ['properties', fieldName]
			if (path.length === 0) {
				// 更新整个 Schema
				onChange(
					newSchema.properties || {},
					newSchema.required || []
				)
			}
		},
		[onChange]
	)

	// 处理字段删除（这个回调不会被调用，因为顶层不能删除）
	const handleDelete = useCallback(() => {
		// 不操作
	}, [])

	return (
		<div className="space-y-4">
			{/* 使用 ObjectPropertiesEditor 来管理所有属性 */}
			{(() => {
				const ObjectPropertiesEditor =
					require("./object-properties-editor").ObjectPropertiesEditor
				return (
					<ObjectPropertiesEditor
						schema={wrappedSchema}
						path={[]}
						level={0}
						onUpdate={handleSchemaUpdate}
						onDelete={handleDelete}
					/>
				)
			})()}
		</div>
	)
}
