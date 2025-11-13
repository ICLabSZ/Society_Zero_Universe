/** @format */

import { applyPatch as applyJsonPatch, Operation } from "fast-json-patch"

/**
 * JSON Patch 工具函数
 * 基于 RFC 6902 标准
 */

export type PatchOperation = Operation

/**
 * 应用 JSON Patch 到文档
 * @param doc 要修改的文档
 * @param patches JSON Patch 操作数组
 * @returns 修改后的文档
 */
export function applyPatch<T>(doc: T, patches: PatchOperation[]): T {
	// 深拷贝以避免修改原对象
	const cloned = structuredClone(doc)
	const result = applyJsonPatch(cloned, patches, true, false)
	return result.newDocument as T
}

/**
 * 生成常用的 JSON Patch 操作
 */

/**
 * 替换操作
 * @param path JSON Pointer 路径
 * @param value 新值
 */
export function replacePatch(path: string, value: any): PatchOperation {
	return {
		op: "replace",
		path,
		value,
	}
}

/**
 * 添加操作
 * @param path JSON Pointer 路径
 * @param value 要添加的值
 */
export function addPatch(path: string, value: any): PatchOperation {
	return {
		op: "add",
		path,
		value,
	}
}

/**
 * 删除操作
 * @param path JSON Pointer 路径
 */
export function removePatch(path: string): PatchOperation {
	return {
		op: "remove",
		path,
	}
}

/**
 * 辅助函数：在数组末尾添加元素
 * @param arrayPath 数组的 JSON Pointer 路径
 * @param value 要添加的值
 */
export function appendToArrayPatch(
	arrayPath: string,
	value: any
): PatchOperation {
	return addPatch(`${arrayPath}/-`, value)
}

/**
 * 辅助函数：更新对象的嵌套字段
 * @param basePath 对象的基础路径
 * @param field 字段名
 * @param value 新值
 */
export function updateFieldPatch(
	basePath: string,
	field: string,
	value: any
): PatchOperation {
	return replacePatch(`${basePath}/${field}`, value)
}

/**
 * 验证 JSON Pointer 路径格式
 * @param path JSON Pointer 路径
 * @returns 是否有效
 */
export function isValidJsonPointer(path: string): boolean {
	if (!path.startsWith("/")) return false
	// 基本验证：不应包含连续的 //
	if (path.includes("//")) return false
	return true
}

/**
 * 转义 JSON Pointer 中的特殊字符
 * @param str 要转义的字符串
 * @returns 转义后的字符串
 */
export function escapeJsonPointer(str: string): string {
	return str.replace(/~/g, "~0").replace(/\//g, "~1")
}

/**
 * 构建 JSON Pointer 路径
 * @param segments 路径段数组
 * @returns JSON Pointer 路径
 */
export function buildJsonPointer(segments: (string | number)[]): string {
	return (
		"/" +
		segments
			.map((seg) =>
				typeof seg === "string" ? escapeJsonPointer(seg) : String(seg)
			)
			.join("/")
	)
}

/**
 * 移除对象中所有值为 undefined 的属性（深度清理）
 * @param obj 要清理的对象
 * @returns 清理后的对象
 */
export function removeUndefined<T>(obj: T): T {
	if (obj === null || obj === undefined) {
		return obj
	}

	if (Array.isArray(obj)) {
		return obj.map((item) => removeUndefined(item)) as T
	}

	if (typeof obj === "object") {
		const result: any = {}
		for (const key in obj) {
			if (Object.prototype.hasOwnProperty.call(obj, key)) {
				const value = (obj as any)[key]
				if (value !== undefined) {
					result[key] = removeUndefined(value)
				}
			}
		}
		return result as T
	}

	return obj
}
