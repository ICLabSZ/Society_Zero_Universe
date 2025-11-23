/** @format */

import { Badge } from "@/components/ui/badge"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table"
import type { LogicFunction, LogicParameter } from "@/app/dashboard/pro/types/logics"

const LOGIC_KIND_LABELS: Record<string, string> = {
	rule: "Rule",
	behavior: "Behavior",
	action: "Action",
	fov: "FOV",
	selector: "Selector",
}

function formatList(list?: string[] | string): string {
	if (!list) return "-"
	if (Array.isArray(list)) {
		return list.length ? list.join(", ") : "-"
	}
	return String(list)
}

interface LogicFunctionDetailProps {
	selectedFunction: LogicFunction | null
}

export function LogicFunctionDetail({ selectedFunction }: LogicFunctionDetailProps) {
	if (!selectedFunction) {
		return <p className="text-sm text-muted-foreground">请选择一个函数以查看详情。</p>
	}

	return (
		<div className="space-y-4">
			<div className="flex flex-wrap items-center gap-2">
				<h3 className="text-lg font-medium">{selectedFunction.name}</h3>
				<Badge variant="outline">
					{LOGIC_KIND_LABELS[selectedFunction.logicKind] ?? selectedFunction.logicKind}
				</Badge>
				{selectedFunction.isAsync && <Badge variant="secondary">async</Badge>}
				{selectedFunction.tags.map((tag) => (
					<Badge key={tag} variant="secondary">
						{tag}
					</Badge>
				))}
			</div>
			<p className="text-sm text-muted-foreground">
				{selectedFunction.description || "暂无描述"}
			</p>
			<div className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
				<div>
					函数名：<span className="font-mono text-xs">{selectedFunction.funcName}</span>
				</div>
				<div>环境限定：{formatList(selectedFunction.targetEnvType)}</div>
				{selectedFunction.logicKind === "behavior" && (
					<div>Agent 限定：{formatList(selectedFunction.targetAgentType)}</div>
				)}
				<div>
					源码中所在位置：{selectedFunction.startLine ?? "?"} - {selectedFunction.endLine ?? "?"}
				</div>
			</div>
			{selectedFunction.parameters.length > 0 ? (
				<div className="overflow-x-auto">
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead className="whitespace-nowrap">参数</TableHead>
								<TableHead className="whitespace-nowrap">类型</TableHead>
								<TableHead className="whitespace-nowrap">可选</TableHead>
								<TableHead className="whitespace-nowrap">默认值</TableHead>
								<TableHead className="whitespace-nowrap">说明</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{selectedFunction.parameters.map((param: LogicParameter) => (
								<TableRow key={param.name}>
									<TableCell className="font-mono text-xs whitespace-nowrap">{param.name}</TableCell>
									<TableCell className="font-mono text-xs whitespace-nowrap">{param.type}</TableCell>
									<TableCell className="whitespace-nowrap">{param.optional ? "是" : "否"}</TableCell>
									<TableCell className="text-xs whitespace-nowrap">
										{param.default === undefined ? "-" : String(param.default)}
									</TableCell>
									<TableCell className="text-xs text-muted-foreground">
										{param.description || ""}
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</div>
			) : (
				<p className="text-xs text-muted-foreground">该函数暂无对外暴露的参数。</p>
			)}
			{selectedFunction.source && (
				<div className="rounded-md bg-muted p-3">
					<p className="text-xs font-semibold mb-2">源码片段</p>
					<pre className="text-xs whitespace-pre-wrap font-mono overflow-x-auto">
						{selectedFunction.source}
					</pre>
				</div>
			)}
		</div>
	)
}
