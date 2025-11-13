/** @format */

/**
 * 网络图中的节点对象
 */
export interface NetworkNode {
	id: string
	name?: string
	color?: string
	size?: number
	group?: string | number
	[key: string]: unknown
}

/**
 * 网络图中的连接对象
 */
export interface NetworkLink {
	source: string
	target: string
	value?: number
	color?: string
	[key: string]: unknown
}

/**
 * 节点交互回调
 */
export interface NodeInteraction {
	selectedNodeId?: string | null
	onNodeSelect?: (nodeId: string) => void
	onNodeDeselect?: () => void
}

/**
 * 所有可视化组件的统一 Props 接口
 */
export interface VisualizerProps {
	nodes: NetworkNode[]
	links: NetworkLink[]
	interaction?: NodeInteraction
	width?: number
	height?: number
}
