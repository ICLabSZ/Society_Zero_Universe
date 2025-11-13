/** @format */

import {
	Card,
	CardHeader,
	CardTitle,
	CardDescription,
	CardContent,
	CardFooter,
} from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { MoreHorizontal, Users, Layers } from "lucide-react"
import type { AgentSet } from "@/app/dashboard/pro/types/agents"

interface AgentSetCardProps {
	set: AgentSet
	onOpen: () => void
	onEditDetails: () => void
	onDuplicate: () => void
	onDelete: () => void
}

export function AgentSetCard({
	set,
	onOpen,
	onEditDetails,
	onDuplicate,
	onDelete,
}: AgentSetCardProps) {
	const archetypeCount = set.types.length
	const totalAgents = set.agents.length
	const MAX_TAGS_INLINE = 3
	const tags = set.metadata?.tags ?? []
	const visibleTags = tags.slice(0, MAX_TAGS_INLINE)
	const moreCount = Math.max(0, tags.length - visibleTags.length)

	return (
		<Card className="hover:shadow-lg transition-shadow h-full flex flex-col">
			<CardHeader>
				<div className="flex items-center gap-2">
					<CardTitle className="truncate">{set.version.name}</CardTitle>
					<div className="ml-auto self-center">
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button variant="ghost" size="icon">
									<MoreHorizontal className="h-4 w-4" />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="end">
								<DropdownMenuItem onClick={onEditDetails}>
									编辑信息
								</DropdownMenuItem>
								<DropdownMenuItem onClick={onDuplicate}>
									复制
								</DropdownMenuItem>
								<DropdownMenuSeparator />
								<DropdownMenuItem
									onClick={onDelete}
									className="text-destructive"
								>
									删除
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
					</div>
				</div>

				<CardDescription className="line-clamp-2 mt-2">
					{set.version.description || "暂无描述"}
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-2 flex-1 flex flex-col">
				<div className="flex items-center text-sm text-muted-foreground">
					<Layers className="mr-2 h-4 w-4" />
					<span>智能体类型：{archetypeCount} 种</span>
				</div>
				<div className="flex items-center text-sm text-muted-foreground">
					<Users className="mr-2 h-4 w-4" />
					<span>智能体数量：{totalAgents} 个</span>
				</div>
				{visibleTags.length > 0 && (
					<div
						className="flex items-center gap-1 mt-2 overflow-hidden"
						title={(tags || []).join(", ")}
					>
						{visibleTags.map((tag) => (
							<span
								key={tag}
								className="text-xs bg-muted px-2 py-1 rounded"
							>
								{tag}
							</span>
						))}
						{moreCount > 0 && (
							<span className="text-xs bg-muted px-2 py-1 rounded">
								+{moreCount}
							</span>
						)}
					</div>
				)}
			</CardContent>
			<CardFooter className="mt-auto">
				<Button onClick={onOpen} className="w-full">
					打开
				</Button>
			</CardFooter>
		</Card>
	)
}
