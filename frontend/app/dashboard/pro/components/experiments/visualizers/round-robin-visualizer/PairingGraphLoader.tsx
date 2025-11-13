/** @format */
"use client"

import { useEffect } from "react"
import { useLoadGraph, useSigma } from "@react-sigma/core"
import Graph from "graphology"
import type { RoundRobinNode, PairingLink, RoundRobinLayoutOptions, RoundInfo } from "./types"

interface PairingGraphLoaderProps {
	nodes: RoundRobinNode[]
	links: PairingLink[]
	roundInfo?: RoundInfo
	viewMode?: string
	selectedNodeId?: string | null
}

/**
 * PairingGraphLoader - 负责加载和布局RoundRobin配对图
 *
 * 功能：
 * 1. 将Agent节点转换为Graphology图对象
 * 2. 添加配对关系边，带状态编码
 * 3. 应用专门的RoundRobin布局算法
 * 4. 处理选中节点的高亮效果
 */
export function PairingGraphLoader({
	nodes,
	links,
	roundInfo,
	viewMode = 'pairing',
	selectedNodeId,
}: PairingGraphLoaderProps) {
	const loadGraph = useLoadGraph()
	const sigma = useSigma()

	// 初始加载和布局
	useEffect(() => {
			const graph = new Graph()

			// 添加Agent节点
			nodes.forEach((node) => {
				const status = node.status || 'waiting'
				const color = getNodeColor(status, node.currentPartner)

			graph.addNode(node.id, {
				label: node.name || node.id,
				size: getNodeSize(status, node.messageCount),
				color: color,
				x: 0,
				y: 0,
				// RoundRobin特有属性
				status: status,
				currentPartner: node.currentPartner,
				messageCount: node.messageCount || 0,
				groupId: node.groupId || 0,
			})
		})

		// 添加配对关系边
		links.forEach((link) => {
			try {
				if (graph.hasNode(link.source) && graph.hasNode(link.target)) {
					const isActive = link.type === 'current'
					const width = getLinkWidth(isActive, link.messageCount)

					graph.addEdge(link.source, link.target, {
						type: "arrow",
						size: width,
						color: getLinkColor(link.type, link.round),
						round: link.round,
						messageCount: link.messageCount,
						isActive: isActive,
					})
				}
			} catch (e) {
				// 忽略重复边
				console.warn("Failed to add edge:", link, e)
			}
		})

		// 应用专门的RoundRobin布局
		roundRobinLayout.assign(graph, {
			centerMode: 'round-based',
			roundInfo: roundInfo,
			pairSeparation: 120,
		})

		loadGraph(graph)
	}, [nodes, links, roundInfo, viewMode, loadGraph])

	// 更新选中节点的高亮效果
	useEffect(() => {
		const graph = sigma.getGraph()

		graph.forEachNode((node) => {
			const isSelected = node === selectedNodeId
			const baseColor = getNodeColor(
				graph.getNodeAttribute(node, "status") || 'waiting',
				graph.getNodeAttribute(node, "currentPartner")
			)

			// 选中节点：增大尺寸，添加高亮颜色
			if (isSelected) {
				const currentSize = graph.getNodeAttribute(node, "size") || 8
				graph.setNodeAttribute(node, "size", currentSize * 1.5)
				graph.setNodeAttribute(node, "highlighted", true)
				graph.setNodeAttribute(node, "color", "rgba(234, 179, 8, 1)") // yellow-500
			} else {
				// 恢复原始尺寸和颜色
				const originalNode = nodes.find((n) => n.id === node)
				graph.setNodeAttribute(node, "size", getNodeSize(
					graph.getNodeAttribute(node, "status") || 'waiting',
					originalNode?.messageCount
				))
				graph.setNodeAttribute(node, "highlighted", false)
				graph.setNodeAttribute(node, "color", baseColor)
			}
		})

		sigma.refresh()
	}, [selectedNodeId, sigma, nodes])

	return null
}

