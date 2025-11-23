"use client"

import type { CSSProperties } from "react"
import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"
import { CompactAuthorInfo } from "./compact-author-info"
import { ComponentList } from "./component-list"
import type { RenderableComponent } from "../core/component-registry"
import type { UserAttachment } from "@/app/dashboard/pro/lib/chunk-types"
import { UserMessageAttachments } from "./user-message-attachments"

interface Message {
  id: string
  author: "user" | "agent"
  components?: RenderableComponent[]
  timestamp: Date
  attachments?: UserAttachment[]
}

interface CompactMessageGroupProps {
	message: Message
}

export function CompactMessageGroup({ message }: CompactMessageGroupProps) {
	const [isMobile, setIsMobile] = useState(false)
	const componentList = message.components ?? []
	const attachments = message.attachments ?? []

	// 检测移动端
	useEffect(() => {
		const checkMobile = () => {
			setIsMobile(window.innerWidth < 768)
		}
		checkMobile()
		window.addEventListener('resize', checkMobile)
		return () => window.removeEventListener('resize', checkMobile)
	}, [])

	const authorIsUser = message.author === "user"

// UI分支的智能文本合并和样式优化
	const singleTextComponents = componentList.filter(
		(component) =>
			component.type === "Text" &&
			typeof component.props?.content === "string"
	)
	const combinedText = singleTextComponents
		.map((component) => component.props?.content as string)
		.join(" ")
		.trim()
	const hasOnlyTextComponents =
		componentList.length > 0 &&
		singleTextComponents.length === componentList.length
	const hasLineBreak =
		combinedText.includes("\n") || combinedText.includes("\r")
	const SHORT_TEXT_THRESHOLD = 48
	const isShortSimpleText =
		hasOnlyTextComponents &&
		!hasLineBreak &&
		combinedText.length > 0 &&
		combinedText.length <= SHORT_TEXT_THRESHOLD

	
	const bubbleClass = cn(
		authorIsUser
			? "bg-primary text-primary-foreground rounded-xl rounded-rr-lg p-2 sm:p-3"
			: "bg-muted rounded-xl rounded-rl-lg p-2 sm:p-3",
		"inline-flex flex-col max-w-full shadow-sm break-words",
		isShortSimpleText ? "w-auto" : "w-full"
	)

	return (
		<div
			className={cn(
				"flex w-full animate-in fade-in-0 slide-in-from-bottom-4 duration-500 mb-3 sm:mb-4",
				authorIsUser ? "justify-end" : "justify-start"
			)}
		>
			<div
				className={cn(
					"flex items-start gap-3 max-w-full"
				)}
			>
				{authorIsUser ? (
					// 用户消息：头像在右边
					<>
						<div
							className="flex-1 min-w-0 max-w-[calc(100%-44px)] md:max-w-[85%]"
						>
							{/* HEAD分支的附件功能 */}
							{authorIsUser && attachments.length > 0 && (
								<UserMessageAttachments attachments={attachments} />
							)}

							{/* UI分支的智能样式优化 */}
							<div className={cn(bubbleClass, "text-left")}>
								<ComponentList components={componentList} />
							</div>
						</div>
						<div className="flex-shrink-0 w-8 md:w-auto">
							<CompactAuthorInfo author={message.author} />
						</div>
					</>
				) : (
					// AI消息：头像在左边
					<>
						<div className="flex-shrink-0 w-8 md:w-auto">
							<CompactAuthorInfo author={message.author} />
						</div>
						<div
							className="flex-1 min-w-0 max-w-[calc(100%-44px)] md:max-w-[85%]"
						>
							{/* UI分支的智能样式优化 */}
							<div className={cn(bubbleClass, "text-left")}>
								<ComponentList components={componentList} />
								{!authorIsUser && componentList.length > 3 && (
									<div className="text-xs text-muted-foreground mt-2 pt-2 border-t border-border/50">
										💡 AI的工作过程可能包含多个步骤，刷新页面可能只显示最终总结
									</div>
								)}
							</div>
						</div>
					</>
				)}
			</div>
		</div>
	)
}
