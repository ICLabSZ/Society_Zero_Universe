/** @format */

"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import type { RenderableComponent } from "../../core/component-registry"

interface ActionGroupProps {
	// 连续的 Action 组件（来自 ChunkBuilder 的 RenderableComponent）
	actions: RenderableComponent[]
}

const COMPLETE_DELAY_MS = 200

export function ActionGroup({ actions }: ActionGroupProps) {
	const hasActiveAction = useMemo(() => {
		const isFinalStatus = (status: unknown) => {
			if (typeof status !== "string") return false
			return (
				status === "success" ||
				status === "completed" ||
				status === "error" ||
				status === "failed" ||
				status === "cancelled"
			)
		}

		const isPendingStatus = (status: unknown) => {
			if (typeof status !== "string") return false
			return (
				status === "pending" ||
				status === "waiting_approval" ||
				status === "awaiting_user"
			)
		}

		// 检查是否所有action都已经完成
		const allActionsCompleted = actions.every((action) => {
			const status = action.props?.status
			return isFinalStatus(status)
		})

		// 如果所有action都完成了，返回false（不活跃）
		if (allActionsCompleted) {
			return false
		}

		// 否则，只要有一个action不是最终状态，或者是pending状态，就认为是活跃的
		// 这包括状态为undefined/null的action（即将开始的action）
		return true
	}, [actions])

	const hasStreamingStatus = useMemo(
		() => actions.some((action) => action.props?.status === "streaming"),
		[actions]
	)

	const isTurnStreaming = useMemo(
		() => actions.some((action) => action.props?.isStreaming),
		[actions]
	)

	const shouldShowActive = hasActiveAction || hasStreamingStatus
	const shouldShowAwaiting = !shouldShowActive && isTurnStreaming

	const [displayState, setDisplayState] = useState<
		"active" | "awaiting" | "complete"
	>(() => {
		if (shouldShowActive) return "active"
		if (shouldShowAwaiting) return "awaiting"
		return "complete"
	})
	const completeTimerRef = useRef<number | null>(null)

	useEffect(() => {
		if (shouldShowActive) {
			if (completeTimerRef.current) {
				window.clearTimeout(completeTimerRef.current)
				completeTimerRef.current = null
			}
			if (displayState !== "active") {
				setDisplayState("active")
			}
			return
		}

		if (shouldShowAwaiting) {
			if (completeTimerRef.current) {
				window.clearTimeout(completeTimerRef.current)
				completeTimerRef.current = null
			}
			if (displayState !== "awaiting") {
				setDisplayState("awaiting")
			}
			return
		}

		if (displayState === "complete") {
			return
		}

		if (completeTimerRef.current !== null) {
			return
		}

		completeTimerRef.current = window.setTimeout(() => {
			setDisplayState("complete")
			completeTimerRef.current = null
		}, COMPLETE_DELAY_MS)

		return () => {
			if (completeTimerRef.current !== null) {
				window.clearTimeout(completeTimerRef.current)
				completeTimerRef.current = null
			}
		}
	}, [shouldShowActive, shouldShowAwaiting, displayState])

	useEffect(() => {
		return () => {
			if (completeTimerRef.current !== null) {
				window.clearTimeout(completeTimerRef.current)
				completeTimerRef.current = null
			}
		}
	}, [])

	return (
		<div className='relative inline-flex items-center gap-1 text-sm font-medium text-primary/80'>
			{/* 只对活跃的 Action 显示动画 */}
			{displayState === "active" && (
				<>
					<span className='dot dot-1' />
					<span className='dot dot-2' />
					<span className='dot dot-3' />
					<span className='overflow-hidden whitespace-nowrap bg-gradient-to-r from-primary/60 via-primary to-primary/60 bg-[length:200%_100%] bg-clip-text text-transparent shimmer-text'>
						生成中
					</span>
				</>
			)}
			{displayState === "awaiting" && (
				<span className='text-muted-foreground text-sm flex items-center gap-1'>
					<span className='w-1.5 h-1.5 rounded-full bg-muted-foreground animate-pulse' />
					工具操作完成，AI 正在继续生成
				</span>
			)}
			{/* 对已完成的 Action 显示静态内容 */}
			{displayState === "complete" && (
				<span className='text-muted-foreground text-sm'>操作完成</span>
			)}
			<style jsx>{`
				.dot {
					width: 0.35rem;
					height: 0.35rem;
					border-radius: 9999px;
					background: hsl(var(--primary));
					opacity: 0.3;
					animation: dotPulse 1.4s ease-in-out infinite;
				}

				.dot-2 {
					animation-delay: 0.2s;
				}

				.dot-3 {
					animation-delay: 0.4s;
				}

				@keyframes dotPulse {
					0%, 80%, 100% {
						opacity: 0.3;
						transform: scale(1);
					}
					40% {
						opacity: 1;
						transform: scale(1.2);
					}
				}

				.shimmer-text {
					animation: shimmer 2s ease-in-out infinite;
				}

				@keyframes shimmer {
					0% {
						background-position: 200% 0;
					}
					100% {
						background-position: -200% 0;
					}
				}
			`}</style>
		</div>
	)
}
