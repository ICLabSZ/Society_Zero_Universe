/** @format */
"use client"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { SquareActivity, BetweenVerticalEnd, NotebookPen, GitBranch, Eye } from "lucide-react"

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
			className="bg-muted p-1 rounded-md flex flex-wrap gap-1"
		>
			<ToggleGroupItem
				value="monitor"
				aria-label="监看视图"
				className="gap-1 data-[state=on]:bg-background px-2 py-1 text-xs sm:text-sm"
			>
				<SquareActivity className="h-3 w-3 sm:h-4 sm:w-4" />
				<span className="hidden sm:inline">实验监控</span>
				<span className="sm:hidden">监控</span>
			</ToggleGroupItem>
			<ToggleGroupItem
				value="data"
				aria-label="数据视图"
				className="gap-1 data-[state=on]:bg-background px-2 py-1 text-xs sm:text-sm"
			>
				<BetweenVerticalEnd className="h-3 w-3 sm:h-4 sm:w-4" />
				<span className="hidden sm:inline">分步数据</span>
				<span className="sm:hidden">数据</span>
			</ToggleGroupItem>
			<ToggleGroupItem
				value="execution_flow"
				aria-label="执行流视图"
				className="gap-1 data-[state=on]:bg-background px-2 py-1 text-xs sm:text-sm"
			>
				<GitBranch className="h-3 w-3 sm:h-4 sm:w-4" />
				<span className="hidden sm:inline">执行流</span>
				<span className="sm:hidden">流程</span>
			</ToggleGroupItem>
			<ToggleGroupItem
				value="notebook"
				aria-label="实验记录本"
				className="gap-1 data-[state=on]:bg-background px-2 py-1 text-xs sm:text-sm"
			>
				<NotebookPen className="h-3 w-3 sm:h-4 sm:w-4" />
				<span className="hidden sm:inline">实验记录本</span>
				<span className="sm:hidden">记录本</span>
			</ToggleGroupItem>
			{/* <ToggleGroupItem
				value="observation"
				aria-label="观察视图"
				className="gap-1 data-[state=on]:bg-background px-2 py-1 text-xs sm:text-sm"
			>
				<Eye className="h-3 w-3 sm:h-4 sm:w-4" />
				<span className="hidden sm:inline">观察</span>
				<span className="sm:hidden">观察</span>
			</ToggleGroupItem> */}
		</ToggleGroup>
	)
}
