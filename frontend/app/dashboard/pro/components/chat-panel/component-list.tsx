/** @format */

"use client"

import type { ReactNode } from "react"
import {
	useComponentRegistry,
	type RenderableComponent,
} from "../core/component-registry"
import { ActionGroup } from "./components/action-group"

interface ComponentListProps {
	components: RenderableComponent[]
}

export function ComponentList({ components }: ComponentListProps) {
	const registry = useComponentRegistry()

	// 判断是否为 Action 类型（兼容大小写与旧格式）
	const isActionType = (c: RenderableComponent) => {
		const t = c.type
		return (
			t === "Action" || t === "action" || t === "StructuredActionComponent"
		)
	}

	const isWhitespaceOnlyText = (component: RenderableComponent) => {
		if (component.type !== "Text" && component.type !== "SystemMessage") {
			return false
		}
		const content = component.props?.content
		return typeof content === "string" && content.trim().length === 0
	}

	// 检查是否为思考内容
	const isThoughtText = (component: RenderableComponent) => {
		if (component.type !== "Text") {
			return false
		}
		return component.props?.className?.includes("text-gray-500 italic") ||
			   component.props?.isThought === true
	}

	const renderedItems: ReactNode[] = []
	let actionBuffer: RenderableComponent[] = []
	let actionGroupIndex = 0

	const flushActionBuffer = () => {
		if (actionBuffer.length === 0) return

		const baseKey = actionBuffer
			.map(
				(action, idx) =>
					action.props?.action_id ||
					action.props?.id ||
					`${action.type}-${idx}`
			)
			.join("-")

		const groupKey =
			(baseKey ? `${baseKey}-` : "action-group-") + actionGroupIndex

		renderedItems.push(
			<ActionGroup
				key={groupKey}
				actions={actionBuffer}
			/>
		)

		actionBuffer = []
		actionGroupIndex += 1
	}

	// 保持原始时序结构，确保文本和Action正确显示
	components.forEach((component, index) => {
		if (isActionType(component)) {
			actionBuffer.push(component)
			return
		}

		// 过滤空白文本，但保持时序
		if (isWhitespaceOnlyText(component)) {
			return
		}

		// 处理非Action组件
		flushActionBuffer()

		const rendered = registry.render(component, index)
		if (rendered === null) {
			return
		}

		const key =
			component.props?.id ||
			component.props?.action_id ||
			`${component.type}-${index}`

		renderedItems.push(
			<div key={key} className={isThoughtText(component) ? 'mt-2 mb-2' : ''}>
				{rendered}
			</div>
		)
	})

	flushActionBuffer()

	return <div className='space-y-3'>{renderedItems}</div>
}
