/** @format */

"use client"

import type React from "react"

import { useState, useRef } from "react"
import {
	Folder,
	File,
	Plus,
	MoreHorizontal,
	Search,
	FolderPlus,
	FileText,
	Code,
	ImageIcon,
	Archive,
	Trash2,
	Edit,
	Copy,
	Move,
	Upload,
	Check,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
	DialogFooter,
} from "@/components/ui/dialog"
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Progress } from "@/components/ui/progress"
import { useCurrentProject } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { uploadProjectFiles } from "@/app/dashboard/pro/lib/file-service"
import { useEventBus } from "../../core/event-bus"

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

interface FileNode {
	name: string
	type: "file" | "folder"
	size?: string
	modified?: string
	children?: FileNode[]
	extension?: string
	id: string
	parentId?: string
}

interface CreateFileDialog {
	isOpen: boolean
	type: "file" | "folder"
	parentPath: string
	parentId: string
}

export function EnhancedFileManagerView() {
	const [searchQuery, setSearchQuery] = useState("")
	const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
		new Set(["src", "src/components"])
	)
	const [selectedFile, setSelectedFile] = useState<string | null>(null)
	const [draggedFile, setDraggedFile] = useState<string | null>(null)
	const [isDragOver, setIsDragOver] = useState<string | null>(null)
	const [isUploading, setIsUploading] = useState(false)
	const [uploadingFiles, setUploadingFiles] = useState<string[]>([])
	const [uploadProgress, setUploadProgress] = useState<Record<string, number>>({})
	const [uploadError, setUploadError] = useState<string | null>(null)
	const [createDialog, setCreateDialog] = useState<CreateFileDialog>({
		isOpen: false,
		type: "file",
		parentPath: "",
		parentId: "",
	})
	const [newFileName, setNewFileName] = useState("")
	const fileInputRef = useRef<HTMLInputElement>(null)
	const eventBus = useEventBus()
	const { projectId } = useCurrentProject()

	const [files, setFiles] = useState<FileNode[]>([
		{
			id: "src",
			name: "src",
			type: "folder",
			children: [
				{
					id: "src-components",
					name: "components",
					type: "folder",
					parentId: "src",
					children: [
						{
							id: "login-form",
							name: "LoginForm.tsx",
							type: "file",
							size: "2.1 KB",
							modified: "2h ago",
							extension: "tsx",
							parentId: "src-components",
						},
						{
							id: "header",
							name: "Header.tsx",
							type: "file",
							size: "1.8 KB",
							modified: "1d ago",
							extension: "tsx",
							parentId: "src-components",
						},
						{
							id: "button",
							name: "Button.tsx",
							type: "file",
							size: "1.2 KB",
							modified: "3d ago",
							extension: "tsx",
							parentId: "src-components",
						},
					],
				},
				{
					id: "src-pages",
					name: "pages",
					type: "folder",
					parentId: "src",
					children: [
						{
							id: "index",
							name: "index.tsx",
							type: "file",
							size: "3.4 KB",
							modified: "1h ago",
							extension: "tsx",
							parentId: "src-pages",
						},
						{
							id: "about",
							name: "about.tsx",
							type: "file",
							size: "2.8 KB",
							modified: "2d ago",
							extension: "tsx",
							parentId: "src-pages",
						},
					],
				},
				{
					id: "src-styles",
					name: "styles",
					type: "folder",
					parentId: "src",
					children: [
						{
							id: "globals-css",
							name: "globals.css",
							type: "file",
							size: "4.2 KB",
							modified: "1w ago",
							extension: "css",
							parentId: "src-styles",
						},
						{
							id: "components-css",
							name: "components.css",
							type: "file",
							size: "2.9 KB",
							modified: "3d ago",
							extension: "css",
							parentId: "src-styles",
						},
					],
				},
			],
		},
		{
			id: "public",
			name: "public",
			type: "folder",
			children: [
				{
					id: "favicon",
					name: "favicon.ico",
					type: "file",
					size: "4.2 KB",
					modified: "2w ago",
					extension: "ico",
					parentId: "public",
				},
				{
					id: "logo",
					name: "logo.png",
					type: "file",
					size: "12.8 KB",
					modified: "1w ago",
					extension: "png",
					parentId: "public",
				},
			],
		},
		{
			id: "package-json",
			name: "package.json",
			type: "file",
			size: "2.3 KB",
			modified: "1d ago",
			extension: "json",
		},
		{
			id: "readme",
			name: "README.md",
			type: "file",
			size: "3.1 KB",
			modified: "3d ago",
			extension: "md",
		},
	])

	const getFileIcon = (extension?: string) => {
		if (!extension) return <File className='w-4 h-4 text-file-default' />

		switch (extension) {
			case "tsx":
			case "ts":
			case "jsx":
			case "js":
				return <Code className='w-4 h-4 text-file-js' />
			case "css":
			case "scss":
			case "sass":
				return <FileText className='w-4 h-4 text-file-css' />
			case "md":
				return <FileText className='w-4 h-4 text-file-md' />
			case "json":
				return <FileText className='w-4 h-4 text-file-json' />
			case "png":
			case "jpg":
			case "jpeg":
			case "gif":
			case "svg":
				return <ImageIcon className='w-4 h-4 text-file-image' />
			case "zip":
			case "tar":
			case "gz":
				return <Archive className='w-4 h-4 text-file-archive' />
			default:
				return <File className='w-4 h-4 text-file-default' />
		}
	}

	const toggleFolder = (folderPath: string) => {
		const newExpanded = new Set(expandedFolders)
		if (newExpanded.has(folderPath)) {
			newExpanded.delete(folderPath)
		} else {
			newExpanded.add(folderPath)
		}
		setExpandedFolders(newExpanded)
	}

	const handleFileClick = (file: FileNode, path: string) => {
		if (file.type === "file") {
			setSelectedFile(file.id)
			eventBus.emit("canvas:open-file", {
				filename: path,
				content: `// File: ${path}\n// This file was opened from the file manager\n\n`,
				fromFileManager: true,
			})
		} else {
			setSelectedFile(file.id)
		}
	}

	const handleDragStart = (e: React.DragEvent, fileId: string) => {
		setDraggedFile(fileId)
		e.dataTransfer.effectAllowed = "move"
	}

	const handleDragOver = (e: React.DragEvent, targetId: string) => {
		e.preventDefault()
		e.dataTransfer.dropEffect = "move"
		setIsDragOver(targetId)
	}

	const handleDragLeave = () => {
		setIsDragOver(null)
	}

	const handleDrop = (e: React.DragEvent, targetId: string) => {
		e.preventDefault()
		setIsDragOver(null)

		if (draggedFile && draggedFile !== targetId) {
			// TODO: Implement file move logic
			console.log(`Moving ${draggedFile} to ${targetId}`)
		}
		setDraggedFile(null)
	}

