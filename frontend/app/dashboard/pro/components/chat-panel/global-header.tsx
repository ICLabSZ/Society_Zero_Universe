/** @format */

"use client"

import { useState } from "react"
import { Edit3, Folder, Settings, ChevronsLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useRouter } from "next/navigation"
import { useAppStateContext, useCurrentProject } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { DEFAULT_PROJECT_ID } from "@/app/dashboard/pro/lib/constants"
import { useToast } from "@/hooks/use-toast"

export function GlobalHeader() {
	const { state, actions } = useAppStateContext()
	const currentProject = useCurrentProject()
	const router = useRouter()
	const { toast } = useToast()

	// 项目重命名相关状态
	const [isEditingProjectName, setIsEditingProjectName] = useState(false)
	const [tempProjectName, setTempProjectName] = useState("")
	const [projectSaveError, setProjectSaveError] = useState(false)

	const handleProjectNameEdit = () => {
		setTempProjectName(currentProject.projectName || "")
		setProjectSaveError(false)
		setIsEditingProjectName(true)
	}

	const handleProjectNameSave = async () => {
		const finalName = tempProjectName.trim() || "未命名项目"

		if (finalName === (currentProject.projectName || "")) {
			setIsEditingProjectName(false)
			return
		}

		if (currentProject.projectId && currentProject.projectId !== DEFAULT_PROJECT_ID) {
			try {
				await actions.updateProject(currentProject.projectId, { name: finalName })
				setIsEditingProjectName(false)
				toast({
					description: "项目名称已更新",
				})
			} catch (error: any) {
				console.error("更新项目名称失败:", error)
				setProjectSaveError(true)
				toast({
					variant: "destructive",
					description: error?.message || "更新项目名称失败",
				})
				setTimeout(() => setProjectSaveError(false), 3000)
			}
		}
	}

	const handleProjectNameCancel = () => {
		setIsEditingProjectName(false)
		setTempProjectName("")
		setProjectSaveError(false)
	}

	const hasProject = currentProject.projectId !== DEFAULT_PROJECT_ID
	const projectName = currentProject.projectName?.trim() || "未命名项目"

		return (
				<div className='w-full bg-gradient-to-r from-gray-900/90 via-gray-900/85 to-gray-800/85 text-gray-100 backdrop-blur-sm border-b border-gray-700/70'>
			<div className='flex items-center justify-between px-3 sm:px-6 py-2 sm:py-3'>
				{/* 左侧：返回按钮 */}
				<div className='flex items-center gap-2 sm:gap-4'>
					{hasProject && (
						<Button
							variant='ghost'
							onClick={() => router.push("/dashboard/pro")}
							className='h-8 sm:h-9 rounded-lg px-2 sm:px-3 text-xs sm:text-sm text-white transition-colors hover:bg-accent/60 hover:text-foreground'
							title='返回项目列表'
						>
							<ChevronsLeft className='mr-1 h-3 w-3 sm:h-4 sm:w-4' />
							<span className='hidden sm:inline'>返回</span>
						</Button>
					)}
				</div>

				{/* 中间：项目名称 */}
				<div className='flex-1 flex items-center justify-center min-w-0 px-2'>
					{hasProject ? (
						<div className='flex items-center gap-2 sm:gap-3'>
							{isEditingProjectName ? (
								<Input
									value={tempProjectName}
									onChange={(e) => {
										const value = e.target.value.replace(/[\r\n]/g, "").slice(0, 40)
										setTempProjectName(value)
									}}
									onBlur={handleProjectNameSave}
									onKeyDown={(e) => {
										if (e.key === "Enter") {
											e.preventDefault()
											handleProjectNameSave()
										} else if (e.key === "Escape") {
											handleProjectNameCancel()
										}
									}}
									className={`h-8 w-24 sm:w-40 sm:h-9 border-border/60 bg-background text-foreground text-sm sm:text-base font-medium focus-visible:ring-2 focus-visible:ring-primary/50 ${
									projectSaveError ? "border-destructive/60 ring-2 ring-destructive/40" : ""
								}`}
									autoFocus
									placeholder='项目名称...'
									maxLength={40}
								/>
							) : (
								<button
									onClick={handleProjectNameEdit}
									className='flex items-center gap-1 sm:gap-2 text-base sm:text-xl font-semibold text-white hover:text-primary transition-colors'
									title='点击修改项目名称'
								>
									<span className='max-w-[120px] sm:max-w-[200px] truncate'>{projectName}</span>
									<Edit3 className='h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground opacity-60 flex-shrink-0' />
								</button>
							)}
						</div>
					) : (
						<div className='flex items-center gap-2 text-amber-600 text-xs sm:text-base'>
							<Settings className='h-4 w-4 sm:h-5 sm:w-5' />
							<span className='hidden sm:inline'>请选择项目以开始对话</span>
							<span className='sm:hidden'>选择项目</span>
						</div>
					)}
				</div>

				{/* 右侧为空，保持平衡 */}
				<div className='flex items-center gap-2 w-12 sm:w-auto'>
					{/* 未来可能的全局操作按钮 */}
				</div>
			</div>
		</div>
	)
}
