/** @format */

"use client"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { X } from "lucide-react"
import type { JSONSchemaProperty } from "@/app/dashboard/pro/types/agents"

interface ConstEditorProps {
	schema: JSONSchemaProperty
	value: string | number | boolean | undefined
	onChange: (value: string | number | boolean | undefined) => void
}

/**
 * 常量值编辑器
 * 根据字段类型提供合适的输入方式
 */
export function ConstEditor({ schema, value, onChange }: ConstEditorProps) {
	const hasValue = value !== undefined

	const handleClear = () => {
		onChange(undefined)
	}

	const handleChange = (inputValue: string) => {
		if (!inputValue) {
			onChange(undefined)
			return
		}

		// 根据 schema.type 转换值类型
		switch (schema.type) {
			case "number":
			case "integer":
				const num = parseFloat(inputValue)
				onChange(isNaN(num) ? undefined : num)
				break
			case "boolean":
				onChange(inputValue === "true")
				break
			default:
				onChange(inputValue)
		}
	}

	return (
		<div className="space-y-2 p-3 rounded-lg bg-muted/40 max-w-md">
			<div className="flex items-center justify-between">
				<Label className="text-xs font-medium text-muted-foreground">常量值</Label>
				{hasValue && (
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={handleClear}
						className="h-6 text-xs"
					>
						<X className="h-3 w-3 mr-1" />
						清除
					</Button>
				)}
			</div>

			{schema.type === "boolean" ? (
				<select
					className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
					value={value?.toString() || ""}
					onChange={(e) => handleChange(e.target.value)}
				>
					<option value="">不设置常量</option>
					<option value="true">true</option>
					<option value="false">false</option>
				</select>
			) : (
				<Input
					type={
						schema.type === "number" || schema.type === "integer"
							? "number"
							: "text"
					}
					placeholder="如果该字段值固定，可设置常量..."
					value={value?.toString() || ""}
					onChange={(e) => handleChange(e.target.value)}
				/>
			)}

			{hasValue && (
				<p className="text-xs text-muted-foreground">
					设置常量后，该字段的值将固定为：
					<span className="font-mono ml-1">{String(value)}</span>
				</p>
			)}
		</div>
	)
}
