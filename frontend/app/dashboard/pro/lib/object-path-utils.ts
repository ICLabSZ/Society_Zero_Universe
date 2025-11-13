/** @format */

/**
 * 对象路径管理工具函数
 * 用于处理嵌套对象的深层路径访问和修改
 */

/**
 * 根据路径获取嵌套对象中的值
 * @param obj 目标对象
 * @param path 路径数组，如 ['user', 'address', 'city']
 * @returns 路径对应的值，如果路径不存在返回 undefined
 */
export function getValueByPath(
	obj: any,
	path: (string | number)[]
): any | undefined {
	if (path.length === 0) return obj

	let current = obj
	for (const key of path) {
		if (current == null) return undefined
		current = current[key]
	}
	return current
}

/**
 * 根据路径设置嵌套对象中的值（会修改原对象）
 * @param obj 目标对象
 * @param path 路径数组
 * @param value 要设置的值
 */
export function setValueByPath(
	obj: any,
	path: (string | number)[],
	value: any
): void {
	if (path.length === 0) {
		throw new Error("Path cannot be empty")
	}

	let current = obj
	for (let i = 0; i < path.length - 1; i++) {
		const key = path[i]
		const nextKey = path[i + 1]

		// 如果当前键不存在，根据下一个键的类型创建对象或数组
		if (current[key] == null) {
			current[key] = typeof nextKey === "number" ? [] : {}
		}

		current = current[key]
	}

	// 设置最后一个键的值
	const lastKey = path[path.length - 1]
	current[lastKey] = value
}

/**
 * 根据路径删除嵌套对象中的值（会修改原对象）
 * @param obj 目标对象
 * @param path 路径数组
 */
export function deleteValueByPath(
	obj: any,
	path: (string | number)[]
): void {
	if (path.length === 0) {
		throw new Error("Path cannot be empty")
	}

	let current = obj
	for (let i = 0; i < path.length - 1; i++) {
		const key = path[i]
		if (current[key] == null) return
		current = current[key]
	}

	const lastKey = path[path.length - 1]
	if (Array.isArray(current)) {
		current.splice(lastKey as number, 1)
	} else {
		delete current[lastKey]
	}
}

/**
 * 深度克隆对象（使用 structuredClone）
 * @param obj 要克隆的对象
 * @returns 克隆后的新对象
 */
export function deepClone<T>(obj: T): T {
	return structuredClone(obj)
}

/**
 * 在数组中移动元素位置
 * @param arr 数组
 * @param fromIndex 源索引
 * @param toIndex 目标索引
 */
export function moveArrayItem<T>(
	arr: T[],
	fromIndex: number,
	toIndex: number
): T[] {
	const newArr = [...arr]
	const [item] = newArr.splice(fromIndex, 1)
	newArr.splice(toIndex, 0, item)
	return newArr
}
