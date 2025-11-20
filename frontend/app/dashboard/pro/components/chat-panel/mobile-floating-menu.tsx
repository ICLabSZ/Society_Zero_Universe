/** @format */

"use client"

import { useState, useEffect } from "react"
import {
	Menu,
	X,
	MessageSquare,
	FolderOpen,
	FlaskConical,
	ListTodo,
	ChevronLeft
} from "lucide-react"
import { Button } from "@/components/ui/button"

interface MobileFloatingMenuProps {
	isVisible: boolean
	onExpandChat: () => void
	onShowAssets: () => void
	onCreateExperiment: () => void
	onShowExperiments: () => void
	currentView?: "assets" | "experiments" | null
}

export function MobileFloatingMenu({
	isVisible,
	onExpandChat,
	onShowAssets,
	onCreateExperiment,
	onShowExperiments,
	currentView
}: MobileFloatingMenuProps) {
	const [menuOpen, setMenuOpen] = useState(false)

	if (!isVisible) return null

	
	return (
		<div className='fixed left-4 bottom-6 z-50 flex flex-col items-end gap-2 safe-area-inset-bottom safe-area-inset-left'>
			{/* 展开的菜单项 */}
			{menuOpen && (
				<div className='flex flex-col items-end gap-2 mb-2 animate-in slide-in-from-bottom-3 duration-200'>
					{/* 对话按钮 */}
					<Button
						variant='default'
						size='sm'
						onClick={() => {
							onExpandChat()
							setMenuOpen(false)
						}}
						className='h-10 w-10 rounded-full bg-primary text-primary-foreground shadow-lg'
						title='打开对话'
					>
						<MessageSquare className='w-4 h-4' />
					</Button>

					{/* 资产按钮 */}
					<Button
						variant='ghost'
						size='sm'
						onClick={() => {
							onShowAssets()
							setMenuOpen(false)
						}}
						className={`h-10 w-10 rounded-full shadow-lg ${
							currentView === "assets"
								? "bg-primary text-primary-foreground"
								: "bg-background border border-border text-foreground"
						}`}
						title='查看资产'
					>
						<FolderOpen className='w-4 h-4' />
					</Button>

					{/* 创建实验按钮 */}
					<Button
						variant='ghost'
						size='sm'
						onClick={() => {
							onCreateExperiment()
							setMenuOpen(false)
						}}
						className='h-10 w-10 rounded-full bg-[#61CBF4] text-white shadow-lg'
						title='创建实验'
					>
						<FlaskConical className='w-4 h-4' />
					</Button>

					{/* 实验按钮 */}
					<Button
						variant='ghost'
						size='sm'
						onClick={() => {
							onShowExperiments()
							setMenuOpen(false)
						}}
						className={`h-10 w-10 rounded-full shadow-lg ${
							currentView === "experiments"
								? "bg-primary text-primary-foreground"
								: "bg-background border border-border text-foreground"
						}`}
						title='查看实验'
					>
						<ListTodo className='w-4 h-4' />
					</Button>
				</div>
			)}

			{/* 主菜单按钮 */}
			<Button
				variant='default'
				size='sm'
				onClick={() => setMenuOpen(!menuOpen)}
				className='h-12 w-12 rounded-full bg-primary text-primary-foreground shadow-lg border-2 border-primary/20'
				title={menuOpen ? '关闭菜单' : '打开菜单'}
			>
				{menuOpen ? (
					<X className='w-5 h-5' />
				) : (
					<Menu className='w-5 h-5' />
				)}
			</Button>
		</div>
	)
}