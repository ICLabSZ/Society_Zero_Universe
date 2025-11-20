/** @format */

"use client"

import { useRef, useEffect, useCallback } from "react"

interface SwipeHandlers {
	onSwipeLeft?: () => void
	onSwipeRight?: () => void
	onSwipeUp?: () => void
	onSwipeDown?: () => void
}

interface SwipeConfig {
	threshold?: number // 滑动距离阈值
	velocityThreshold?: number // 速度阈值
	disabled?: boolean
}

export function useSwipeGesture(handlers: SwipeHandlers, config: SwipeConfig = {}) {
	const {
		threshold = 50,
		velocityThreshold = 0.3,
		disabled = false
	} = config

	const startX = useRef<number>(0)
	const startY = useRef<number>(0)
	const startTime = useRef<number>(0)

	const handleTouchStart = useCallback((e: TouchEvent) => {
		if (disabled) return

		startX.current = e.touches[0].clientX
		startY.current = e.touches[0].clientY
		startTime.current = Date.now()
	}, [disabled])

	const handleTouchEnd = useCallback((e: TouchEvent) => {
		if (disabled) return

		const endX = e.changedTouches[0].clientX
		const endY = e.changedTouches[0].clientY
		const endTime = Date.now()

		const deltaX = endX - startX.current
		const deltaY = endY - startY.current
		const deltaTime = endTime - startTime.current

		// 计算速度
		const velocityX = Math.abs(deltaX) / deltaTime
		const velocityY = Math.abs(deltaY) / deltaTime

		// 判断是否为有效滑动
		const isSwipeX = Math.abs(deltaX) > threshold && velocityX > velocityThreshold
		const isSwipeY = Math.abs(deltaY) > threshold && velocityY > velocityThreshold

		if (isSwipeX && Math.abs(deltaY) < Math.abs(deltaX)) {
			// 水平滑动
			if (deltaX > 0 && handlers.onSwipeRight) {
				handlers.onSwipeRight()
			} else if (deltaX < 0 && handlers.onSwipeLeft) {
				handlers.onSwipeLeft()
			}
		} else if (isSwipeY && Math.abs(deltaX) < Math.abs(deltaY)) {
			// 垂直滑动
			if (deltaY > 0 && handlers.onSwipeDown) {
				handlers.onSwipeDown()
			} else if (deltaY < 0 && handlers.onSwipeUp) {
				handlers.onSwipeUp()
			}
		}
	}, [disabled, threshold, velocityThreshold, handlers])

	// 鼠标事件支持 (用于桌面端测试)
	const handleMouseDown = useCallback((e: MouseEvent) => {
		if (disabled) return

		startX.current = e.clientX
		startY.current = e.clientY
		startTime.current = Date.now()
	}, [disabled])

	const handleMouseUp = useCallback((e: MouseEvent) => {
		if (disabled) return

		const endX = e.clientX
		const endY = e.clientY
		const endTime = Date.now()

		const deltaX = endX - startX.current
		const deltaY = endY - startY.current
		const deltaTime = endTime - startTime.current

		// 计算速度 (鼠标滑动速度要求更低)
		const velocityX = Math.abs(deltaX) / deltaTime
		const velocityY = Math.abs(deltaY) / deltaTime
		const mouseVelocityThreshold = velocityThreshold * 0.5 // 鼠标速度阈值更低

		// 判断是否为有效滑动
		const isSwipeX = Math.abs(deltaX) > threshold && velocityX > mouseVelocityThreshold
		const isSwipeY = Math.abs(deltaY) > threshold && velocityY > mouseVelocityThreshold

		if (isSwipeX && Math.abs(deltaY) < Math.abs(deltaX)) {
			// 水平滑动
			if (deltaX > 0 && handlers.onSwipeRight) {
				handlers.onSwipeRight()
			} else if (deltaX < 0 && handlers.onSwipeLeft) {
				handlers.onSwipeLeft()
			}
		} else if (isSwipeY && Math.abs(deltaX) < Math.abs(deltaY)) {
			// 垂直滑动
			if (deltaY > 0 && handlers.onSwipeDown) {
				handlers.onSwipeDown()
			} else if (deltaY < 0 && handlers.onSwipeUp) {
				handlers.onSwipeUp()
			}
		}
	}, [disabled, threshold, velocityThreshold, handlers])

	const elementRef = useRef<HTMLElement>(null)

	useEffect(() => {
		const element = elementRef.current
		if (!element || disabled) return

		// 触摸事件
		element.addEventListener('touchstart', handleTouchStart, { passive: true })
		element.addEventListener('touchend', handleTouchEnd, { passive: true })

		// 鼠标事件 (用于桌面端测试)
		element.addEventListener('mousedown', handleMouseDown, { passive: true })
		element.addEventListener('mouseup', handleMouseUp, { passive: true })

		return () => {
			element.removeEventListener('touchstart', handleTouchStart)
			element.removeEventListener('touchend', handleTouchEnd)
			element.removeEventListener('mousedown', handleMouseDown)
			element.removeEventListener('mouseup', handleMouseUp)
		}
	}, [handleTouchStart, handleTouchEnd, handleMouseDown, handleMouseUp, disabled])

	return elementRef
}