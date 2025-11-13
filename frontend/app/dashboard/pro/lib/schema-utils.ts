/** @format */

/**
 * Schema 类型映射和常量定义
 */

import type { JSONSchemaProperty } from "@/app/dashboard/pro/types/agents"

/**
 * 类型名称的中英文映射
 */
export const TYPE_LABELS: Record<
	JSONSchemaProperty["type"],
	{ zh: string; en: string }
> = {
	string: { zh: "文本", en: "String" },
	number: { zh: "数字", en: "Number" },
	integer: { zh: "整数", en: "Integer" },
	boolean: { zh: "布尔值", en: "Boolean" },
	object: { zh: "对象", en: "Object" },
	array: { zh: "数组", en: "Array" },
}

/**
 * 获取类型的默认值
 */
export function getDefaultValueForType(
	type: JSONSchemaProperty["type"]
): any {
	switch (type) {
		case "string":
			return ""
		case "number":
		case "integer":
			return 0
		case "boolean":
			return false
		case "object":
			return {}
		case "array":
			return []
		default:
			return null
	}
}

/**
 * 创建一个新的空 Schema
 */
export function createEmptySchema(
	type: JSONSchemaProperty["type"] = "string"
): JSONSchemaProperty {
	const schema: JSONSchemaProperty = { type }

	if (type === "object") {
		schema.properties = {}
		schema.required = []
	} else if (type === "array") {
		schema.items = createEmptySchema("string")
	}

	return schema
}

/**
 * 验证 Schema 的基本合法性
 * TODO: 完善验证逻辑
 */
export function validateSchema(schema: JSONSchemaProperty): {
	valid: boolean
	errors: string[]
} {
	const errors: string[] = []

	// 基础类型检查
	if (!schema.type) {
		errors.push("缺少 type 字段")
	}

	// 数值范围检查
	if (
		(schema.type === "number" || schema.type === "integer") &&
		schema.minimum !== undefined &&
		schema.maximum !== undefined
	) {
		if (schema.minimum > schema.maximum) {
			errors.push("minimum 不能大于 maximum")
		}
	}

	// 枚举检查
	if (schema.enum !== undefined) {
		if (!Array.isArray(schema.enum) || schema.enum.length === 0) {
			errors.push("enum 必须是非空数组")
		}
	}

	// 对象检查
	if (schema.type === "object") {
		if (schema.required && !Array.isArray(schema.required)) {
			errors.push("required 必须是数组")
		}
	}

	// 数组检查
	if (schema.type === "array" && !schema.items) {
		errors.push("array 类型必须定义 items")
	}

	return {
		valid: errors.length === 0,
		errors,
	}
}
