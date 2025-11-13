/** @format */

import { motion } from "framer-motion"
import { Zap, Settings, Info, Joystick } from "lucide-react"
import type { LogicFunction } from "@/app/dashboard/pro/types/logics"

interface LogicFunctionCardProps {
	fn: LogicFunction
	onClick: () => void
	index?: number // Added for color assignment
}

const LOGIC_KIND_LABELS: Record<string, string> = {
	rule: "Rule",
	behavior: "Behavior",
	action: "Action",
	fov: "FOV",
	selector: "Selector",
}

export function LogicFunctionCard({ fn, onClick, index = 0 }: LogicFunctionCardProps) {
	const cardColors = {
		primary: "#0D0D0D",
		secondary: "#333333",
		text: "#ffffff",
		shadow: "rgba(0, 0, 0, 0.5)",
	}

	// Map LogicFunction to a card-like structure for consistent styling
	const card = {
		id: fn.name, // Using funcName as ID
		title: fn.displayName || fn.funcName,
		subtitle: LOGIC_KIND_LABELS[fn.logicKind] ?? fn.logicKind,
		description: fn.description || "暂无描述",
		type: "rule", // Defaulting to 'rule' type for logic functions, can be refined
		instanceCount: 0, // Not directly applicable, setting to 0
		colors: cardColors,
	}

	// Helper to get icon component (similar to ModernAgentCard)
	const getIconComponent = (type: string) => {
		switch (type) {
			case "rule":
				return <Settings className="h-5 w-5" />
			default:
				return <Zap className="h-5 w-5" />
		}
	}

	return (
		<motion.div
			initial={{ opacity: 0, y: 20, scale: 0.95 }}
			animate={{ opacity: 1, y: 0, scale: 1 }}
			transition={{
				delay: index * 0.07,
				duration: 0.4,
				easing: "ease-out",
			}}
			whileHover={{
				scale: 1.02,
				boxShadow: `0 20px 40px ${card.colors.shadow}`
			}}
			style={{
				border: `2px solid rgba(255, 255, 255, 0.8)`,
				background: "linear-gradient(145deg, #0D0D0D, #333333)",
				boxShadow: `0 8px 32px 0 rgba(0, 0, 0, 0.37)`,
			}}
			className="chroma-card w-full h-50 @md:h-42 @xl:h-36 overflow-hidden rounded-xl transition-all duration-300"
		>
			<div className="relative flex h-full flex-col overflow-hidden rounded-xl" style={{ color: card.colors.text }}>
				{/* 背景装饰 */}
				<div
					className="absolute top-0 right-0 h-24 w-24 rounded-full opacity-20"
					style={{
							background: `radial-gradient(circle, ${card.colors.secondary} 0%, transparent 70%)`,
						transform: 'translate(20%, -20%)'
						}}
				/>

				{/* 卡片头部 */}
				<div className="flex items-center justify-between p-3">
					<Joystick className="w-5 h-5 text-white/60" />
					<button
						onClick={(e) => {
							e.stopPropagation()
							onClick()
						}}
						className="p-1 rounded-full text-white/60 hover:bg-white/20 hover:text-white transition-colors z-10"
					>
						<Info className="h-5 w-5" />
					</button>
				</div>

				{/* 卡片标题 */}
				<div className="px-3 py-2">
					<h2 className="text-base text-center font-semibold leading-tight truncate">{card.id}</h2>
				</div>

				{/* 卡片内容 */}
				<div className="flex-1 px-3 py-1 min-h-0 flex flex-col">
					<p className="text-md leading-relaxed line-clamp-none opacity-90 flex-1 min-h-0 py-2">
						{card.description}
					</p>
				</div>

				{/* 卡片底部 */}
				<div className="p-3">
					<div
						className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs backdrop-blur-sm"
						style={{
							backgroundColor: `${card.colors.text}20`,
						}}
					>
						{getIconComponent(card.type)}
						<span>{card.subtitle}</span>
					</div>
				</div>

				{/* 交互提示 */}
				<div className="absolute bottom-1 left-1/2 flex -translate-x-1/2 flex-col items-center opacity-0 transition-opacity duration-300 hover:opacity-100">
					<motion.div
						className="h-0.5 w-8 rounded-full"
						style={{ backgroundColor: `${card.colors.text}40` }}
						animate={{ y: [0, 2, 0] }}
						transition={{ repeat: Number.POSITIVE_INFINITY, duration: 1.5 }}
					/>
				</div>
			</div>
		</motion.div>
	)
}
