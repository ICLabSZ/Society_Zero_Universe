/**
 * 沙箱服务 - 前端与后端沙箱API的通信接口
 * @format
 */

import apiClient, { apiPrefix } from "./api-client"

export interface CommandResponse {
	exit_code: number
	output: string
	success: boolean
}

export interface FileResponse {
	content: string
	success: boolean
}

export interface SandboxStatus {
	status: string
	project_id: string
	is_running: boolean
	error?: string
}

export interface FileListResponse {
	success: boolean
	files: string[]
	raw_output: string
	path: string
}

export class SandboxService {
	private projectId: string

	constructor(projectId: string) {
		this.projectId = projectId
	}

	/**
	 * 执行shell命令
	 */
	async executeCommand(
		command: string,
		timeout?: number
	): Promise<CommandResponse> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${this.projectId}/sandbox/execute`,
				{
					command,
					timeout: timeout || 300,
				}
			)
			return response.data
		} catch (error: any) {
			console.error("Command execution failed:", error)
			return {
				exit_code: 1,
				output: `Error: ${
					error.response?.data?.detail || error.message
				}`,
				success: false,
			}
		}
	}

	/**
	 * 运行Python代码
	 */
	async runPythonCode(code: string): Promise<CommandResponse> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${this.projectId}/sandbox/run-python`,
				{
					code,
				}
			)
			return response.data
		} catch (error: any) {
			console.error("Python execution failed:", error)
			return {
				exit_code: 1,
				output: `Error: ${
					error.response?.data?.detail || error.message
				}`,
				success: false,
			}
		}
	}

	/**
	 * 创建或更新文件
	 */
	async createFile(path: string, content: string): Promise<any> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${this.projectId}/sandbox/files`,
				{
					path,
					content,
				}
			)
			return response.data
		} catch (error: any) {
			console.error("File creation failed:", error)
			return {
				success: false,
				message: `Error: ${
					error.response?.data?.detail || error.message
				}`,
			}
		}
	}

	/**
	 * 读取文件内容
	 */
	async readFile(path: string): Promise<FileResponse> {
		try {
			const response = await apiClient.get(
				`${apiPrefix}/projects/${
					this.projectId
				}/sandbox/files/${encodeURIComponent(path)}`
			)
			return response.data
		} catch (error: any) {
			console.error("File read failed:", error)
			return {
				content: "",
				success: false,
			}
		}
	}

	/**
	 * 获取沙箱状态
	 */
	async getStatus(): Promise<SandboxStatus> {
		try {
			const response = await apiClient.get(
				`${apiPrefix}/projects/${this.projectId}/sandbox/status`
			)
			return response.data
		} catch (error: any) {
			console.error("Status check failed:", error)
			return {
				status: "error",
				project_id: this.projectId,
				is_running: false,
				error: error.response?.data?.detail || error.message,
			}
		}
	}

	/**
	 * 创建沙箱
	 */
	async createSandbox(): Promise<any> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${this.projectId}/sandbox/create`
			)
			return response.data
		} catch (error: any) {
			console.error("Sandbox creation failed:", error)
			return {
				success: false,
				message: `Error: ${
					error.response?.data?.detail || error.message
				}`,
			}
		}
	}

	/**
	 * 销毁沙箱
	 */
	async destroySandbox(): Promise<any> {
		try {
			const response = await apiClient.delete(
				`${apiPrefix}/projects/${this.projectId}/sandbox/destroy`
			)
			return response.data
		} catch (error: any) {
			console.error("Sandbox destruction failed:", error)
			return {
				success: false,
				message: `Error: ${
					error.response?.data?.detail || error.message
				}`,
			}
		}
	}

	/**
	 * 列出文件
	 */
	async listFiles(path: string = "/workspace"): Promise<FileListResponse> {
		try {
			const response = await apiClient.get(
				`${apiPrefix}/projects/${this.projectId}/sandbox/list-files`,
				{
					params: { path },
				}
			)
			return response.data
		} catch (error: any) {
			console.error("File listing failed:", error)
			return {
				success: false,
				files: [],
				raw_output: `Error: ${
					error.response?.data?.detail || error.message
				}`,
				path,
			}
		}
	}
}

/**
 * 创建沙箱服务实例的工厂函数
 */
export function createSandboxService(projectId: string): SandboxService {
	return new SandboxService(projectId)
}

/**
 * 全局沙箱服务实例缓存
 */
const sandboxServiceCache = new Map<string, SandboxService>()

/**
 * 获取或创建沙箱服务实例
 */
export function getSandboxService(projectId: string): SandboxService {
	if (!sandboxServiceCache.has(projectId)) {
		sandboxServiceCache.set(projectId, new SandboxService(projectId))
	}
	return sandboxServiceCache.get(projectId)!
}

/**
 * 清理沙箱服务缓存
 */
export function clearSandboxServiceCache(projectId?: string): void {
	if (projectId) {
		sandboxServiceCache.delete(projectId)
	} else {
		sandboxServiceCache.clear()
	}
}
