/** @format */

import type { SandpackFiles } from "@codesandbox/sandpack-react"
import { SandboxFileSystemAdapter } from "./file-system-adapter"
import { SandboxCodeExecutor } from "./code-executor-new"
import type {
	FileSystemNode,
	SandboxExecutionResult,
	SandboxEventHandlers,
} from "@/app/dashboard/pro/components/ui/sandbox/types"

export class SandboxManager {
	private fileSystem: SandboxFileSystemAdapter
	private executor: SandboxCodeExecutor
	private eventHandlers: SandboxEventHandlers
	private projectId: string

	constructor(projectId: string, eventHandlers: SandboxEventHandlers = {}) {
		this.projectId = projectId
		this.fileSystem = new SandboxFileSystemAdapter(projectId)
		this.executor = new SandboxCodeExecutor(projectId)
		this.eventHandlers = eventHandlers
	}

	/**
	 * 初始化沙箱
	 */
	async initialize(): Promise<boolean> {
		try {
			// 检查沙箱状态
			const status = await this.executor.getStatus()

			if (!status.is_running) {
				// 如果沙箱未运行，尝试创建
				const created = await this.executor.createSandbox()
				if (!created) {
					throw new Error("Failed to create sandbox")
				}
			}

			return true
		} catch (error) {
			console.error("Failed to initialize sandbox:", error)
			this.eventHandlers.onError?.(error as Error)
			return false
		}
	}

	/**
	 * 获取文件树
	 */
	async getFileTree(
		path: string = "/workspace"
	): Promise<FileSystemNode | null> {
		try {
			const tree = await this.fileSystem.getFileTree(path)
			return tree
		} catch (error) {
			console.error("Failed to get file tree:", error)
			this.eventHandlers.onError?.(error as Error)
			return null
		}
	}

	/**
	 * 获取Sandpack格式的文件
	 */
	async getSandpackFiles(
		rootPath: string = "/workspace"
	): Promise<SandpackFiles> {
		try {
			return await this.fileSystem.convertToSandpackFiles(rootPath)
		} catch (error) {
			console.error("Failed to get Sandpack files:", error)
			this.eventHandlers.onError?.(error as Error)
			return {}
		}
	}

	/**
	 * 读取文件
	 */
	async readFile(path: string): Promise<string | null> {
		try {
			const content = await this.fileSystem.readFile(path)
			return content
		} catch (error) {
			console.error(`Failed to read file ${path}:`, error)
			this.eventHandlers.onError?.(error as Error)
			return null
		}
	}

	/**
	 * 写入文件
	 */
	async writeFile(path: string, content: string): Promise<boolean> {
		try {
			await this.fileSystem.writeFile(path, content)
			this.eventHandlers.onFileChange?.(path, content)
			return true
		} catch (error) {
			console.error(`Failed to write file ${path}:`, error)
			this.eventHandlers.onError?.(error as Error)
			return false
		}
	}

	/**
	 * 创建文件
	 */
	async createFile(path: string, content: string = ""): Promise<boolean> {
		try {
			await this.fileSystem.writeFile(path, content)
			this.eventHandlers.onFileCreate?.(path, content)
			return true
		} catch (error) {
			console.error(`Failed to create file ${path}:`, error)
			this.eventHandlers.onError?.(error as Error)
			return false
		}
	}

	/**
	 * 删除文件
	 */
	async deleteFile(path: string): Promise<boolean> {
		try {
			await this.fileSystem.deleteFile(path)
			this.eventHandlers.onFileDelete?.(path)
			return true
		} catch (error) {
			console.error(`Failed to delete file ${path}:`, error)
			this.eventHandlers.onError?.(error as Error)
			return false
		}
	}

	/**
	 * 重命名文件
	 */
	async renameFile(oldPath: string, newPath: string): Promise<boolean> {
		try {
			await this.fileSystem.renameFile(oldPath, newPath)
			this.eventHandlers.onFileRename?.(oldPath, newPath)
			return true
		} catch (error) {
			console.error(
				`Failed to rename file ${oldPath} to ${newPath}:`,
				error
			)
			this.eventHandlers.onError?.(error as Error)
			return false
		}
	}

	/**
	 * 创建目录
	 */
	async createDirectory(path: string): Promise<boolean> {
		try {
			await this.fileSystem.createDirectory(path)
			return true
		} catch (error) {
			console.error(`Failed to create directory ${path}:`, error)
			this.eventHandlers.onError?.(error as Error)
			return false
		}
	}

	/**
	 * 执行代码
	 */
	async executeCode(
		code: string,
		language: string
	): Promise<SandboxExecutionResult> {
		try {
			const result = await this.executor.executeCode(code, language)
			this.eventHandlers.onCodeExecute?.(result)
			return result
		} catch (error) {
			console.error("Failed to execute code:", error)
			const errorResult: SandboxExecutionResult = {
				success: false,
				output: "",
				error: error instanceof Error ? error.message : "Unknown error",
				exitCode: 1,
			}
			this.eventHandlers.onCodeExecute?.(errorResult)
			return errorResult
		}
	}

	/**
	 * 执行文件
	 */
	async executeFile(filePath: string): Promise<SandboxExecutionResult> {
		try {
			const result = await this.executor.executeFile(filePath)
			this.eventHandlers.onCodeExecute?.(result)
			return result
		} catch (error) {
			console.error(`Failed to execute file ${filePath}:`, error)
			const errorResult: SandboxExecutionResult = {
				success: false,
				output: "",
				error: error instanceof Error ? error.message : "Unknown error",
				exitCode: 1,
			}
			this.eventHandlers.onCodeExecute?.(errorResult)
			return errorResult
		}
	}

	/**
	 * 执行命令
	 */
	async executeCommand(
		command: string,
		timeout?: number
	): Promise<SandboxExecutionResult> {
		try {
			const result = await this.executor.executeCommand(command, timeout)
			this.eventHandlers.onCodeExecute?.(result)
			return result
		} catch (error) {
			console.error("Failed to execute command:", error)
			const errorResult: SandboxExecutionResult = {
				success: false,
				output: "",
				error: error instanceof Error ? error.message : "Unknown error",
				exitCode: 1,
			}
			this.eventHandlers.onCodeExecute?.(errorResult)
			return errorResult
		}
	}

	/**
	 * 获取沙箱状态
	 */
	async getStatus() {
		return this.executor.getStatus()
	}

	/**
	 * 销毁沙箱
	 */
	async destroy(): Promise<boolean> {
		try {
			return await this.executor.destroySandbox()
		} catch (error) {
			console.error("Failed to destroy sandbox:", error)
			this.eventHandlers.onError?.(error as Error)
			return false
		}
	}

	/**
	 * 更新事件处理器
	 */
	updateEventHandlers(handlers: Partial<SandboxEventHandlers>) {
		this.eventHandlers = { ...this.eventHandlers, ...handlers }
	}

	/**
	 * 获取项目ID
	 */
	getProjectId(): string {
		return this.projectId
	}
}
