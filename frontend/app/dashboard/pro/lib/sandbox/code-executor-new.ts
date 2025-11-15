/** @format */

import type { SandboxExecutionResult } from "@/app/dashboard/pro/components/ui/sandbox/types"
import apiClient, { apiPrefix } from "@/app/dashboard/pro/lib/api-client"

export interface ExecuteCommandRequest {
	command: string
	timeout?: number
}

export interface RunPythonRequest {
	code: string
}

export interface CommandResponse {
	exit_code: number
	output: string
	success: boolean
}

export class SandboxCodeExecutor {
	private projectId: string

	constructor(projectId: string) {
		this.projectId = projectId
	}

	/**
	 * 执行shell命令
	 */
	async executeCommand(
		command: string,
		timeout: number = 300
	): Promise<SandboxExecutionResult> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${this.projectId}/sandbox/execute`,
				{
					command,
					timeout,
				},
				{
					headers: {
						"X-Project-ID": this.projectId,
					},
				}
			)

			const result: CommandResponse = response.data

			return {
				success: result.success,
				output: result.output,
				error: result.success ? undefined : result.output,
				exitCode: result.exit_code,
			}
		} catch (error) {
			console.error("Failed to execute command:", error)
			return {
				success: false,
				output: "",
				error: error instanceof Error ? error.message : "Unknown error",
				exitCode: 1,
			}
		}
	}

	/**
	 * 执行Python代码
	 */
	async runPythonCode(code: string): Promise<SandboxExecutionResult> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${this.projectId}/sandbox/run-python`,
				{
					code,
				},
				{
					headers: {
						"X-Project-ID": this.projectId,
					},
				}
			)

			const result: CommandResponse = response.data

			return {
				success: result.success,
				output: result.output,
				error: result.success ? undefined : result.output,
				exitCode: result.exit_code,
			}
		} catch (error) {
			console.error("Failed to run Python code:", error)
			return {
				success: false,
				output: "",
				error: error instanceof Error ? error.message : "Unknown error",
				exitCode: 1,
			}
		}
	}

	/**
	 * 根据文件扩展名执行代码
	 */
	async executeCode(
		code: string,
		language: string
	): Promise<SandboxExecutionResult> {
		switch (language.toLowerCase()) {
			case "python":
			case "py":
				return this.runPythonCode(code)

			case "javascript":
			case "js":
				return this.executeCommand(`node -e "${this.escapeCode(code)}"`)

			case "typescript":
			case "ts":
				// 需要先安装ts-node或使用tsc编译
				return this.executeCommand(
					`npx ts-node -e "${this.escapeCode(code)}"`
				)

			case "bash":
			case "sh":
				return this.executeCommand(code)

			default:
				return {
					success: false,
					output: "",
					error: `Unsupported language: ${language}`,
					exitCode: 1,
				}
		}
	}

	/**
	 * 执行文件
	 */
	async executeFile(filePath: string): Promise<SandboxExecutionResult> {
		const extension = filePath.split(".").pop()?.toLowerCase()

		switch (extension) {
			case "py":
				return this.executeCommand(`python ${filePath}`)

			case "js":
				return this.executeCommand(`node ${filePath}`)

			case "ts":
				return this.executeCommand(`npx ts-node ${filePath}`)

			case "sh":
				return this.executeCommand(`bash ${filePath}`)

			default:
				return {
					success: false,
					output: "",
					error: `Cannot execute file with extension: ${extension}`,
					exitCode: 1,
				}
		}
	}

	/**
	 * 获取沙箱状态
	 */
	async getStatus(): Promise<{
		status: string
		project_id: string
		is_running: boolean
		error?: string
	}> {
		try {
			const response = await apiClient.get(
				`${apiPrefix}/projects/${this.projectId}/sandbox/status`,
				{
					headers: {
						"X-Project-ID": this.projectId,
					},
				}
			)

			return response.data
		} catch (error) {
			console.error("Failed to get sandbox status:", error)
			return {
				status: "error",
				project_id: this.projectId,
				is_running: false,
				error: error instanceof Error ? error.message : "Unknown error",
			}
		}
	}

	/**
	 * 创建沙箱
	 */
	async createSandbox(): Promise<boolean> {
		try {
			const response = await apiClient.post(
				`${apiPrefix}/projects/${this.projectId}/sandbox/create`,
				{},
				{
					headers: {
						"X-Project-ID": this.projectId,
					},
				}
			)

			const result = response.data
			return result.success
		} catch (error) {
			console.error("Failed to create sandbox:", error)
			return false
		}
	}

	/**
	 * 销毁沙箱
	 */
	async destroySandbox(): Promise<boolean> {
		try {
			const response = await apiClient.delete(
				`${apiPrefix}/projects/${this.projectId}/sandbox/destroy`,
				{
					headers: {
						"X-Project-ID": this.projectId,
					},
				}
			)

			const result = response.data
			return result.success
		} catch (error) {
			console.error("Failed to destroy sandbox:", error)
			return false
		}
	}

	/**
	 * 转义代码中的特殊字符
	 */
	private escapeCode(code: string): string {
		return code
			.replace(/\\/g, "\\\\")
			.replace(/"/g, '\\"')
			.replace(/\n/g, "\\n")
			.replace(/\r/g, "\\r")
			.replace(/\t/g, "\\t")
	}
}
