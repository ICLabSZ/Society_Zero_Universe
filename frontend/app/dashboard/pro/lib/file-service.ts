/**
 * 文件管理服务 - 处理沙箱文件系统的API调用
 * @format
 */

import apiClient, { apiPrefix } from "./api-client"
import { PathUtils } from "./path-utils"

export interface FileNode {
	name: string
	type: "file" | "folder"
	size?: string
	modified?: string
	children?: FileNode[]
	extension?: string
	id: string
	parentId?: string
	path: string
}

export interface FileServiceConfig {
	apiBaseUrl: string
	projectId: string
}

export interface UploadedFileInfo {
	original_name: string
	stored_name: string
	path: string
	size: number
	md5: string
	uploaded_at: string
}

export interface UploadResponse {
	uploaded: UploadedFileInfo[]
}

interface UploadOptions {
	projectId: string
	files: File[]
	onProgress?: (fileName: string, progress: number) => void
	signal?: AbortSignal
}

export class FileService {
	private config: FileServiceConfig

	constructor(config: FileServiceConfig) {
		this.config = config
	}

	/**
	 * 获取项目文件列表
	 */
	async listFiles(path: string = ""): Promise<FileNode[]> {
		try {
			// 这里需要调用沙箱的文件列表API
			// 暂时返回模拟数据，后续需要实现真实的API调用
			// 验证路径安全性
			const pathToUse = path || "."
			const validation = PathUtils.validateAndNormalizePath(pathToUse)
			if (!validation.isValid) {
				throw new Error(`Invalid path: ${validation.error}`)
			}

			// 使用验证后的路径（后端会进行shell转义）
			const response = await this.executeCommand(
				`find "${validation.normalizedPath}" -maxdepth 2 -type f -o -type d`
			)

			// 解析命令输出为文件树结构
			return this.parseFileList(response)
		} catch (error) {
			console.error("获取文件列表失败:", error)
			throw error
		}
	}

	/**
	 * 读取文件内容 - 暂时返回模拟数据，等待沙箱API实现
	 */
	async readFile(filePath: string): Promise<string> {
		try {
			// TODO: 实现真实的文件读取API
			// 暂时返回模拟内容
			return `// File: ${filePath}\n// This is mock content\n// TODO: Implement real file reading\n`
		} catch (error) {
			console.error("读取文件失败:", error)
			throw error
		}
	}

	/**
	 * 创建文件 - 暂时返回成功，等待沙箱API实现
	 */
	async createFile(filePath: string, content: string = ""): Promise<boolean> {
		try {
			// TODO: 实现真实的文件创建API
			console.log(`模拟创建文件: ${filePath}`)
			return true
		} catch (error) {
			console.error("创建文件失败:", error)
			throw error
		}
	}

	/**
	 * 执行shell命令 - 暂时返回模拟数据，等待沙箱API实现
	 */
	async executeCommand(command: string): Promise<string> {
		try {
			// TODO: 实现真实的命令执行API
			console.log(`模拟执行命令: ${command}`)

			// 返回一些模拟的文件列表数据
			if (command.includes("find")) {
				return `./src\n./src/components\n./src/components/App.tsx\n./src/utils\n./src/utils/helpers.ts\n./package.json\n./README.md`
			}

			return "命令执行成功（模拟）"
		} catch (error) {
			console.error("执行命令失败:", error)
			throw error
		}
	}

	/**
	 * 创建目录
	 */
	async createDirectory(dirPath: string): Promise<boolean> {
		try {
			const validation = PathUtils.validateAndNormalizePath(dirPath)
			if (!validation.isValid) {
				throw new Error(`Invalid directory path: ${validation.error}`)
			}
			await this.executeCommand(`mkdir -p "${validation.normalizedPath}"`)
			return true
		} catch (error) {
			console.error("创建目录失败:", error)
			throw error
		}
	}

