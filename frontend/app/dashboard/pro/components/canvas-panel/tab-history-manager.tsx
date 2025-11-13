"use client"

import { useState, useEffect, useRef } from "react"
import { useEventBus } from "../core/event-bus"
import { useAppStateContext } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { DEFAULT_PROJECT_ID } from "@/app/dashboard/pro/lib/constants"

interface TabHistoryEntry {
	tabId: string
	viewType: string
	props: Record<string, unknown>
	timestamp: number
}

const HISTORY_KEY_PREFIX = "canvas-tab-history:"
const INDEX_KEY_PREFIX = "canvas-tab-history-index:"
const MAX_HISTORY_ENTRIES = 10
const FALLBACK_TABS = ["workspace", "files"]
const STATIC_TAB_IDS = new Set([
	"agents",
	"environment",
	"logics",
	"schedule",
	"experiments",
	"workspace",
	"files",
])
const STATIC_VIEW_TYPES = new Set([
	"Agents",
	"Environment",
	"Logics",
	"Schedule",
	"Experiments",
	"EnhancedWelcome",
])

function getHistoryKey(projectId: string) {
	return `${HISTORY_KEY_PREFIX}${projectId}`
}

function getIndexKey(projectId: string) {
	return `${INDEX_KEY_PREFIX}${projectId}`
}

export function useTabHistory() {
	const { state, actions } = useAppStateContext()
	const projectId = state.currentProjectId || DEFAULT_PROJECT_ID
	const eventBus = useEventBus()
	const { setCockpitHasContent } = actions

	const [history, setHistory] = useState<TabHistoryEntry[]>([])
	const [currentIndex, setCurrentIndex] = useState<number>(-1)

	const historyRef = useRef(history)
	const indexRef = useRef(currentIndex)

	useEffect(() => {
		historyRef.current = history
	}, [history])

	useEffect(() => {
		indexRef.current = currentIndex
	}, [currentIndex])

	// 加载当前项目的历史记录
	useEffect(() => {
		if (typeof window === "undefined") {
			return
		}
		const historyKey = getHistoryKey(projectId)
		const indexKey = getIndexKey(projectId)

		const savedHistory = localStorage.getItem(historyKey)
		let parsedHistory: TabHistoryEntry[] = []
		if (savedHistory) {
			const savedIndex = localStorage.getItem(indexKey)
			try {
				const raw = JSON.parse(savedHistory)
				if (Array.isArray(raw)) {
					parsedHistory = raw as TabHistoryEntry[]
				}
			} catch (error) {
				console.warn("解析驾驶舱历史记录失败:", error)
			}
			const parsedIndex = savedIndex ? Number.parseInt(savedIndex, 10) : -1
			const clampedIndex =
				parsedIndex >= 0 && parsedIndex < parsedHistory.length
					? parsedIndex
					: parsedHistory.length - 1

			setHistory(parsedHistory)
			setCurrentIndex(clampedIndex)
			return
		}
		setHistory([])
		setCurrentIndex(-1)
	}, [projectId])

	// 持久化历史记录
	useEffect(() => {
		if (typeof window === "undefined") {
			return
		}
		localStorage.setItem(getHistoryKey(projectId), JSON.stringify(history))
	}, [history, projectId])

	// 持久化当前索引
	useEffect(() => {
		if (typeof window === "undefined") {
			return
		}
		localStorage.setItem(getIndexKey(projectId), String(currentIndex))
	}, [currentIndex, projectId])

	useEffect(() => {
		const unsubscribeSwitchView = eventBus.on(
			"canvas:switch-view",
			(data) => {
				const newEntry: TabHistoryEntry = {
					tabId: data.tabId,
					viewType: data.type,
					props: data.props || {},
					timestamp: Date.now(),
				}

				setHistory((prev) => {
					const base =
						indexRef.current >= 0
							? prev.slice(0, indexRef.current + 1)
							: []
					const appended = [...base, newEntry]
					const nextHistory =
						appended.length > MAX_HISTORY_ENTRIES
							? appended.slice(
									appended.length - MAX_HISTORY_ENTRIES
							  )
							: appended
					const nextIndex = nextHistory.length - 1
					indexRef.current = nextIndex
					setCurrentIndex(nextIndex)
					return nextHistory
				})

				if (isDynamicEntry(newEntry)) {
					setCockpitHasContent(projectId, true)
				}
			}
		)

		const unsubscribeTabClose = eventBus.on(
			"canvas:tab-closed",
			(data) => {
				const { closedTabId, remainingTabs = [] } = data
				const candidates = historyRef.current.slice().reverse()
				const lastValidEntry = candidates.find(
					(entry) =>
						entry.tabId !== closedTabId &&
						(remainingTabs.includes(entry.tabId) ||
							FALLBACK_TABS.includes(entry.tabId))
				)

				if (lastValidEntry) {
					eventBus.emit("canvas:switch-view", {
						tabId: lastValidEntry.tabId,
						type: lastValidEntry.viewType,
						props: lastValidEntry.props,
					})
				} else {
					eventBus.emit("canvas:switch-view", {
						tabId: "experiments",
						type: "Experiments",
						props: {},
					})
				}
			}
		)

		return () => {
			unsubscribeSwitchView()
			unsubscribeTabClose()
		}
	}, [eventBus, projectId, setCockpitHasContent])

	useEffect(() => {
		if (history.some((entry) => isDynamicEntry(entry))) {
			setCockpitHasContent(projectId, true)
		}
	}, [history, projectId, setCockpitHasContent])

	return { history, currentIndex, projectId }
}

function isDynamicEntry(entry: TabHistoryEntry) {
	if (entry.tabId && !STATIC_TAB_IDS.has(entry.tabId)) {
		return true
	}
	if (entry.viewType && !STATIC_VIEW_TYPES.has(entry.viewType)) {
		return true
	}
	return false
}
