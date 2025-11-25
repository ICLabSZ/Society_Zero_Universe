/** @format */

"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useEventBus } from "@/app/dashboard/pro/components/core/event-bus"
import { LogicsList } from "@/app/dashboard/pro/components/logics/logics-list"
import { LogicEditor } from "@/app/dashboard/pro/components/logics/logic-editor"
import { LogicsProcessingOverlay } from "@/app/dashboard/pro/components/logics/processing-overlay"
import { useLogicsState } from "@/hooks/use-logics-state"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"

interface LogicHighlightInfo {
    resourceId: string | null
    paths: string[]
    message: string
}

const LOGIC_HIGHLIGHT_CLEAR_DELAY = 4000

function formatLogicHighlightMessage(paths: string[]): string {
    if (paths.length === 0) return ""
    const parts = paths.map((p) => {
        if (p.startsWith("lines:L")) {
            const seg = p.replace(/^lines:L/, "")
            return `变更行段 ${seg}`
        }
        return p
    })
    return parts.join("、")
}

const DEFAULT_TEMPLATE = `from libs.agent import logic\n\n@logic.rule(name="Sample Rule", description="请填写规则说明")\nasync def sample_rule(env, agent_set):\n    \"\"\"请在此处描述逻辑。\n\n    Args:\n        env: EnvironmentAPI 注入环境操作接口\n        agent_set: AgentSetAPI 注入智能体集合接口\n    \"\"\"\n    return True\n`

function normalizeTags(input: string): string[] {
	return input
		.split(",")
		.map((item) => item.trim())
		.filter((item) => item.length > 0)
}

function nextCopyModuleName(existing: string[], base: string): string {
	let candidate = `${base}_copy`
	let index = 2
	while (existing.includes(candidate)) {
		candidate = `${base}_copy_${index}`
		index += 1
	}
	return candidate
}

