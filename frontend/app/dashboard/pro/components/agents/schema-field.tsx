/** @format */

"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select"
import {
	HoverCard,
	HoverCardContent,
	HoverCardTrigger,
} from "@/components/ui/hover-card"
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
	Trash2,
	Plus,
	Info,
	GripVertical,
	ChevronDown,
	ChevronRight,
	ArrowUp,
} from "lucide-react"
import type { JSONSchemaProperty } from "@/app/dashboard/pro/types/agents"
import { TYPE_LABELS, createEmptySchema } from "@/app/dashboard/pro/lib/schema-utils"
import { cn } from "@/lib/utils"
import { EnumEditor } from "./enum-editor"
import { ConstEditor } from "./const-editor"
import { ObjectPropertiesEditor } from "./object-properties-editor"
import { ArrayItemsEditor } from "./array-items-editor"

interface SchemaFieldProps {
	/**
	 * 字段路径，如 ['properties', 'user', 'properties', 'address']
	 */
	path: (string | number)[]
	/**
	 * 字段名，如 'address'
	 */
	fieldKey: string
	/**
	 * 字段的 Schema 定义
	 */
	schema: JSONSchemaProperty
	/**
	 * 父对象的 required 数组
	 */
	parentRequired?: string[]
	/**
	 * 是否可以删除该字段
	 */
	canDelete?: boolean
	/**
	 * 是否可以置顶该字段
	 */
	canMoveUp?: boolean
	/**
	 * 缩进层级
	 */
	level?: number
	/**
	 * 更新 Schema 的回调
	 */
	onUpdate: (path: (string | number)[], newSchema: JSONSchemaProperty) => void
	/**
	 * 删除字段的回调
	 */
	onDelete: (path: (string | number)[]) => void
	/**
	 * 切换必填状态的回调
	 */
	onToggleRequired?: (fieldKey: string, isRequired: boolean) => void
	/**
	 * 置顶字段的回调
	 */
	onMoveUp?: () => void
}

