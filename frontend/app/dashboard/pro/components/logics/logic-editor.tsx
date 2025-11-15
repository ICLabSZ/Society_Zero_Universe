/** @format */

"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { LogicCodeEditor } from "@/app/dashboard/pro/components/logics/logic-code-editor"
import { ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { useEventBus } from "@/app/dashboard/pro/components/core/event-bus"
import { useToast } from "@/hooks/use-toast"
import { LogicFunctionDetail } from "./logic-function-detail"
import { LogicFunctionCard } from "./logic-function-card"
import type {
	LogicFunction,
	LogicKind,
	LogicModuleDetail,
	LogicModuleSummary,
} from "@/app/dashboard/pro/types/logics"

interface ModuleInfoPayload {
	displayName: string
	description: string
	tags: string[]
}

interface CreateFunctionPayload {
	logicKind: LogicKind
	functionName: string
	displayName?: string
	description?: string
	docstring?: string
	tags?: string[]
	targetEnvType?: string[]
	targetAgentType?: string[]
	parameters: string
	isAsync: boolean
	body?: string
}

interface LogicEditorProps {
	module: LogicModuleDetail
	modules: LogicModuleSummary[]
	isLoading: boolean
	onSelectModule: (moduleName: string) => void
	onSaveInfo: (payload: ModuleInfoPayload) => Promise<void>
	onSaveSource: (nextCode: string) => Promise<void>
	onCreateFunction: (payload: CreateFunctionPayload) => Promise<LogicModuleDetail>
	onInjectMagicContext: (module: LogicModuleDetail) => Promise<void>
}

interface FunctionFormState {
	logicKind: LogicKind
	functionName: string
	displayName: string
	description: string
	docstring: string
	tags: string
	targetEnvType: string
	targetAgentType: string
	parameters: string
	isAsync: boolean
	body: string
}

const defaultFunctionForm: FunctionFormState = {
	logicKind: "rule",
	functionName: "",
	displayName: "",
	description: "",
	docstring: "",
	tags: "",
	targetEnvType: "",
	targetAgentType: "",
	parameters: "env, agent_set",
	isAsync: true,
	body: "# TODO: 填写逻辑实现\nreturn True",
}

const LOGIC_KIND_ORDER: LogicKind[] = ["rule", "behavior", "action", "fov", "selector"]

const LOGIC_KIND_META: Record<
	LogicKind,
	{
		group: string
		badge: string
	}
> = {
	rule: {
		group: "规则",
		badge: "Rule",
	},
	behavior: {
		group: "行为",
		badge: "Behavior",
	},
	action: {
		group: "动作",
		badge: "Action",
	},
	fov: {
		group: "视野",
		badge: "FOV",
	},
	selector: {
		group: "选择器",
		badge: "Selector",
	},
}

const CREATE_FUNCTION_OPTIONS: Array<{ value: LogicKind; label: string }> = [
	{ value: "rule", label: "Rule" },
	{ value: "behavior", label: "Behavior" },
	{ value: "action", label: "Action" },
	{ value: "fov", label: "FOV" },
	{ value: "selector", label: "Selector" },
]

function splitCommaSeparated(value: string): string[] {
	return value
		.split(",")
		.map((item) => item.trim())
		.filter((item) => item.length > 0)
}

function formatList(list?: string[] | string): string {
	if (!list) return "-"
	if (Array.isArray(list)) {
		return list.length ? list.join(", ") : "-"
	}
	return String(list)
}

export function LogicEditor({
	module,
	modules,
	isLoading,
	onSelectModule,
	onSaveInfo,
	onSaveSource,
	onCreateFunction,
	onInjectMagicContext,
}: LogicEditorProps) {
	const [displayName, setDisplayName] = useState(module.metadata.displayName)
	const [description, setDescription] = useState(module.metadata.description)
	const [tagsInput, setTagsInput] = useState(module.metadata.tags.join(", "))
	const [code, setCode] = useState(module.code)
	const [activeTab, setActiveTab] = useState("info")
	const [isSavingInfo, setIsSavingInfo] = useState(false)
	const [isSavingSource, setIsSavingSource] = useState(false)
	const [selectedFuncName, setSelectedFuncName] = useState<string | null>(
		module.functions[0]?.funcName ?? null,
	)
	const [showCreateFunctionDialog, setShowCreateFunctionDialog] = useState(false)
	const [functionForm, setFunctionForm] = useState<FunctionFormState>(defaultFunctionForm)
	const [isInjectingMagic, setIsInjectingMagic] = useState(false)
	const [selectedFunctionForDetail, setSelectedFunctionForDetail] = useState<LogicFunction | null>(null)
	const [isDetailViewOpen, setIsDetailViewOpen] = useState(false)
	const eventBus = useEventBus()
  const { toast } = useToast()

	const handleCardClick = (fn: LogicFunction) => {
		setSelectedFuncName(fn.funcName)
		setSelectedFunctionForDetail(fn)
		setIsDetailViewOpen(true)
	}

	useEffect(() => {
		setDisplayName(module.metadata.displayName)
		setDescription(module.metadata.description)
		setTagsInput(module.metadata.tags.join(", "))
		setCode(module.code)
		if (module.functions.length > 0) {
			setSelectedFuncName((prev) => prev ?? module.functions[0].funcName)
		} else {
			setSelectedFuncName(null)
		}
	}, [module])

	const selectedFunction: LogicFunction | null = useMemo(() => {
		if (!selectedFuncName) return module.functions[0] ?? null
		return module.functions.find((fn) => fn.funcName === selectedFuncName) ?? module.functions[0] ?? null
	}, [module.functions, selectedFuncName])

	const publicFunctions = useMemo<LogicFunction[]>(() => {
		return module.functions.map((fn) => ({
			...fn,
			parameters: fn.parameters.filter((param) => !param.isInjected),
		}))
	}, [module.functions])

	const functionGroups = useMemo(() => {
		const grouped = new Map<LogicKind | string, LogicFunction[]>()
		for (const fn of publicFunctions) {
			const key = fn.logicKind ?? "unknown"
			const list = grouped.get(key) ?? []
			list.push(fn)
			grouped.set(key, list)
		}

		const knownOrder = LOGIC_KIND_ORDER.filter((kind) => grouped.has(kind))
		const dynamicKinds = Array.from(grouped.keys()).filter(
			(kind): kind is string => !LOGIC_KIND_ORDER.includes(kind as LogicKind),
		)

		return [...knownOrder, ...dynamicKinds].map((kind) => ({
			kind,
			label: kind in LOGIC_KIND_META ? LOGIC_KIND_META[kind as LogicKind].group : String(kind),
			items: grouped.get(kind) ?? [],
		}))
	}, [publicFunctions])

	const handleSaveInfo = async () => {
		setIsSavingInfo(true)
		const tags = splitCommaSeparated(tagsInput)
		try {
			await onSaveInfo({
				displayName: displayName.trim() || module.moduleName,
				description: description.trim(),
				tags,
			})
		} finally {
			setIsSavingInfo(false)
		}
	}

	const handleSaveSource = async () => {
		setIsSavingSource(true)
		try {
			await onSaveSource(code)
		} finally {
			setIsSavingSource(false)
		}
	}

	const handleResetInfo = () => {
		setDisplayName(module.metadata.displayName)
		setDescription(module.metadata.description)
		setTagsInput(module.metadata.tags.join(", "))
	}

	const handleOpenFunctionDialog = () => {
		setFunctionForm(defaultFunctionForm)
		setShowCreateFunctionDialog(true)
	}

	const handleCreateFunction = async () => {
		if (!functionForm.functionName.trim()) return
		try {
			const result = await onCreateFunction({
				logicKind: functionForm.logicKind,
				functionName: functionForm.functionName.trim(),
				displayName: functionForm.displayName.trim() || undefined,
				description: functionForm.description.trim() || undefined,
				docstring: functionForm.docstring.trim() || undefined,
				tags: splitCommaSeparated(functionForm.tags),
				targetEnvType: splitCommaSeparated(functionForm.targetEnvType),
				targetAgentType:
					functionForm.logicKind === "behavior"
						? splitCommaSeparated(functionForm.targetAgentType)
						: undefined,
				parameters: functionForm.parameters.trim() || "env, agent_set",
				isAsync: functionForm.isAsync,
				body: functionForm.body,
			})
			setShowCreateFunctionDialog(false)
			if (result.functions.length > 0) {
				const newlyAdded = result.functions.find(
					(fn) => fn.funcName === functionForm.functionName.trim(),
				)
				setSelectedFuncName(newlyAdded?.funcName ?? result.functions[result.functions.length - 1].funcName)
			}
		} catch (error) {
			console.error("Failed to create logic function", error)
		}
	}

	const handleMagicButtonClick = useCallback(async () => {
		if (isInjectingMagic) return
		setIsInjectingMagic(true)
    // 简单节流：避免短时间内重复注入
    const now = Date.now()
    ;(handleMagicButtonClick as any)._last = (handleMagicButtonClick as any)._last ?? 0
    if (now - (handleMagicButtonClick as any)._last < 800) return
    ;(handleMagicButtonClick as any)._last = now

    try {
        // Optimistic UI：先提示并聚焦，再异步注入
        eventBus.emit("ui:ensure-cockpit-open")
        eventBus.emit("logic:magic-context", {
            moduleName: module.moduleName,
            displayName: module.metadata.displayName || module.moduleName,
        })
        await onInjectMagicContext(module)
    } catch (error) {
        console.error("Failed to inject logic context", error)
        toast({ variant: "destructive", description: "上下文注入失败，请稍后重试。" })
    } finally {
        setIsInjectingMagic(false)
    }
	}, [eventBus, module, onInjectMagicContext, isInjectingMagic])

	return (
		<div className="h-full flex flex-col p-6 space-y-6">
			{/* Header */}
			<div className="flex items-center justify-between gap-4">
				<div>
					<h2 className="text-2xl font-bold">控制逻辑</h2>
					<p className="text-muted-foreground text-sm">
						控制模拟空间的规则及智能体的行为等
					</p>
				</div>
			</div>
				<div className="flex flex-col md:flex-row md:items-center gap-4 pt-2 mb-2">
					<div className="flex items-center gap-2">
						<Label htmlFor="logic-module-selector">当前控制逻辑模块:</Label>
						<Select
							value={module.moduleName || ""}
							onValueChange={(value) => {
								if (value) {
									onSelectModule(value)
								}
							}}
						>
							<SelectTrigger id="logic-module-selector" className="w-64">
								<SelectValue placeholder="选择模块" />
							</SelectTrigger>
							<SelectContent>
								{modules.map((m) => (
									<SelectItem key={m.moduleName} value={m.moduleName}>
										{m.displayName || m.moduleName}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<div className="text-sm text-muted-foreground flex-1">
						{module.metadata.description || "暂无描述"}
					</div>
				</div>
				<ResizablePanelGroup direction="horizontal" className="flex-1 overflow-hidden">
				<ResizablePanel>
					<Tabs value={activeTab} onValueChange={setActiveTab} className="flex h-full flex-col overflow-hidden space-y-6 p-6">

						<div className="border-b px-6 py-2 flex items-center justify-between">
							<TabsList>
								<TabsTrigger value="info">说明</TabsTrigger>
								<TabsTrigger value="source">源码</TabsTrigger>
							</TabsList>
						</div>
												<TabsContent value="info" className="flex-1 overflow-auto p-6 space-y-6">
													{module.hasDivergence && (
														<Alert variant="destructive">
															<AlertTitle>元数据与源码可能不一致</AlertTitle>
															<AlertDescription>
																检测到 .json 与 .py 文件的更新时间或哈希不一致。请确认信息后保存，以保持两者同步。
															</AlertDescription>
														</Alert>
													)}
													{functionGroups.length > 0 ? (
														<div className="space-y-6">
															{functionGroups.map((group) => {
																if (group.items.length === 0) return null
																const meta = LOGIC_KIND_META[group.kind as LogicKind]
																return (
																	<div key={group.kind} className="space-y-4">
																		<div className="flex items-center justify-between flex-wrap gap-2">
																			<div className="flex items-center gap-2">
																				<h3 className="text-lg font-semibold">
																					{meta?.group ?? group.label}
																				</h3>
																				{meta?.badge && (
																					<Badge variant="outline" className="uppercase text-[10px]">
																						{meta.badge}
																					</Badge>
																				)}
																			</div>
																			<span className="text-sm text-muted-foreground">
																				共 {group.items.length} 个函数
																			</span>
																		</div>
																		<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
																			{group.items.map((fn, index) => (
																				<LogicFunctionCard
																					key={fn.funcName}
																					fn={fn}
																					onClick={() => handleCardClick(fn)}
																					index={index}
																				/>
																			))}
																		</div>
																	</div>
																)
															})}
														</div>
													) : (
														<div className="text-center text-muted-foreground py-10">
															<p>该模块暂无函数。</p>
														</div>
													)}

												</TabsContent>						<TabsContent value="source" className="flex-1 flex flex-col overflow-hidden mt-0 data-[state=inactive]:hidden">

							<div className="flex-1 relative">
								<div className="absolute inset-0 overflow-auto">
									<LogicCodeEditor
										value={code}
										onChange={(next) => setCode(next)}
									/>
								</div>
							</div>
						</TabsContent>
					</Tabs>
				</ResizablePanel>
			</ResizablePanelGroup>

			<Dialog open={isDetailViewOpen} onOpenChange={setIsDetailViewOpen}>
				<DialogContent className="max-w-3xl max-h-[80vh] flex flex-col bg-slate-100 dark:bg-gray-800">
					<DialogHeader>
						<DialogTitle>{selectedFunctionForDetail?.displayName || "函数详情"}</DialogTitle>
					</DialogHeader>
					<div className="flex-1 overflow-auto p-1">
						<LogicFunctionDetail selectedFunction={selectedFunctionForDetail} />
					</div>
				</DialogContent>
			</Dialog>

			<Dialog open={showCreateFunctionDialog} onOpenChange={setShowCreateFunctionDialog}>
				<DialogContent className="max-w-2xl">
					<DialogHeader>
						<DialogTitle>新增 Logic 函数</DialogTitle>
						<DialogDescription>
							通过选择装饰器类型与函数签名，快速向模块追加一段新的逻辑实现。
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-4 py-2">
						<div className="grid gap-3 md:grid-cols-2">
							<div className="space-y-2">
								<Label>装饰器类型</Label>
								<Select
									value={functionForm.logicKind}
									onValueChange={(value: LogicKind) =>
										setFunctionForm((prev) => ({ ...prev, logicKind: value }))
									}
								>
									<SelectTrigger>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{CREATE_FUNCTION_OPTIONS.map((option) => (
											<SelectItem key={option.value} value={option.value}>
												{option.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</div>
							<div className="space-y-2">
								<Label>函数名</Label>
								<Input
									placeholder="例如: check_participation"
									value={functionForm.functionName}
									onChange={(event) =>
										setFunctionForm((prev) => ({ ...prev, functionName: event.target.value }))
									}
								/>
							</div>
						</div>
						<div className="grid gap-3 md:grid-cols-2">
							<div className="space-y-2">
								<Label>显示名称（可选）</Label>
								<Input
									placeholder="用户可读的标题"
									value={functionForm.displayName}
									onChange={(event) =>
										setFunctionForm((prev) => ({ ...prev, displayName: event.target.value }))
									}
								/>
							</div>
							<div className="space-y-2">
								<Label>标签（逗号分隔）</Label>
								<Input
									placeholder="规则标签"
									value={functionForm.tags}
									onChange={(event) =>
										setFunctionForm((prev) => ({ ...prev, tags: event.target.value }))
									}
								/>
							</div>
						</div>
						<div className="space-y-2">
							<Label>描述（可选）</Label>
							<Textarea
								placeholder="用于装饰器 description 的文字"
								value={functionForm.description}
								onChange={(event) =>
									setFunctionForm((prev) => ({ ...prev, description: event.target.value }))
								}
								rows={3}
							/>
						</div>
						<div className="space-y-2">
							<Label>Docstring（可选）</Label>
							<Textarea
								placeholder="用于函数内部的三引号注释"
								value={functionForm.docstring}
								onChange={(event) =>
									setFunctionForm((prev) => ({ ...prev, docstring: event.target.value }))
								}
								rows={3}
							/>
						</div>
						<div className="grid gap-3 md:grid-cols-2">
							<div className="space-y-2">
								<Label>参数列表</Label>
								<Input
									placeholder="例如: env, agent_set"
									value={functionForm.parameters}
									onChange={(event) =>
										setFunctionForm((prev) => ({ ...prev, parameters: event.target.value }))
									}
								/>
							</div>
							<div className="space-y-2">
								<Label>是否 async</Label>
								<div className="flex items-center gap-2 rounded-md border px-3 py-2">
									<Switch
										checked={functionForm.isAsync}
										onCheckedChange={(checked) =>
											setFunctionForm((prev) => ({ ...prev, isAsync: checked }))
										}
									/>
									<span className="text-sm text-muted-foreground">使用 async def</span>
								</div>
							</div>
						</div>
						<div className="grid gap-3 md:grid-cols-2">
							<div className="space-y-2">
								<Label>适配环境（可选）</Label>
								<Input
									placeholder="例如: social_network"
									value={functionForm.targetEnvType}
									onChange={(event) =>
										setFunctionForm((prev) => ({ ...prev, targetEnvType: event.target.value }))
									}
								/>
							</div>
							<div className="space-y-2">
								<Label>适配 Agent（仅 Behavior）</Label>
								<Input
									placeholder="例如: persona"
									disabled={functionForm.logicKind !== "behavior"}
									value={functionForm.targetAgentType}
									onChange={(event) =>
										setFunctionForm((prev) => ({ ...prev, targetAgentType: event.target.value }))
									}
								/>
							</div>
						</div>
						<div className="space-y-2">
							<Label>函数主体</Label>
							<Textarea
								className="font-mono text-sm min-h-[160px]"
								value={functionForm.body}
								onChange={(event) =>
									setFunctionForm((prev) => ({ ...prev, body: event.target.value }))
								}
							/>
						</div>
					</div>
					<DialogFooter>
						<Button variant="outline" onClick={() => setShowCreateFunctionDialog(false)}>
							取消
						</Button>
						<Button onClick={handleCreateFunction} disabled={!functionForm.functionName.trim()}>
							添加函数
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	)
}
