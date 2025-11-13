/** @format */

"use client"

import { useState, KeyboardEvent } from "react"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { X, Plus } from "lucide-react"

interface EnumEditorProps {
	values: string[]
	onChange: (values: string[]) => void
}

/**
 * 枚举值编辑器
 * 支持添加、删除字符串枚举值
 */
export function EnumEditor({ values, onChange }: EnumEditorProps) {
	const [inputValue, setInputValue] = useState("")

	const handleAddValue = () => {
		const trimmed = inputValue.trim()
		if (!trimmed) return
		if (values.includes(trimmed)) {
			alert("该枚举值已存在")
			return
		}

		onChange([...values, trimmed])
		setInputValue("")
	}

	const handleRemoveValue = (index: number) => {
		const newValues = values.filter((_, i) => i !== index)
		onChange(newValues)
	}

	const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
		if (e.key === "Enter") {
			e.preventDefault()
			handleAddValue()
		}
	}

	return (
		<div className="space-y-2 p-3 rounded-lg bg-muted/40 max-w-2xl">
			<p className="text-xs font-medium text-muted-foreground">枚举值</p>
			{/* 已有的枚举值 */}
			{values.length > 0 && (
				<div className="flex flex-wrap gap-2">
					{values.map((value, index) => (
						<Badge key={index} variant="secondary" className="gap-1">
							{value}
							<button
								type="button"
								onClick={() => handleRemoveValue(index)}
								className="ml-1 rounded-full hover:bg-muted"
							>
								<X className="h-3 w-3" />
							</button>
						</Badge>
					))}
				</div>
			)}

			{/* 添加新枚举值 */}
			<div className="flex gap-2">
				<Input
					placeholder="输入枚举值，按 Enter 添加..."
					value={inputValue}
					onChange={(e) => setInputValue(e.target.value)}
					onKeyDown={handleKeyDown}
				/>
				<Button
					type="button"
					size="sm"
					variant="outline"
					onClick={handleAddValue}
					disabled={!inputValue.trim()}
				>
					<Plus className="h-4 w-4" />
				</Button>
			</div>
		</div>
	)
}
