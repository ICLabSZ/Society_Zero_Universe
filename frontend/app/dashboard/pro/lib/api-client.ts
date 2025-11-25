/**
 * 统一的API客户端 - 基于axios
 * @format
 */

import axios, { AxiosInstance, AxiosRequestConfig } from "axios"

// 网络错误静默机制
let lastNetworkErrorTime = 0
const NETWORK_ERROR_THROTTLE = 3000 // 3秒内只打印一次网络错误

/**
 * 判断是否为网络连接错误
 */
export function isNetworkError(error: any): boolean {
	return (
		error?.code === "ERR_NETWORK" ||
		error?.code === "ECONNREFUSED" ||
		error?.code === "ECONNRESET" ||
		error?.code === "ETIMEDOUT" ||
		error?.message?.includes("Network Error") ||
		error?.message?.includes("fetch failed") ||
		error?.message?.includes("timeout") ||
		(!error?.response && error?.request) ||
		(error?.response?.status === 0) ||
		error?.name === "AxiosError" && !error?.response
	)
}

// 环境配置
function getApiConfig() {
	// 检测当前运行环境
	const isDevelopment = process.env.NODE_ENV === 'development'
	const isBrowser = typeof window !== 'undefined'

	// 默认配置（Pro版本）
	let baseURL = process.env.NEXT_PUBLIC_API_URL || "http://172.31.198.123:8000"
	let apiPrefix = "/api/pro"

	// 如果在浏览器环境中，通过路由检测版本
	if (isBrowser) {
		const pathname = window.location.pathname

		// Basic版本检测
		if (pathname.includes('/dashboard/basic')) {
			baseURL = process.env.NEXT_PUBLIC_BASIC_API_URL || "http://172.31.198.123:8001"
			apiPrefix = "/api/basic"
		}
		// Pro版本检测（保持默认）
		else if (pathname.includes('/dashboard/pro')) {
			baseURL = process.env.NEXT_PUBLIC_PRO_API_URL || "http://172.31.198.123:8000"
			apiPrefix = "/api/pro"
		}
	}

	// 环境变量优先级最高
	if (process.env.NEXT_PUBLIC_API_VERSION === 'basic') {
		baseURL = process.env.NEXT_PUBLIC_BASIC_API_URL || "http://172.31.198.123:8001"
		apiPrefix = "/api/basic"
	} else if (process.env.NEXT_PUBLIC_API_VERSION === 'pro') {
		baseURL = process.env.NEXT_PUBLIC_PRO_API_URL || "http://172.31.198.123:8000"
		apiPrefix = "/api/pro"
	}

	return { baseURL, apiPrefix }
}

const { baseURL, apiPrefix } = getApiConfig()

// 导出API前缀供其他模块使用
export { apiPrefix }

// 创建axios实例
const apiClient: AxiosInstance = axios.create({
	baseURL: baseURL,
	  timeout: 900000, // 增加到900秒（15分钟），适应LLM调用的长时间等待
  headers: {
    "Content-Type": "application/json",
  },
	withCredentials: true,
})

// 请求拦截器
apiClient.interceptors.request.use(
	(config) => {
		// 添加用户ID头用于身份验证
		if (typeof window !== "undefined") {
			const currentUser = sessionStorage.getItem("currentUser")
			if (currentUser) {
				try {
					const user = JSON.parse(currentUser)
					if (user.id) {
						config.headers["X-User-ID"] = user.id
					}
				} catch (error) {
					console.warn("Failed to parse user from sessionStorage:", error)
				}
			}
		}

		console.log(
			`API Request: ${config.method?.toUpperCase()} ${config.url}`
		)
		return config
	},
	(error) => {
		console.error("Request error:", error)
		return Promise.reject(error)
	}
)

