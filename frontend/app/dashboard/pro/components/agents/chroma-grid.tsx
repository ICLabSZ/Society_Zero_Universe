/** @format */
"use client"

import { useEffect, useRef } from "react"
import { animate, stagger } from "motion"
import { Info, Users } from "lucide-react"

interface ChromaGridItem {
	title: string
	subtitle: string
	handle: string
	onClick?: () => void
}

interface ChromaGridProps {
	items: ChromaGridItem[]
}

export function ChromaGrid({ items }: ChromaGridProps) {
	const containerRef = useRef<HTMLDivElement>(null)
	const hasAnimatedRef = useRef(false)
	const previousCountRef = useRef(0)

	useEffect(() => {
		const container = containerRef.current
		if (!container) {
			return
		}

		const previousCount = previousCountRef.current
		const currentCount = items.length
		previousCountRef.current = currentCount

		if (hasAnimatedRef.current && currentCount <= previousCount) {
			return
		}

		hasAnimatedRef.current = true
		const cards = Array.from(
			container.querySelectorAll(".chroma-card"),
		) as HTMLElement[]

		if (cards.length === 0) {
			return
		}

		animate(
			cards,
			{
				opacity: [0, 1],
				transform: ["scale(0.95)", "scale(1)"],
			},
			{
				delay: stagger(0.07),
				duration: 0.4,
				easing: "ease-out",
			},
		)
	}, [items.length])

	return (
		<div
			ref={containerRef}
			className="grid grid-cols-1 sm:grid-cols-2 @lg:grid-cols-3 gap-4 p-4"
		>
			{items.map((item, i) => (
					<div
						key={i}
						className="chroma-card w-full h-80 rounded-xl p-4 flex flex-col text-gray-800 shadow-lg backdrop-blur-md transition-transform"
						style={{
							border: `2px solid rgba(59, 130, 246, 0.3)`,
							background:
								"linear-gradient(145deg, #F8FAFC, #F1F5F9)",
							boxShadow: `0 8px 32px 0 rgba(0, 0, 0, 0.1)`,
						}}
					>
						{/* Header for icons */}
						<div className="flex justify-between items-center shrink-0">
							<Users className="w-5 h-5 text-blue-600/60" />
							<button
								onClick={(e) => {
									e.stopPropagation()
									item.onClick?.()
								}}
								className="p-1 rounded-full text-blue-600/60 hover:bg-blue-100 hover:text-blue-600 transition-colors z-10"
							>
								<Info className="w-5 h-5" />
							</button>
						</div>

						{/* Title */}
						<div className="mt-2 shrink-0">
							<h3 className="font-semibold text-lg @md:text-xl truncate px-2 text-left">
								{item.title}
							</h3>
						</div>

						{/* Description Body */}
						<div className="flex-grow my-2 py-2 overflow-y-auto min-h-[60px]">
							<p className="text-sm text-gray-600 text-left">{item.subtitle}</p>
						</div>

						{/* Footer */}
						<div className="shrink-0">
							<div className="border-t border-gray-200 pt-2 text-left">
								<span className="text-xs text-gray-500 font-mono">
									{item.handle}
								</span>
							</div>
						</div>
					</div>
				))}
			</div>
		)
	}
