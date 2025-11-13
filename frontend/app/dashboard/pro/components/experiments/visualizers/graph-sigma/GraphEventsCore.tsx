/** @format */
"use client"

import { useEffect } from "react"
import { useRegisterEvents, useSigma } from "@react-sigma/core"
import type { NodeInteraction } from "../types"

interface GraphEventsCoreProps {
	interaction?: NodeInteraction
}

/**
 * GraphEvents核心组件
 *
 * 包含所有WebGL相关的事件处理逻辑
 */
export function GraphEventsCore({ interaction }: GraphEventsCoreProps) {
	const registerEvents = useRegisterEvents()
	const sigma = useSigma()

	useEffect(() => {
		// 注册事件处理器
		registerEvents({
			// 节点点击事件
			clickNode: ({ node }) => {
				if (interaction?.onNodeSelect) {
					interaction.onNodeSelect(node)
				}
			},

			// 节点悬停事件
			hoverNode: ({ node }) => {
				// 改变鼠标样式为pointer
				document.body.style.cursor = 'pointer'
			},

			// 悬停结束事件
			unhoverNode: () => {
				// 恢复鼠标样式
				document.body.style.cursor = 'auto'
			},

			// 背景点击事件
			clickStage: () => {
				if (interaction?.onNodeDeselect) {
					interaction.onNodeDeselect()
				}
			},

			// 双击节点事件
			doubleClickNode: ({ node }) => {
				if (sigma) {
					const camera = sigma.getCamera()
					const nodePosition = sigma.getNodeDisplayData(node)
					if (nodePosition) {
						camera.animate(nodePosition, {
							duration: 500,
							easing: 'easeInOutQuad'
						})
					}
				}
			}
		})

		// 清理函数
		return () => {
			document.body.style.cursor = 'auto'
		}
	}, [registerEvents, interaction, sigma])

	return null
}