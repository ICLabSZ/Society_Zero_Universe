/** @format */

"use client"

import type React from "react"
import { useState, useRef, useEffect, useCallback, useMemo } from "react"
import {
	Send,
	Paperclip,
	Command,
	File,
	X,
	Square,
	Sparkles,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { useCurrentProject } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { uploadProjectFiles, type UploadedFileInfo } from "@/app/dashboard/pro/lib/file-service"
import type { UserAttachment } from "@/app/dashboard/pro/lib/chunk-types"
import { useEventBus } from "../core/event-bus"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { DEFAULT_MODEL_PRESETS, type ModelPreset } from "@/app/dashboard/pro/lib/model-presets"
import { getStoredModelSelection } from "@/app/dashboard/pro/lib/project-preferences"
import { useResourceProcess } from "@/app/dashboard/pro/components/contexts/resource-process-context"

interface Suggestion {
	type: "command" | "file"
	value: string
	description: string
	priority?: number
}

interface ContextPill {
	id: string
	type: "file" | "reference" | "url"
	label: string
	value: string
	fileInfo?: UploadedFileInfo
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
const MAX_CHARACTERS = 4000
const models = DEFAULT_MODEL_PRESETS

export function EnhancedInputController() {
	const [input, setInput] = useState("")
	const [currentModel, setCurrentModel] = useState<ModelPreset>(models[0])
	const [suggestions, setSuggestions] = useState<Suggestion[]>([])
	const [showSuggestions, setShowSuggestions] = useState(false)
	const [contextPills, setContextPills] = useState<ContextPill[]>([])
	const [magicContext, setMagicContext] = useState<{
		moduleName: string
		displayName: string
	} | null>(null)
	const [isDragging, setIsDragging] = useState(false)
	const [isFocused, setIsFocused] = useState(false)
	const [isLoading, setIsLoading] = useState(false)
	const [isUploading, setIsUploading] = useState(false)
	const [uploadingFiles, setUploadingFiles] = useState<string[]>([])
	const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({})
	const [uploadError, setUploadError] = useState<string | null>(null)
	const [characterCountError, setCharacterCountError] = useState<string | null>(null)
	const [hasStreamingActions, setHasStreamingActions] = useState(false)
	const [streamSessionState, setStreamSessionState] = useState({
		isActive: false,
		hasActiveActions: false,
		lastActivityTime: 0,
	})

	const textareaRef = useRef<HTMLTextAreaElement>(null)
	const fileInputRef = useRef<HTMLInputElement>(null)
	const eventBus = useEventBus()
	const { projectId } = useCurrentProject()
	const { activeOperations: resourceOperations } = useResourceProcess()

	useEffect(() => {
		if (!projectId) return
		const stored = getStoredModelSelection(projectId)
		if (!stored) return
		const matched = models.find((model) => model.id === stored)
		if (matched) {
			setCurrentModel(matched)
		}
	}, [projectId])

	const commands = [
		{
			value: "/run_tests",
			description: "Run all tests in the project",
			priority: 1,
		},
		{
			value: "/deploy",
			description: "Deploy the application",
			priority: 2,
		},
		{
			value: "/create_component",
			description: "Create a new React component",
			priority: 1,
		},
		{
			value: "/analyze_code",
			description: "Analyze code quality and suggest improvements",
			priority: 3,
		},
		{
			value: "/generate_docs",
			description: "Generate documentation for the project",
			priority: 2,
		},
		{
			value: "/refactor",
			description: "Refactor selected code",
			priority: 1,
		},
		{
			value: "/test",
			description: "Generate tests for current file",
			priority: 1,
		},
	]

	const files = [
		{
			value: "src/components/LoginForm.tsx",
			description: "Login form component",
			priority: 1,
		},
		{
			value: "src/pages/index.tsx",
			description: "Main page component",
			priority: 2,
		},
		{
			value: "package.json",
			description: "Package configuration",
			priority: 3,
		},
		{
			value: "README.md",
			description: "Project documentation",
			priority: 2,
		},
	]

	// Auto-resize textarea
	useEffect(() => {
		const textarea = textareaRef.current
		if (textarea) {
			textarea.style.height = "auto"
			const scrollHeight = textarea.scrollHeight
			const minHeight = 96
			const maxHeight = 200

			textarea.style.height = `${Math.min(
				Math.max(scrollHeight, minHeight),
				maxHeight
			)}px`
		}
	}, [input])

	// 监听loading状态变化
	useEffect(() => {
		const unsubscribe = eventBus.on("chat:loading-changed", (data) => {
			setIsLoading(Boolean(data?.isLoading))
		})

		return unsubscribe
	}, [eventBus])

	useEffect(() => {
		const unsubscribe = eventBus.on("chat:streaming-actions-changed", (data) => {
			setHasStreamingActions(Boolean(data?.isStreaming))
		})
		return unsubscribe
	}, [eventBus])

	// 监听流式会话状态变化
	useEffect(() => {
		const unsubscribe = eventBus.on("chat:stream-session-changed", (data) => {
			setStreamSessionState({
				isActive: Boolean(data?.isActive),
				hasActiveActions: Boolean(data?.hasActiveActions),
				lastActivityTime: Number(data?.lastActivityTime) || 0,
			})
		})
		return unsubscribe
	}, [eventBus])

  useEffect(() => {
		const unsubscribe = eventBus.on("logic:magic-context", (data) => {
			const moduleName = typeof data?.moduleName === "string" ? data.moduleName : ""
			const displayNameCandidate = typeof data?.displayName === "string" ? data.displayName : ""
			const resolvedDisplayName = displayNameCandidate.trim() || moduleName || "控制逻辑"
			setMagicContext({ moduleName, displayName: resolvedDisplayName })
			setIsFocused(true)
			setTimeout(() => textareaRef.current?.focus(), 0)
		})
    return unsubscribe
  }, [eventBus])

  // 其他事件下也清理提示，保持一致性
	  useEffect(() => {
    const unsubClear = eventBus.on("chat:clear-conversation", () => {
      setMagicContext(null)
      setContextPills([]) // 清理附件
    })
    const unsubStop = eventBus.on("chat:stop-generation", () => {
      setMagicContext(null)
    })
    return () => {
      unsubClear()
      unsubStop()
    }
  }, [eventBus])

		const hasChatResourceOperations = resourceOperations.some(
			(operation) => typeof operation.event.turn === "number"
		)

	// 改进的忙碌状态判断逻辑
	const isBusy = useMemo(() => {
		// 基础状态检查
		const hasLoadingState = isLoading
		const hasStreamingActionsState = hasStreamingActions

		// 更精确的活跃操作检查：只有在streaming session真正活跃时才考虑resource operations
		const hasActiveOperations = streamSessionState.isActive && hasChatResourceOperations

		// 检查是否在流式会话的冷却期内（3秒，减少等待时间）
		const isInStreamCooldown = streamSessionState.isActive &&
			(Date.now() - streamSessionState.lastActivityTime) < 3000

		// 综合判断：任一条件为真则表示系统忙碌
		return hasLoadingState || hasActiveOperations || hasStreamingActionsState || isInStreamCooldown
	}, [isLoading, hasChatResourceOperations, hasStreamingActions, streamSessionState])

	const showStopButton = isBusy

	useEffect(() => {
		const unsubscribe = eventBus.on("chat:send-message-and-focus", (data) => {
			const message =
				typeof data?.message === "string" ? data.message.trim() : ""
			if (!message) {
				return
			}
			setInput("")
			setMagicContext(null)
			eventBus.emit("chat:send-message", {
				content: message,
				model: currentModel,
			})
			setTimeout(() => textareaRef.current?.focus(), 0)
		})

		return unsubscribe
	}, [eventBus, currentModel])

	const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
		const value = e.target.value
		setInput(value)

		// 如果用户在编辑输入内容，清除字符计数错误
		if (characterCountError) {
			setCharacterCountError(null)
		}

		// Smart suggestions with context awareness
		const cursorPos = e.target.selectionStart
		const textBeforeCursor = value.slice(0, cursorPos)
		const lastWord = textBeforeCursor.split(/\s/).pop() || ""

		if (lastWord.startsWith("/")) {
			const query = lastWord.slice(1).toLowerCase()
			const matchingCommands = commands
				.filter((cmd) => cmd.value.toLowerCase().includes(query))
				.sort((a, b) => (a.priority || 999) - (b.priority || 999))
				.map((cmd) => ({ ...cmd, type: "command" as const }))
			setSuggestions(matchingCommands)
			setShowSuggestions(true)
		} else if (lastWord.startsWith("@")) {
			const query = lastWord.slice(1).toLowerCase()
			const matchingFiles = files
				.filter((file) => file.value.toLowerCase().includes(query))
				.sort((a, b) => (a.priority || 999) - (b.priority || 999))
				.map((file) => ({ ...file, type: "file" as const }))
			setSuggestions(matchingFiles)
			setShowSuggestions(true)
		} else {
			setShowSuggestions(false)
		}
	}

	const handleSuggestionSelect = (suggestion: Suggestion) => {
		const textarea = textareaRef.current
		if (!textarea) return

		const cursorPos = textarea.selectionStart
		const textBeforeCursor = input.slice(0, cursorPos)
		const textAfterCursor = input.slice(cursorPos)
		const words = textBeforeCursor.split(/\s/)
		words[words.length - 1] = suggestion.value

		const newInput = words.join(" ") + textAfterCursor
		setInput(newInput)
		setShowSuggestions(false)

		// Add to context pills if it's a file reference
	if (suggestion.type === "file") {
		addContextPill({
			id: Date.now().toString(),
			type: "reference",
			label: suggestion.value.split("/").pop() || suggestion.value,
			value: suggestion.value,
		})
	}

		setTimeout(() => textarea.focus(), 0)
	}

	const addContextPill = (pill: ContextPill) => {
		setContextPills((prev) => {
			const exists = prev.some((p) => p.value === pill.value)
			if (exists) return prev
			return [...prev, pill]
		})
	}

	const removeContextPill = (id: string) => {
		setContextPills((prev) => prev.filter((pill) => pill.id !== id))
	}

	const dismissMagicContext = () => {
		setMagicContext(null)
	}

	const handleFilesUpload = useCallback(
		async (incoming: File[]) => {
			if (!incoming.length) {
				return
			}

			if (!projectId) {
				setUploadError("请先选择项目后再上传文件。")
				return
			}

			const oversized = incoming.filter((file) => file.size > MAX_UPLOAD_BYTES)
			const acceptable = incoming.filter((file) => file.size <= MAX_UPLOAD_BYTES)

			if (oversized.length) {
				setUploadError(
					`以下文件超过 10MB 限制：${oversized
						.map((file) => file.name)
						.join(", ")}`
				)
			} else {
				setUploadError(null)
			}

			if (!acceptable.length) {
				return
			}

			setIsUploading(true)
			setUploadingFiles(acceptable.map((file) => file.name))
			setUploadProgress(
				acceptable.reduce<Record<string, number>>((acc, file) => {
					acc[file.name] = 0
					return acc
				}, {})
			)

			try {
				const { uploaded } = await uploadProjectFiles({
					projectId,
					files: acceptable,
					onProgress: (fileName, progress) => {
						setUploadProgress((prev) => ({
							...prev,
							[fileName]: progress,
						}))
					},
				})

				if (uploaded.length) {
					setUploadError(null)
				setContextPills((prev) => {
					const existing = new Set(prev.map((pill) => pill.value))
					const additions = uploaded
						.filter((entry) => !existing.has(entry.path))
						.map((entry) => {
							const displayName =
								entry.original_name ||
								entry.stored_name ||
								entry.path.split("/").pop() ||
								entry.path
							return {
								id: `upload-${entry.stored_name}-${entry.uploaded_at}`,
								type: "file" as const,
								label: displayName,
								value: entry.path,
								fileInfo: entry,
							}
						})
						if (additions.length === 0) {
							return prev
						}
						return [...prev, ...additions]
					})
					eventBus.emit("chat:files-uploaded", { files: uploaded })
				}
			} catch (error: any) {
				console.error("文件上传失败:", error)
                let errorMessage = "上传时发生未知错误。";

                if (error.response) {
                    if (error.response.data && error.response.data.detail) {
                        errorMessage = error.response.data.detail;
                    } else {
                        errorMessage = `服务器错误: ${error.response.status} ${error.response.statusText}`;
                    }
                } else if (error.request) {
                    errorMessage = "无法连接到服务器，请检查您的网络连接。";
                } else {
                    errorMessage = error.message;
                }
				setUploadError(errorMessage)
			} finally {
				setIsUploading(false)
				setUploadingFiles([])
				setUploadProgress({})
			}
		},
		[projectId, eventBus]
	)

	const handleFileInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
		const files = event.target.files
		if (files && files.length > 0) {
			void handleFilesUpload(Array.from(files))
		}
		event.target.value = ""
	}

	const handleSend = () => {
		if (isBusy) {
			return
		}
		if (isUploading) {
			setUploadError("文件上传完成后才能发送消息。")
			return
		}

		// 字符长度检测
		if (input.length > MAX_CHARACTERS) {
			setCharacterCountError(`消息内容超过 ${MAX_CHARACTERS} 字符限制，请缩短后重试。当前：${input.length} 字符`)
			// 3秒后自动清除错误提示
			setTimeout(() => setCharacterCountError(null), 3000)
			return
		}

		// 清除之前的字符计数错误
		setCharacterCountError(null)

	if (input.trim()) {
		const attachments: UserAttachment[] = []
		contextPills.forEach((pill) => {
			if (pill.type === "file") {
				const info = pill.fileInfo
				const path = info?.path || pill.value
				if (!path) {
					return
				}
				const filename =
					info?.stored_name ||
					info?.original_name ||
					pill.label ||
					path.split("/").pop() ||
					path
				attachments.push({
					type: "file",
					filename,
					path,
					original_name: info?.original_name,
					size: info?.size,
					md5: info?.md5,
					uploaded_at: info?.uploaded_at,
				})
			} else if (pill.type === "reference" || pill.type === "url") {
				if (!pill.value) {
					return
				}
				attachments.push({
					type: "quote",
					label: pill.label || pill.value,
					path: pill.value,
				})
			}
		})
		eventBus.emit("chat:send-message", {
			content: input,
			model: currentModel,
			context: contextPills,
			attachments,
		})
		setInput("")
		setMagicContext(null)
		setContextPills([]) // 清理附件
	}
	}

	const handleStop = () => {
		eventBus.emit("chat:stop-generation")
	}

	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
			e.preventDefault()
			if (isUploading) {
				setUploadError("文件上传完成后才能发送消息。")
				return
			}
			if (isBusy) {
				return
			}

			// 字符长度检测
			if (input.length > MAX_CHARACTERS) {
				setCharacterCountError(`消息内容超过 ${MAX_CHARACTERS} 字符限制，请缩短后重试。当前：${input.length} 字符`)
				// 3秒后自动清除错误提示
				setTimeout(() => setCharacterCountError(null), 3000)
				return
			}

			handleSend()
		}
	}

	const insertAtSymbol = () => {
		setInput((prev) => prev + "@")
		// 触发文件建议
		const matchingFiles = files
			.sort((a, b) => (a.priority || 999) - (b.priority || 999))
			.map((file) => ({ ...file, type: "file" as const }))
		setSuggestions(matchingFiles)
		setShowSuggestions(true)
		textareaRef.current?.focus()
	}

	const insertSlashSymbol = () => {
		setInput((prev) => prev + "/")
		// 触发命令建议
		const matchingCommands = commands
			.sort((a, b) => (a.priority || 999) - (b.priority || 999))
			.map((cmd) => ({ ...cmd, type: "command" as const }))
		setSuggestions(matchingCommands)
		setShowSuggestions(true)
		textareaRef.current?.focus()
	}

	const renderHighlightedText = (text: string) => {
		const parts = text.split(/(@[^\s]+|\/[^\s]+)/g)
		return parts.map((part, index) => {
			if (part.startsWith("@")) {
				return (
					<span
						key={index}
						className='bg-green-500/30 text-green-500 px-1 rounded'
					>
						{part}
					</span>
				)
			} else if (part.startsWith("/")) {
				return (
					<span
						key={index}
						className='bg-primary/30 text-primary px-1 rounded'
					>
						{part}
					</span>
				)
			}
			return part
		})
	}

	return (
		<div className=''>
			<input
				ref={fileInputRef}
				type='file'
				multiple
				className='hidden'
				onChange={handleFileInputChange}
			/>
			{magicContext && (
				<Alert className='mb-3 flex items-start gap-3 border-primary/50 bg-primary/10 text-primary-foreground/80'>
					<div className='mt-0.5 rounded-full bg-primary/20 p-2 text-primary'>
						<Sparkles className='h-4 w-4' />
					</div>
					<div className='flex-1 space-y-1 text-sm text-foreground'>
						<AlertTitle>AI 已聚焦 {magicContext.displayName}</AlertTitle>
						<AlertDescription>
							立即向 AI 提问或请求修改，发送后提示会自动消失。
						</AlertDescription>
					</div>
					<Button
						variant='ghost'
						size='icon'
						onClick={dismissMagicContext}
						className='ml-2 text-primary hover:text-primary-foreground'
						aria-label='清除魔法上下文'
					>
						<X className='h-4 w-4' />
					</Button>
				</Alert>
			)}
			{/* Context Pills */}
			{contextPills.length > 0 && (
				<div className='flex flex-wrap gap-2 mb-3'>
					{contextPills.map((pill) => (
						<div
							key={pill.id}
							className='flex items-center gap-1 px-2 py-1 bg-primary/20 border border-primary/30 rounded-full text-xs text-foreground backdrop-blur-sm'
						>
							{pill.type === "file" ? (
								<File className='w-3 h-3 text-primary' />
							) : (
								<Command className='w-3 h-3 text-primary' />
							)}
							<span>{pill.label}</span>
							<button
								onClick={() => removeContextPill(pill.id)}
								className='text-muted-foreground hover:text-foreground transition-colors'
							>
								<X className='w-3 h-3' />
							</button>
						</div>
					))}
				</div>
			)}

			{/* Suggestions */}
			{showSuggestions && suggestions.length > 0 && (
				<div className='mb-3 bg-card/95 backdrop-blur-md border border-border/50 rounded-lg max-h-40 overflow-y-auto shadow-2xl'>
					{suggestions.map((suggestion, index) => (
						<div
							key={index}
							className='flex items-center gap-2 px-3 py-2 hover:bg-accent/50 cursor-pointer text-sm transition-colors'
							onClick={() => handleSuggestionSelect(suggestion)}
						>
							{suggestion.type === "command" ? (
								<Command className='w-4 h-4 text-primary' />
							) : (
								<File className='w-4 h-4 text-green-500' />
							)}
							<div className='flex-1'>
								<div className='text-foreground font-mono'>
									{suggestion.value}
								</div>
								<div className='text-muted-foreground text-xs'>
									{suggestion.description}
								</div>
							</div>
						</div>
					))}
				</div>
			)}

			{isUploading && uploadingFiles.length > 0 && (
				<div className='mb-3 space-y-2'>
					{uploadingFiles.map((fileName) => {
						const progress = uploadProgress[fileName] ?? 0
						return (
							<div key={fileName} className='space-y-1'>
								<div className='flex items-center justify-between text-xs text-muted-foreground'>
									<span>{fileName}</span>
									<span>{progress}%</span>
								</div>
								<Progress value={progress} />
							</div>
						)
					})}
					<div className='text-xs text-muted-foreground'>
						文件上传中，消息发送将在上传完成后启用。
					</div>
				</div>
			)}

			{uploadError && (
				<div className='mb-3 text-xs text-destructive'>{uploadError}</div>
			)}

			{characterCountError && (
				<div className='mb-3 text-xs text-destructive'>{characterCountError}</div>
			)}

			{/* Input Area */}
			<div
				className={`relative transition-all duration-300 rounded-3xl bg-background/90 transition-shadow border-2 p-2.5 md:p-3.5 lg:p-4 ${
					isFocused
						? "border-primary ring-2 ring-primary/40 shadow-2xl shadow-primary/20"
						: "border-border shadow-[0_10px_25px_-5px_rgba(0,0,0,0.05),0_4px_10px_-6px_rgba(0,0,0,0.05)] hover:border-border/80"
					} ${isDragging ? "border-primary/60 ring-2 ring-primary/40" : ""}`}
				onDragOver={(e) => {
					e.preventDefault()
					setIsDragging(true)
				}}
				onDragLeave={(e) => {
					e.preventDefault()
					setIsDragging(false)
				}}
				onDrop={(e) => {
					e.preventDefault()
					setIsDragging(false)
					const files = Array.from(e.dataTransfer.files)
					if (files.length > 0) {
						void handleFilesUpload(files)
					}
				}}
			>
				{/* 在 textarea 之前添加高亮层 */}
				<div className='absolute inset-0 pointer-events-none overflow-hidden rounded-3xl'>
					<div
						className='absolute inset-0 px-8 py-7 pr-32 text-base leading-relaxed whitespace-pre-wrap break-words font-sans'
						style={{ color: "transparent" }}
					>
						{renderHighlightedText(input)}
					</div>
				</div>
				<textarea
					ref={textareaRef}
					value={input}
					onChange={handleInputChange}
					onKeyDown={handleKeyDown}
					onFocus={() => setIsFocused(true)}
					onBlur={() => setIsFocused(false)}
					placeholder='和 Society Zero Universe 一起创建模拟实验吧'
					className='relative z-10 w-full resize-none bg-transparent text-foreground placeholder-muted-foreground px-8 pr-32 py-7 text-base leading-relaxed outline-none focus:outline-none'
					style={{ minHeight: "96px" }}
				/>

				<div className='pointer-events-none absolute bottom-4 right-4 md:bottom-5 md:right-5 z-20 flex items-center gap-2'>
					<Button
						variant='ghost'
						size='icon'
						onClick={() => fileInputRef.current?.click()}
						disabled={isUploading}
						className='pointer-events-auto h-10 w-10 rounded-full bg-primary/5 text-primary transition-colors hover:bg-primary/10 disabled:opacity-50'
						title='上传附件'
					>
						<Paperclip className='h-4 w-4' />
					</Button>
					{showStopButton ? (
						<Button
							onClick={handleStop}
							className='pointer-events-auto h-10 rounded-full bg-gradient-to-r from-red-500 to-red-600 px-5 text-sm font-medium text-white shadow-sm transition duration-200 hover:from-red-600 hover:to-red-700'
						>
							<Square className='mr-2 h-4 w-4' />
							停止
						</Button>
					) : (
						<Button
							onClick={handleSend}
							disabled={!input.trim() || isUploading || isBusy || input.length > MAX_CHARACTERS}
							className='pointer-events-auto h-10 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground shadow-sm transition duration-200 hover:bg-primary/90 disabled:opacity-50'
						>
							<Send className='mr-2 h-4 w-4' />
							发送
						</Button>
					)}
				</div>

				{isDragging && (
					<div className='absolute inset-0 flex items-center justify-center rounded-3xl border-2 border-dashed border-primary bg-primary/10 backdrop-blur-sm'>
						<div className='text-primary font-medium'>
							Drop files here to upload
						</div>
					</div>
				)}
			</div>

			{/* Character Count Display */}
			<div className='flex justify-between items-center mt-2'>
				<div className='text-xs text-muted-foreground'>
					{input.length > 0 && (
						<span className={`
							${input.length > MAX_CHARACTERS ? 'text-red-500 font-medium' :
								input.length > MAX_CHARACTERS * 0.75 ? 'text-orange-500' :
								'text-muted-foreground'}
						`}>
							{input.length} / {MAX_CHARACTERS} 字符
							{input.length > MAX_CHARACTERS && ' (超出限制)'}
							{input.length > MAX_CHARACTERS * 0.75 && input.length <= MAX_CHARACTERS && ' (接近限制)'}
						</span>
					)}
				</div>
			</div>

			{/* <div className='mt-2 text-xs text-muted-foreground'>
				Tip: Use Ctrl+↑/↓ for history, Shift+Enter for new line, drag
				files to upload
			</div> */}
		</div>
	)
}
