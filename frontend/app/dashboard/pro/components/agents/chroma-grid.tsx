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
			className="grid grid-cols-2 @lg:grid-cols-3 gap-4"
		>
			{items.map((item, i) => (
					<div
						key={i}
						className="chroma-card w-full h-72 rounded-xl p-4 flex flex-col text-white shadow-lg backdrop-blur-md transition-transform"
						style={{
							border: `2px solid rgba(255, 255, 255, 0.8)`,
							background:
								"linear-gradient(145deg, #0D0D0D, #333333)",
							boxShadow: `0 8px 32px 0 rgba(0, 0, 0, 0.37)`,
						}}
					>
						{/* Header for icons */}
						<div className="flex justify-between items-center shrink-0">
							<Users className="w-5 h-5 text-white/60" />
							<button
								onClick={(e) => {
									e.stopPropagation()
									item.onClick?.()
								}}
								className="p-1 rounded-full text-white/60 hover:bg-white/20 hover:text-white transition-colors z-10"
							>
								<Info className="w-5 h-5" />
							</button>
						</div>

						{/* Centered Title */}
						<div className="text-center mt-2 shrink-0">
							<h3 className="font-semibold text-lg @md:text-xl truncate px-2">
								{item.title}
							</h3>
						</div>

						{/* Description Body */}
						<div className="flex-grow my-2 py-2 overflow-y-auto">
							<p className="text-sm opacity-80 text-center">{item.subtitle}</p>
						</div>

						{/* Footer */}
						<div className="shrink-0">
							<div className="border-t border-white/20 pt-2 text-center">
								<span className="text-xs opacity-60 font-mono">
									{item.handle}
								</span>
							</div>
						</div>
					</div>
				))}
			</div>
		)
	}
