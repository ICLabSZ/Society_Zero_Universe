/** @format */

"use client"

import { useState, useEffect, useRef } from "react"
import { ChevronRight, Loader2 } from "lucide-react"
import { useEventBus } from "../../core/event-bus"
import { MarkdownRenderer } from "../../ui/markdown-renderer"

interface FlowingTextComponentProps {
	content: string
	className?: string
	isFinalAnswer?: boolean
	isThought?: boolean
	isStreaming?: boolean
	onComplete?: () => void
}

export function FlowingTextComponent({
	content,
	className,
	isFinalAnswer,
	isThought = false,
	isStreaming = false,
	onComplete,
}: FlowingTextComponentProps) {
	const eventBus = useEventBus()
	const [isCollapsed, setIsCollapsed] = useState(false)
	const [displayedContent, setDisplayedContent] = useState("")
	const [isTyping, setIsTyping] = useState(false)
	const typingRef = useRef<NodeJS.Timeout | null>(null)
	const contentRef = useRef("")

	// 调试日志
	useEffect(() => {
		if (isStreaming) {
			console.log("FlowingTextComponent: Streaming detected", { contentLength: content.length, isThought })
		}
	}, [isStreaming, content.length, isThought])

	// 处理内容变化的打字机效果
	useEffect(() => {
		if (content !== contentRef.current) {
			contentRef.current = content

			if (isStreaming && content.length > displayedContent.length) {
				// 新内容比已显示的内容长，继续打字机效果
				console.log("FlowingTextComponent: Starting typing effect", { fromLength: displayedContent.length, toLength: content.length })
				setIsTyping(true)
				continueTyping()
			} else if (!isStreaming || content.length < displayedContent.length) {
				// 非流式状态或内容变短，直接显示
				console.log("FlowingTextComponent: Direct display", { contentLength: content.length, isStreaming })
				setDisplayedContent(content)
				setIsTyping(false)
				if (typingRef.current) {
					clearTimeout(typingRef.current)
					typingRef.current = null
				}
				onComplete?.()
			}
		}
	}, [content, isStreaming, displayedContent, onComplete])

	const continueTyping = () => {
		if (typingRef.current) {
			clearTimeout(typingRef.current)
		}

		typingRef.current = setTimeout(() => {
			const current = displayedContent
			const target = contentRef.current

			if (current.length < target.length) {
				// 智能计算要添加的字符数
				const remainingChars = target.length - current.length
				let charsToAdd: number

				// 检查下一个单词边界
				const nextWordBoundary = target.indexOf(' ', current.length + 10)
				if (nextWordBoundary !== -1 && nextWordBoundary - current.length <= 15) {
					// 如果下一个单词在合理范围内，尝试添加整个单词
					charsToAdd = Math.min(nextWordBoundary - current.length + 1, remainingChars)
				} else {
					// 否则添加少量字符，保持流畅性
					charsToAdd = Math.min(Math.floor(Math.random() * 2) + 1, remainingChars)
				}

				const newContent = target.slice(0, current.length + charsToAdd)
				setDisplayedContent(newContent)

				// 动态调整延迟：单词完成时稍作停顿，字符间快速流动
				const delay = newContent.endsWith(' ') || target[current.length + charsToAdd] === ' '
					? 80 + Math.random() * 40 // 单词完成后稍长停顿
					: 20 + Math.random() * 15 // 字符间快速流动

				// 递归调用继续打字
				continueTyping()
			} else {
				// 打字完成
				setIsTyping(false)
				onComplete?.()
			}
		}, 30 + Math.random() * 20) // 基础延迟保持随机性
	}

	// 清理定时器
	useEffect(() => {
		return () => {
			if (typingRef.current) {
				clearTimeout(typingRef.current)
			}
		}
	}, [])

	const processContent = (text: string) => {
		// Replace @file_path references with clickable links
		const fileRefRegex =
			/@([^\s]+\.(tsx?|jsx?|css|md|json|py|java|cpp|c|h))/g

		return text.split(fileRefRegex).map((part, index) => {
			if (index % 3 === 1) {
				// This is a file path
				const fullPath = `@${part}.${
					text.split(fileRefRegex)[index + 1]
				}`
				return (
					<button
						key={index}
						className='text-primary hover:text-primary/80 underline cursor-pointer bg-primary/10 px-1 rounded transition-colors'
						onClick={() => {
							eventBus.emit("canvas:open-file", {
								filename: `${part}.${
									text.split(fileRefRegex)[index + 1]
								}`,
								content: `// File: ${part}.${
									text.split(fileRefRegex)[index + 1]
								}\n// This file was referenced in the conversation\n\n`,
							})
						}}
					>
						{fullPath}
					</button>
				)
			} else if (index % 3 === 2) {
				return null // Skip the extension part as it's already included
			}
			return part
		})
	}

	// 根据className和isFinalAnswer确定样式
	let textClassName = "text-foreground leading-relaxed"

	if (className?.includes("text-gray-500 italic")) {
		// 思考内容
		textClassName = "text-muted-foreground italic leading-relaxed"
	} else if (className?.includes("text-blue-600")) {
		// 观察内容
		textClassName = "text-primary leading-relaxed"
	} else if (className?.includes("text-red-600")) {
		// 错误内容
		textClassName = "text-destructive leading-relaxed"
	} else if (isFinalAnswer) {
		// 最终答案
		textClassName = "text-foreground leading-relaxed font-medium"
	}

	// 长文本检测和折叠逻辑
	const isLongText = displayedContent.length > 500
	const shouldShowCollapse = isThought || isLongText

	const renderContent = () => {
		const contentToRender = shouldShowCollapse && isCollapsed
			? displayedContent.split("\n")[0] + "..."
			: displayedContent

		if (isThought) {
			return (
				<div className='text-gray-500 italic'>
					<MarkdownRenderer content={contentToRender} />
				</div>
			)
		}

		return (
			<MarkdownRenderer
				content={contentToRender}
				className={className}
				parseIncomplete={isStreaming}
			/>
		)
	}

	// 如果是思考内容或长文本，支持折叠
	if (shouldShowCollapse) {
		return (
			<div className='prose prose-invert max-w-none'>
				<div className='flex items-start gap-2 group'>
					<button
						onClick={() => setIsCollapsed(!isCollapsed)}
						className='p-1 hover:bg-[#333] rounded transition-all duration-300 mt-0.5 flex-shrink-0 opacity-70 hover:opacity-100 transform hover:scale-105'
						title={isCollapsed ? "展开" : "折叠"}
					>
						<div className={`transition-transform duration-300 ${isCollapsed ? 'rotate-0' : 'rotate-90'}`}>
							<ChevronRight className='w-4 h-4 text-[#888]' />
						</div>
					</button>
					<div className='flex-1 min-w-0 overflow-hidden'>
						{/* 显示内容标题 - 即使折叠也要显示完整标题 */}
						<div className='mb-2'>
							{isThought ? (
								<div className='text-gray-500 italic font-medium'>
									思考过程
								</div>
							) : (
								<div className='text-sm text-muted-foreground font-medium'>
									{displayedContent.split('\n')[0].slice(0, 100)}{displayedContent.length > 100 ? '...' : ''}
								</div>
							)}
						</div>

						<div className='flex items-center gap-2 mb-1'>
							{isTyping && (
								<div className='flex items-center gap-1'>
									<Loader2 className='w-3 h-3 animate-spin text-primary' />
									<div className='w-1 h-3 bg-primary animate-pulse' />
									<span className='text-xs text-muted-foreground'>
										{isCollapsed ? '正在生成...' : '正在续写...'}
									</span>
								</div>
							)}
							{isLongText && !isCollapsed && (
								<span className='text-xs text-muted-foreground animate-fade-in'>
									{displayedContent.length} 字符
								</span>
							)}
						</div>

						{/* 内容区域 */}
						<div className={`transition-all duration-300 ${isCollapsed ? 'max-h-0 opacity-0 overflow-hidden' : 'max-h-none opacity-100'}`}>
							{renderContent()}
						</div>
					</div>
				</div>
			</div>
		)
	}

	// 普通文本显示
	return (
		<div className='relative text-flow-container'>
			{(isTyping || isStreaming) && (
				<div className='flex items-center gap-2 mb-2 animate-fade-in'>
					<div className='flex items-center gap-1'>
						<Loader2 className='w-3 h-3 animate-spin text-primary' />
						<div className='w-1 h-4 bg-primary animate-pulse' />
					</div>
					<span className='text-xs text-muted-foreground'>正在生成...</span>
				</div>
			)}
			<div className='relative text-flow-content'>
				{renderContent()}
				{/* 打字光标效果 */}
				{isTyping && (
					<span className='inline-block w-0.5 h-5 bg-primary ml-1 animate-typewriter' />
				)}
			</div>
		</div>
	)
}