	/**
	 * 删除文件或目录
	 */
	async deleteFile(filePath: string): Promise<boolean> {
		try {
			const validation = PathUtils.validateAndNormalizePath(filePath)
			if (!validation.isValid) {
				throw new Error(`Invalid file path: ${validation.error}`)
			}
			await this.executeCommand(`rm -rf "${validation.normalizedPath}"`)
			return true
		} catch (error) {
			console.error("删除文件失败:", error)
			throw error
		}
	}

	/**
	 * 重命名文件或目录
	 */
	async renameFile(oldPath: string, newPath: string): Promise<boolean> {
		try {
			const oldValidation = PathUtils.validateAndNormalizePath(oldPath)
			const newValidation = PathUtils.validateAndNormalizePath(newPath)

			if (!oldValidation.isValid) {
				throw new Error(`Invalid old path: ${oldValidation.error}`)
			}
			if (!newValidation.isValid) {
				throw new Error(`Invalid new path: ${newValidation.error}`)
			}

			await this.executeCommand(
				`mv "${oldValidation.normalizedPath}" "${newValidation.normalizedPath}"`
			)
			return true
		} catch (error) {
			console.error("重命名文件失败:", error)
			throw error
		}
	}

	/**
	 * 解析文件列表命令输出为文件树结构
	 */
	private parseFileList(output: string): FileNode[] {
		// 这是一个简化的解析器，实际实现需要更复杂的逻辑
		const lines = output.split("\n").filter((line) => line.trim())
		const nodes: FileNode[] = []

		for (const line of lines) {
			const path = line.trim()
			if (!path || path === ".") continue

			const parts = path.split("/")
			const name = parts[parts.length - 1]
			const isFile = name.includes(".")

			const node: FileNode = {
				id: path.replace(/[^a-zA-Z0-9]/g, "-"),
				name: name,
				type: isFile ? "file" : "folder",
				path: path,
				extension: isFile ? name.split(".").pop() : undefined,
			}

			nodes.push(node)
		}

		return nodes
	}
}

/**
 * 创建默认的文件服务实例
 */
export function createFileService(projectId: string): FileService {
	return new FileService({
		apiBaseUrl: process.env.NEXT_PUBLIC_API_URL || "http://172.31.198.123:8000",
		projectId,
	})
}

export async function uploadProjectFiles({
	projectId,
	files,
	onProgress,
	signal,
}: UploadOptions): Promise<UploadResponse> {
	if (!files.length) {
		return { uploaded: [] }
	}

	const formData = new FormData()
	files.forEach((file) => formData.append("files", file))

	const totalSize = files.reduce((sum, file) => sum + file.size, 0)
	let offset = 0
	const boundaries = files.map((file) => {
		const start = offset
		offset += file.size
		return {
			name: file.name,
			start,
			end: start + file.size,
			size: file.size,
		}
	})

	if (onProgress) {
		boundaries.forEach((boundary) => onProgress(boundary.name, 0))
	}

	const response = await apiClient.post<UploadResponse>(
		`${apiPrefix}/projects/${projectId}/space/files/upload`,
		formData,
		{
			headers: { "Content-Type": "multipart/form-data" },
			signal,
			onUploadProgress: (event) => {
				if (!onProgress) return
				const loaded = event.loaded ?? 0
				const effectiveLoaded = totalSize === 0 ? 0 : Math.min(loaded, totalSize)
				boundaries.forEach((boundary) => {
					if (boundary.size === 0) {
						onProgress(boundary.name, 100)
						return
					}
					const relative = Math.min(
						Math.max(effectiveLoaded - boundary.start, 0),
						boundary.size
					)
					const percent = Math.round((relative / boundary.size) * 100)
					onProgress(boundary.name, Math.min(100, Math.max(0, percent)))
				})
			},
		}
	)

	if (onProgress) {
		boundaries.forEach((boundary) => onProgress(boundary.name, 100))
	}

	return response.data
}
