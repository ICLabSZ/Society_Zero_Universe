/** @format */

"use client"

import { useState } from "react"
import { AuthorInfo } from "./author-info"
import { ComponentList } from "./component-list"
import type { RenderableComponent } from "../core/component-registry"

interface Message {
	id: string
	author: "user" | "agent"
	components: RenderableComponent[]
	timestamp: Date
}

interface MessageGroupProps {
	message: Message
}

export function MessageGroup({ message }: MessageGroupProps) {
	// 检查是否包含长文本内容
	const hasLongText = message.components.some(component => {
		if (component.type === "Text" && component.props?.content) {
			return component.props.content.length > 500
		}
		if (component.type === "Code" && component.props?.code) {
			return component.props.code.length > 300
		}
		return false
	})

	const contentWrapper = hasLongText
		? "flex-1 min-w-0 max-w-full overflow-x-auto smooth-scroll"
		: "flex-1 min-w-0"

	return (
		<div
			className='flex gap-3 group relative'
		>
			<AuthorInfo author={message.author} />
			<div className={contentWrapper}>
				<ComponentList components={message.components} />
			</div>
		</div>
	)
}