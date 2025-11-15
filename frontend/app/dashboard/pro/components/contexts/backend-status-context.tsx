/**
 * 后端健康状态管理 Context
 * @format
 */

"use client"

import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from "react"
import apiClient, { apiPrefix } from "@/app/dashboard/pro/lib/api-client"

interface BackendStatusContextType {
	isBackendAvailable: boolean
	hasChecked: boolean
	lastCheckTime: number | null
	isChecking: boolean
	checkBackend: () => Promise<boolean>
	markBackendUnavailable: () => void
	markBackendAvailable: () => void
}

const BackendStatusContext = createContext<BackendStatusContextType | undefined>(undefined)

export function BackendStatusProvider({ children }: { children: React.ReactNode }) {
	const [isBackendAvailable, setIsBackendAvailable] = useState<boolean>(false)
	const [hasChecked, setHasChecked] = useState<boolean>(false)
	const [lastCheckTime, setLastCheckTime] = useState<number | null>(null)
	const [isChecking, setIsChecking] = useState<boolean>(false)
	const checkTimeoutRef = useRef<NodeJS.Timeout>()

	// 检查后端健康状态
	const checkBackend = useCallback(async (): Promise<boolean> => {
		setIsChecking(true)
		try {
			// 使用简单的健康检查端点（或项目列表端点作为健康检查）
			await apiClient.get(`${apiPrefix}/projects`, { timeout: 3000 })
			setIsBackendAvailable(true)
			setLastCheckTime(Date.now())
			setHasChecked(true)
			return true
		} catch (error: any) {
			// 只有在连接错误时才标记为不可用，其他错误（如认证失败）不影响
			if (
				error?.code === "ERR_NETWORK" ||
				error?.code === "ECONNREFUSED" ||
				error?.message?.includes("Network Error") ||
				!error?.response
			) {
				setIsBackendAvailable(false)
				setLastCheckTime(Date.now())
				setHasChecked(true)
				return false
			}
			// 其他错误（如 4xx, 5xx）说明后端是可用的，只是业务逻辑错误
			setIsBackendAvailable(true)
			setLastCheckTime(Date.now())
			setHasChecked(true)
			return true
		} finally {
			setIsChecking(false)
		}
	}, [])

	const markBackendUnavailable = useCallback(() => {
		setIsBackendAvailable(false)
		setLastCheckTime(Date.now())
		setHasChecked(true)
	}, [])

	const markBackendAvailable = useCallback(() => {
		setIsBackendAvailable(true)
		setLastCheckTime(Date.now())
		setHasChecked(true)
	}, [])

	// 初始健康检查
	useEffect(() => {
		checkBackend()
	}, [checkBackend])

	// 监听全局事件：当 api-client 检测到网络错误时自动标记后端不可用
	useEffect(() => {
		const handleBackendConnectionFailed = () => {
			markBackendUnavailable()
		}

		if (typeof window !== 'undefined') {
			window.addEventListener('backend-connection-failed', handleBackendConnectionFailed)
		}

		return () => {
			if (typeof window !== 'undefined') {
				window.removeEventListener('backend-connection-failed', handleBackendConnectionFailed)
			}
		}
	}, [markBackendUnavailable])

	// 清理定时器
	useEffect(() => {
		return () => {
			if (checkTimeoutRef.current) {
				clearTimeout(checkTimeoutRef.current)
			}
		}
	}, [])

	const value: BackendStatusContextType = {
		isBackendAvailable,
		hasChecked,
		lastCheckTime,
		isChecking,
		checkBackend,
		markBackendUnavailable,
		markBackendAvailable,
	}

	return <BackendStatusContext.Provider value={value}>{children}</BackendStatusContext.Provider>
}

export function useBackendStatus() {
	const context = useContext(BackendStatusContext)
	if (context === undefined) {
		throw new Error("useBackendStatus must be used within a BackendStatusProvider")
	}
	return context
}
