/** @format */

"use client"

import { useMemo } from "react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Plus, Code2 } from "lucide-react"
import type { LogicFunction, LogicKind } from "@/app/dashboard/pro/types/logics"

interface LogicFunctionsSidebarProps {
	functions: LogicFunction[]
	selectedFuncName: string | null
	onSelect: (funcName: string) => void
	onCreate: () => void
}

const LOGIC_KIND_ORDER: LogicKind[] = ["rule", "behavior", "action", "fov", "selector"]

const KIND_LABELS: Record<
	LogicKind,
	{
		section: string
		badge: string
	}
> = {
	rule: {
		section: "规则",
		badge: "Rule",
	},
	behavior: {
		section: "行为",
		badge: "Behavior",
	},
	action: {
		section: "动作",
		badge: "Action",
	},
	fov: {
		section: "视野",
		badge: "FOV",
	},
	selector: {
		section: "选择器",
		badge: "Selector",
	},
}

export function LogicFunctionsSidebar({
	functions,
	selectedFuncName,
	onSelect,
	onCreate,
}: LogicFunctionsSidebarProps) {
	const sections: Array<{ kind: LogicKind; items: LogicFunction[] }> = useMemo(() => {
		const knownKinds = new Set(LOGIC_KIND_ORDER)
		const dynamicKinds = functions
			.map((fn) => fn.logicKind)
			.filter((kind): kind is LogicKind => !!kind && !knownKinds.has(kind))
		const kindOrder = [...LOGIC_KIND_ORDER, ...dynamicKinds]
		const uniqueOrder = kindOrder.filter((kind, index) => kindOrder.indexOf(kind) === index)

		return uniqueOrder.map((kind) => ({
			kind,
			items: functions.filter((fn) => fn.logicKind === kind),
		}))
	}, [functions])

	const hasFunctions = functions.length > 0

	return (
		<div className="h-full flex flex-col bg-muted/30">
			{/* <div className="p-4 border-b">
				<h3 className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
					<Code2 className="h-4 w-4" />
					函数列表
				</h3>
				<p className="text-xs text-muted-foreground mt-1">按类型查看逻辑函数定义</p>
			</div> */}
			<div className="flex-1 overflow-auto">
				{hasFunctions ? (
					<div className="p-2 space-y-4">
						{sections.map((section) => {
							if (section.items.length === 0) return null
							return (
								<div key={section.kind} className="space-y-2">
									<div className="px-2 text-xs font-medium text-muted-foreground">
										{KIND_LABELS[section.kind]?.section ?? section.kind}
									</div>
									<div className="space-y-1">
										{section.items.map((item) => {
											const isSelected = selectedFuncName === item.funcName
											return (
												<button
													key={item.funcName}
													type="button"
													onClick={() => onSelect(item.funcName)}
													className={cn(
														"w-full text-left rounded-md px-3 py-2 transition-colors",
														isSelected
															? "bg-primary text-primary-foreground shadow-sm"
															: "hover:bg-accent",
													)}
												>
													<div className="flex items-center justify-between gap-2">
														<span
															className={cn(
																"truncate text-sm font-medium",
																isSelected ? "text-primary-foreground" : undefined,
															)}
														>
															{item.name}
														</span>
														<Badge variant={isSelected ? "secondary" : "outline"} className="text-[10px] uppercase">
															{KIND_LABELS[item.logicKind]?.badge ?? item.logicKind}
														</Badge>
													</div>
													<p
														className={cn(
															"truncate text-xs",
															isSelected ? "text-primary-foreground/90" : "text-muted-foreground",
														)}
													>
														{item.funcName}
													</p>
												</button>
											)
										})}
									</div>
								</div>
							)
						})}
					</div>
				) : (
					<div className="h-full flex items-center justify-center px-4 text-xs text-muted-foreground text-center">
						暂无函数定义，点击下方按钮创建。
					</div>
				)}
			</div>
			<div className="p-3 border-t">
				<Button onClick={onCreate} className="w-full" size="sm" variant="outline">
					<Plus className="mr-2 h-4 w-4" />
					新增函数
				</Button>
			</div>
		</div>
	)
}
