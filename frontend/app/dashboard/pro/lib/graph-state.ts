/** @format */

import type { NetworkNode, NetworkLink } from "@/app/dashboard/pro/components/experiments/visualizers/types"

/**
 * 图状态
 */
export interface GraphState {
	nodes: NetworkNode[]
	links: NetworkLink[]
	nodesMap: Map<string, NetworkNode>
	linksSet: Set<string>
}

/**
 * 图动作类型
 */
export type GraphAction =
	// 初始化和重置
	| {
			type: "INIT_FROM_SNAPSHOT"
			payload: {
				nodes: string[]
				edges: [string, string][]
			}
	  }
	| {
			type: "RESET"
	  }
	// 节点操作
	| {
			type: "ADD_NODE"
			payload: {
				nodeId: string
				attributes?: Partial<NetworkNode>
			}
	  }
	| {
			type: "REMOVE_NODE"
			payload: {
				nodeId: string
			}
	  }
	| {
			type: "UPDATE_NODE"
			payload: {
				nodeId: string
				updates: Partial<NetworkNode>
			}
	  }
	| {
			type: "HIGHLIGHT_NODE"
			payload: {
				nodeId: string
				duration?: number
			}
	  }
	| {
			type: "CLEAR_HIGHLIGHTS"
	  }
	// 边操作
	| {
			type: "ADD_EDGE"
			payload: {
				source: string
				target: string
			}
	  }
	| {
			type: "REMOVE_EDGE"
			payload: {
				source: string
				target: string
			}
	  }
	// 批量操作
	| {
			type: "BATCH_UPDATE_NODES"
			payload: {
				updates: Record<string, Partial<NetworkNode>>
			}
	  }

/**
 * 生成边的唯一键
 */
function getLinkKey(source: string, target: string): string {
	return `${source}->${target}`
}

/**
 * 图状态 Reducer
 *
 * 管理网络图的状态，支持：
 * - 从 snapshot 初始化
 * - 增量添加/删除边
 * - 去重处理
 */
