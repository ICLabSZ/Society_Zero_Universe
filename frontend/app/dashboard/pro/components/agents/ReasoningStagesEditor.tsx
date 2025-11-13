/** @format */

"use client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Card } from "@/components/ui/card"
import { Plus, Trash2, GripVertical } from "lucide-react"
import type { AgentReasoningStage } from "@/app/dashboard/pro/types/agents"

export type ReasoningStage = AgentReasoningStage

interface ReasoningStagesEditorProps {
	stages: AgentReasoningStage[]
	onChange: (stages: AgentReasoningStage[]) => void
	className?: string
}

export function ReasoningStagesEditor({
	stages,
	onChange,
	className,
}: ReasoningStagesEditorProps) {
	const handleAddStage = () => {
		const newStages: AgentReasoningStage[] = [
			...stages,
			{
				name: "",
				desc: "",
			},
		]
		onChange(newStages)
	}

	const handleRemoveStage = (index: number) => {
		const newStages = stages.filter((_, i) => i !== index)
		onChange(newStages)
	}

	const handleStageChange = (index: number, field: keyof AgentReasoningStage, value: string) => {
		const newStages = [...stages]
		newStages[index] = {
			...newStages[index],
			[field]: value,
		}
		onChange(newStages)
	}

	const handleMoveStage = (index: number, direction: "up" | "down") => {
		if (
			(direction === "up" && index === 0) ||
			(direction === "down" && index === stages.length - 1)
		) {
			return
		}

		const newStages = [...stages]
		const targetIndex = direction === "up" ? index - 1 : index + 1
		;[newStages[index], newStages[targetIndex]] = [
			newStages[targetIndex],
			newStages[index],
		]
		onChange(newStages)
	}

	return (
		<div className={className}>
			<div className="space-y-4">
				{stages.length === 0 ? (
					<div className="text-sm text-muted-foreground text-center py-8 border border-dashed rounded-md">
						暂无推理阶段配置。点击下方按钮添加阶段。
					</div>
				) : (
					stages.map((stage, index) => (
						<Card key={index} className="p-4">
							<div className="space-y-3">
								<div className="flex items-center justify-between">
									<div className="flex items-center gap-2">
										<GripVertical className="h-4 w-4 text-muted-foreground" />
										<span className="text-sm font-medium text-muted-foreground">
											阶段 {index + 1}
										</span>
									</div>
									<div className="flex items-center gap-2">
										<Button
											type="button"
											variant="ghost"
											size="sm"
											onClick={() => handleMoveStage(index, "up")}
											disabled={index === 0}
										>
											↑
										</Button>
										<Button
											type="button"
											variant="ghost"
											size="sm"
											onClick={() => handleMoveStage(index, "down")}
											disabled={index === stages.length - 1}
										>
											↓
										</Button>
										<Button
											type="button"
											variant="ghost"
											size="sm"
											onClick={() => handleRemoveStage(index)}
										>
											<Trash2 className="h-4 w-4 text-destructive" />
										</Button>
									</div>
								</div>

								<div className="space-y-2">
									<Label htmlFor={`stage-name-${index}`}>
										阶段名称 <span className="text-destructive">*</span>
									</Label>
									<Input
										id={`stage-name-${index}`}
										value={stage.name}
										onChange={(e) =>
											handleStageChange(index, "name", e.target.value)
										}
										placeholder="例如：Observation, Reflection, Planning, Actions"
									/>
								</div>

								<div className="space-y-2">
									<Label htmlFor={`stage-desc-${index}`}>阶段描述</Label>
									<Textarea
										id={`stage-desc-${index}`}
										value={stage.desc ?? ""}
										onChange={(e) =>
											handleStageChange(index, "desc", e.target.value)
										}
										placeholder="描述该阶段的任务和目标，用于引导 LLM 理解该阶段应该做什么..."
										rows={3}
									/>
								</div>
							</div>
						</Card>
					))
				)}

				<Button
					type="button"
					variant="outline"
					onClick={handleAddStage}
					className="w-full"
				>
					<Plus className="h-4 w-4 mr-2" />
					添加推理阶段
				</Button>

				{stages.length > 0 && (
					<div className="text-xs text-muted-foreground space-y-1 p-3 bg-muted/50 rounded-md">
						<p>
							<strong>说明：</strong>推理阶段定义了 Agent
							在执行指令时的认知流程。
						</p>
						<p>
							• <strong>阶段名称</strong>：如 Observation（观察）、Reflection（反思）、Planning（规划）、Actions（行动）
						</p>
						<p>
							• <strong>阶段描述</strong>：用于引导 LLM 理解每个阶段的具体任务
						</p>
						<p>
							• Agent 将按照定义的顺序依次执行各个阶段，但 LLM 可以根据需要灵活调整
						</p>
					</div>
				)}
			</div>
		</div>
	)
}
