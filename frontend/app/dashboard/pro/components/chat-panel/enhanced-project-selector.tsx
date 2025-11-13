/** @format */

"use client"

import { useState, useMemo } from "react"
import {
	ChevronDown,
	Search,
	Star,
	StarOff,
	Folder,
	Plus,
	MoreHorizontal,
	Edit2,
	Trash2,
	Download,
	Copy,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select"

export interface Project {
	id: string
	name: string
	lastModified?: string
	created_at?: number
	last_updated?: number
	isFavorite?: boolean
	category?: string
}

interface EnhancedProjectSelectorProps {
	currentProject: Project
	projects: Project[]
	onProjectSwitch: (project: Project) => void
	onCreateProject: () => void
	onProjectRename?: (projectId: string, newName: string) => Promise<void>
	onProjectDelete?: (projectId: string) => void
	onProjectExport?: (projectId: string) => void
	onProjectDuplicate?: (projectId: string) => void
}

export function EnhancedProjectSelector({
	currentProject,
	projects,
	onProjectSwitch,
	onCreateProject,
	onProjectRename,
	onProjectDelete,
	onProjectExport,
	onProjectDuplicate,
}: EnhancedProjectSelectorProps) {
	const [searchQuery, setSearchQuery] = useState("")
	const [selectedCategory, setSelectedCategory] = useState<string>("all")
	const [sortBy, setSortBy] = useState<"name" | "modified" | "created">(
		"modified"
	)
	const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc")
	const [showFavoritesOnly, setShowFavoritesOnly] = useState(false)
	const [favoriteProjects, setFavoriteProjects] = useState<Set<string>>(
		new Set()
	)

	// 项目分类
	const categories = useMemo(() => {
		const cats = new Set(projects.map((p) => p.category || "未分类"))
		return Array.from(cats)
	}, [projects])

	// 过滤和排序项目
	const filteredAndSortedProjects = useMemo(() => {
		let filtered = projects.filter((project) => {
			// 搜索过滤
			const matchesSearch = project.name
				.toLowerCase()
				.includes(searchQuery.toLowerCase())

			// 分类过滤
			const matchesCategory =
				selectedCategory === "all" ||
				(project.category || "未分类") === selectedCategory

			// 收藏过滤
			const matchesFavorites =
				!showFavoritesOnly || favoriteProjects.has(project.id)

			return matchesSearch && matchesCategory && matchesFavorites
		})

		// 排序
		filtered.sort((a, b) => {
			let comparison = 0

			switch (sortBy) {
				case "name":
					comparison = a.name.localeCompare(b.name)
					break
				case "modified":
					comparison = (a.last_updated || 0) - (b.last_updated || 0)
					break
				case "created":
					comparison = (a.created_at || 0) - (b.created_at || 0)
					break
			}

			return sortOrder === "asc" ? comparison : -comparison
		})

		return filtered
	}, [
		projects,
		searchQuery,
		selectedCategory,
		showFavoritesOnly,
		sortBy,
		sortOrder,
		favoriteProjects,
	])

	// 切换收藏状态
	const toggleFavorite = (projectId: string, e: React.MouseEvent) => {
		e.stopPropagation()
		const newFavorites = new Set(favoriteProjects)
		if (newFavorites.has(projectId)) {
			newFavorites.delete(projectId)
		} else {
			newFavorites.add(projectId)
		}
		setFavoriteProjects(newFavorites)
	}

	// 获取项目显示时间
	const getProjectTime = (project: Project) => {
		if (project.lastModified && project.lastModified !== "Active") {
			return project.lastModified
		}
		const timestamp = project.last_updated ?? project.created_at
		if (timestamp) {
			const isSeconds = typeof timestamp === "number" && timestamp < 1_000_000_000_000
			const resolvedTimestamp = isSeconds ? timestamp * 1000 : timestamp
			return new Date(resolvedTimestamp).toLocaleDateString()
		}
		return "未知"
	}

	// 项目操作处理
	const handleProjectAction = (
		action: string,
		project: Project,
		e: React.MouseEvent
	) => {
		e.stopPropagation()

		switch (action) {
			case "rename":
				const newName = prompt("请输入新的项目名称:", project.name)
				if (newName && newName.trim() && newName !== project.name) {
					onProjectRename?.(project.id, newName.trim())
						.catch((error: any) => {
							// 处理错误，特别是名称重复的情况
							const errorMessage = error?.response?.data?.detail || error?.message || "重命名失败"
							alert(errorMessage)
						})
				}
				break
			case "delete":
				if (
					confirm(
						`确定要删除项目 "${project.name}" 吗？此操作不可撤销。`
					)
				) {
					onProjectDelete?.(project.id)
				}
				break
			case "export":
				onProjectExport?.(project.id)
				break
			case "duplicate":
				onProjectDuplicate?.(project.id)
				break
		}
	}

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					variant='ghost'
					size='sm'
					className='h-8 px-2 text-foreground hover:bg-accent font-medium'
				>
					<Folder className='w-3 h-3 mr-1.5 text-primary' />
					{currentProject.name}
					<ChevronDown className='w-3 h-3 ml-1.5' />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				className='w-80 bg-card border-border text-foreground p-0'
				side='bottom'
				align='start'
				sideOffset={4}
			>
				{/* 搜索和过滤区域 */}
				<div className='p-3 border-b border-border space-y-3'>
					{/* 搜索框 */}
					<div className='relative'>
						<Search className='absolute left-3 top-1/2 transform -translate-y-1/2 w-3 h-3 text-muted-foreground' />
						<Input
							placeholder='搜索项目...'
							value={searchQuery}
							onChange={(e) => setSearchQuery(e.target.value)}
							className='pl-8 h-8 bg-background border-border text-foreground'
						/>
					</div>

					{/* 过滤选项 */}
					<div className='flex items-center gap-2'>
						<Select
							value={selectedCategory}
							onValueChange={setSelectedCategory}
						>
							<SelectTrigger className='h-7 text-xs flex-1'>
								<SelectValue placeholder='分类' />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value='all'>所有分类</SelectItem>
								{categories.map((category) => (
									<SelectItem
										key={category}
										value={category}
									>
										{category}
									</SelectItem>
								))}
							</SelectContent>
						</Select>

						<Button
							variant={showFavoritesOnly ? "default" : "outline"}
							size='sm'
							className='h-7 px-2'
							onClick={() =>
								setShowFavoritesOnly(!showFavoritesOnly)
							}
						>
							<Star className='w-3 h-3' />
						</Button>

						<Select
							value={`${sortBy}-${sortOrder}`}
							onValueChange={(value) => {
								const [field, order] = value.split("-")
								setSortBy(field as any)
								setSortOrder(order as any)
							}}
						>
							<SelectTrigger className='h-7 text-xs w-20'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value='modified-desc'>
									最新
								</SelectItem>
								<SelectItem value='modified-asc'>
									最旧
								</SelectItem>
								<SelectItem value='name-asc'>
									名称A-Z
								</SelectItem>
								<SelectItem value='name-desc'>
									名称Z-A
								</SelectItem>
								<SelectItem value='created-desc'>
									创建时间
								</SelectItem>
							</SelectContent>
						</Select>
					</div>
				</div>

				{/* 项目列表 */}
				<div className='max-h-64 overflow-y-auto'>
					{filteredAndSortedProjects.length === 0 ? (
						<div className='p-4 text-center text-muted-foreground text-sm'>
							{searchQuery ? "未找到匹配的项目" : "暂无项目"}
						</div>
					) : (
						<div className='p-1'>
							{filteredAndSortedProjects.map((project) => (
								<div
									key={project.id}
									onClick={() => onProjectSwitch(project)}
									className='flex items-center justify-between p-2 hover:bg-accent cursor-pointer rounded-sm group'
								>
									<div className='flex items-center gap-2 flex-1 min-w-0'>
										<Folder className='w-3 h-3 text-primary flex-shrink-0' />
										<div className='flex-1 min-w-0'>
											<div className='flex items-center gap-2'>
												<span className='text-sm truncate'>
													{project.name}
												</span>
												{favoriteProjects.has(
													project.id
												) && (
													<Star className='w-3 h-3 text-yellow-500 fill-current' />
												)}
											</div>
											<div className='flex items-center gap-2 mt-0.5'>
												<span className='text-xs text-muted-foreground'>
													{getProjectTime(project)}
												</span>
												{project.category && (
													<Badge
														variant='secondary'
														className='text-xs px-1 py-0'
													>
														{project.category}
													</Badge>
												)}
											</div>
										</div>
									</div>
									<div className='flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity'>
										<Button
											variant='ghost'
											size='sm'
											className='h-6 w-6 p-0'
											onClick={(e) =>
												toggleFavorite(project.id, e)
											}
										>
											{favoriteProjects.has(
												project.id
											) ? (
												<Star className='w-3 h-3 text-yellow-500 fill-current' />
											) : (
												<StarOff className='w-3 h-3 text-muted-foreground' />
											)}
										</Button>
										<DropdownMenu>
											<DropdownMenuTrigger asChild>
												<Button
													variant='ghost'
													size='sm'
													className='h-6 w-6 p-0'
													onClick={(e) =>
														e.stopPropagation()
													}
												>
													<MoreHorizontal className='w-3 h-3' />
												</Button>
											</DropdownMenuTrigger>
											<DropdownMenuContent
												className='w-48'
												side='right'
												align='start'
											>
												<DropdownMenuItem
													onClick={(e) =>
														handleProjectAction(
															"rename",
															project,
															e
														)
													}
												>
													<Edit2 className='w-3 h-3 mr-2' />
													重命名
												</DropdownMenuItem>
												<DropdownMenuItem
													onClick={(e) =>
														handleProjectAction(
															"duplicate",
															project,
															e
														)
													}
												>
													<Copy className='w-3 h-3 mr-2' />
													复制项目
												</DropdownMenuItem>
												<DropdownMenuItem
													onClick={(e) =>
														handleProjectAction(
															"export",
															project,
															e
														)
													}
												>
													<Download className='w-3 h-3 mr-2' />
													导出项目
												</DropdownMenuItem>
												<DropdownMenuSeparator />
												<DropdownMenuItem
													onClick={(e) =>
														handleProjectAction(
															"delete",
															project,
															e
														)
													}
													className='text-destructive hover:text-destructive'
												>
													<Trash2 className='w-3 h-3 mr-2' />
													删除项目
												</DropdownMenuItem>
											</DropdownMenuContent>
										</DropdownMenu>
									</div>
								</div>
							))}
						</div>
					)}
				</div>

				{/* 底部操作 */}
				<div className='p-2 border-t border-border'>
					<Button
						onClick={onCreateProject}
						className='w-full h-8 text-sm'
						variant='outline'
					>
						<Plus className='w-3 h-3 mr-2' />
						创建新项目
					</Button>
				</div>
			</DropdownMenuContent>
		</DropdownMenu>
	)
}