export function graphReducer(
	state: GraphState,
	action: GraphAction
): GraphState {
	switch (action.type) {
		case "INIT_FROM_SNAPSHOT": {
			const { nodes: nodeIds, edges } = action.payload

			// 创建节点数组和映射
			const nodes: NetworkNode[] = nodeIds.map((id) => ({
				id,
				name: id,
				color: undefined,
				size: 5,
			}))

			const nodesMap = new Map<string, NetworkNode>()
			nodes.forEach((node) => nodesMap.set(node.id, node))

			// 创建连接数组和集合（用于去重）
			const links: NetworkLink[] = []
			const linksSet = new Set<string>()

			edges.forEach(([source, target]) => {
				const key = getLinkKey(source, target)
				if (!linksSet.has(key)) {
					linksSet.add(key)
					links.push({ source, target })
				}
			})

			return {
				nodes,
				links,
				nodesMap,
				linksSet,
			}
		}

		case "ADD_NODE": {
			const { nodeId, attributes } = action.payload

			// 如果节点已存在，不做操作
			if (state.nodesMap.has(nodeId)) {
				return state
			}

			const newNode: NetworkNode = {
				id: nodeId,
				name: nodeId,
				color: undefined,
				size: 5,
				...attributes,
			}

			const newNodesMap = new Map(state.nodesMap)
			newNodesMap.set(nodeId, newNode)

			return {
				...state,
				nodes: [...state.nodes, newNode],
				nodesMap: newNodesMap,
			}
		}

		case "REMOVE_NODE": {
			const { nodeId } = action.payload

			// 如果节点不存在，不做操作
			if (!state.nodesMap.has(nodeId)) {
				return state
			}

			// 移除节点
			const newNodes = state.nodes.filter((node) => node.id !== nodeId)
			const newNodesMap = new Map(state.nodesMap)
			newNodesMap.delete(nodeId)

			// 移除与该节点相关的所有边
			const newLinks = state.links.filter(
				(link) => link.source !== nodeId && link.target !== nodeId
			)
			const newLinksSet = new Set<string>()
			newLinks.forEach((link) => {
				newLinksSet.add(getLinkKey(link.source, link.target))
			})

			return {
				nodes: newNodes,
				links: newLinks,
				nodesMap: newNodesMap,
				linksSet: newLinksSet,
			}
		}

		case "UPDATE_NODE": {
			const { nodeId, updates } = action.payload

			// 如果节点不存在，不做操作
			if (!state.nodesMap.has(nodeId)) {
				return state
			}

			const existingNode = state.nodesMap.get(nodeId)!
			const updatedNode = { ...existingNode, ...updates }

			const newNodesMap = new Map(state.nodesMap)
			newNodesMap.set(nodeId, updatedNode)

			const newNodes = state.nodes.map((node) =>
				node.id === nodeId ? updatedNode : node
			)

			return {
				...state,
				nodes: newNodes,
				nodesMap: newNodesMap,
			}
		}

		case "HIGHLIGHT_NODE": {
			const { nodeId, duration = 3000 } = action.payload

			// 如果节点不存在，不做操作
			if (!state.nodesMap.has(nodeId)) {
				return state
			}

			const existingNode = state.nodesMap.get(nodeId)!
			const updatedNode = {
				...existingNode,
				highlighted: true,
				highlightedUntil: Date.now() + duration,
			}

			const newNodesMap = new Map(state.nodesMap)
			newNodesMap.set(nodeId, updatedNode)

			const newNodes = state.nodes.map((node) =>
				node.id === nodeId ? updatedNode : node
			)

			return {
				...state,
				nodes: newNodes,
				nodesMap: newNodesMap,
			}
		}

		case "CLEAR_HIGHLIGHTS": {
			const now = Date.now()
			let hasChanges = false

			const newNodes = state.nodes.map((node) => {
				if (node.highlighted) {
					const highlightedUntil = (node as any).highlightedUntil || 0
					if (now >= highlightedUntil) {
						hasChanges = true
						const { highlighted, highlightedUntil, ...rest } = node as any
						return rest as NetworkNode
					}
				}
				return node
			})

			if (!hasChanges) {
				return state
			}

			const newNodesMap = new Map<string, NetworkNode>()
			newNodes.forEach((node) => newNodesMap.set(node.id, node))

			return {
				...state,
				nodes: newNodes,
				nodesMap: newNodesMap,
			}
		}

		case "ADD_EDGE": {
			const { source, target } = action.payload
			const key = getLinkKey(source, target)

			// 如果边已存在，不做任何操作
			if (state.linksSet.has(key)) {
				return state
			}

			// 添加新边
			const newLinksSet = new Set(state.linksSet)
			newLinksSet.add(key)

			const newLinks = [...state.links, { source, target }]

			return {
				...state,
				links: newLinks,
				linksSet: newLinksSet,
			}
		}

		case "REMOVE_EDGE": {
			const { source, target } = action.payload
			const key = getLinkKey(source, target)

			// 如果边不存在，不做任何操作
			if (!state.linksSet.has(key)) {
				return state
			}

			// 移除边
			const newLinksSet = new Set(state.linksSet)
			newLinksSet.delete(key)

			const newLinks = state.links.filter(
				(link) => getLinkKey(link.source, link.target) !== key
			)

			return {
				...state,
				links: newLinks,
				linksSet: newLinksSet,
			}
		}

		case "BATCH_UPDATE_NODES": {
			const { updates } = action.payload
			let hasChanges = false

			const newNodes = state.nodes.map((node) => {
				if (updates[node.id]) {
					hasChanges = true
					return { ...node, ...updates[node.id] }
				}
				return node
			})

			if (!hasChanges) {
				return state
			}

			const newNodesMap = new Map<string, NetworkNode>()
			newNodes.forEach((node) => newNodesMap.set(node.id, node))

			return {
				...state,
				nodes: newNodes,
				nodesMap: newNodesMap,
			}
		}

		case "RESET": {
			return {
				nodes: [],
				links: [],
				nodesMap: new Map(),
				linksSet: new Set(),
			}
		}

		default:
			return state
	}
}

/**
 * 初始图状态
 */
export const initialGraphState: GraphState = {
	nodes: [],
	links: [],
	nodesMap: new Map(),
	linksSet: new Set(),
}
