/** @format */

"use client"

import { useState } from "react"
import { ChevronDown, ChevronRight } from "lucide-react"
import { useEventBus } from "../../core/event-bus"
import { MarkdownRenderer } from "../../ui/markdown-renderer"

interface TextComponentProps {
	content: string
	className?: string
	isFinalAnswer?: boolean
	isThought?: boolean
}

export function TextComponent({
	content,
	className,
	isFinalAnswer,
	isThought = false,
}: TextComponentProps) {
	const eventBus = useEventBus()
	const [isCollapsed, setIsCollapsed] = useState(false)

	// 判断是否为长文本
	const isLongText = content.length > 500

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
						className='text-primary hover:text-primary/80 underline cursor-pointer bg-primary/10 px-1 rounded'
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

	// 如果是思考内容，支持折叠
	if (isThought) {
		return (
			<div className='prose prose-invert max-w-none'>
				<div className='flex items-start gap-2'>
					<button
						onClick={() => setIsCollapsed(!isCollapsed)}
						className='p-1 hover:bg-[#333] rounded transition-colors mt-0.5 flex-shrink-0'
					>
						{isCollapsed ? (
							<ChevronRight className='w-4 h-4 text-[#888]' />
						) : (
							<ChevronDown className='w-4 h-4 text-[#888]' />
						)}
					</button>
					<div className='flex-1 min-w-0'>
						{isCollapsed ? (
							<div className='text-gray-500 italic truncate'>
								{content.split("\n")[0]}...
							</div>
						) : (
							<div className='text-gray-500 italic'>
								<MarkdownRenderer content={content} />
							</div>
						)}
					</div>
				</div>
			</div>
		)
	}

	// 如果是长文本，也支持折叠
	if (isLongText) {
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
						{/* 显示内容标题 */}
						<div className='mb-2'>
							<div className='text-sm text-muted-foreground font-medium'>
								{content.split('\n')[0].slice(0, 100)}{content.length > 100 ? '...' : ''}
							</div>
						</div>

						{/* 内容区域 */}
						<div className={`transition-all duration-300 ${isCollapsed ? 'max-h-0 opacity-0 overflow-hidden' : 'max-h-none opacity-100'}`}>
							<MarkdownRenderer
								content={content}
								className={className}
							/>
						</div>
					</div>
				</div>
			</div>
		)
	}

	// 普通文本用Markdown渲染
	return (
		<MarkdownRenderer
			content={content}
			className={className}
		/>
	)
}