// 状态颜色编码
function getNodeColor(status: string, currentPartner?: string | null) {
	const colors = {
		active: "rgba(34, 197, 94, 0.9)",      // green-500 - 正在对话
		waiting: "rgba(107, 114, 128, 0.8)",   // gray-500 - 等待配对
		completed: "rgba(59, 130, 246, 0.8)",  // blue-500 - 已完成配对
	}
	return colors[status as keyof typeof colors] || colors.waiting
}

function getNodeSize(status: string, messageCount?: number) {
	const baseSize = 8
	const messageBonus = Math.min((messageCount || 0) * 0.2, 4) // 消息越多，节点越大
	return status === 'active' ? baseSize + messageBonus + 2 : baseSize + messageBonus
}

function getLinkWidth(isActive: boolean, messageCount?: number) {
	if (isActive) return 3 // 当前配对更粗
	const messageBonus = Math.min((messageCount || 0) * 0.1, 2)
	return 1 + messageBonus
}

function getLinkColor(type: string, round?: number) {
	if (type === 'current') {
		return "rgba(34, 197, 94, 0.7)"    // green
	}
	return "rgba(156, 163, 175, 0.6)"              // gray (历史配对)
}

// 简化的RoundRobin布局算法
const roundRobinLayout = {
	assign: (graph: Graph, options: RoundRobinLayoutOptions) => {
		const { roundInfo, pairSeparation = 100 } = options
		const nodes = Array.from(graph.nodes())

		if (options.centerMode === 'round-based' && roundInfo) {
			// 基于轮次的环形布局
			const rounds = groupNodesByRound(nodes, roundInfo)
			const layout = calculateConcentricCircles(rounds, pairSeparation)

			// 应用位置
			Object.entries(layout).forEach(([nodeId, pos]) => {
				if (!graph.hasNode(nodeId)) {
					return
				}
				graph.setNodeAttribute(nodeId, 'x', pos.x)
				graph.setNodeAttribute(nodeId, 'y', pos.y)
			})
		} else {
			// 回退到标准圆形布局
			const centerX = 0
			const centerY = 0
			const radius = 150
			const angleStep = (2 * Math.PI) / nodes.length

			nodes.forEach((node, index) => {
				const angle = index * angleStep
				const x = centerX + radius * Math.cos(angle)
				const y = centerY + radius * Math.sin(angle)

				graph.setNodeAttribute(node, 'x', x)
				graph.setNodeAttribute(node, 'y', y)
			})
		}
	}
}

function groupNodesByRound(nodes: string[], roundInfo: RoundInfo) {
	const groups: Record<number, string[]> = {}
	const knownNodes = new Set(nodes)

	roundInfo.pairingSchedule.forEach((round, roundIndex) => {
		const targetRound = roundIndex + 1
		const bucket = groups[targetRound] ?? []

		round.forEach(([agent1, agent2]) => {
			if (knownNodes.has(agent1) && !bucket.includes(agent1)) {
				bucket.push(agent1)
			}
			if (knownNodes.has(agent2) && !bucket.includes(agent2)) {
				bucket.push(agent2)
			}
		})

		groups[targetRound] = bucket
	})

	return groups
}

function calculateConcentricCircles(rounds: Record<number, string[]>, pairSeparation: number) {
	const layout: Record<string, { x: number; y: number }> = {}

	Object.entries(rounds).forEach(([roundStr, roundAgents]) => {
		const round = Number.parseInt(roundStr, 10)
		const agentsCount = roundAgents.length
		if (agentsCount === 0) {
			return
		}

		const radius = Math.max(round, 1) * pairSeparation
		const angleStep = (2 * Math.PI) / agentsCount

		roundAgents.forEach((agent, index) => {
			const angle = index * angleStep
			const x = radius * Math.cos(angle)
			const y = radius * Math.sin(angle)
			layout[agent] = { x, y }
		})
	})

	return layout
}
