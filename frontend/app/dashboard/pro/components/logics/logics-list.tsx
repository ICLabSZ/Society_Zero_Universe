/** @format */

"use client"

import { Skeleton } from "@/components/ui/skeleton"
import { LogicModuleCard } from "./logic-module-card"
import type { LogicModuleSummary } from "@/app/dashboard/pro/types/logics"
import { Joystick, Plus } from "lucide-react"

interface LogicsListProps {
	modules: LogicModuleSummary[]
	isLoading: boolean
	onCreate: () => void
	onOpen: (moduleName: string) => void
}

export function LogicsList({
	modules,
	isLoading,
	onCreate,
	onOpen,
}: LogicsListProps) {
	const hasModules = Array.isArray(modules) && modules.length > 0

	return (
		<div className="h-full flex flex-col p-6 space-y-6">
			<div className="flex items-center justify-between">
				<div>
					<h2 className="text-2xl font-bold">控制逻辑</h2>
					<p className="text-sm text-muted-foreground">
						配置所需的规则与智能体的行为
					</p>
				</div>
				{/* <Button onClick={onCreate} disabled={isLoading}>
					<Plus className="mr-2 h-4 w-4" />
					新建控制逻辑
				</Button> */}
			</div>

			{!hasModules && isLoading ? (
				<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
					{Array.from({ length: 3 }).map((_, index) => (
						<Skeleton key={index} className="h-48 rounded-lg" />
					))}
				</div>
			) : hasModules ? (
				<div className="grid grid-cols-2 @lg:grid-cols-3 gap-4">
					{modules.map((module, index) => (
						<LogicModuleCard
							key={module.moduleName}
							module={module}
							onOpen={() => onOpen(module.moduleName)}
							index={index}
						/>
					))}
				</div>
			) : (
			<div className="flex h-full items-center justify-center">
				<div className="flex flex-col items-center text-center p-8 max-w-md space-y-6">
				<div className="text-muted-foreground/50">
					<Joystick size={64} />
				</div>
				<div className="space-y-2">
					<h2 className="text-xl font-semibold">暂无可用模拟空间</h2>
					<p className="text-muted-foreground text-sm">
					与AI沟通一下吧
					</p>
				</div>
				</div>
			</div>
			)}
		</div>
	)
}