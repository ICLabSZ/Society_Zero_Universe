/** @format */

"use client"

import { useState, useEffect, useRef } from "react"
import { ChevronRight, Loader2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { MarkdownRenderer } from "@/app/dashboard/pro/components/ui/markdown-renderer"

interface LongContentProps {
	title?: string
	content?: string
	className?: string
	isStreaming?: boolean
}

export function LongContentComponent({
	title = "长内容",
	content = "",
	className,
	isStreaming = false,
}: LongContentProps) {
	const [isExpanded, setIsExpanded] = useState(false)
	const [displayedContent, setDisplayedContent] = useState("")
	const [isTyping, setIsTyping] = useState(false)
	const typingRef = useRef<NodeJS.Timeout | null>(null)

	// 处理流式内容更新
	useEffect(() => {
		if (isStreaming) {
			console.log("LongContentComponent: Streaming detected", { title, contentLength: content.length })
		}

		if (isStreaming && content.length > displayedContent.length) {
			// 流式状态且内容在增长，启动打字机效果
			console.log("LongContentComponent: Starting typing effect", { fromLength: displayedContent.length, toLength: content.length })
			setIsTyping(true)
			continueTyping()
		} else if (!isStreaming || content.length < displayedContent.length) {
			// 非流式状态或内容缩短，直接显示
			console.log("LongContentComponent: Direct display", { contentLength: content.length, isStreaming, title })
			setDisplayedContent(content)
			setIsTyping(false)
			if (typingRef.current) {
				clearTimeout(typingRef.current)
				typingRef.current = null
			}
		}
	}, [content, isStreaming, displayedContent, title])

	const continueTyping = () => {
		if (typingRef.current) {
			clearTimeout(typingRef.current)
		}

		typingRef.current = setTimeout(() => {
			const current = displayedContent
			const target = content

			if (current.length < target.length) {
				// 每次添加几个字符，保持流畅性
				const charsToAdd = Math.min(
					Math.floor(Math.random() * 3) + 1,
					target.length - current.length
				)
				const newContent = target.slice(0, current.length + charsToAdd)
				setDisplayedContent(newContent)

				// 递归调用继续打字
				continueTyping()
			} else {
				// 打字完成
				setIsTyping(false)
			}
		}, 30 + Math.random() * 20) // 30-50ms的随机延迟
	}

	// 清理定时器
	useEffect(() => {
		return () => {
			if (typingRef.current) {
				clearTimeout(typingRef.current)
			}
		}
	}, [])

	const shouldShowIndicator = isStreaming || isTyping
	const displayTitle = title + (shouldShowIndicator ? " (生成中...)" : "")

	// 调试状态变化
	useEffect(() => {
		console.log("LongContentComponent: Status changed", {
			title,
			isStreaming,
			isTyping,
			shouldShowIndicator,
			displayTitle
		})
	}, [title, isStreaming, isTyping, shouldShowIndicator, displayTitle])

	return (
		<div className={cn("border border-border rounded-lg bg-card", className)}>
			<button
				type="button"
				onClick={() => setIsExpanded((prev) => !prev)}
				className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-accent transition-colors rounded-lg rounded-b-none"
			>
				<span className="text-muted-foreground">
					<div className={`transition-transform duration-300 ${isExpanded ? 'rotate-90' : 'rotate-0'}`}>
						<ChevronRight className="w-4 h-4" />
					</div>
				</span>
				<div className="flex items-center gap-2 flex-1 min-w-0">
					<span className="text-sm font-medium text-card-foreground truncate">
						{displayTitle}
					</span>
					{shouldShowIndicator && (
						<div className="flex items-center gap-1">
							<Loader2 className="w-3 h-3 animate-spin text-primary" />
							<div className="w-1 h-3 bg-primary animate-pulse" />
						</div>
					)}
				</div>
			</button>
			{isExpanded && (
				<div className="p-3 bg-muted border-t border-border rounded-b-lg transition-all duration-300">
					<MarkdownRenderer
						content={displayedContent}
						className="prose prose-sm dark:prose-invert max-w-none prose-p:text-foreground prose-headings:text-foreground prose-code:text-foreground"
					/>
				</div>
			)}
		</div>
	)
}
