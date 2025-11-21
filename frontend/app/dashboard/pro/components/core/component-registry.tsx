/** @format */

"use client"

import { createContext, useContext, type ReactNode } from "react"
import type { JSX } from "react"
import { TextComponent } from "../chat-panel/components/text-component"
import { EnhancedTextComponent } from "../chat-panel/components/enhanced-text-component"
import { CodeComponent } from "../chat-panel/components/code-component"
import { ActionComponent } from "../chat-panel/components/action-component"
import { PlanComponent } from "../chat-panel/components/plan-component"
import { StructuredDataComponent } from "../chat-panel/components/structured-data-component"
import { WorkflowStatus } from "../chat-panel/workflow-status"
import { TokenUsageComponent } from "../chat-panel/components/token-usage-component"
import { SystemMessage } from "../chat-panel/components/system-message"
import { LongContentComponent } from "../chat-panel/components/long-content-component"
import { StreamingPlaceholder } from "../chat-panel/components/streaming-placeholder"

export interface RenderableComponent {
	type: string
	props: Record<string, any>
}

type ComponentRenderer = (props: any) => JSX.Element | null

interface ComponentRegistry {
    register: (type: string, component: ComponentRenderer) => void
    get: (type: string) => ComponentRenderer | undefined
    render: (component: RenderableComponent, index?: number) => JSX.Element | null
}

const ComponentRegistryContext = createContext<ComponentRegistry | null>(null)

export function ComponentRegistryProvider({
	children,
}: {
	children: ReactNode
}) {
	const registry = new Map<string, ComponentRenderer>()

	// Register base components
	registry.set("Text", EnhancedTextComponent)
	registry.set("Code", CodeComponent)
	registry.set("Action", ActionComponent)
	registry.set("Plan", PlanComponent)
	registry.set("StructuredData", StructuredDataComponent)
	registry.set("WorkflowStatus", WorkflowStatus)
	registry.set("TokenUsage", TokenUsageComponent)
	registry.set("SystemMessage", SystemMessage)
	registry.set("LongContent", LongContentComponent)
	registry.set("StreamingPlaceholder", StreamingPlaceholder)

	// Register Agent Component types with proper props
	registry.set("thought", (props) => (
		<TextComponent
			{...props}
			isThought={true}
		/>
	)) // 思考组件显示为文本
	registry.set("final_answer", (props) => (
		<TextComponent
			{...props}
			isFinalAnswer={true}
		/>
	)) // 最终答案显示为文本
	registry.set("action", ActionComponent) // 工具调用显示为Action组件
	registry.set("observation", TextComponent) // 观察结果显示为文本
	registry.set("error", TextComponent) // 错误信息显示为文本

	// 兼容旧的类名格式
	registry.set("StructuredThoughtComponent", TextComponent)
	registry.set("StructuredFinalAnswerComponent", TextComponent)
	registry.set("StructuredActionComponent", ActionComponent)
	registry.set("StructuredObservationComponent", TextComponent)
	registry.set("StructuredErrorComponent", TextComponent)

	const register = (type: string, component: ComponentRenderer) => {
		registry.set(type, component)
	}

	const get = (type: string) => {
		return registry.get(type)
	}

	const render = (component: RenderableComponent, index?: number) => {
		const Component = registry.get(component.type)
		if (!Component) {
			console.warn(
				`Component type "${component.type}" not found in registry`
			)
			return null
		}

		// 使用稳定的key，避免组件重新挂载
		// 优先使用组件的唯一标识符，否则使用index
		const stableKey =
			component.props.action_id ||
			component.props.id ||
			`${component.type}-${index || 0}`

		return (
			<Component
				key={stableKey}
				{...component.props}
			/>
		)
	}

	const componentRegistry: ComponentRegistry = { register, get, render }

	return (
		<ComponentRegistryContext.Provider value={componentRegistry}>
			{children}
		</ComponentRegistryContext.Provider>
	)
}

export function useComponentRegistry() {
	const context = useContext(ComponentRegistryContext)
	if (!context) {
		throw new Error(
			"useComponentRegistry must be used within ComponentRegistryProvider"
		)
	}
	return context
}
