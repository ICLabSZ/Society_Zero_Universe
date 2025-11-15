/** @format */

import type { SandpackFiles } from "@codesandbox/sandpack-react"
import type {
	FileSystemNode,
} from "@/app/dashboard/pro/components/ui/sandbox/types"
import apiClient, { apiPrefix } from "@/app/dashboard/pro/lib/api-client"
import { PathUtils } from "../path-utils"

export interface ApiFileTreeNode {
	name: string
	type: "file" | "directory"
	path: string
	size?: number
	modified?: string
	children?: ApiFileTreeNode[]
}

export interface ApiResponse<T = any> {
	success: boolean
	message?: string
	data?: T
	error?: string
}

export class SandboxFileSystemAdapter {
	private projectId: string

	constructor(projectId: string) {
		this.projectId = projectId
	}

	/**
	 * 获取文件树结构
	 */
	async getFileTree(path: string = "/workspace"): Promise<FileSystemNode> {
		try {
			// 使用统一的路径处理和URL编码
			const normalizedPath = PathUtils.normalizePath(path)
			const encodedPath = PathUtils.encodeForUrl(normalizedPath)

			const response = await apiClient.get(
				`${apiPrefix}/projects/${this.projectId}/sandbox/files/tree?path=${encodedPath}`,
				{
					headers: {
						"X-Project-ID": this.projectId,
					},
				}
			)

			const result = response.data

			if (!result.success) {
				throw new Error(result.message || "Failed to get file tree")
			}

			return this.convertApiNodeToFileSystemNode(result.tree)
		} catch (error) {
			console.error("Failed to get file tree:", error)
			throw error
		}
	}

	/**
	 * 读取文件内容
	 */
	async readFile(path: string): Promise<string> {
		try {
			// 使用统一的路径处理和URL编码
			const normalizedPath = PathUtils.normalizePath(path)
			const encodedPath = PathUtils.encodeForUrl(normalizedPath)

			const response = await apiClient.get(
				`${apiPrefix}/projects/${this.projectId}/sandbox/files/${encodedPath}`,
				{
					headers: {
						"X-Project-ID": this.projectId,
					},
				}
			)

			const result = response.data

			if (!result.success) {
				throw new Error(result.message || "Failed to read file")
			}

			return result.content
		} catch (error) {
			console.error(`Failed to read file ${path}:`, error)
			throw error
		}
	}

	/**
	 * 写入文件内容
	 */
	async writeFile(path: string, content: string): Promise<void> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${this.projectId}/sandbox/files`,
				{
					path,
					content,
				},
				{
					headers: {
						"X-Project-ID": this.projectId,
					},
				}
			)

			const result = response.data

			if (!result.success) {
				throw new Error(result.message || "Failed to write file")
			}
		} catch (error) {
			console.error(`Failed to write file ${path}:`, error)
			throw error
		}
	}

	/**
	 * 删除文件或目录
	 */
	async deleteFile(path: string): Promise<void> {
		try {
			// 使用统一的路径处理和URL编码
			const normalizedPath = PathUtils.normalizePath(path)
			const encodedPath = PathUtils.encodeForUrl(normalizedPath)

			const response = await apiClient.delete(
				`${apiPrefix}/projects/${this.projectId}/sandbox/files/${encodedPath}`,
				{
					headers: {
						"X-Project-ID": this.projectId,
					},
				}
			)

			const result = response.data

			if (!result.success) {
				throw new Error(result.message || "Failed to delete file")
			}
		} catch (error) {
			console.error(`Failed to delete file ${path}:`, error)
			throw error
		}
	}

	/**
	 * 重命名或移动文件
	 */
	async renameFile(oldPath: string, newPath: string): Promise<void> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${this.projectId}/sandbox/files/rename`,
				{
					old_path: oldPath,
					new_path: newPath,
				},
				{
					headers: {
						"X-Project-ID": this.projectId,
					},
				}
			)

			const result = response.data

			if (!result.success) {
				throw new Error(result.message || "Failed to rename file")
			}
		} catch (error) {
			console.error(
				`Failed to rename file ${oldPath} to ${newPath}:`,
				error
			)
			throw error
		}
	}

	/**
	 * 创建目录
	 */
	async createDirectory(path: string): Promise<void> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${this.projectId}/sandbox/files/mkdir`,
				{
					path,
				},
				{
					headers: {
						"X-Project-ID": this.projectId,
					},
				}
			)

			const result = response.data

			if (!result.success) {
				throw new Error(result.message || "Failed to create directory")
			}
		} catch (error) {
			console.error(`Failed to create directory ${path}:`, error)
			throw error
		}
	}

	/**
	 * 将文件树转换为Sandpack格式
	 */
	async convertToSandpackFiles(
		rootPath: string = "/workspace"
	): Promise<SandpackFiles> {
		try {
			const tree = await this.getFileTree(rootPath)
			const files: SandpackFiles = {}

			// 直接从workspace的子节点开始处理，而不是workspace本身
			if (tree.children && tree.children.length > 0) {
				for (const child of tree.children) {
					await this.collectFiles(child, files)
				}
			}

			return files
		} catch (error) {
			console.error("Failed to convert to Sandpack files:", error)
			return {}
		}
	}

	/**
	 * 递归收集文件内容
	 */
	private async collectFiles(
		node: FileSystemNode,
		files: SandpackFiles
	): Promise<void> {
		if (node.type === "file") {
			try {
				const content = await this.readFile(node.path)
				// 使用统一的路径转换逻辑
				const sandpackPath = PathUtils.toSandpackPath(node.path)
				files[sandpackPath] = { code: content }
			} catch (error) {
				console.warn(`Failed to read file ${node.path}:`, error)
				// 如果读取失败，创建空文件
				const sandpackPath = PathUtils.toSandpackPath(node.path)
				files[sandpackPath] = { code: "" }
			}
		} else if (node.children) {
			// 递归处理子节点
			for (const child of node.children) {
				await this.collectFiles(child, files)
			}
		}
	}

	/**
	 * 转换API节点为FileSystemNode
	 */
	private convertApiNodeToFileSystemNode(
		apiNode: ApiFileTreeNode
	): FileSystemNode {
		return {
			name: apiNode.name,
			type: apiNode.type,
			path: apiNode.path,
			size: apiNode.size,
			modified: apiNode.modified ? new Date(apiNode.modified) : undefined,
			children: apiNode.children?.map((child) =>
				this.convertApiNodeToFileSystemNode(child)
			),
		}
	}
}
