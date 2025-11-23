"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Separator } from "@/components/ui/separator"
import { Loader2, Plus, Trash2, Pencil, ShieldAlert } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import {
	createModel,
	deleteModel,
	listModels,
	ModelSummary,
	updateModel,
} from "@/app/dashboard/pro/lib/api/models"

type DialogMode = "list" | "create" | "edit"

interface Props {
	open: boolean
	onOpenChange: (open: boolean) => void
}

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

export function ModelManagementDialog({ open, onOpenChange }: Props) {
	const { toast } = useToast()
	const [mode, setMode] = useState<DialogMode>("list")
	const [models, setModels] = useState<ModelSummary[]>([])
	const [loading, setLoading] = useState(false)
	const [submitting, setSubmitting] = useState(false)
	const [form, setForm] = useState<FormState>(DEFAULT_FORM)
	const [editingModelId, setEditingModelId] = useState<string>("")

	useEffect(() => {
		if (!open) {
			return
		}
		setMode("list")
		setForm(DEFAULT_FORM)
		setEditingModelId("")
		void refresh()
	}, [open])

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
					apiKey: form.apiKey === "" ? undefined : form.apiKey.trim(),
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

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent
				style={{ width: '90vw', maxWidth: '1000px' }}
				className='max-h-[90vh] flex flex-col bg-slate-100 dark:bg-gray-800'
			>
				<DialogHeader>
					<DialogTitle>模型管理</DialogTitle>
					<DialogDescription>
						配置当前项目可用的自定义 LLM 模型（暂固定 test_user）。
					</DialogDescription>
				</DialogHeader>

				{mode === "list" ? (
					<div className='flex flex-col gap-4 flex-1 min-h-0'>
						<div className='flex items-center justify-between'>
							<div className='text-sm text-muted-foreground'>
								当前共有 {models.length} 个模型。系统默认模型用作回退，不可删除。
							</div>
							<Button size='sm' onClick={handleStartCreate}>
								<Plus className='w-4 h-4 mr-1' />
								新增模型
							</Button>
						</div>
						<Separator />
						<ScrollArea className='flex-1 min-h-0 pr-4'>
							<div className='overflow-x-auto'>
								<Table className='w-full' style={{ minWidth: '440px' }}>
									<TableHeader>
										<TableRow>
											<TableHead className='w-[140px]'>名称</TableHead>
											<TableHead className='w-[160px]'>Base URL</TableHead>
											<TableHead className='w-[80px]'>模型</TableHead>
											<TableHead className='w-[60px] text-right pr-1'>操作</TableHead>
										</TableRow>
									</TableHeader>
								<TableBody>
									{loading ? (
										<TableRow>
											<TableCell colSpan={4} className='text-center py-8'>
												<div className='flex items-center justify-center gap-2 text-sm text-muted-foreground'>
													<Loader2 className='w-4 h-4 animate-spin' />
													加载中...
												</div>
											</TableCell>
										</TableRow>
									) : models.length === 0 ? (
										<TableRow>
											<TableCell colSpan={4} className='text-center py-8 text-sm text-muted-foreground'>
												暂无模型，请点击「新增模型」创建。
											</TableCell>
										</TableRow>
									) : (
										models.map((item) => (
											<TableRow key={item.modelId}>
												<TableCell className='w-[140px] py-1'>
													<div className='font-medium truncate text-xs'>{item.name}</div>
													<div className='text-xs text-muted-foreground' title={item.modelId}>
														{item.modelId}
														<span className='ml-1'>{item.hasApiKey ? "✅" : "❌"}</span>
													</div>
												</TableCell>
												<TableCell className='w-[160px] text-xs truncate py-1' title={item.baseUrl}>{item.baseUrl}</TableCell>
												<TableCell className='w-[80px] text-xs truncate py-1' title={item.model}>{item.model}</TableCell>
												<TableCell className='w-[60px] flex justify-end gap-0.5 py-1 pr-1'>
													<Button
														variant='ghost'
														size='icon'
														className='h-6 w-6'
														onClick={() => handleStartEdit(item)}
														title='编辑模型'
													>
														<Pencil className='w-3 h-3' />
													</Button>
													<Button
														variant='ghost'
														size='icon'
														className='h-6 w-6'
														onClick={() => handleDelete(item)}
														title='删除模型'
													>
														<Trash2 className='w-3 h-3 text-destructive' />
													</Button>
												</TableCell>
											</TableRow>
										))
									)}
								</TableBody>
							</Table>
						</div>
						</ScrollArea>
					</div>
				) : (
					<form className='flex flex-col gap-4 flex-1 min-h-0' onSubmit={handleSubmit}>
						<div className='text-sm text-muted-foreground flex items-center gap-2'>
							<ShieldAlert className='w-4 h-4' />
							操作提示：API Key 留空将保留现有值，填写空字符串可清除。
						</div>
						<Separator />
						<ScrollArea className='flex-1 min-h-0 pr-4'>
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
									placeholder={mode === "edit" ? "留空保留现有密钥" : ""}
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
			</DialogContent>
		</Dialog>
	)
}
