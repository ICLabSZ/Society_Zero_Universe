/** @format */

import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Plus, Trash2 } from "lucide-react"
import type { AgentType, AgentInstance } from "@/app/dashboard/pro/types/agents"
import { cn } from "@/lib/utils"

interface ArchetypeSidebarProps {
	types: AgentType[]
	instances: AgentInstance[]
	selectedTypeId: string | null
	onSelectType: (typeId: string) => void
	onAddType: () => void
	onDeleteType: (typeId: string) => void
}

export function ArchetypeSidebar({
	types,
	instances,
	selectedTypeId,
	onSelectType,
	onAddType,
	onDeleteType,
}: ArchetypeSidebarProps) {
	// 计算每个类型的实例数量
	const instanceCounts = types.reduce(
		(acc, type) => {
			acc[type.id] = instances.filter((i) => i.type === type.id).length
			return acc
		},
		{} as Record<string, number>
	)

	return (
		<div className="h-full flex flex-col bg-muted/30">
			<div className="p-4 border-b">
				<h3 className="font-semibold text-sm text-muted-foreground">
					智能体类型
				</h3>
			</div>

			<div className="flex-1 overflow-auto p-2 space-y-1">
				{types.map((type) => {
					const isSelected = selectedTypeId === type.id
					return (
						<div
							key={type.id}
							className={cn(
								"group flex items-center justify-between gap-2 p-2 rounded-md cursor-pointer transition-colors",
								isSelected
									? "bg-primary text-primary-foreground"
									: "hover:bg-accent"
							)}
							onClick={() => onSelectType(type.id)}
						>
							<div className="flex-1 min-w-0">
								<div className="font-medium text-sm truncate">
									{type.name} ({instanceCounts[type.id] || 0})
								</div>
								{type.model && (
									<div className="text-[11px] text-muted-foreground truncate">
										模型：{type.model}
									</div>
								)}
							</div>
							<Badge variant={isSelected ? "default" : "secondary"}>
								{type.archetype}
							</Badge>
							<Button
								variant="ghost"
								size="icon"
								className="h-6 w-6 hidden group-hover:inline-flex"
								onClick={(e) => {
									e.stopPropagation()
									onDeleteType(type.id)
								}}
							>
								<Trash2 className="h-3 w-3" />
							</Button>
						</div>
					)
				})}
			</div>

			<div className="p-2 border-t">
				<Button
					variant="outline"
					size="sm"
					className="w-full"
					onClick={onAddType}
				>
					<Plus className="mr-2 h-4 w-4" />
					添加类型
				</Button>
			</div>
		</div>
	)
}
