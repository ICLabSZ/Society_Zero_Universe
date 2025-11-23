/** @format */

"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Separator } from "@/components/ui/separator"
import { Loader2, Plus, Trash2, Pencil, ShieldAlert, Settings, Cpu, User } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import {
	createModel,
	deleteModel,
	listModels,
	ModelSummary,
	updateModel,
} from "@/app/dashboard/pro/lib/api/models"

type ViewMode = "list" | "create" | "edit"

interface FormState {
	modelId: string
	name: string
	baseUrl: string
	model: string
	apiKey: string
	concurrency: string
	timeout: string
	providerType: string  // 'openai' | 'azure' | 'other'
	apiVersion: string    // Azure API version
	deploymentName: string // Azure deployment name
}

const DEFAULT_FORM: FormState = {
	modelId: "",
	name: "",
	baseUrl: "",
	model: "",
	apiKey: "",
	concurrency: "",
	timeout: "",
	providerType: "openai",  // 默认为标准OpenAI
	apiVersion: "",         // Azure特有
	deploymentName: "",     // Azure特有
}

export function ModelsView() {
	const { toast } = useToast()
	const [mode, setMode] = useState<ViewMode>("list")
	const [models, setModels] = useState<ModelSummary[]>([])
	const [loading, setLoading] = useState(false)
	const [submitting, setSubmitting] = useState(false)
	const [form, setForm] = useState<FormState>(DEFAULT_FORM)
	const [editingModelId, setEditingModelId] = useState<string>("")

	useEffect(() => {
		void refresh()
	}, [])

	// 分类模型
	const categorizedModels = useMemo(() => {
		const systemModels = models.filter(model =>
			model.modelId === "system_llm" ||
			(model.metadata?.source === "builtin")
		)

		const userModels = models.filter(model =>
			model.modelId !== "system_llm" &&
			model.metadata?.source !== "builtin"
		)

		return {
			system: systemModels,
			user: userModels,
		}
	}, [models])

	const refresh = useCallback(async () => {
		setLoading(true)
		try {
			const items = await listModels()
			setModels(items)
		} catch (error) {
			console.error(error)
			toast({
				title: "获取模型列表失败",
				description: "请检查网络或稍后重试。",
				variant: "destructive",
			})
		} finally {
			setLoading(false)
		}
	}, [toast])

	const handleStartCreate = useCallback(() => {
		setForm(DEFAULT_FORM)
		setEditingModelId("")
		setMode("create")
	}, [])

	const handleStartEdit = useCallback((item: ModelSummary) => {
		setForm({
			modelId: item.modelId,
			name: item.name,
			baseUrl: item.baseUrl,
			model: item.model,
			apiKey: "",
			concurrency: item.concurrency?.toString() ?? "",
			timeout: item.timeout?.toString() ?? "",
			providerType: (item.metadata as any)?.providerType || "openai",
			apiVersion: (item.metadata as any)?.apiVersion || "",
			deploymentName: (item.metadata as any)?.deploymentName || "",
		})
		setEditingModelId(item.modelId)
		setMode("edit")
	}, [])

	const handleDelete = useCallback(
		async (item: ModelSummary) => {
			if (item.modelId === "system_llm") {
				toast({
					title: "无法删除系统默认模型",
					description: "系统内置模型用于回退场景，不支持删除。",
					variant: "destructive",
				})
				return
			}
			const confirmed = window.confirm(`确定要删除模型「${item.name}」吗？`)
			if (!confirmed) {
				return
			}
			try {
				await deleteModel(item.modelId)
				toast({ title: "模型已删除" })
				void refresh()
			} catch (error) {
				console.error(error)
				toast({
					title: "删除失败",
					description: "请稍后重试。",
					variant: "destructive",
				})
			}
		},
		[refresh, toast],
	)

	const handleCancelForm = useCallback(() => {
		setMode("list")
		setForm(DEFAULT_FORM)
		setEditingModelId("")
	}, [])

	const handleFormChange = useCallback((field: keyof FormState, value: string) => {
		setForm((prev) => ({ ...prev, [field]: value }))
	}, [])

	const validating = useMemo(() => {
		const basicValidation = form.name.trim().length === 0 || form.baseUrl.trim().length === 0 || form.model.trim().length === 0

		// Azure特定验证
		if (form.providerType === "azure") {
			return basicValidation || form.apiVersion.trim().length === 0 || form.deploymentName.trim().length === 0
		}

		return basicValidation
	}, [form])

	const handleSubmit = useCallback(
		async (event: React.FormEvent<HTMLFormElement>) => {
			event.preventDefault()
			if (validating) {
				return
			}
			setSubmitting(true)
			try {
				const payload = {
					modelId: form.modelId.trim() || undefined,
					name: form.name.trim(),
					baseUrl: form.baseUrl.trim(),
					model: form.model.trim(),
					// 编辑模式下：空字符串表示清除API Key（传递null），非空表示设置新Key
					// 创建模式下：空字符串表示未提供Key（传递undefined）
					apiKey: mode === "edit"
						? (form.apiKey === "" ? null : (form.apiKey.trim() || undefined))
						: (form.apiKey.trim() || undefined),
					concurrency: form.concurrency ? Number(form.concurrency) : undefined,
					timeout: form.timeout ? Number(form.timeout) : undefined,
					providerType: form.providerType || "openai",
					apiVersion: form.providerType === "azure" ? form.apiVersion.trim() : undefined,
					deploymentName: form.providerType === "azure" ? form.deploymentName.trim() : undefined,
				}

				if (Number.isNaN(payload.concurrency ?? 0)) {
					throw new Error("并发配置必须为数字")
				}
				if (Number.isNaN(payload.timeout ?? 0)) {
					throw new Error("超时配置必须为数字")
				}
				if (payload.concurrency !== undefined && payload.concurrency < 1) {
					throw new Error("并发配置必须大于或等于 1")
				}
				if (payload.timeout !== undefined && payload.timeout <= 0) {
					throw new Error("超时配置必须大于 0")
				}

				if (mode === "create") {
					await createModel(payload)
					toast({ title: "模型已创建" })
				} else if (mode === "edit" && editingModelId) {
					await updateModel(editingModelId, payload)
					toast({ title: "模型已更新" })
				}

				setMode("list")
				setForm(DEFAULT_FORM)
				setEditingModelId("")
				void refresh()
			} catch (error: any) {
				console.error(error)
				const detail = error?.response?.data?.detail
				toast({
					title: "操作失败",
					description:
						typeof detail === "string"
							? detail
							: error?.message || "请稍后重试。",
					variant: "destructive",
				})
			} finally {
				setSubmitting(false)
			}
		},
		[editingModelId, form, mode, refresh, toast, validating],
	)

	const renderModelCategory = (
		title: string,
		icon: React.ReactNode,
		models: ModelSummary[],
		description: string,
		canDelete: boolean = true
	) => (
		<div className="mb-6">
			<div className="flex items-center gap-2 mb-3">
				{icon}
				<h3 className="text-lg font-semibold text-foreground">{title}</h3>
				<span className="text-sm text-muted-foreground">({models.length})</span>
			</div>
			<p className="text-sm text-muted-foreground mb-3">{description}</p>
			{models.length === 0 ? (
				<div className="text-center py-4 text-sm text-muted-foreground border border-dashed border-border rounded-lg">
					暂无模型
				</div>
			) : (
				<div className="border border-border rounded-lg overflow-hidden">
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead className="w-[140px]">名称</TableHead>
								<TableHead className="w-[160px]">Base URL</TableHead>
								<TableHead className="w-[80px]">模型</TableHead>
								<TableHead className="w-[100px]">状态</TableHead>
								<TableHead className="w-[60px] text-right pr-1">操作</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{models.map((item) => (
								<TableRow key={item.modelId}>
									<TableCell className="w-[140px] py-2">
										<div className="font-medium truncate text-sm">{item.name}</div>
										<div className="text-xs text-muted-foreground" title={item.modelId}>
											{item.modelId}
										</div>
									</TableCell>
									<TableCell className="w-[160px] text-xs truncate py-2" title={item.baseUrl}>
										{item.baseUrl}
									</TableCell>
									<TableCell className="w-[80px] text-xs truncate py-2" title={item.model}>
										{item.model}
									</TableCell>
									<TableCell className="w-[100px] py-2">
										<div className="flex items-center gap-1">
											{item.hasApiKey ? (
												<>
													<div className="w-2 h-2 bg-green-500 rounded-full"></div>
													<span className="text-xs text-green-600">已配置</span>
												</>
											) : (
												<>
													<div className="w-2 h-2 bg-yellow-500 rounded-full"></div>
													<span className="text-xs text-yellow-600">需API Key</span>
												</>
											)}
										</div>
									</TableCell>
									<TableCell className="w-[60px] flex justify-end gap-1 py-2 pr-1">
										<Button
											variant="ghost"
											size="icon"
											className="h-6 w-6"
											onClick={() => handleStartEdit(item)}
											title="编辑模型"
										>
											<Pencil className="w-3 h-3" />
										</Button>
										{canDelete && (
											<Button
												variant="ghost"
												size="icon"
												className="h-6 w-6"
												onClick={() => handleDelete(item)}
												title="删除模型"
												disabled={item.modelId === "system_llm"}
											>
												<Trash2 className="w-3 h-3 text-destructive" />
											</Button>
										)}
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</div>
			)}
		</div>
	)

	return (
		<div className="h-full flex flex-col bg-background p-6">
			{/* Header */}
			<div className="flex items-center justify-between mb-6">
				<div>
					<h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
						<Settings className="w-6 h-6" />
						我的模型
					</h1>
					<p className="text-muted-foreground mt-1">管理系统的默认模型和您自定义的LLM模型配置</p>
				</div>
			</div>

			{mode === "list" ? (
				<div className="flex flex-col gap-4 flex-1 min-h-0">
					<div className="flex items-center justify-between">
						<div className="text-sm text-muted-foreground">
							当前共有 {models.length} 个模型配置
						</div>
						<Button size="sm" onClick={handleStartCreate}>
							<Plus className="w-4 h-4 mr-1" />
							新增自定义模型
						</Button>
					</div>
					<Separator />
					<ScrollArea className="flex-1 min-h-0">
						{loading ? (
							<div className="flex items-center justify-center py-8">
								<div className="flex items-center gap-2 text-sm text-muted-foreground">
									<Loader2 className="w-4 h-4 animate-spin" />
									加载中...
								</div>
							</div>
						) : (
							<div className="space-y-6">
								{/* 系统模型 */}
								{renderModelCategory(
									"系统模型",
									<Cpu className="w-5 h-5 text-blue-500" />,
									categorizedModels.system,
									"平台内置的默认模型，用作系统回退",
									false // 系统模型不可删除
								)}

								{/* 用户模型 */}
								{renderModelCategory(
									"用户模型",
									<User className="w-5 h-5 text-green-500" />,
									categorizedModels.user,
									"您自己添加的付费模型或自定义模型配置",
									true // 用户模型可以删除
								)}
							</div>
						)}
					</ScrollArea>
				</div>
			) : (
				<form className='flex flex-col gap-4 flex-1 min-h-0' onSubmit={handleSubmit}>
					<div className='text-sm text-muted-foreground flex items-center gap-2'>
						<ShieldAlert className='w-4 h-4' />
						{mode === "edit" ?
							"编辑提示：API Key 留空保留现有密钥，输入新内容更新密钥。" :
							"创建提示：API Key 为可选字段，留空则后续可再添加。"
						}
					</div>
					<Separator />
					<ScrollArea className='flex-1 min-h-0'>
						<div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
							<div className='space-y-2'>
								<Label htmlFor='name'>模型名称</Label>
								<Input
									id='name'
									value={form.name}
									onChange={(event) => handleFormChange("name", event.target.value)}
									required
								/>
							</div>
							<div className='space-y-2'>
								<Label htmlFor='modelId'>模型 ID</Label>
								<Input
									id='modelId'
									value={form.modelId}
									placeholder='留空自动生成'
									onChange={(event) => handleFormChange("modelId", event.target.value)}
									disabled={mode === "edit"}
								/>
							</div>
							<div className='space-y-2 col-span-2'>
								<Label htmlFor='baseUrl'>Base URL</Label>
								<Input
									id='baseUrl'
									value={form.baseUrl}
									onChange={(event) => handleFormChange("baseUrl", event.target.value)}
									required
								/>
							</div>
							<div className='space-y-2'>
								<Label htmlFor='model'>模型标识</Label>
								<Input
									id='model'
									value={form.model}
									onChange={(event) => handleFormChange("model", event.target.value)}
									required
								/>
							</div>
							<div className='space-y-2'>
								<Label htmlFor='providerType'>提供商类型</Label>
								<select
									id='providerType'
									className='flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50'
									value={form.providerType}
									onChange={(event) => handleFormChange("providerType", event.target.value)}
								>
									<option value="openai">OpenAI</option>
									<option value="azure">Azure OpenAI</option>
									<option value="other">其他兼容接口</option>
								</select>
							</div>
							<div className='space-y-2'>
								<Label htmlFor='apiKey'>API Key</Label>
								<Input
									id='apiKey'
									type='password'
									value={form.apiKey}
									placeholder={mode === "edit" ? "留空保留现有密钥，输入新内容更新" : "可选，后续可添加"}
									onChange={(event) => handleFormChange("apiKey", event.target.value)}
								/>
							</div>
							<div className='space-y-2'>
								<Label htmlFor='concurrency'>并发上限</Label>
								<Input
									id='concurrency'
									type='number'
									min={1}
									value={form.concurrency}
									onChange={(event) => handleFormChange("concurrency", event.target.value)}
								/>
							</div>
							<div className='space-y-2'>
								<Label htmlFor='timeout'>超时时间（秒）</Label>
								<Input
									id='timeout'
									type='number'
									min={1}
									step='0.1'
									value={form.timeout}
									onChange={(event) => handleFormChange("timeout", event.target.value)}
								/>
							</div>
							{form.providerType === "azure" && (
								<>
									<div className='space-y-2'>
										<Label htmlFor='apiVersion'>API 版本</Label>
										<Input
											id='apiVersion'
											placeholder='例如: 2024-02-15-preview'
											value={form.apiVersion}
											onChange={(event) => handleFormChange("apiVersion", event.target.value)}
											required={form.providerType === "azure"}
										/>
									</div>
									<div className='space-y-2'>
										<Label htmlFor='deploymentName'>部署名称</Label>
										<Input
											id='deploymentName'
											placeholder='Azure部署名称'
											value={form.deploymentName}
											onChange={(event) => handleFormChange("deploymentName", event.target.value)}
											required={form.providerType === "azure"}
										/>
									</div>
								</>
							)}
						</div>
					</ScrollArea>
					<div className='flex justify-end gap-2 pt-2'>
						<Button type='button' variant='ghost' onClick={handleCancelForm} disabled={submitting}>
							取消
						</Button>
						<Button type='submit' disabled={submitting || validating}>
							{submitting ? (
								<>
									<Loader2 className='w-4 h-4 mr-1 animate-spin' />
									保存中...
								</>
							) : (
								"保存"
							)}
						</Button>
					</div>
				</form>
			)}
		</div>
	)
}