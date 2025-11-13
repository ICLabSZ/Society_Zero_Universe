/** @format */

"use client"

import React, { useState, useEffect, useCallback, useMemo } from "react"
import {
	Code,
	Play,
	Terminal,
	Folder,
	Plus,
	RefreshCw,
} from "lucide-react"
import type { SandpackFiles } from "@codesandbox/sandpack-react"

import {
	SandboxProvider,
	SandboxLayout,
	SandboxTabs,
	SandboxTabsList,
	SandboxTabsTrigger,
	SandboxTabsContent,
	SandboxCodeEditor,
	SandboxFileExplorer,
	SandboxPreview,
	SandboxConsole,
} from "@/app/dashboard/pro/components/ui/sandbox"

import {
	ResizablePanelGroup,
	ResizablePanel,
	ResizableHandle,
} from "@/components/ui/resizable"

import { Button } from "@/components/ui/button"
import { SandboxManager } from "@/app/dashboard/pro/lib/sandbox"
import { useCurrentProject } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { PathUtils } from "@/app/dashboard/pro/lib/path-utils"
import type {
	SandboxExecutionResult,
	SandboxEventHandlers,
} from "@/app/dashboard/pro/components/ui/sandbox/types"

interface SandboxViewProps {
	className?: string
}

export function SandboxView({ className }: SandboxViewProps) {
	// 获取当前项目ID
	const { projectId } = useCurrentProject()
	// 初始为空，从后端加载真实文件
	const [files, setFiles] = useState<SandpackFiles>({})

	const [activeTab, setActiveTab] = useState("code")
	const [isLoading, setIsLoading] = useState(true)
	const [error, setError] = useState<string | null>(null)
	const [executionResult, setExecutionResult] =
		useState<SandboxExecutionResult | null>(null)

	// 创建事件处理器
	const eventHandlers: SandboxEventHandlers = useMemo(
		() => ({
			onFileChange: (path: string, content: string) => {
				console.log("File changed:", path)
				setFiles((prev) => ({
					...prev,
					[path]: { code: content },
				}))
			},
			onFileCreate: (path: string, content: string) => {
				console.log("File created:", path)
				setFiles((prev) => ({
					...prev,
					[path]: { code: content },
				}))
			},
			onFileDelete: (path: string) => {
				console.log("File deleted:", path)
				setFiles((prev) => {
					const newFiles = { ...prev }
					delete newFiles[path]
					return newFiles
				})
			},
			onFileRename: (oldPath: string, newPath: string) => {
				console.log("File renamed:", oldPath, "->", newPath)
				setFiles((prev) => {
					const newFiles = { ...prev }
					if (newFiles[oldPath]) {
						newFiles[newPath] = newFiles[oldPath]
						delete newFiles[oldPath]
					}
					return newFiles
				})
			},
			onCodeExecute: (result: SandboxExecutionResult) => {
				console.log("Code executed:", result)
				setExecutionResult(result)
			},
			onError: (error: Error) => {
				console.error("Sandbox error:", error)
				setError(error.message)
			},
		}),
		[]
	)

	// 创建沙箱管理器
	const sandboxManager = useMemo(
		() => new SandboxManager(projectId, eventHandlers),
		[projectId, eventHandlers]
	)

	// 初始化沙箱
	useEffect(() => {
		const initializeSandbox = async () => {
			setIsLoading(true)
			setError(null)

			try {
				const initialized = await sandboxManager.initialize()
				if (!initialized) {
					throw new Error("Failed to initialize sandbox")
				}

				// 加载文件 - 总是更新文件状态，即使为空
				const sandpackFiles = await sandboxManager.getSandpackFiles()
				console.log("Loaded files from backend:", sandpackFiles)
				setFiles(sandpackFiles)
			} catch (err) {
				const errorMessage =
					err instanceof Error ? err.message : "Unknown error"
				setError(errorMessage)
				console.error("Failed to initialize sandbox:", err)
			} finally {
				setIsLoading(false)
			}
		}

		initializeSandbox()
	}, [sandboxManager])

	// 刷新文件列表
	const handleRefreshFiles = useCallback(async () => {
		try {
			setIsLoading(true)
			console.log("Refreshing files for project:", projectId)
			const sandpackFiles = await sandboxManager.getSandpackFiles()
			console.log("Refreshed files from backend:", sandpackFiles)
			setFiles(sandpackFiles)
		} catch (error) {
			console.error("Failed to refresh files:", error)
			setError("Failed to refresh files")
		} finally {
			setIsLoading(false)
		}
	}, [sandboxManager, projectId])

	// 处理代码变更
	const handleCodeChange = useCallback(
		async (code: string, path: string) => {
			try {
				// 更新本地状态
				setFiles((prev) => ({
					...prev,
					[path]: { code },
				}))

				// 保存到后端
				const success = await sandboxManager.writeFile(path, code)
				if (!success) {
					console.error("Failed to save file to backend")
				}
			} catch (error) {
				console.error("Failed to handle code change:", error)
			}
		},
		[sandboxManager]
	)

	// 处理文件创建
	const handleCreateFile = useCallback(async () => {
		const fileName = prompt("Enter file name:")
		if (!fileName) return

		// 使用统一的路径处理
		const path = fileName.startsWith("/")
			? PathUtils.normalizePath(fileName)
			: PathUtils.toAbsoluteWorkspacePath(fileName)
		const success = await sandboxManager.createFile(path, "// New file\n")

		if (success) {
			console.log("File created successfully")
			// 自动刷新文件列表
			await handleRefreshFiles()
		}
	}, [sandboxManager, handleRefreshFiles])

	// 处理文件删除
	const handleDeleteFile = useCallback(
		async (path: string) => {
			if (!confirm(`Are you sure you want to delete ${path}?`)) return

			const success = await sandboxManager.deleteFile(path)

			if (success) {
				console.log("File deleted successfully")
				// 自动刷新文件列表
				await handleRefreshFiles()
			}
		},
		[sandboxManager, handleRefreshFiles]
	)

	if (isLoading) {
		return (
			<div className='flex items-center justify-center h-full'>
				<div className='text-center'>
					<div className='animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-2'></div>
					<p className='text-sm text-muted-foreground'>
						Initializing sandbox...
					</p>
				</div>
			</div>
		)
	}

	if (error) {
		return (
			<div className='flex items-center justify-center h-full'>
				<div className='text-center'>
					<div className='text-destructive mb-2'>
						<Terminal className='h-8 w-8 mx-auto' />
					</div>
					<p className='text-sm text-destructive mb-4'>{error}</p>
					<Button
						onClick={() => window.location.reload()}
						variant='outline'
						size='sm'
					>
						Retry
					</Button>
				</div>
			</div>
		)
	}

	// 检查是否有文件
	const hasFiles = Object.keys(files).length > 0

	// 如果没有文件且不在加载中，显示欢迎页面
	if (!hasFiles && !isLoading) {
		return (
			<div className={`h-full w-full ${className}`}>
				<div className='flex flex-col items-center justify-center h-full p-8 text-center'>
					<div className='mb-6'>
						<Terminal className='h-16 w-16 mx-auto text-muted-foreground mb-4' />
						<h2 className='text-xl font-semibold mb-2'>
							沙箱环境已就绪
						</h2>
						<p className='text-muted-foreground mb-4'>
							当前项目：
							<span className='font-mono'>{projectId}</span>
						</p>
						<p className='text-sm text-muted-foreground mb-6'>
							沙箱中暂无文件。您可以：
						</p>
					</div>
					<div className='flex flex-col gap-3'>
						<Button
							onClick={handleRefreshFiles}
							disabled={isLoading}
							variant='outline'
						>
							<RefreshCw
								size={14}
								className={`mr-2 ${
									isLoading ? "animate-spin" : ""
								}`}
							/>
							刷新文件列表
						</Button>
						<Button
							onClick={handleCreateFile}
							variant='default'
						>
							<Plus
								size={14}
								className='mr-2'
							/>
							创建新文件
						</Button>
						<p className='text-xs text-muted-foreground mt-4'>
							💡 提示：与左侧AI助手对话，让它为您创建文件
						</p>
					</div>
				</div>
			</div>
		)
	}

	return (
		<div className={`h-full w-full ${className}`}>
			<SandboxProvider
				files={files}
				template='static'
				customSetup={{
					dependencies: {},
				}}
			>
				<SandboxLayout>
					<SandboxTabs
						value={activeTab}
						onValueChange={setActiveTab}
					>
						<div className='flex items-center justify-between p-2 border-b'>
							<SandboxTabsList>
								<SandboxTabsTrigger value='code'>
									<Code
										size={14}
										className='mr-1'
									/>
									Code
								</SandboxTabsTrigger>
								<SandboxTabsTrigger value='preview'>
									<Play
										size={14}
										className='mr-1'
									/>
									Preview
								</SandboxTabsTrigger>
								<SandboxTabsTrigger value='console'>
									<Terminal
										size={14}
										className='mr-1'
									/>
									Console
								</SandboxTabsTrigger>
							</SandboxTabsList>

							<div className='flex items-center gap-2'>
								<Button
									size='sm'
									variant='ghost'
									onClick={handleRefreshFiles}
									disabled={isLoading}
									title='Refresh files from backend'
								>
									<RefreshCw
										size={14}
										className={
											isLoading ? "animate-spin" : ""
										}
									/>
								</Button>
								<Button
									size='sm'
									variant='ghost'
									onClick={handleCreateFile}
									title='Create new file'
								>
									<Plus size={14} />
								</Button>
							</div>
						</div>

						<SandboxTabsContent
							value='code'
							className='flex-1'
						>
							<ResizablePanelGroup
								direction='horizontal'
								className='h-full'
							>
								<ResizablePanel
									defaultSize={25}
									minSize={20}
									maxSize={40}
								>
									<div className='h-full border-r'>
										<div className='p-2 border-b bg-muted/50'>
											<div className='flex items-center gap-2'>
												<Folder size={14} />
												<span className='text-sm font-medium'>
													Files
												</span>
											</div>
										</div>
										<SandboxFileExplorer />
									</div>
								</ResizablePanel>

								<ResizableHandle withHandle />

								<ResizablePanel>
									<SandboxCodeEditor
										showTabs={true}
										onCodeChange={handleCodeChange}
									/>
								</ResizablePanel>
							</ResizablePanelGroup>
						</SandboxTabsContent>

						<SandboxTabsContent
							value='preview'
							className='flex-1'
						>
							<SandboxPreview
								showOpenInCodeSandbox={false}
								showRefreshButton={true}
							/>
						</SandboxTabsContent>

						<SandboxTabsContent
							value='console'
							className='flex-1'
						>
							<div className='h-full flex flex-col'>
								<div className='p-2 border-b bg-muted/50'>
									<div className='flex items-center gap-2'>
										<Terminal size={14} />
										<span className='text-sm font-medium'>
											Console
										</span>
									</div>
								</div>
								<div className='flex-1'>
									<SandboxConsole />
								</div>
								{executionResult && (
									<div className='border-t p-2 bg-muted/30'>
										<div className='text-xs text-muted-foreground mb-1'>
											Last execution result:
										</div>
										<div
											className={`text-xs ${
												executionResult.success
													? "text-success"
													: "text-destructive"
											}`}
										>
											{executionResult.success
												? "Success"
												: "Error"}
											:{" "}
											{executionResult.output ||
												executionResult.error}
										</div>
									</div>
								)}
							</div>
						</SandboxTabsContent>
					</SandboxTabs>
				</SandboxLayout>
			</SandboxProvider>
		</div>
	)
}