export function SchemaField({
	path,
	fieldKey,
	schema,
	parentRequired = [],
	canDelete = true,
	canMoveUp = false,
	level = 0,
	onUpdate,
	onDelete,
	onToggleRequired,
	onMoveUp,
}: SchemaFieldProps) {
	const [isCollapsed, setIsCollapsed] = useState(false)
	const [enumEnabled, setEnumEnabled] = useState(!!schema.enum)
	const [constEnabled, setConstEnabled] = useState(schema.const !== undefined)
	const isRequired = parentRequired.includes(fieldKey)

	// 处理类型变更
	const handleTypeChange = (newType: JSONSchemaProperty["type"]) => {
		const newSchema = createEmptySchema(newType)
		// 保留 description
		if (schema.description) {
			newSchema.description = schema.description
		}
		onUpdate(path, newSchema)
	}

	// 处理描述变更
	const handleDescriptionChange = (description: string) => {
		onUpdate(path, { ...schema, description })
	}

	// 处理必填状态切换
	const handleRequiredToggle = (checked: boolean) => {
		if (onToggleRequired) {
			onToggleRequired(fieldKey, checked)
		}
	}

	// 处理子属性的更新
	const handleSubPropertyUpdate = (
		subPath: (string | number)[],
		newSubSchema: JSONSchemaProperty
	) => {
		onUpdate(subPath, newSubSchema)
	}

	// 处理子属性的删除
	const handleSubPropertyDelete = (subPath: (string | number)[]) => {
		onDelete(subPath)
	}

	// 处理枚举开关
	const handleEnumToggle = (checked: boolean) => {
		if (checked) {
			// 启用枚举，清除常量
			setEnumEnabled(true)
			setConstEnabled(false)
			const newSchema = { ...schema }
			delete newSchema.const
			onUpdate(path, newSchema)
		} else {
			// 禁用枚举，清除枚举值
			setEnumEnabled(false)
			const newSchema = { ...schema }
			delete newSchema.enum
			onUpdate(path, newSchema)
		}
	}

	// 处理常量开关
	const handleConstToggle = (checked: boolean) => {
		if (checked) {
			// 启用常量，清除枚举
			setConstEnabled(true)
			setEnumEnabled(false)
			const newSchema = { ...schema }
			delete newSchema.enum
			onUpdate(path, newSchema)
		} else {
			// 禁用常量，清除常量值
			setConstEnabled(false)
			const newSchema = { ...schema }
			delete newSchema.const
			onUpdate(path, newSchema)
		}
	}

	return (
		<div
			className={cn(
				"rounded-lg p-2 sm:p-3 space-y-2 sm:space-y-3",
				level > 0 ? "ml-1 sm:ml-4 bg-muted/20" : "border"
			)}
		>
			{/* 顶部：字段名 + 折叠按钮 */}
			<div className="flex items-center gap-2">
				<GripVertical className="h-4 w-4 text-muted-foreground/50 cursor-grab" />

				{(schema.type === "object" || schema.type === "array") && (
					<Collapsible open={!isCollapsed} onOpenChange={setIsCollapsed}>
						<CollapsibleTrigger asChild>
							<Button variant="ghost" size="sm" className="h-6 w-6 p-0">
								{isCollapsed ? (
									<ChevronRight className="h-4 w-4" />
								) : (
									<ChevronDown className="h-4 w-4" />
								)}
							</Button>
						</CollapsibleTrigger>
					</Collapsible>
				)}

				<span className="font-mono text-sm font-semibold">{fieldKey}</span>

				{/* 必填开关 */}
				{onToggleRequired && (
					<div className="flex items-center gap-1.5 ml-3">
						<Switch
							checked={isRequired}
							onCheckedChange={handleRequiredToggle}
							className="scale-75"
						/>
						<Label className="text-xs text-muted-foreground">必填</Label>
					</div>
				)}

				<div className="flex-1" />

				{canMoveUp && (
					<Button
						variant="ghost"
						size="sm"
						onClick={onMoveUp}
						title="置顶"
					>
						<ArrowUp className="h-4 w-4" />
					</Button>
				)}

				{canDelete && (
					<Button
						variant="ghost"
						size="sm"
						onClick={() => onDelete(path)}
						className="text-destructive"
					>
						<Trash2 className="h-4 w-4" />
					</Button>
				)}
			</div>

			{/* 核心配置区域 */}
			<div className="min-w-0">
				<div className="space-y-3">
					{/* 类型选择 */}
					<div className="space-y-1.5 w-full sm:w-auto">
						<Label className="text-xs text-muted-foreground">类型</Label>
						<Select value={schema.type} onValueChange={handleTypeChange}>
							<SelectTrigger className="w-full min-w-0 max-w-sm">
								<SelectValue />
							</SelectTrigger>
							<SelectContent position="popper">
								{Object.entries(TYPE_LABELS).map(([type, label]) => (
									<SelectItem key={type} value={type}>
										{label.zh}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>

					{/* 描述 */}
					<div className="space-y-1.5 w-full">
						<div className="flex items-center gap-1.5">
							<Label className="text-xs text-muted-foreground">描述</Label>
							{schema.description && (
								<HoverCard>
									<HoverCardTrigger>
										<Info className="h-3 w-3 text-muted-foreground" />
									</HoverCardTrigger>
									<HoverCardContent className="text-sm">
										{schema.description}
									</HoverCardContent>
								</HoverCard>
							)}
						</div>
						<Input
							placeholder="字段描述..."
							value={schema.description || ""}
							onChange={(e) => handleDescriptionChange(e.target.value)}
							className="w-full min-w-0"
						/>
					</div>
				</div>
			</div>

			{/* 条件渲染区域：根据类型显示不同的配置 */}
			{!isCollapsed && (
				<div className="space-y-2 sm:space-y-3">
					{/* Enum/Const 开关（仅 string 类型） */}
					{schema.type === "string" && (
						<div className="flex flex-col sm:flex-row gap-2 sm:gap-3">
							<div className="flex items-center justify-between p-2 sm:p-2.5 rounded-lg bg-muted/50 flex-1 min-w-0">
								<Label htmlFor="enum-toggle" className="text-sm flex-shrink-0">启用枚举</Label>
								<Switch
									id="enum-toggle"
									checked={enumEnabled}
									onCheckedChange={handleEnumToggle}
								/>
							</div>
							<div className="flex items-center justify-between p-2 sm:p-2.5 rounded-lg bg-muted/50 flex-1 min-w-0">
								<Label htmlFor="const-toggle" className="text-sm flex-shrink-0">启用常量</Label>
								<Switch
									id="const-toggle"
									checked={constEnabled}
									onCheckedChange={handleConstToggle}
								/>
							</div>
						</div>
					)}

					{/* 其他类型的常量开关 */}
					{schema.type !== "string" && schema.type !== "object" && schema.type !== "array" && (
						<div className="flex items-center justify-between p-2 sm:p-2.5 rounded-lg bg-muted/50 w-full">
							<Label htmlFor="const-toggle" className="text-sm flex-shrink-0">启用常量</Label>
							<Switch
								id="const-toggle"
								checked={constEnabled}
								onCheckedChange={handleConstToggle}
							/>
						</div>
					)}

					{/* Enum 编辑器（仅在启用时显示） */}
					{schema.type === "string" && enumEnabled && (
						<EnumEditor
							values={schema.enum || []}
							onChange={(newEnum) =>
								onUpdate(path, {
									...schema,
									enum: newEnum.length > 0 ? newEnum : undefined,
								})
							}
						/>
					)}

					{/* Const 编辑器（仅在启用时显示） */}
					{constEnabled && (
						<ConstEditor
							schema={schema}
							value={schema.const}
							onChange={(newConst) => {
								if (newConst === undefined) {
									const newSchema = { ...schema }
									delete newSchema.const
									onUpdate(path, newSchema)
								} else {
									onUpdate(path, { ...schema, const: newConst })
								}
							}}
						/>
					)}

					{/* Number/Integer 范围配置 */}
					{(schema.type === "number" || schema.type === "integer") && (
						<div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
							<div className="space-y-1.5">
								<Label className="text-xs text-muted-foreground">最小值</Label>
								<Input
									type="number"
									placeholder="最小值..."
									value={schema.minimum?.toString() || ""}
									onChange={(e) => {
										const value = e.target.value
										onUpdate(path, {
											...schema,
											minimum: value ? parseFloat(value) : undefined,
										})
									}}
									className="w-full min-w-0"
								/>
							</div>
							<div className="space-y-1.5">
								<Label className="text-xs text-muted-foreground">最大值</Label>
								<Input
									type="number"
									placeholder="最大值..."
									value={schema.maximum?.toString() || ""}
									onChange={(e) => {
										const value = e.target.value
										onUpdate(path, {
											...schema,
											maximum: value ? parseFloat(value) : undefined,
										})
									}}
									className="w-full min-w-0"
								/>
							</div>
						</div>
					)}

					{/* Object 类型：递归渲染子属性 */}
					{schema.type === "object" && (
						<ObjectPropertiesEditor
							schema={schema}
							path={path}
							level={level}
							onUpdate={onUpdate}
							onDelete={onDelete}
						/>
					)}

					{/* Array 类型：配置子项类型 */}
					{schema.type === "array" && (
						<ArrayItemsEditor
							schema={schema}
							path={path}
							level={level}
							onUpdate={onUpdate}
							onDelete={onDelete}
						/>
					)}
				</div>
			)}
		</div>
	)
}