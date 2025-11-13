/** @format */
"use client"

import { useEffect } from "react"
import { useLoadGraph, useSigma } from "@react-sigma/core"
import Graph from "graphology"
import circular from "graphology-layout/circular"
import type { NetworkNode, NetworkLink } from "../types"

interface GraphLoaderCoreProps {
	nodes: NetworkNode[]
	links: NetworkLink[]
	selectedNodeId?: string | null
}

/**
 * GraphLoader核心组件
 *
 * 包含所有WebGL相关的图加载逻辑
 */
export function GraphLoaderCore({
	nodes,
	links,
	selectedNodeId,
}: GraphLoaderCoreProps) {
	const loadGraph = useLoadGraph()
	const sigma = useSigma()

	// 初始加载和布局
	useEffect(() => {
		if (!sigma || nodes.length === 0) return

		// 创建Graphology图对象
		const graph = new Graph()

		// 添加节点
		nodes.forEach(node => {
			graph.addNode(node.id, {
				label: node.name || node.id,
				size: node.size || 5,
				color: node.color || "rgba(59, 130, 246, 0.8)",
				x: node.x,
				y: node.y,
			})
		})

		// 添加有向边
		links.forEach(link => {
			if (graph.hasNode(link.source) && graph.hasNode(link.target)) {
				graph.addEdge(link.source, link.target, {
					type: "arrow",
					size: 2,
					color: link.color || "#999",
					label: link.label,
				})
			}
		})

		// 应用圆形布局（如果节点没有预设位置）
		const needsLayout = nodes.some(node => !node.x || !node.y)
		if (needsLayout) {
			circular.assign(graph, {
				scale: 100,
			})
		}

		// 加载图到sigma实例
		loadGraph(graph)

	}, [sigma, nodes, links, loadGraph])

	// 处理选中节点的高亮效果
	useEffect(() => {
		if (!sigma) return

		const graph = sigma.getGraph()

		// 重置所有节点颜色
		graph.forEachNode((node, attributes) => {
			graph.setNodeAttribute(node, "color", attributes.originalColor || "rgba(59, 130, 246, 0.8)")
		})

		// 高亮选中节点
		if (selectedNodeId && graph.hasNode(selectedNodeId)) {
			graph.setNodeAttribute(selectedNodeId, "color", "#ef4444") // 红色高亮

			// 高亮相邻节点
			graph.forEachNeighbor(selectedNodeId, (neighbor, attributes) => {
				graph.setNodeAttribute(neighbor, "color", "#22c55e") // 绿色相邻节点
			})
		}

		// 触发重新渲染
		sigma.refresh()
	}, [sigma, selectedNodeId])

	return null
}