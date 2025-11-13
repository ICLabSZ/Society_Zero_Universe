/** @format */

type OnboardingStatus = "pending" | "completed"

const ONBOARDING_KEY = "project-onboarding-status"
const MODEL_SELECTION_KEY = "project-model-selection"
const PROJECT_NAME_KEY = "project-name-overrides"

interface StoredMap {
	[key: string]: string
}

const safeParse = (value: string | null): StoredMap => {
	if (!value) return {}
	try {
		const parsed = JSON.parse(value)
		return parsed && typeof parsed === "object" ? (parsed as StoredMap) : {}
	} catch {
		return {}
	}
}

const writeMap = (key: string, map: StoredMap) => {
	if (typeof window === "undefined") return
	try {
		window.localStorage.setItem(key, JSON.stringify(map))
	} catch (error) {
		console.warn(`Failed to persist ${key}:`, error)
	}
}

export const markProjectOnboardingPending = (projectId: string) => {
	if (typeof window === "undefined") return
	const map = safeParse(window.localStorage.getItem(ONBOARDING_KEY))
	map[projectId] = "pending"
	writeMap(ONBOARDING_KEY, map)
}

export const markProjectOnboardingComplete = (projectId: string) => {
	if (typeof window === "undefined") return
	const map = safeParse(window.localStorage.getItem(ONBOARDING_KEY))
	map[projectId] = "completed"
	writeMap(ONBOARDING_KEY, map)
}

export const isProjectOnboardingPending = (projectId: string | null | undefined): boolean => {
	if (typeof window === "undefined" || !projectId) return false
	const map = safeParse(window.localStorage.getItem(ONBOARDING_KEY))
	return map[projectId] === "pending"
}

export const getStoredModelSelection = (projectId: string | null | undefined): string | null => {
	if (typeof window === "undefined" || !projectId) return null
	const map = safeParse(window.localStorage.getItem(MODEL_SELECTION_KEY))
	return map[projectId] ?? null
}

export const setStoredModelSelection = (projectId: string, modelId: string) => {
	if (typeof window === "undefined") return
	const map = safeParse(window.localStorage.getItem(MODEL_SELECTION_KEY))
	map[projectId] = modelId
	writeMap(MODEL_SELECTION_KEY, map)
}

export const getProjectNameOverride = (projectId: string | null | undefined): string | null => {
	if (typeof window === "undefined" || !projectId) return null
	const map = safeParse(window.localStorage.getItem(PROJECT_NAME_KEY))
	return map[projectId] ?? null
}

export const setProjectNameOverride = (projectId: string, name: string) => {
	if (typeof window === "undefined") return
	const trimmed = name.trim()
	const map = safeParse(window.localStorage.getItem(PROJECT_NAME_KEY))
	if (!trimmed) {
		delete map[projectId]
	} else {
		map[projectId] = trimmed
	}
	writeMap(PROJECT_NAME_KEY, map)
}

export const clearProjectNameOverride = (projectId: string) => {
	if (typeof window === "undefined") return
	const map = safeParse(window.localStorage.getItem(PROJECT_NAME_KEY))
	if (projectId in map) {
		delete map[projectId]
		writeMap(PROJECT_NAME_KEY, map)
	}
}
