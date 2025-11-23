/** @format */

"use client"

import { useState, useEffect } from "react"
import { motion } from "framer-motion"
import { Users, Bot, Zap, Settings, ArrowUpRight } from "lucide-react"

interface AgentCardData {
	id: string
	title: string
	subtitle: string
	description: string
	type: "llm" | "rule"
	instanceCount: number
	persona?: string
	colors: {
		primary: string
		secondary: string
		text: string
		shadow: string
	}
}

interface ModernAgentCardProps {
	card: AgentCardData
	onClick?: () => void
	index?: number
}

// 预设的颜色方案
const colorSchemes = [
	{
		primary: "#1a1a1a",
		secondary: "#333333",
		text: "#ffffff",
		shadow: "rgba(0, 0, 0, 0.5)",
	},
	{
		primary: "#0f2b46",
		secondary: "#1e4976",
		text: "#ffffff",
		shadow: "rgba(15, 43, 70, 0.6)",
	},
	{
		primary: "#2d4a22",
		secondary: "#4a7a38",
		text: "#ffffff",
		shadow: "rgba(45, 74, 34, 0.6)",
	},
	{
		primary: "#5a3a31",
		secondary: "#8c5b4a",
		text: "#ffffff",
		shadow: "rgba(90, 58, 49, 0.6)",
	},
	{
		primary: "#1a3a5f",
		secondary: "#2d5f8a",
		text: "#ffffff",
		shadow: "rgba(26, 58, 95, 0.6)",
	},
]

// 获取图标组件
const getIconComponent = (type: "llm" | "rule") => {
	switch (type) {
		case "llm":
			return <Bot className="h-5 w-5" />
		case "rule":
			return <Settings className="h-5 w-5" />
		default:
			return <Zap className="h-5 w-5" />
	}
}

export function ModernAgentCard({ card, onClick, index = 0 }: ModernAgentCardProps) {
	const [isLoading, setIsLoading] = useState(true)

	useEffect(() => {
		// 模拟加载动画
		const timer = setTimeout(() => {
			setIsLoading(false)
		}, 100 + index * 50)
		return () => clearTimeout(timer)
	}, [index])

	if (isLoading) {
		return (
			<motion.div
				initial={{ opacity: 0 }}
				animate={{ opacity: 1 }}
				className="h-80 w-full rounded-2xl bg-muted animate-pulse"
			/>
		)
	}

	return (
		<motion.div
			initial={{ opacity: 0, y: 20 }}
			animate={{ opacity: 1, y: 0 }}
			transition={{
				duration: 0.5,
				delay: index * 0.1,
				type: "spring",
				stiffness: 300,
				damping: 30
			}}
			whileHover={{
				scale: 1.02,
				boxShadow: `0 20px 40px ${card.colors.shadow}`
			}}
			onClick={onClick}
			style={{
				backgroundColor: card.colors.primary,
				boxShadow: `0 10px 30px ${card.colors.shadow}`,
			}}
			className="chroma-card w-80 h-100 flex-shrink-0 cursor-pointer overflow-hidden rounded-xl transition-all duration-300"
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
					<div
						className="rounded-lg p-1.5 backdrop-blur-sm transition-all duration-300 hover:scale-110"
						style={{ backgroundColor: `${card.colors.text}20` }}
					>
						{getIconComponent(card.type)}
					</div>
					<div
						className="rounded-lg p-1.5 backdrop-blur-sm transition-all duration-300 hover:scale-110"
						style={{ backgroundColor: `${card.colors.text}20` }}
					>
						<ArrowUpRight className="h-4 w-4" />
					</div>
				</div>

				{/* 卡片标题 */}
				<div className="px-3 py-2">
					<h2 className="text-base font-semibold leading-tight truncate">{card.title}</h2>
					<h3
						className="text-xs font-normal mt-1 opacity-80 truncate"
					>
						{card.subtitle}
					</h3>
				</div>

				{/* 卡片内容 */}
				<div className="flex-1 px-3 py-1 min-h-0 min-h-[100px]">
					<div
						className="rounded-lg p-3 backdrop-blur-sm h-full flex flex-col overflow-hidden"
						style={{
							backgroundColor: `${card.colors.text}10`,
							border: `1px solid ${card.colors.text}20`
						}}
					>
						<div className="flex items-center gap-1.5 mb-2 shrink-0">
							<Users className="h-3 w-3 opacity-80" />
							<span className="text-xs font-medium">
								{card.instanceCount} 个智能体
							</span>
						</div>
						<div className="flex-1 min-h-0 overflow-y-auto">
							<p className="text-xs leading-relaxed opacity-90">
								{card.description}
							</p>
						</div>
					</div>
				</div>

				{/* 卡片底部 */}
				<div className="p-3 shrink-0">
					<div
						className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs backdrop-blur-sm"
						style={{
							backgroundColor: `${card.colors.text}20`,
						}}
					>
						{getIconComponent(card.type)}
						<span>{card.type === "llm" ? "LLM" : "Rule"}</span>
					</div>
					{card.persona && (
						<p className="mt-1.5 text-xs opacity-70 line-clamp-1">
							{card.persona}
						</p>
					)}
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

interface ModernAgentGridProps {
	items: AgentCardData[]
	onCardClick?: (cardId: string) => void
}

export function ModernAgentGrid({ items, onCardClick }: ModernAgentGridProps) {
	// 为每个卡片分配颜色方案
	const cardsWithColors = items.map((item, index) => ({
		...item,
		colors: colorSchemes[index % colorSchemes.length],
	}))

	return (
		<div className="grid grid-cols-1 gap-4 @md:grid-cols-2 @xl:grid-cols-3">
			{cardsWithColors.map((card, index) => (
				<ModernAgentCard
					key={card.id}
					card={card}
					index={index}
					onClick={() => {
						if (onCardClick) {
							onCardClick(card.id)
						}
					}}
				/>
			))}
		</div>
	)
}