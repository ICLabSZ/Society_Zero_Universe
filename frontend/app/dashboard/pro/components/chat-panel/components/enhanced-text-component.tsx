/** @format */

"use client"

import { TextComponent } from "./text-component"

interface EnhancedTextComponentProps {
	content: string
	className?: string
	isFinalAnswer?: boolean
	isThought?: boolean
	isStreaming?: boolean
	onComplete?: () => void
}

export function EnhancedTextComponent({
	content,
	className,
	isFinalAnswer,
	isThought = false,
	isStreaming = false,
	onComplete,
}: EnhancedTextComponentProps) {
	// 普通文本始终使用原始样式，不使用流动效果
	console.log("EnhancedTextComponent: Using regular text component", { contentLength: content.length, isStreaming, isThought })

	// 否则使用原始的文本组件
	return (
		<TextComponent
			content={content}
			className={className}
			isFinalAnswer={isFinalAnswer}
			isThought={isThought}
		/>
	)
}