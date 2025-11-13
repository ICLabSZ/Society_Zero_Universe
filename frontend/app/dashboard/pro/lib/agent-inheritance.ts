/** @format */

/**
 * Agent 继承机制辅助函数
 * 用于在前端运行时解析 agent instance 从其 type 继承的属性
 */

import type { AgentType, AgentInstance, JSONSchemaProperty } from "@/app/dashboard/pro/types/agents"

/**
 * 解析后的 Agent Instance（所有字段都已填充）
 */
export interface ResolvedAgentInstance {
	id: string
	type: string
	persona: string
	state: Record<string, any>
}

/**
 * 解析单个 agent instance，合并继承的属性
 * @param instance 原始 instance
 * @param types 所有可用的 types
 * @returns 解析后的 instance（所有字段都已填充）
 */
export function resolveAgentInstance(
	instance: AgentInstance,
	types: AgentType[]
): ResolvedAgentInstance {
	const type = types.find((t) => t.id === instance.type)
	if (!type) {
		throw new Error(`Type '${instance.type}' not found for agent '${instance.id}'`)
	}

	return {
		id: instance.id,
		type: instance.type,
		persona: instance.persona ?? type.persona,
		state: instance.state ?? generateDefaultState(type.state_schema),
	}
}

/**
 * 批量解析 agent instances
 * @param instances 原始 instances
 * @param types 所有可用的 types
 * @returns 解析后的 instances
 */
export function resolveAgentInstances(
	instances: AgentInstance[],
	types: AgentType[]
): ResolvedAgentInstance[] {
	return instances.map((instance) => resolveAgentInstance(instance, types))
}

/**
 * 根据 JSON Schema 生成默认 state 值
 * @param schema state_schema 对象
 * @returns 默认 state 对象
 */
export function generateDefaultState(schema: {
	type: "object"
	properties: Record<string, JSONSchemaProperty>
	required?: string[]
}): Record<string, any> {
	const state: Record<string, any> = {}

	for (const [key, prop] of Object.entries(schema.properties)) {
		state[key] = getDefaultValueForProperty(prop)
	}

	return state
}

/**
 * 为单个 JSON Schema 属性生成默认值
 */
function getDefaultValueForProperty(prop: JSONSchemaProperty): any {
	// 如果定义了 const，直接使用
	if (prop.const !== undefined) {
		return prop.const
	}

	// 如果定义了 enum，使用第一个值
	if (prop.enum && prop.enum.length > 0) {
		return prop.enum[0]
	}

	// 根据类型生成默认值
	switch (prop.type) {
		case "string":
			return ""
		case "number":
		case "integer":
			// 如果定义了 minimum，使用它；否则使用 0
			return prop.minimum ?? 0
		case "boolean":
			return false
		case "array":
			return []
		case "object":
			// 如果有嵌套的 properties，递归生成
			if (prop.properties) {
				return generateDefaultState({
					type: "object",
					properties: prop.properties,
					required: prop.required,
				})
			}
			return {}
		default:
			return null
	}
}

/**
 * 检查 agent instance 是否使用了继承
 * @param instance agent instance
 * @returns { hasPersonaInheritance, hasStateInheritance }
 */
export function checkInheritance(instance: AgentInstance): {
	hasPersonaInheritance: boolean
	hasStateInheritance: boolean
} {
	return {
		hasPersonaInheritance: instance.persona === undefined,
		hasStateInheritance: instance.state === undefined,
	}
}
