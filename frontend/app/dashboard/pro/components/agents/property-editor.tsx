/** @format */

import type { JSONSchemaProperty } from "@/app/dashboard/pro/types/agents"
import { PropertyValueField } from "./property-value-field"

interface PropertyEditorProps {
	name: string
	schema: JSONSchemaProperty
	value: any
	onChange: (value: any) => void
}

/**
 * 属性编辑器
 * 简单的包装器，使用 PropertyValueField
 */
export function PropertyEditor({
	name,
	schema,
	value,
	onChange,
}: PropertyEditorProps) {
	return (
		<PropertyValueField
			name={name}
			schema={schema}
			value={value}
			onChange={onChange}
		/>
	)
}
