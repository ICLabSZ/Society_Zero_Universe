/** @format */

"use client"

import { Streamdown } from "streamdown"
import { useEventBus } from "../core/event-bus"

interface MarkdownRendererProps {
	content: string
	className?: string
	parseIncomplete?: boolean
}

export function MarkdownRenderer({
	content,
	className = "prose prose-neutral dark:prose-invert max-w-none prose-headings:text-foreground prose-p:text-foreground prose-code:text-foreground prose-pre:bg-muted prose-blockquote:text-muted-foreground prose-blockquote:border-border",
	parseIncomplete = true,
}: MarkdownRendererProps) {
	const eventBus = useEventBus()

	return (
		<Streamdown
			parseIncompleteMarkdown={parseIncomplete}
			defaultOrigin='http://localhost:3000'
			allowedLinkPrefixes={["http://", "https://", "@"]}
			components={{
				// 自定义@文件引用处理
				a: ({ href, children }) => {
					if (href?.startsWith("@")) {
						return (
							<button
								onClick={() =>
									eventBus.emit("canvas:open-file", {
										filename: href,
									})
								}
								className='text-primary hover:text-primary/80 underline cursor-pointer'
							>
								{children}
							</button>
						)
					}
					return (
						<a
							href={href}
							className='text-primary hover:text-primary/80 underline'
							target='_blank'
							rel='noopener noreferrer'
						>
							{children}
						</a>
					)
				},
			}}
			className={className}
		>
			{content}
		</Streamdown>
	)
}
