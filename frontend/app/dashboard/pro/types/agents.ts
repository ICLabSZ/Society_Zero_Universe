/** @format */

/**
 * Agent Sets 数据模型定义
 * 基于后端 AgentSetsService 的返回结构
 */

export interface JSONSchemaProperty {
	type: "string" | "number" | "integer" | "boolean" | "object" | "array"
	description?: string
	minimum?: number
	maximum?: number
	enum?: string[]
	const?: string | number | boolean
	properties?: Record<string, JSONSchemaProperty>
	required?: string[]
	items?: JSONSchemaProperty
}

export interface AgentReasoningStage {
	name: string
	desc?: string
	[key: string]: unknown
}

export interface AgentType {
	id: string
	name: string
	archetype: "llm" | "rule"
	persona: string
	model?: string
	reasoning_stages?: AgentReasoningStage[]
	state_schema: {
		type: "object"
		properties: Record<string, JSONSchemaProperty>
		required?: string[]
	}
	default_state?: Record<string, any>
}

export interface AgentInstance {
	id: string
	type: string
	persona?: string
	state?: Record<string, any>
	model?: string
}

export interface AgentSetSummary {
	id: string
	name: string
	description: string
	tags: string[]
	num_types: number
	num_agents: number
	updated_at: string
}

export interface AgentSetDetailPage<T> {
	page: number
	page_size: number
	has_more: boolean
	next_page?: number | null
	items: T[]
}

export interface AgentSetDetail {
	version: {
		id: string
		name: string
		description: string
		created_at: string
		updated_at: string
	}
	metadata: {
		tags: string[]
	}
	counts: {
		types: number
		agents: number
	}
	types_page: AgentSetDetailPage<AgentType>
	agents_page: AgentSetDetailPage<AgentInstance>
}

export interface AgentSet extends AgentSetDetail {
	types: AgentType[]
	agents: AgentInstance[]
}