const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
	const fileList = event.target.files
	if (!fileList || fileList.length === 0) {
		return
	}
	if (!projectId) {
		setUploadError("请选择项目后再上传文件。")
		event.target.value = ""
		return
	}

	const filesArray = Array.from(fileList)
	const oversized = filesArray.filter((file) => file.size > MAX_UPLOAD_BYTES)
	const acceptable = filesArray.filter((file) => file.size <= MAX_UPLOAD_BYTES)

	if (oversized.length) {
		setUploadError(
			`以下文件超过 10MB 限制：${oversized.map((file) => file.name).join(", ")}`
		)
	} else {
		setUploadError(null)
	}

	if (!acceptable.length) {
		event.target.value = ""
		return
	}

	setIsUploading(true)
	setUploadingFiles(acceptable.map((file) => file.name))
	setUploadProgress(
		acceptable.reduce<Record<string, number>>((acc, file) => {
			acc[file.name] = 0
			return acc
		}, {})
	)

	try {
		const { uploaded } = await uploadProjectFiles({
			projectId,
			files: acceptable,
			onProgress: (fileName, progress) => {
				setUploadProgress((prev) => ({ ...prev, [fileName]: progress }))
			},
		})
		if (uploaded.length) {
			setUploadError(null)
			eventBus.emit("files:uploaded", { files: uploaded })
		}
	} catch (error: any) {
		console.error("文件上传失败:", error)
        let errorMessage = "上传时发生未知错误。";

        if (error.response) {
            if (error.response.data && error.response.data.detail) {
                errorMessage = error.response.data.detail;
            } else {
                errorMessage = `服务器错误: ${error.response.status} ${error.response.statusText}`;
            }
        } else if (error.request) {
            errorMessage = "无法连接到服务器，请检查您的网络连接。";
        } else {
            errorMessage = error.message;
        }
		setUploadError(errorMessage)
	} finally {
		setIsUploading(false)
		setUploadingFiles([])
		setUploadProgress({})
		event.target.value = ""
	}
}

	const handleCreateFile = () => {
		if (!newFileName.trim()) return

		const fileName = newFileName.includes(".")
			? newFileName
			: `${newFileName}.md`
		const newFile: FileNode = {
			id: `new-${Date.now()}`,
			name: fileName,
			type: createDialog.type,
			size: "0 KB",
			modified: "now",
			extension:
				createDialog.type === "file"
					? fileName.split(".").pop()
					: undefined,
			parentId: createDialog.parentId || undefined,
			children: createDialog.type === "folder" ? [] : undefined,
		}

		// TODO: Add file to the correct location in the tree
		console.log("Creating:", newFile)

		setCreateDialog({
			isOpen: false,
			type: "file",
			parentPath: "",
			parentId: "",
		})
		setNewFileName("")
	}

	const handleDeleteFile = (fileId: string) => {
		// TODO: Implement delete logic
		console.log("Deleting file:", fileId)
	}

	const openCreateDialog = (
		type: "file" | "folder",
		parentPath: string,
		parentId: string
	) => {
		setCreateDialog({ isOpen: true, type, parentPath, parentId })
		setNewFileName("")
	}

	const renderFileTree = (nodes: FileNode[], depth = 0, parentPath = "") => {
		return nodes
			.filter((node) => {
				if (!searchQuery) return true
				return node.name
					.toLowerCase()
					.includes(searchQuery.toLowerCase())
			})
			.map((node, index) => {
				const currentPath = parentPath
					? `${parentPath}/${node.name}`
					: node.name
				const isExpanded = expandedFolders.has(currentPath)
				const isSelected = selectedFile === node.id
				const isDragging = draggedFile === node.id
				const isDragTarget = isDragOver === node.id

				return (
					<div key={node.id}>
						<div
							draggable
							onDragStart={(e) => handleDragStart(e, node.id)}
							onDragOver={(e) =>
								node.type === "folder"
									? handleDragOver(e, node.id)
									: undefined
							}
							onDragLeave={handleDragLeave}
							onDrop={(e) =>
								node.type === "folder"
									? handleDrop(e, node.id)
									: undefined
							}
							className={`flex items-center gap-2 py-1.5 px-2 cursor-pointer text-sm group transition-colors ${
								isSelected
									? "bg-primary/20 border-l-2 border-primary"
									: "hover:bg-accent"
							} ${isDragging ? "opacity-50" : ""} ${
								isDragTarget
									? "bg-primary/10 border border-primary"
									: ""
							}`}
							style={{ paddingLeft: `${depth * 16 + 8}px` }}
							onClick={() => {
								if (node.type === "folder") {
									toggleFolder(currentPath)
								} else {
									handleFileClick(node, currentPath)
								}
							}}
						>
							<div className='flex items-center gap-2 flex-1 min-w-0'>
								{node.type === "folder" ? (
									<Folder
										className={`w-4 h-4 ${
											isExpanded
												? "text-primary"
												: "text-muted-foreground"
										}`}
									/>
								) : (
									getFileIcon(node.extension)
								)}
								<span className='text-foreground truncate'>
									{node.name}
								</span>
							</div>

							<div className='flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity'>
								{node.type === "file" && (
									<>
										<span className='text-xs text-muted-foreground'>
											{node.size}
										</span>
										<span className='text-xs text-muted-foreground'>
											{node.modified}
										</span>
									</>
								)}

								<DropdownMenu>
									<DropdownMenuTrigger asChild>
										<Button
											variant='ghost'
											size='sm'
											className='h-6 w-6 p-0 text-muted-foreground hover:text-foreground'
											onClick={(e) => e.stopPropagation()}
										>
											<MoreHorizontal className='w-3 h-3' />
										</Button>
									</DropdownMenuTrigger>
									<DropdownMenuContent
										className='bg-card border-border text-foreground'
										align='end'
									>
										{node.type === "folder" && (
											<>
												<DropdownMenuItem
													onClick={() =>
														openCreateDialog(
															"file",
															currentPath,
															node.id
														)
													}
												>
													<Plus className='w-3 h-3 mr-2' />
													New File
												</DropdownMenuItem>
												<DropdownMenuItem
													onClick={() =>
														openCreateDialog(
															"folder",
															currentPath,
															node.id
														)
													}
												>
													<FolderPlus className='w-3 h-3 mr-2' />
													New Folder
												</DropdownMenuItem>
												<DropdownMenuSeparator className='bg-[#333]' />
											</>
										)}
										<DropdownMenuItem>
											<Edit className='w-3 h-3 mr-2' />
											Rename
										</DropdownMenuItem>
										<DropdownMenuItem>
											<Copy className='w-3 h-3 mr-2' />
											Copy
										</DropdownMenuItem>
										<DropdownMenuItem>
											<Move className='w-3 h-3 mr-2' />
											Move
										</DropdownMenuItem>
										<DropdownMenuSeparator className='bg-[#333]' />
										<DropdownMenuItem
											onClick={() =>
												handleDeleteFile(node.id)
											}
											className='text-red-400 hover:text-red-300'
										>
											<Trash2 className='w-3 h-3 mr-2' />
											Delete
										</DropdownMenuItem>
									</DropdownMenuContent>
								</DropdownMenu>
							</div>
						</div>
						{node.children &&
							isExpanded &&
							renderFileTree(
								node.children,
								depth + 1,
								currentPath
							)}
					</div>
				)
			})
	}

	return (
		<div className='h-full flex flex-col bg-background'>
			{/* Header */}
			<div className='h-12 border-b border-border flex items-center justify-between px-4 bg-card'>
				<div className='flex items-center gap-2'>
					<Folder className='w-4 h-4 text-primary' />
					<span className='text-sm font-medium text-foreground'>
						File Manager
					</span>
				</div>
				<div className='flex items-center gap-1'>
					<input
						ref={fileInputRef}
						type='file'
						multiple
						onChange={handleFileUpload}
						className='hidden'
					/>
					<Button
						variant='ghost'
						size='sm'
						onClick={() => fileInputRef.current?.click()}
						className='h-7 px-2 text-muted-foreground hover:text-foreground hover:bg-accent'
						title='Upload Files'
						disabled={isUploading}
					>
						<Upload className='w-3 h-3' />
					</Button>
					<Button
						variant='ghost'
						size='sm'
						onClick={() => openCreateDialog("folder", "", "")}
						className='h-7 px-2 text-muted-foreground hover:text-foreground hover:bg-accent'
						title='New Folder'
					>
						<FolderPlus className='w-3 h-3' />
					</Button>
					<Button
						variant='ghost'
						size='sm'
						onClick={() => openCreateDialog("file", "", "")}
						className='h-7 px-2 text-muted-foreground hover:text-foreground hover:bg-accent'
						title='New File'
					>
						<Plus className='w-3 h-3' />
					</Button>
				</div>
			</div>

			{isUploading && uploadingFiles.length > 0 && (
				<div className='px-4 py-3 border-b border-border bg-card/80 space-y-2 text-xs text-muted-foreground'>
					{uploadingFiles.map((fileName) => {
						const progress = uploadProgress[fileName] ?? 0
						return (
							<div key={fileName} className='space-y-1'>
								<div className='flex items-center justify-between'>
									<span>{fileName}</span>
									<span>{progress}%</span>
								</div>
								<Progress value={progress} />
							</div>
						)
					})}
					<div>文件上传中...</div>
				</div>
			)}

			{uploadError && (
				<div className='px-4 py-2 border-b border-border bg-destructive/10 text-destructive text-xs'>
					{uploadError}
				</div>
			)}

			{/* Search */}
			<div className='p-3 border-b border-border'>
				<div className='relative'>
					<Search className='absolute left-3 top-1/2 transform -translate-y-1/2 w-3 h-3 text-muted-foreground' />
					<Input
						placeholder='Search files...'
						value={searchQuery}
						onChange={(e) => setSearchQuery(e.target.value)}
						className='pl-8 h-8 bg-card border-border text-foreground placeholder-muted-foreground text-sm'
					/>
				</div>
			</div>

			{/* File Tree */}
			<div className='flex-1 overflow-y-auto'>
				<div className='p-2'>{renderFileTree(files)}</div>
			</div>

			{/* Footer Stats */}
			<div className='h-8 border-t border-border flex items-center justify-between px-3 bg-card text-xs text-muted-foreground'>
				<span>{files.length} items</span>
				<span>Last updated: 2h ago</span>
			</div>

			{/* Create File/Folder Dialog */}
			<Dialog
				open={createDialog.isOpen}
				onOpenChange={(open) =>
					setCreateDialog((prev) => ({ ...prev, isOpen: open }))
				}
			>
				<DialogContent className='bg-card border-border text-foreground'>
					<DialogHeader>
						<DialogTitle>
							Create New{" "}
							{createDialog.type === "file" ? "File" : "Folder"}
						</DialogTitle>
					</DialogHeader>
					<div className='space-y-4'>
						<div>
							<label className='text-sm text-muted-foreground mb-2 block'>
								{createDialog.type === "file"
									? "File"
									: "Folder"}{" "}
								Name
							</label>
							<Input
								value={newFileName}
								onChange={(e) => setNewFileName(e.target.value)}
								placeholder={
									createDialog.type === "file"
										? "example.md"
										: "folder-name"
								}
								className='bg-background border-border text-foreground'
								onKeyDown={(e) =>
									e.key === "Enter" && handleCreateFile()
								}
								autoFocus
							/>
							{createDialog.type === "file" && (
								<p className='text-xs text-muted-foreground mt-1'>
									Default extension is .md if not specified
								</p>
							)}
						</div>
						{createDialog.parentPath && (
							<div className='text-sm text-muted-foreground'>
								Location: {createDialog.parentPath}
							</div>
						)}
					</div>
					<DialogFooter>
						<Button
							variant='outline'
							onClick={() =>
								setCreateDialog((prev) => ({
									...prev,
									isOpen: false,
								}))
							}
							className='border-border text-foreground hover:bg-accent'
						>
							Cancel
						</Button>
						<Button
							onClick={handleCreateFile}
							disabled={!newFileName.trim()}
							className='bg-primary hover:bg-primary/90 text-primary-foreground'
						>
							<Check className='w-3 h-3 mr-2' />
							Create
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	)
}
