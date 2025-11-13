/** @format */
"use client"

import { useSigma } from "@react-sigma/core"
import { Button } from "@/components/ui/button"
import {
	ZoomIn,
	ZoomOut,
	RotateCcw,
} from "lucide-react"

/**
 * GraphControls核心组件
 *
 * 包含所有WebGL相关的图控制逻辑
 */
export function GraphControlsCore() {
	const sigma = useSigma()

	const getGraphBounds = () => {
		const graph = sigma.getGraph()
		if (!graph || graph.order === 0) {
			return null
		}

		const bbox = sigma.getBBox()
		const [minX, maxX] = bbox.x
		const [minY, maxY] = bbox.y

		if (
			!Number.isFinite(minX) ||
			!Number.isFinite(maxX) ||
			!Number.isFinite(minY) ||
			!Number.isFinite(maxY)
		) {
			return null
		}

		const width = maxX - minX
		const height = maxY - minY

		return {
			minX,
			maxX,
			minY,
			maxY,
			width,
			height,
			centerX: minX + width / 2,
			centerY: minY + height / 2,
		}
	}

	// 放大
	const handleZoomIn = () => {
		const camera = sigma.getCamera()
		camera.animatedZoom({ duration: 300 })
	}

	// 缩小
	const handleZoomOut = () => {
		const camera = sigma.getCamera()
		camera.animatedUnzoom({ duration: 300 })
	}

	// 重置视图
	const handleReset = () => {
		const camera = sigma.getCamera()
		camera.animatedReset({ duration: 300 })
	}

	// 适应窗口
	const handleFit = () => {
		const camera = sigma.getCamera()
		const bounds = getGraphBounds()
		if (!bounds) {
			return
		}

		const view = sigma.viewRectangle()
		const currentState = camera.getState()
		const currentWidth = view.x2 - view.x1
		const currentHeight = Math.abs(view.height)

		if (!currentWidth || !currentHeight) {
			camera.animate(
				{ x: bounds.centerX, y: bounds.centerY },
				{ duration: 300 }
			)
			return
		}

		const widthRatio = bounds.width / currentWidth
		const heightRatio = bounds.height / currentHeight
		const rawFactor = Math.max(widthRatio, heightRatio)

		if (!Number.isFinite(rawFactor) || rawFactor === 0) {
			camera.animate(
				{ x: bounds.centerX, y: bounds.centerY },
				{ duration: 300 }
			)
			return
		}

		const margin = 0.1
		const factor =
			rawFactor >= 1
				? rawFactor * (1 + margin)
				: rawFactor / (1 + margin)
		const nextRatio = camera.getBoundedRatio(
			currentState.ratio * factor
		)

		camera.animate(
			{ x: bounds.centerX, y: bounds.centerY, ratio: nextRatio },
			{ duration: 300 }
		)
	}

	// 居中
	const handleCenter = () => {
		const camera = sigma.getCamera()
		const bounds = getGraphBounds()
		if (!bounds) {
			return
		}

		camera.animate(
			{ x: bounds.centerX, y: bounds.centerY },
			{ duration: 300 }
		)
	}

	return (
		<div className="absolute top-4 right-4 flex flex-col gap-2 bg-background/95 backdrop-blur-sm rounded-lg border p-2">
			<Button
				variant="outline"
				size="sm"
				onClick={handleZoomIn}
				className="h-8 w-8 p-0"
				title="放大"
			>
				<ZoomIn className="h-4 w-4" />
			</Button>

			<Button
				variant="outline"
				size="sm"
				onClick={handleZoomOut}
				className="h-8 w-8 p-0"
				title="缩小"
			>
				<ZoomOut className="h-4 w-4" />
			</Button>

			<Button
				variant="outline"
				size="sm"
				onClick={handleReset}
				className="h-8 w-8 p-0"
				title="重置视图"
			>
				<RotateCcw className="h-4 w-4" />
			</Button>
{/* 
			<Button
				variant="outline"
				size="sm"
				onClick={handleCenter}
				className="h-8 w-8 p-0"
				title="居中"
			>
				<Focus className="h-4 w-4" />
			</Button>

			<Button
				variant="outline"
				size="sm"
				onClick={handleFit}
				className="h-8 w-8 p-0"
				title="适应窗口"
			>
				<Maximize2 className="h-4 w-4" />
			</Button> */}
		</div>
	)
}
