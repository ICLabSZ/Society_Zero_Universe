/** @format */

import { useCallback, useMemo, useRef, useState } from "react"

export interface HistoryStateReturn<T> {
	state: T
	setState: (newState: T | ((prev: T) => T)) => void
	undo: () => void
	redo: () => void
	canUndo: boolean
	canRedo: boolean
	clearHistory: () => void
}

export function useHistoryState<T>(
	initialState: T,
	maxHistorySize: number = 50
): [
	T,
	(newState: T | ((prev: T) => T)) => void,
	() => void,
	() => void,
	boolean,
	boolean,
	() => void
] {
	const initialValueRef = useRef<T | null>(null)
	const historyRef = useRef<T[]>([])
	const indexRef = useRef(0)
	const [, forceRender] = useState(0)

	if (initialValueRef.current === null) {
		initialValueRef.current = initialState
		historyRef.current = [initialState]
		indexRef.current = 0
	}

	const baseInitial = initialValueRef.current

	const normalizedCapacity = useMemo(
		() => Math.max(1, Math.floor(maxHistorySize)),
		[maxHistorySize]
	)

	const commit = useCallback(() => {
		forceRender((tick) => tick + 1)
	}, [])

	const currentState = historyRef.current[indexRef.current] ?? baseInitial
	const canUndo = indexRef.current > 0
	const canRedo = indexRef.current < historyRef.current.length - 1

	const setState = useCallback(
		(newState: T | ((prev: T) => T)) => {
			const baseHistory = historyRef.current.slice(0, indexRef.current + 1)
			const current = baseHistory[baseHistory.length - 1] ?? baseInitial
			const resolved =
				typeof newState === "function"
					? (newState as (prev: T) => T)(current)
					: newState

			if (Object.is(resolved, current)) {
				return
			}

			baseHistory.push(resolved)
			if (baseHistory.length > normalizedCapacity) {
				baseHistory.splice(0, baseHistory.length - normalizedCapacity)
			}

			historyRef.current = baseHistory
			indexRef.current = baseHistory.length - 1
			commit()
		},
		[baseInitial, commit, normalizedCapacity]
	)

	const undo = useCallback(() => {
		if (indexRef.current === 0) {
			return
		}
		indexRef.current -= 1
		commit()
	}, [commit])

	const redo = useCallback(() => {
		if (indexRef.current >= historyRef.current.length - 1) {
			return
		}
		indexRef.current += 1
		commit()
	}, [commit])

	const clearHistory = useCallback(() => {
		const latest = historyRef.current[indexRef.current] ?? baseInitial
		historyRef.current = [latest]
		indexRef.current = 0
		commit()
	}, [baseInitial, commit])

	return [currentState, setState, undo, redo, canUndo, canRedo, clearHistory]
}

export function useHistoryStateObject<T>(
	initialState: T,
	maxHistorySize: number = 50
): HistoryStateReturn<T> {
	const [state, setState, undo, redo, canUndo, canRedo, clearHistory] =
		useHistoryState(initialState, maxHistorySize)

	return {
		state,
		setState,
		undo,
		redo,
		canUndo,
		canRedo,
		clearHistory,
	}
}