export function LogicsView() {
	const {
		modules,
		currentModule,
		isLoading,
		error,
		loadModules,
		selectModule,
		createModule,
		updateModuleSource,
		updateModuleMetadata,
		createFunction,
		duplicateModule,
		deleteModule,
		setCurrentModule,
		injectMagicContext,
	} = useLogicsState()

	const [view, setView] = useState<"list" | "editor">("list")
	const [userRequestedList, setUserRequestedList] = useState(false)
	const eventBus = useEventBus()

	const [showCreateDialog, setShowCreateDialog] = useState(false)
	const [showEditDialog, setShowEditDialog] = useState(false)
	const [showDuplicateDialog, setShowDuplicateDialog] = useState(false)

	const [createForm, setCreateForm] = useState({
		moduleName: "",
		displayName: "",
		description: "",
		tags: "",
		code: DEFAULT_TEMPLATE,
	})
	const [editForm, setEditForm] = useState({
		displayName: "",
		description: "",
		tags: "",
	})
	const [duplicateForm, setDuplicateForm] = useState({
		moduleName: "",
		displayName: "",
		description: "",
	})
	const [editingModuleName, setEditingModuleName] = useState<string | null>(null)
	const [duplicatingModuleName, setDuplicatingModuleName] = useState<string | null>(null)

	const moduleNameList = useMemo(
		() => modules.map((item) => item.moduleName),
		[modules],
	)

	const openModule = useCallback(
		async (moduleName: string) => {
			const detail = await selectModule(moduleName)
			if (detail) {
				setView("editor")
				setUserRequestedList(false)
			}
			return detail
		},
		[selectModule],
	)

	const handleSelectModule = async (moduleName: string) => {
		await openModule(moduleName)
	}

	// 监听来自插件的聚焦事件，自动打开对应模块
	useEffect(() => {
		const off = eventBus.on(
			"logics:focus",
			(data: { resourceId?: string } | undefined) => {
				const moduleName = data?.resourceId
				if (moduleName) {
					void openModule(moduleName)
				}
			},
		)
		return off
	}, [eventBus, openModule])

	const [highlightInfo, setHighlightInfo] = useState<LogicHighlightInfo | null>(null)

	useEffect(() => {
		if (userRequestedList) return

		// 如果没有模块，确保显示列表视图
		if (modules.length === 0) {
			if (view === "editor") {
				console.log("LogicsView: No modules available, switching to list view")
				setView("list")
			}
			return
		}

		const currentModuleName = currentModule?.moduleName ?? null
		const hasCurrentModuleLoaded =
			currentModuleName !== null && modules.some((item) => item.moduleName === currentModuleName)

		// 如果当前已经在编辑器中且有当前模块，且模块已加载，则不需要重新选择
		if (view === "editor" && currentModule && hasCurrentModuleLoaded) {
			return
		}

		// 如果在列表视图但有模块，且用户没有明确选择列表视图，自动切换到编辑器并选择第一个模块
		if (view === "list" && !userRequestedList && modules.length > 0) {
			const targetModuleName = modules[0]?.moduleName
			if (targetModuleName) {
				console.log("LogicsView: Auto-switching to editor and selecting first module:", targetModuleName)
				setView("editor")
				void openModule(targetModuleName)
			}
		}

		// 如果在编辑器视图但没有当前模块，或者当前模块不在模块列表中，自动选择第一个
		if (view === "editor" && (!currentModule || !hasCurrentModuleLoaded)) {
			const targetModuleName = modules[0]?.moduleName
			if (targetModuleName) {
				console.log("LogicsView: Auto-selecting first module:", targetModuleName)
				void openModule(targetModuleName)
			} else {
				// 如果没有可选择的模块，切换回列表视图
				console.log("LogicsView: No selectable modules, switching to list view")
				setView("list")
			}
		}
	}, [modules, currentModule, userRequestedList, openModule, view])

	useEffect(() => {
		const off = eventBus.on(
			"logics:highlight",
			(
				data:
					| {
						resourceId?: string
						changedPaths?: string[]
					}
					| undefined
			) => {
				const targetId = data?.resourceId
				if (targetId) {
					void openModule(targetId)
				}
				if (Array.isArray(data?.changedPaths) && data.changedPaths.length > 0) {
					setHighlightInfo({
						resourceId: targetId ?? null,
						paths: data.changedPaths,
						message: formatLogicHighlightMessage(data.changedPaths),
					})
				}
			}
		)
		return off
	}, [eventBus, openModule])

	useEffect(() => {
		if (!highlightInfo) return
		const timer = window.setTimeout(() => setHighlightInfo(null), LOGIC_HIGHLIGHT_CLEAR_DELAY)
		return () => window.clearTimeout(timer)
	}, [highlightInfo])


	const openCreateDialog = () => {
		setCreateForm({
			moduleName: "",
			displayName: "",
			description: "",
			tags: "",
			code: DEFAULT_TEMPLATE,
		})
		setShowCreateDialog(true)
	}

	const submitCreate = async () => {
		const moduleName = createForm.moduleName.trim()
		if (!moduleName) return
		try {
			await createModule({
				moduleName,
				code: createForm.code,
				displayName: createForm.displayName.trim() || undefined,
				description: createForm.description.trim(),
				tags: normalizeTags(createForm.tags),
			})
			setShowCreateDialog(false)
			setCreateForm({
				moduleName: "",
				displayName: "",
				description: "",
				tags: "",
				code: DEFAULT_TEMPLATE,
			})
			setView("editor")
		} catch (err) {
			console.error("Failed to create logic module", err)
		}
	}

	const openEditDialog = (moduleName: string) => {
		const target = modules.find((item) => item.moduleName === moduleName)
		if (!target) {
			return
		}
		setEditingModuleName(moduleName)
		setEditForm({
			displayName: target.displayName,
			description: target.description,
			tags: target.tags.join(", "),
		})
		setShowEditDialog(true)
	}

	const submitEdit = async () => {
		if (!editingModuleName) return
		try {
			await updateModuleMetadata(editingModuleName, {
				displayName: editForm.displayName.trim() || editingModuleName,
				description: editForm.description.trim(),
				tags: normalizeTags(editForm.tags),
			})
			setShowEditDialog(false)
			setEditingModuleName(null)
		} catch (err) {
			console.error("Failed to update logic metadata", err)
		}
	}

	const openDuplicateDialog = (moduleName: string) => {
		const target = modules.find((item) => item.moduleName === moduleName)
		if (!target) {
			return
		}
		const suggestedName = nextCopyModuleName(moduleNameList, moduleName)
		setDuplicatingModuleName(moduleName)
		setDuplicateForm({
			moduleName: suggestedName,
			displayName: `${target.displayName} (副本)`,
			description: target.description,
		})
		setShowDuplicateDialog(true)
	}

	const submitDuplicate = async () => {
		if (!duplicatingModuleName) return
		const moduleName = duplicateForm.moduleName.trim()
		if (!moduleName) return
		try {
			await duplicateModule({
				sourceModuleName: duplicatingModuleName,
				moduleName,
				displayName: duplicateForm.displayName.trim() || undefined,
				description: duplicateForm.description.trim(),
			})
			setShowDuplicateDialog(false)
			setDuplicatingModuleName(null)
			setView("editor")
		} catch (err) {
			console.error("Failed to duplicate logic module", err)
		}
	}

	const performDeleteModule = async (moduleName: string) => {
		await deleteModule(moduleName)
		if (currentModule?.moduleName === moduleName) {
			setCurrentModule(null)
			setView("list")
		}
		await loadModules()
	}

	const handleDeleteModule = async (moduleName: string) => {
		if (!window.confirm(`确定要删除模块 ${moduleName} 吗？此操作不可撤销。`)) {
			return
		}
		try {
			await performDeleteModule(moduleName)
		} catch (err) {
			console.error("Failed to delete logic module", err)
		}
	}


	return (
		<div className="h-full flex flex-col bg-background">
			<div className="px-3 sm:px-6 pt-6 pb-2 flex-shrink-0">
				<div>
					<h2 className="text-2xl font-bold">控制逻辑（Logics）</h2>
					<p className="text-muted-foreground text-sm">模拟实验中对智能体和模拟空间设定的规则</p>
				</div>
			</div>

			<LogicsProcessingOverlay />
			{error && (
				<div className="px-3 sm:px-6 pt-2 pb-4 flex-shrink-0">
					<Alert variant="destructive">
						<AlertTitle>操作失败</AlertTitle>
						<AlertDescription>{error.message}</AlertDescription>
					</Alert>
				</div>
			)}

			<div className="flex-1 min-h-0 overflow-auto overflow-x-auto">
				{view === "list" && (
					<>
						<LogicsList
							modules={modules}
							isLoading={isLoading}
							onCreate={openCreateDialog}
							onOpen={handleSelectModule}
						/>

						<Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
						<DialogContent className="max-w-lg w-[85vw] max-w-[85vw] max-h-[80vh] flex flex-col">
							<DialogHeader>
								<DialogTitle>新建 Logic 模块</DialogTitle>
								<DialogDescription>
									为 Logic 模块指定唯一的 Python 文件名以及初始说明。
								</DialogDescription>
							</DialogHeader>
							<div className="space-y-4 py-2 flex-1 overflow-y-auto min-h-0">
								<div className="space-y-2">
									<Label htmlFor="logic-module-name">模块名称</Label>
									<Input
										id="logic-module-name"
										placeholder="例如 community_rule"
										value={createForm.moduleName}
										onChange={(event) =>
											setCreateForm((prev) => ({ ...prev, moduleName: event.target.value }))
										}
									/>
								</div>
								<div className="grid gap-3 md:grid-cols-2">
									<div className="space-y-2">
										<Label htmlFor="logic-display-name">显示名称</Label>
										<Input
											id="logic-display-name"
											placeholder="例如 社区参与度规则"
											value={createForm.displayName}
											onChange={(event) =>
												setCreateForm((prev) => ({ ...prev, displayName: event.target.value }))
											}
										/>
									</div>
									<div className="space-y-2">
										<Label htmlFor="logic-tags">标签（可选）</Label>
										<Input
											id="logic-tags"
											placeholder="例如 rule,metrics"
											value={createForm.tags}
											onChange={(event) =>
												setCreateForm((prev) => ({ ...prev, tags: event.target.value }))
											}
										/>
									</div>
								</div>
								<div className="space-y-2">
									<Label htmlFor="logic-description">说明</Label>
									<Textarea
										id="logic-description"
										placeholder="描述该 Logic 的用途..."
										value={createForm.description}
										onChange={(event) =>
											setCreateForm((prev) => ({ ...prev, description: event.target.value }))
										}
										rows={4}
									/>
								</div>
								<div className="space-y-2">
									<Label htmlFor="logic-code">初始源码</Label>
									<Textarea
										id="logic-code"
										className="font-mono text-sm min-h-[240px]"
										value={createForm.code}
										onChange={(event) =>
											setCreateForm((prev) => ({ ...prev, code: event.target.value }))
										}
									/>
								</div>
							</div>
							<DialogFooter>
								<Button variant="outline" onClick={() => setShowCreateDialog(false)}>
									取消
								</Button>
								<Button onClick={submitCreate} disabled={!createForm.moduleName.trim()}>
									创建
								</Button>
							</DialogFooter>
						</DialogContent>
					</Dialog>

					<Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
						<DialogContent>
							<DialogHeader>
								<DialogTitle>编辑模块信息</DialogTitle>
								<DialogDescription>
									更新显示名称、说明与标签，修改后会同步至 JSON 元数据。
								</DialogDescription>
							</DialogHeader>
							<div className="space-y-4 py-2">
								<div className="space-y-2">
									<Label htmlFor="edit-display-name">显示名称</Label>
									<Input
										id="edit-display-name"
										value={editForm.displayName}
										onChange={(event) =>
											setEditForm((prev) => ({ ...prev, displayName: event.target.value }))
										}
									/>
								</div>
								<div className="space-y-2">
									<Label htmlFor="edit-tags">标签（逗号分隔）</Label>
									<Input
										id="edit-tags"
										value={editForm.tags}
										onChange={(event) =>
											setEditForm((prev) => ({ ...prev, tags: event.target.value }))
										}
									/>
								</div>
								<div className="space-y-2">
									<Label htmlFor="edit-description">说明</Label>
									<Textarea
										id="edit-description"
										value={editForm.description}
										onChange={(event) =>
											setEditForm((prev) => ({ ...prev, description: event.target.value }))
										}
										rows={4}
									/>
								</div>
							</div>
							<DialogFooter>
								<Button variant="outline" onClick={() => setShowEditDialog(false)}>
									取消
								</Button>
								<Button onClick={submitEdit} disabled={!editingModuleName}>
									保存
								</Button>
							</DialogFooter>
						</DialogContent>
					</Dialog>

					<Dialog open={showDuplicateDialog} onOpenChange={setShowDuplicateDialog}>
						<DialogContent>
							<DialogHeader>
								<DialogTitle>复制 Logic 模块</DialogTitle>
								<DialogDescription>
									将源模块的源码与元数据复制为新的模块，请指定新的名称和说明。
								</DialogDescription>
							</DialogHeader>
							<div className="space-y-4 py-2">
								<div className="space-y-2">
									<Label htmlFor="duplicate-module-name">新模块名称</Label>
									<Input
										id="duplicate-module-name"
										value={duplicateForm.moduleName}
										onChange={(event) =>
											setDuplicateForm((prev) => ({ ...prev, moduleName: event.target.value }))
										}
									/>
								</div>
								<div className="space-y-2">
									<Label htmlFor="duplicate-display-name">显示名称</Label>
									<Input
										id="duplicate-display-name"
										value={duplicateForm.displayName}
										onChange={(event) =>
											setDuplicateForm((prev) => ({ ...prev, displayName: event.target.value }))
										}
									/>
								</div>
								<div className="space-y-2">
									<Label htmlFor="duplicate-description">说明</Label>
									<Textarea
										id="duplicate-description"
										value={duplicateForm.description}
										onChange={(event) =>
											setDuplicateForm((prev) => ({ ...prev, description: event.target.value }))
										}
										rows={4}
									/>
								</div>
							</div>
							<DialogFooter>
								<Button variant="outline" onClick={() => setShowDuplicateDialog(false)}>
									取消
								</Button>
								<Button onClick={submitDuplicate} disabled={!duplicateForm.moduleName.trim()}>
									复制
								</Button>
							</DialogFooter>
						</DialogContent>
					</Dialog>
				</>
			)}

			{view === "editor" && currentModule && (
				<div className="h-full overflow-auto">
					{highlightInfo && (
						<Alert className="mx-6 mb-2">
							<AlertTitle>已更新</AlertTitle>
							<AlertDescription>{highlightInfo.message}</AlertDescription>
						</Alert>
					)}
					<LogicEditor
						module={currentModule}
						modules={modules}
						isLoading={isLoading}
						onSelectModule={openModule}
						onSaveInfo={async (payload) => {
							await updateModuleMetadata(currentModule.moduleName, payload)
						}}
						onSaveSource={async (nextCode) => {
							await updateModuleSource(currentModule.moduleName, currentModule.code, nextCode)
						}}
						onCreateFunction={(payload) =>
							createFunction({
								moduleName: currentModule.moduleName,
								...payload,
							})
						}
						onInjectMagicContext={injectMagicContext}
					/>
				</div>
			)}
			</div>
		</div>
	)
}
