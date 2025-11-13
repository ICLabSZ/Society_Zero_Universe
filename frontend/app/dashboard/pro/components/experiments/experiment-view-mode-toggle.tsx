/** @format */
"use client"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { SquareActivity, BetweenVerticalEnd, NotebookPen, GitBranch } from "lucide-react"

export type ViewMode = "monitor" | "data" | "notebook" | "observation" | "execution_flow"

interface ExperimentViewModeToggleProps {
	value: ViewMode
	onValueChange: (value: ViewMode) => void
}

export function ExperimentViewModeToggle({
	value,
	onValueChange,
}: ExperimentViewModeToggleProps) {
	return (
		<ToggleGroup
			type="single"
			value={value}
			onValueChange={(val) => {
				if (val) onValueChange(val as ViewMode)
			}}
			className="bg-muted p-1 rounded-md"
		>
			<ToggleGroupItem
				value="monitor"
				aria-label="监看视图"
				className="gap-1.5 data-[state=on]:bg-background"
			>
				<SquareActivity className="h-4 w-4" />
				<span className="hidden sm:inline">实验监控</span>
			</ToggleGroupItem>
			<ToggleGroupItem
				value="data"
				aria-label="数据视图"
				className="gap-1.5 data-[state=on]:bg-background"
			>
				<BetweenVerticalEnd className="h-4 w-4" />
				<span className="hidden sm:inline">分步数据</span>
			</ToggleGroupItem>
			<ToggleGroupItem
				value="execution_flow"
				aria-label="执行流视图"
				className="gap-1.5 data-[state=on]:bg-background"
			>
				<GitBranch className="h-4 w-4" />
				<span className="hidden sm:inline">执行流</span>
			</ToggleGroupItem>
			<ToggleGroupItem
				value="notebook"
				aria-label="实验记录本"
				className="gap-1.5 data-[state=on]:bg-background"
			>
				<NotebookPen className="h-4 w-8" />
				<span className="hidden sm:inline">实验记录本</span>
			</ToggleGroupItem>
			{/* <ToggleGroupItem
				value="observation"
				aria-label="观察视图"
				className="gap-1.5 data-[state=on]:bg-background"
			>
				<Microscope className="h-4 w-4" />
				<span className="hidden sm:inline">观察</span>
			</ToggleGroupItem> */}
		</ToggleGroup>
	)
}