// 响应拦截器
apiClient.interceptors.response.use(
    (response) => {
        console.log(`API Response: ${response.status} ${response.config.url}`)
        return response
    },
    (error) => {
        // 1. 避免对被取消的请求进行噪声日志与错误提示
        // Axios v1 取消通常为 code === 'ERR_CANCELED'
        // 某些环境也可能通过 axios.isCancel 判定
        // 直接透传取消，不打印日志
        // @ts-ignore
        if (error?.code === "ERR_CANCELED" || (typeof axios.isCancel === "function" && axios.isCancel(error))) {
            return Promise.reject(error)
        }

        // 2. 网络连接错误：节流打印，避免日志泛滥
        if (isNetworkError(error)) {
            const now = Date.now()
            // 在节流时间窗口内，只打印一次警告
            if (now - lastNetworkErrorTime > NETWORK_ERROR_THROTTLE) {
                console.warn(
                    `⚠️ 后端服务不可用，请检查后端是否启动`,
                    `\n   API地址: ${error?.config?.baseURL || process.env.NEXT_PUBLIC_API_URL || "http://172.31.198.123:8000"}`,
                    `\n   请求路径: ${error?.config?.url || ""}`
                )
                lastNetworkErrorTime = now

                // 触发全局事件，通知 BackendStatusContext
                if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('backend-connection-failed'))
                }
            }
            // 静默失败，不打印详细错误
            return Promise.reject(error)
        }

        // 3. 其他错误（HTTP 4xx, 5xx 等）：正常打印
        // 在浏览器环境使用 warn 避免 Next 开发环境弹出 "Console Error" 叠层
        const logError = typeof window === "undefined" ? console.error : console.warn
        logError("Response error:", error)
        if (error.response) {
            // 服务器返回错误状态码
            const status = error.response.status || 'unknown'
            const statusText = error.response.statusText || 'unknown'
            logError(`HTTP ${status}: ${statusText}`)

            // 打印详细的错误信息（安全检查）
            if (error.response && typeof error.response === 'object' && 'data' in error.response) {
                const errorData = error.response.data
                if (errorData && typeof errorData === 'object' && Object.keys(errorData).length === 0) {
                    logError("Error details: [Empty error object]")
                } else if (errorData) {
                    logError("Error details:", errorData)
                } else {
                    logError("Error details: [No error data available]")
                }
            }
        } else if (error.request) {
            // 请求发出但没有收到响应（应该已被上面的 isNetworkError 捕获）
            logError("No response received:", error.request)
        } else {
            // 其他错误
            logError("Error:", error.message)
        }
        return Promise.reject(error)
    }
)

export default apiClient

// ------------------------------------------------------------------
// Workflow API
// ------------------------------------------------------------------

export interface WorkflowNextRequest {
	conversationId: string
	targetState?: string
}

export interface WorkflowStatePayload {
	session_id?: string
	workflow: string
	description?: string
	current_state: {
		id: string
		name: string
	}
	history: string[]
	instructions: string
	all_states: Array<{
		id: string
		name: string
	}>
	action_button?: {
		text: string
		message: string
		description?: string
	}
}

export async function triggerWorkflowNext(
	projectId: string,
	data: WorkflowNextRequest
): Promise<WorkflowStatePayload> {
	const response = await apiClient.post<WorkflowStatePayload>(
		`${apiPrefix}/projects/${projectId}/workflows/next`,
		data
	)
	return response.data
}

// 通用SSE流处理函数（自动JSON解析）
export function sseStreamRequest<T>(
    url: string,
    payload: any,
    callbacks: {
        onMessage: (data: T) => void
        onClose?: () => void
        onError?: (error: Error) => void
    },
    signal?: AbortSignal
) {
    let lastResponseLength = 0

    apiClient
        .post(url, payload, {
            headers: {
                Accept: "text/event-stream",
            },
            signal,
            onDownloadProgress: (progressEvent: any) => {
                const xhr = progressEvent.event.target
                const { responseText } = xhr

				const newText = responseText.substring(lastResponseLength)
				lastResponseLength = responseText.length

				const messages = newText.split("\n\n").filter(Boolean)

				messages.forEach((message: string) => {
					if (message.startsWith("data:")) {
						console.log({ message: message })
						const jsonString = message.substring(5).trim()
						if (jsonString) {
							console.log({ jsonString: jsonString })
							try {
								const parsedData = JSON.parse(jsonString)
								console.log({ parsedData: parsedData })
								callbacks.onMessage(parsedData)
							} catch (e) {
								console.error(
									"Failed to parse SSE message chunk:",
									jsonString,
									e
								)
							}
						}
					}
				})
			},
		})
		.then(() => {
			callbacks.onClose?.()
		})
		.catch((err: Error) => {
			callbacks.onError?.(err)
		})
}

// 不自动JSON解析的SSE流处理函数（用于不期望自动解析的场景）
export function sseStreamRequestRaw(
    url: string,
    payload: any,
    callbacks: {
        onMessage: (data: string) => void
        onClose?: () => void
        onError?: (error: Error) => void
    }
) {
    let lastResponseLength = 0

    apiClient
        .post(url, payload, {
            headers: {
                Accept: "text/event-stream",
            },
            onDownloadProgress: (progressEvent: any) => {
                const xhr = progressEvent.event.target
                const { responseText } = xhr

				const newText = responseText.substring(lastResponseLength)
				lastResponseLength = responseText.length

				const messages = newText.split("\n\n").filter(Boolean)

				messages.forEach((message: string) => {
					if (message.startsWith("data:")) {
						const rawString = message.substring(5).trim()
						if (rawString) {
							callbacks.onMessage(rawString)
						}
					}
				})
			},
		})
		.then(() => {
			callbacks.onClose?.()
		})
		.catch((err: Error) => {
			callbacks.onError?.(err)
		})
}
