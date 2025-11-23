/** @format */

import { motion } from "framer-motion"
import { Info, Code2, Zap } from "lucide-react"
import type { LogicModuleSummary } from "@/app/dashboard/pro/types/logics"

// 浅色主题颜色方案
const colorSchemes = [
	{
		primary: "#3B82F6",
		secondary: "#93C5FD",
		text: "#1F2937",
		shadow: "rgba(59, 130, 246, 0.2)",
	},
]

interface LogicModuleCardProps {
	module: LogicModuleSummary
	onOpen: () => void
	index?: number // Added for color assignment
}

export function LogicModuleCard({
	module,
	onOpen,
	index = 0,
}: LogicModuleCardProps) {
	const cardColors = colorSchemes[0]

	// Map LogicModuleSummary to a card-like structure for consistent styling
	const card = {
		id: module.moduleName, // Using moduleName as ID
		title: module.displayName || module.moduleName,
		subtitle: "Logic Module", // A generic subtitle for logic modules
		description: module.description || "暂无描述",
		type: "rule", // Defaulting to 'rule' type for logic modules
		instanceCount: 0, // Not directly applicable, setting to 0
		colors: cardColors,
	}

	// Helper to get icon component (similar to ModernAgentCard)
	const getIconComponent = (type: string) => {
		switch (type) {
			case "rule":
				return <Code2 className="h-5 w-5" /> // Using Code2 for logic modules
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
				background: "linear-gradient(145deg, #F8FAFC, #F1F5F9)",
				boxShadow: `0 8px 32px 0 rgba(0, 0, 0, 0.1)`,
				border: `2px solid rgba(59, 130, 246, 0.3)`,
			}}
			className="chroma-card w-full h-60 rounded-xl transition-all duration-300"
		>
			<div className="relative flex h-full flex-col overflow-hidden rounded-xl text-gray-800">
				{/* 背景装饰 */}
				<div
					className="absolute top-0 right-0 h-24 w-24 rounded-full opacity-10"
					style={{
						background: `radial-gradient(circle, ${card.colors.secondary} 0%, transparent 70%)`,
						transform: 'translate(20%, -20%)'
					}}
				/>

				{/* 卡片头部 */}
				<div className="flex items-center justify-between p-3">
					<div
						className="rounded-lg p-1.5 backdrop-blur-sm transition-all duration-300 hover:scale-110 bg-blue-50 text-blue-600"
					>
						{getIconComponent(card.type)}
					</div>
					<button
						onClick={(e) => {
							e.stopPropagation()
							onOpen()
						}}
						className="rounded-lg p-1.5 backdrop-blur-sm transition-all duration-300 hover:scale-110 bg-blue-50 text-blue-600"
					>
						<Info className="h-4 w-4" />
					</button>
				</div>

				{/* 卡片标题 */}
				<div className="px-3 py-2">
					<h2 className="text-base font-semibold leading-tight truncate text-left">{card.title}</h2>
					<h3
						className="text-xs font-normal mt-1 text-gray-600 truncate text-left"
					>
						{card.subtitle}
					</h3>
				</div>

				{/* 卡片内容 */}
				<div className="flex-1 px-3 py-1 min-h-0 flex flex-col min-h-[80px]">
					<div className="flex-1 min-h-0 overflow-y-auto">
						<p className="text-xs leading-relaxed text-gray-600 py-2 text-left">
							{card.description}
						</p>
					</div>
				</div>

				{/* 卡片底部 */}
				<div className="p-3 shrink-0">
					<div
						className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs bg-blue-50 text-blue-600"
					>
						{getIconComponent(card.type)}
						<span>{card.subtitle}</span>
					</div>
				</div>

				{/* 交互提示 */}
				<div className="absolute bottom-1 left-1/2 flex -translate-x-1/2 flex-col items-center opacity-0 transition-opacity duration-300 hover:opacity-100">
					<motion.div
						className="h-0.5 w-8 rounded-full bg-blue-200"
						animate={{ y: [0, 2, 0] }}
						transition={{ repeat: Number.POSITIVE_INFINITY, duration: 1.5 }}
					/>
				</div>
			</div>
		</motion.div>
	)
}
