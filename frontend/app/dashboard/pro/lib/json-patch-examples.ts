/** @format */

/**
 * JSON Patch 使用示例
 * 演示如何在 Agents 系统中使用 JSON Patch API
 */

import { useAgentsState } from "@/hooks/use-agents-state"
import {
	replacePatch,
	addPatch,
	removePatch,
	appendToArrayPatch,
	buildJsonPointer,
	type PatchOperation,
} from "@/lib/json-patch-utils"

/**
 * 示例 1: 更新组的名称和描述
 */
export async function exampleUpdateGroupInfo() {
	const { updateAgentSet } = useAgentsState()

	const patches: PatchOperation[] = [
		replacePatch("/version/name", "新的组名"),
		replacePatch("/version/description", "新的组描述"),
	]

	await updateAgentSet("group_id", patches)
}

/**
 * 示例 2: 修改某个类型的 Persona
 */
export async function exampleUpdateTypePersona() {
	const { updateAgentSet } = useAgentsState()

	// 假设要修改 types 数组中索引为 0 的类型
	const patches: PatchOperation[] = [
		replacePatch("/types/0/persona", "你是一个愤世嫉俗的评论者"),
	]

	await updateAgentSet("group_id", patches)
}

/**
 * 示例 3: 添加新的智能体类型
 */
export async function exampleAddNewType() {
	const { updateAgentSet } = useAgentsState()

	const newType = {
		id: "new_type_id",
		name: "新类型",
		archetype: "llm" as const,
		persona: "这是新类型的 persona",
		state_schema: {
			type: "object" as const,
			properties: {
				trust_level: {
					type: "number" as const,
					description: "信任级别",
					minimum: 0,
					maximum: 1,
				},
			},
			required: ["trust_level"],
		},
	}

	const patches: PatchOperation[] = [
		// 在 types 数组末尾添加
		appendToArrayPatch("/types", newType),
	]

	await updateAgentSet("group_id", patches)
}

/**
 * 示例 4: 修改类型的 State Schema
 */
export async function exampleUpdateStateSchema() {
	const { updateAgentSet } = useAgentsState()

	// 添加新的 state_schema 属性
	const patches: PatchOperation[] = [
		addPatch("/types/0/state_schema/properties/age", {
			type: "integer",
			description: "年龄",
			minimum: 18,
			maximum: 80,
		}),
		// 更新 required 数组
		replacePatch("/types/0/state_schema/required", [
			"digital_trust",
			"age",
		]),
	]

	await updateAgentSet("group_id", patches)
}

/**
 * 示例 5: 删除某个智能体实例
 */
export async function exampleDeleteAgent() {
	const { updateAgentSet } = useAgentsState()

	// 删除 agents 数组中索引为 2 的实例
	const patches: PatchOperation[] = [removePatch("/agents/2")]

	await updateAgentSet("group_id", patches)
}

/**
 * 示例 6: 批量操作 - 原子化更新
 */
export async function exampleBatchUpdate() {
	const { updateAgentSet } = useAgentsState()

	const patches: PatchOperation[] = [
		// 1. 修改类型名称
		replacePatch("/types/0/name", "更新后的类型名"),
		// 2. 修改类型 persona
		replacePatch("/types/0/persona", "更新后的 persona"),
		// 3. 添加新的 state_schema 属性
		addPatch("/types/0/state_schema/properties/score", {
			type: "number",
			description: "评分",
			minimum: 0,
			maximum: 100,
		}),
		// 4. 添加新实例
		appendToArrayPatch("/agents", {
			id: "new_agent_1",
			type: "type_id",
			persona: "特定实例的 persona",
			state: {
				digital_trust: 0.5,
				score: 75,
			},
		}),
	]

	// 所有操作在一个请求中原子化执行
	await updateAgentSet("group_id", patches)
}

/**
 * 示例 7: 使用辅助函数构建复杂路径
 */
export async function exampleComplexPath() {
	const { updateAgentSet } = useAgentsState()

	// 构建嵌套路径
	const typeIndex = 0
	const propertyName = "user-score" // 包含特殊字符

	const path = buildJsonPointer([
		"types",
		typeIndex,
		"state_schema",
		"properties",
		propertyName,
	])
	// 结果: /types/0/state_schema/properties/user~1score

	const patches: PatchOperation[] = [
		addPatch(path, {
			type: "number",
			description: "用户评分",
			minimum: 0,
			maximum: 10,
		}),
	]

	await updateAgentSet("group_id", patches)
}

/**
 * 示例 8: 错误处理
 */
export async function exampleErrorHandling() {
	const { updateAgentSet } = useAgentsState()

	try {
		const patches: PatchOperation[] = [
			replacePatch("/types/0/persona", "新的 persona"),
		]

		await updateAgentSet("group_id", patches)
		console.log("更新成功")
	} catch (error) {
		console.error("更新失败，已自动回滚:", error)
		// 状态已自动回滚到更新前
	}
}
