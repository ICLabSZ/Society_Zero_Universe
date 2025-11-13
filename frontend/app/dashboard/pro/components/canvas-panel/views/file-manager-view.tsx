/** @format */

"use client"

import { useState } from "react"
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
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useEventBus } from "../../core/event-bus"

interface FileNode {
	name: string
	type: "file" | "folder"
	size?: string
	modified?: string
	children?: FileNode[]
	extension?: string
}

export function FileManagerView() {
	const [searchQuery, setSearchQuery] = useState("")
	const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
		new Set(["src", "src/components"])
	)
	const eventBus = useEventBus()

	const [files] = useState<FileNode[]>([
		{
			name: "src",
			type: "folder",
			children: [
				{
					name: "components",
					type: "folder",
					children: [
						{
							name: "LoginForm.tsx",
							type: "file",
							size: "2.1 KB",
							modified: "2h ago",
							extension: "tsx",
						},
						{
							name: "Header.tsx",
							type: "file",
							size: "1.8 KB",
							modified: "1d ago",
							extension: "tsx",
						},
						{
							name: "Button.tsx",
							type: "file",
							size: "1.2 KB",
							modified: "3d ago",
							extension: "tsx",
						},
					],
				},
				{
					name: "pages",
					type: "folder",
					children: [
						{
							name: "index.tsx",
							type: "file",
							size: "3.4 KB",
							modified: "1h ago",
							extension: "tsx",
						},
						{
							name: "about.tsx",
							type: "file",
							size: "2.8 KB",
							modified: "2d ago",
							extension: "tsx",
						},
					],
				},
				{
					name: "styles",
					type: "folder",
					children: [
						{
							name: "globals.css",
							type: "file",
							size: "4.2 KB",
							modified: "1w ago",
							extension: "css",
						},
						{
							name: "components.css",
							type: "file",
							size: "2.9 KB",
							modified: "3d ago",
							extension: "css",
						},
					],
				},
				{
					name: "utils",
					type: "folder",
					children: [
						{
							name: "helpers.ts",
							type: "file",
							size: "1.5 KB",
							modified: "5d ago",
							extension: "ts",
						},
						{
							name: "constants.ts",
							type: "file",
							size: "0.8 KB",
							modified: "1w ago",
							extension: "ts",
						},
					],
				},
			],
		},
		{
			name: "public",
			type: "folder",
			children: [
				{
					name: "favicon.ico",
					type: "file",
					size: "4.2 KB",
					modified: "2w ago",
					extension: "ico",
				},
				{
					name: "logo.png",
					type: "file",
					size: "12.8 KB",
					modified: "1w ago",
					extension: "png",
				},
				{
					name: "manifest.json",
					type: "file",
					size: "0.5 KB",
					modified: "2w ago",
					extension: "json",
				},
			],
		},
		{
			name: "docs",
			type: "folder",
			children: [
				{
					name: "README.md",
					type: "file",
					size: "3.1 KB",
					modified: "3d ago",
					extension: "md",
				},
				{
					name: "CHANGELOG.md",
					type: "file",
					size: "5.7 KB",
					modified: "1w ago",
					extension: "md",
				},
			],
		},
		{
			name: "package.json",
			type: "file",
			size: "2.3 KB",
			modified: "1d ago",
			extension: "json",
		},
		{
			name: "tsconfig.json",
			type: "file",
			size: "0.9 KB",
			modified: "2w ago",
			extension: "json",
		},
		{
			name: ".gitignore",
			type: "file",
			size: "0.4 KB",
			modified: "2w ago",
			extension: "gitignore",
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
			// Open file in editor
			eventBus.emit("canvas:open-file", {
				filename: path,
				content: `// File: ${path}\n// This file was opened from the file manager\n\n`,
			})
		}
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

				return (
					<div key={index}>
						<div
							className='flex items-center gap-2 py-1.5 px-2 hover:bg-accent cursor-pointer text-sm group'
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
								<Button
									variant='ghost'
									size='sm'
									className='h-6 w-6 p-0 text-muted-foreground hover:text-foreground'
									onClick={(e) => {
										e.stopPropagation()
										// TODO: Show context menu
									}}
								>
									<MoreHorizontal className='w-3 h-3' />
								</Button>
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
					<Button
						variant='ghost'
						size='sm'
						className='h-7 px-2 text-muted-foreground hover:text-foreground hover:bg-accent'
						title='New Folder'
					>
						<FolderPlus className='w-3 h-3' />
					</Button>
					<Button
						variant='ghost'
						size='sm'
						className='h-7 px-2 text-muted-foreground hover:text-foreground hover:bg-accent'
						title='New File'
					>
						<Plus className='w-3 h-3' />
					</Button>
				</div>
			</div>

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
		</div>
	)
}
