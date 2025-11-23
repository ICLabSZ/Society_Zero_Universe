/** @format */

"use client"

import { useRef } from "react"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Upload } from "lucide-react"
import type { AgentInstance } from "@/app/dashboard/pro/types/agents"

interface InstanceUploadDialogProps {
	open: boolean
	onClose: () => void
	typeId: string
	onUpload: (instances: AgentInstance[]) => Promise<void>
}

export function InstanceUploadDialog({
	open,
	onClose,
	typeId,
	onUpload,
}: InstanceUploadDialogProps) {
	const fileInputRef = useRef<HTMLInputElement>(null)

	const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0]
		if (!file) return

		try {
			const text = await file.text()
			const data = JSON.parse(text)

			if (!Array.isArray(data)) {
				alert("JSON 格式错误：应该是一个数组")
				return
			}

			const instances: AgentInstance[] = data.map((item: any) => ({
				id: item.id || `${typeId}_${Date.now()}_${Math.random()}`,
				type: typeId,
				persona: item.persona || "",
				state: item.state || {},
				model:
					typeof item.model === "string" && item.model.trim().length > 0
						? item.model.trim()
						: undefined,
			}))

			await onUpload(instances)
			onClose()
		} catch (error) {
			alert(`解析或上传 JSON 失败: ${error}`)
		}

		if (fileInputRef.current) {
			fileInputRef.current.value = ""
		}
	}

	return (
		<Dialog open={open} onOpenChange={onClose}>
			<DialogContent className="max-w-lg w-[85vw] max-w-[85vw] max-h-[75vh] flex flex-col">
				<DialogHeader>
					<DialogTitle>批量上传实例</DialogTitle>
					<DialogDescription>
						上传 JSON 文件来批量创建智能体实例
					</DialogDescription>
				</DialogHeader>

				<div className="space-y-4 py-4 max-h-[50vh] overflow-y-auto min-h-0">
					<div className="text-sm text-muted-foreground space-y-2">
						<p>JSON 格式示例：</p>
						<pre className="bg-muted p-3 rounded text-xs overflow-auto">
{`[
  {
    "id": "user_1",
    "persona": "你是一位严谨的大学教授...",
    "model": "gpt4_turbo",
    "state": {
      "digital_trust": 0.8,
      "age": 45
    }
  },
  {
    "id": "user_2",
    "persona": "你是一位社区活动家...",
    "state": {
      "digital_trust": 0.6,
      "age": 35
    }
  }
]`}
						</pre>
					</div>

					<input
						ref={fileInputRef}
						type="file"
						accept=".json"
						onChange={handleFileSelect}
						className="hidden"
					/>

					<Button
						className="w-full"
						onClick={() => fileInputRef.current?.click()}
					>
						<Upload className="mr-2 h-4 w-4" />
						选择 JSON 文件
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	)
}
