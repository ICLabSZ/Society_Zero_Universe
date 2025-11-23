/** @format */

"use client"

import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Slider } from "@/components/ui/slider"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Plus, Trash2, ChevronDown, ChevronRight } from "lucide-react"
import { useState } from "react"
import type { JSONSchemaProperty } from "@/app/dashboard/pro/types/agents"
import { getDefaultValueForType } from "@/app/dashboard/pro/lib/schema-utils"

interface PropertyValueFieldProps {
	/**
	 * 字段名
	 */
	name: string
	/**
	 * 字段的 Schema 定义
	 */
	schema: JSONSchemaProperty
	/**
	 * 当前值
	 */
	value: any
	/**
	 * 值变更回调
	 */
	onChange: (newValue: any) => void
	/**
	 * 缩进层级
	 */
	level?: number
}

/**
 * 属性值编辑器
 * 根据 Schema 递归渲染值编辑 UI
 */
export function PropertyValueField({
	name,
	schema,
	value,
	onChange,
	level = 0,
}: PropertyValueFieldProps) {
	// 如果有常量值，显示只读
	if (schema.const !== undefined) {
		return (
			<div className="space-y-1.5">
				<div className="space-y-1">
					<Label>{name}</Label>
					{schema.description && (
						<p className="text-xs text-muted-foreground leading-relaxed">
							{schema.description}
						</p>
					)}
				</div>
				<p className="text-sm font-mono px-3 py-2 rounded-md bg-muted">
					{String(schema.const)} <span className="text-muted-foreground">(常量)</span>
				</p>
			</div>
		)
	}

	// 根据类型渲染不同的编辑器
	switch (schema.type) {
		case "string":
			return (
				<div className="space-y-1.5">
					<div className="space-y-1">
						<Label htmlFor={name}>{name}</Label>
						{schema.description && (
							<p className="text-xs text-muted-foreground leading-relaxed">
								{schema.description}
							</p>
						)}
					</div>
					{schema.enum ? (
						<Select
							value={value || schema.enum[0]}
							onValueChange={onChange}
						>
							<SelectTrigger id={name}>
								<SelectValue />
							</SelectTrigger>
							<SelectContent position="popper">
								{schema.enum.map((option) => (
									<SelectItem key={option} value={option}>
										{option}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					) : value && value.length > 50 ? (
						<Textarea
							id={name}
							value={value || ""}
							onChange={(e) => onChange(e.target.value)}
							rows={4}
						/>
					) : (
						<Input
							id={name}
							value={value || ""}
							onChange={(e) => onChange(e.target.value)}
						/>
					)}
				</div>
			)

		case "number":
		case "integer":
			const numValue = value ?? schema.minimum ?? 0
			const hasRange =
				schema.minimum !== undefined && schema.maximum !== undefined
			const resolvedStep =
				typeof schema.multipleOf === "number" && schema.multipleOf > 0
					? schema.multipleOf
					: schema.type === "integer"
						? 1
						: 0.1

			return (
				<div className="space-y-1.5">
					<div className="space-y-1">
						<Label htmlFor={name}>{name}</Label>
						{schema.description && (
							<p className="text-xs text-muted-foreground leading-relaxed">
								{schema.description}
							</p>
						)}
					</div>
					<div className="flex gap-4 items-center">
						{hasRange && (
							<Slider
								value={[numValue]}
								onValueChange={([v]) => onChange(v)}
								min={schema.minimum}
								max={schema.maximum}
								step={resolvedStep}
								className="flex-1"
							/>
						)}
						<Input
							id={name}
							type="number"
							value={numValue}
							step={resolvedStep}
							onChange={(e) => {
								const val =
									schema.type === "integer"
										? parseInt(e.target.value)
										: parseFloat(e.target.value)
								onChange(isNaN(val) ? 0 : val)
							}}
							min={schema.minimum}
							max={schema.maximum}
							className={hasRange ? "w-24" : ""}
						/>
					</div>
				</div>
			)

		case "boolean":
			return (
				<div className="space-y-1.5">
					<div className="flex items-start justify-between gap-4">
						<div className="space-y-1">
							<Label htmlFor={name}>{name}</Label>
							{schema.description && (
								<p className="text-xs text-muted-foreground leading-relaxed">
									{schema.description}
								</p>
							)}
						</div>
						<Switch
							id={name}
							checked={value ?? false}
							onCheckedChange={onChange}
						/>
					</div>
				</div>
			)

		case "object":
			return (
				<ObjectValueEditor
					name={name}
					schema={schema}
					value={value || {}}
					onChange={onChange}
					level={level}
				/>
			)

		case "array":
			return (
				<ArrayValueEditor
					name={name}
					schema={schema}
					value={value || []}
					onChange={onChange}
					level={level}
				/>
			)

		default:
			return (
				<div className="space-y-1.5">
					<Label>{name}</Label>
					<div className="border rounded-md p-2 bg-muted/20">
						<textarea
							value={JSON.stringify(value, null, 2)}
							onChange={(e) => {
								try {
									onChange(JSON.parse(e.target.value))
								} catch {
									// 忽略无效 JSON
								}
							}}
							rows={4}
							placeholder="JSON..."
							className="w-full bg-transparent text-xs font-mono resize-none overflow-x-auto whitespace-pre"
						/>
					</div>
				</div>
			)
	}
}

/**
 * 对象值编辑器
 */
function ObjectValueEditor({
	name,
	schema,
	value,
	onChange,
	level = 0,
}: PropertyValueFieldProps) {
	const [isCollapsed, setIsCollapsed] = useState(false)
	const properties = schema.properties || {}
	const isCollapsible = true

	const handlePropertyChange = (propName: string, newValue: any) => {
		onChange({
			...value,
			[propName]: newValue,
		})
	}

	return (
		<Card className={level > 0 ? "ml-2 sm:ml-4" : ""}>
			<CardHeader className="py-3">
				<div className="flex items-start gap-2">
					{isCollapsible ? (
						<Button
							variant="ghost"
							size="sm"
							className="h-6 w-6 p-0"
							onClick={() => setIsCollapsed((prev) => !prev)}
						>
							{isCollapsed ? (
								<ChevronRight className="h-4 w-4" />
							) : (
								<ChevronDown className="h-4 w-4" />
							)}
						</Button>
					) : (
						<span className="h-6 w-6" />
					)}
					<div className="space-y-1">
						<CardTitle className="text-sm font-medium">{name}</CardTitle>
						{schema.description && (
							<p className="text-xs text-muted-foreground leading-relaxed">
								{schema.description}
							</p>
						)}
					</div>
				</div>
			</CardHeader>
			{(!isCollapsible || !isCollapsed) && (
				<CardContent className="space-y-3">
					{Object.keys(properties).length === 0 ? (
						<p className="text-sm text-muted-foreground text-center py-4">
							该对象没有定义属性
						</p>
					) : (
						Object.entries(properties).map(([propName, propSchema]) => (
							<PropertyValueField
								key={propName}
								name={propName}
								schema={propSchema}
								value={value?.[propName]}
								onChange={(newValue) =>
									handlePropertyChange(propName, newValue)
								}
								level={level + 1}
							/>
						))
					)}
				</CardContent>
			)}
		</Card>
	)
}

/**
 * 数组值编辑器
 */
function ArrayValueEditor({
	name,
	schema,
	value,
	onChange,
	level = 0,
}: PropertyValueFieldProps) {
	const [isCollapsed, setIsCollapsed] = useState(false)
	const items = schema.items || { type: "string" }
	const arrayValue = Array.isArray(value) ? value : []
	const isCollapsible = true

	const handleAddItem = () => {
		const defaultValue = getDefaultValueForType(items.type)
		onChange([...arrayValue, defaultValue])
	}

	const handleRemoveItem = (index: number) => {
		onChange(arrayValue.filter((_, i) => i !== index))
	}

	const handleItemChange = (index: number, newValue: any) => {
		const newArray = [...arrayValue]
		newArray[index] = newValue
		onChange(newArray)
	}

	return (
		<Card className={level > 0 ? "ml-2 sm:ml-4" : ""}>
			<CardHeader className="py-3">
				<div className="flex items-start justify-between gap-4">
					<div className="flex items-start gap-2">
						{isCollapsible ? (
							<Button
								variant="ghost"
								size="sm"
								className="h-6 w-6 p-0"
								onClick={() => setIsCollapsed((prev) => !prev)}
							>
								{isCollapsed ? (
									<ChevronRight className="h-4 w-4" />
								) : (
									<ChevronDown className="h-4 w-4" />
								)}
							</Button>
						) : (
							<span className="h-6 w-6" />
						)}
						<div className="space-y-1">
							<CardTitle className="text-sm font-medium">
								{name} ({arrayValue.length})
							</CardTitle>
							{schema.description && (
								<p className="text-xs text-muted-foreground leading-relaxed">
									{schema.description}
								</p>
							)}
						</div>
					</div>
					<Button size="sm" variant="outline" onClick={handleAddItem}>
						<Plus className="h-4 w-4 mr-1" />
						添加
					</Button>
				</div>
			</CardHeader>
			{(!isCollapsible || !isCollapsed) && (
				<CardContent className="space-y-2">
					{arrayValue.length === 0 ? (
						<p className="text-sm text-muted-foreground text-center py-4">
							数组为空，点击"添加"按钮添加元素
						</p>
					) : (
						arrayValue.map((item, index) => (
							<div key={index} className="flex gap-2 items-start">
								<div className="flex-1">
									<PropertyValueField
										name={`#${index + 1}`}
										schema={items}
										value={item}
										onChange={(newValue) =>
											handleItemChange(index, newValue)
										}
										level={level + 1}
									/>
								</div>
								<Button
									size="sm"
									variant="ghost"
									onClick={() => handleRemoveItem(index)}
									className="mt-6"
								>
									<Trash2 className="h-4 w-4" />
								</Button>
							</div>
						))
					)}
				</CardContent>
			)}
		</Card>
	)
}
