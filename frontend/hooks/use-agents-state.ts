/** @format */

"use client"

import { useState, useCallback, useEffect, useMemo, useRef } from "react"
import { useEventBus } from "@/app/dashboard/pro/components/core/event-bus"
import { useCurrentProject } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { useBackendStatus } from "@/app/dashboard/pro/components/contexts/backend-status-context"
import { useResourceProcess, useResourceProcessActions } from "@/app/dashboard/pro/components/contexts/resource-process-context"
import type { AgentSet, AgentType, AgentInstance, AgentSetSummary } from "@/app/dashboard/pro/types/agents"
import { mockAgentSets } from "@/app/dashboard/pro/lib/mock-agents"
import { isNetworkError } from "@/app/dashboard/pro/lib/api-client"
import {
	applyPatch,
	type PatchOperation,
	replacePatch,
	buildJsonPointer,
	appendToArrayPatch,
	removePatch,
	removeUndefined,
} from "@/app/dashboard/pro/lib/json-patch-utils"
import { createAgentSetsAPI } from "@/app/dashboard/pro/lib/api/agents-api"
import { useHistoryState } from "./use-history-state"

type AgentSetSnapshot = { index: number; set: AgentSet }

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
const DEFAULT_TYPES_PAGE_SIZE = 100
const DEFAULT_AGENTS_PAGE_SIZE = 100

export function useAgentsState() {
	const eventBus = useEventBus()
	const { projectId } = useCurrentProject()
	const { isBackendAvailable, hasChecked } = useBackendStatus()
	const { lastCompleted } = useResourceProcess("agent_sets")
	const { resetTarget: resetResourceTarget } = useResourceProcessActions()
	const lastProcessedTimestamp = useRef<number | undefined>()

	const [
		groups,
		setGroupsState,
		undo,
		redo,
		canUndo,
		canRedo,
		clearHistory,
	] = useHistoryState<AgentSet[]>([])

	const previousProjectIdRef = useRef<string>(projectId);

	useEffect(() => {
		if (previousProjectIdRef.current !== projectId) {
			setGroupsState([]);
			clearHistory();
			previousProjectIdRef.current = projectId;
		}
	}, [projectId, setGroupsState, clearHistory]);

	const groupsRef = useRef<AgentSet[]>(groups)

	useEffect(() => {
		groupsRef.current = groups
	}, [groups])

	const normalizeGroups = useCallback(
		(next: AgentSet[] | null | undefined, fallback: AgentSet[]) => {
			if (Array.isArray(next)) {
				// 验证数组中的每个元素是否为有效的AgentSet
				const validGroups = next.filter(group => {
					if (!group || typeof group !== 'object') {
						console.warn("useAgentsState: 发现无效的group对象，已过滤", group)
						return false
					}
					if (!group.version || !group.version.id) {
						console.warn("useAgentsState: group缺少version或id，已过滤", group)
						return false
					}
					return true
				})

				if (validGroups.length !== next.length) {
					console.warn(`useAgentsState: 过滤了 ${next.length - validGroups.length} 个无效group`)
				}

				return validGroups
			}
			console.warn("useAgentsState: 收到非法的 groups 数据，保持现有状态", {
				received: next,
				type: typeof next,
				fallbackCount: fallback.length
			})
			return fallback
		},
		[]
	)

	const commitGroups = useCallback(
		(
			updater: AgentSet[] | ((prev: AgentSet[]) => AgentSet[])
		) => {
			if (typeof updater === "function") {
				setGroupsState((prev) => {
					const next = (updater as (prev: AgentSet[]) => AgentSet[])(prev)
					const normalized = normalizeGroups(next, prev)
					groupsRef.current = normalized
					return normalized
				})
			} else {
				const normalized = normalizeGroups(updater, groupsRef.current)
				setGroupsState(normalized)
				groupsRef.current = normalized
			}
		},
		[normalizeGroups, setGroupsState]
	)

	const findGroupSnapshot = useCallback(
		(groupId: string): AgentSetSnapshot | null => {
			const snapshot = groupsRef.current
			const index = snapshot.findIndex((set) => set.version.id === groupId)
			if (index === -1) {
				return null
			}
			return { index, set: snapshot[index] }
		},
		[]
	)

	const [isLoading, setIsLoading] = useState(false)

    const agentSetsAPI = useMemo(() => createAgentSetsAPI(projectId), [projectId])
    const setsNextPageRef = useRef<number | null>(null)
    const [hasMoreSets, setHasMoreSets] = useState<boolean>(false)
	const ensureSetDetail = useCallback(
		async (groupId: string, hint?: AgentSet) => {
			try {
				const typesSizeHint =
					hint?.counts?.types ??
					hint?.types?.length ??
					hint?.types_page?.page_size ??
					0
				const agentsSizeHint =
					hint?.counts?.agents ??
					hint?.agents?.length ??
					hint?.agents_page?.page_size ??
					0
				const refreshed = await agentSetsAPI.getSetPage(groupId, {
					typesPageSize: Math.max(typesSizeHint, DEFAULT_TYPES_PAGE_SIZE),
					agentsPageSize: Math.max(agentsSizeHint, DEFAULT_AGENTS_PAGE_SIZE),
				})
				commitGroups((prev) =>
					prev.map((g) => (g.version.id === groupId ? refreshed : g))
				)
				return refreshed
			} catch (error) {
				if (isNetworkError(error)) {
					console.warn(
						`刷新 Agent Set 详情失败（后端不可用）：${groupId}`
					)
				} else {
					console.error("Failed to refresh agent set detail:", error)
				}
				return hint ?? null
			}
		},
		[agentSetsAPI, commitGroups]
	)

    const loadSets = useCallback(async () => {
		if (!hasChecked) {
			return
		}
		// 如果后端不可用，跳过请求
		if (!isBackendAvailable) {
			console.log("后端不可用，跳过加载 Agent Sets")
			return
		}

		setIsLoading(true)
		try {
            const page = await agentSetsAPI.listSummariesPage(0, 20)
            setsNextPageRef.current = page.nextPage ?? null
            setHasMoreSets(setsNextPageRef.current != null)
			const summaries = page.items
			if (summaries.length === 0) {
				commitGroups([])
				clearHistory()
				return
			}

			const detailResults = await Promise.allSettled(
				summaries.map((summary: AgentSetSummary) =>
					agentSetsAPI
						.getSet(summary.id)
						.catch((error) => {
							if (isNetworkError(error)) {
								console.warn(
									`加载 Agent Set 详情失败（后端不可用）：${summary.id}`
								)
							} else {
								console.error(
									"Failed to load agent set detail:",
									summary.id,
									error
								)
							}
							return null
						})
				)
			)

			const groups: AgentSet[] = []
			detailResults.forEach((result) => {
				if (result.status !== "fulfilled") {
					return
				}
				if (result.value) {
					groups.push(result.value)
				}
			})

			commitGroups(groups)
			clearHistory()
		} catch (error) {
			if (isNetworkError(error)) {
				console.warn("加载 Agent Sets 失败：后端不可用")
			} else {
				console.error("Failed to load agent sets:", error)
			}
			commitGroups(mockAgentSets)
		} finally {
			setIsLoading(false)
		}
    }, [agentSetsAPI, commitGroups, clearHistory, isBackendAvailable, hasChecked])

    const loadMoreSets = useCallback(async () => {
        const next = setsNextPageRef.current
        if (next == null) return
        setIsLoading(true)
        try {
            const page = await agentSetsAPI.listSummariesPage(next, 20)
            setsNextPageRef.current = page.nextPage ?? null
            setHasMoreSets(setsNextPageRef.current != null)
            if (page.items.length === 0) return
            const results = await Promise.allSettled(
                page.items.map((s) => agentSetsAPI.getSet(s.id))
            )
            const appended: AgentSet[] = []
            results.forEach((r) => {
                if (r.status === 'fulfilled' && r.value) appended.push(r.value)
            })
            if (appended.length) {
                commitGroups((prev) => [...prev, ...appended])
            }
        } finally {
            setIsLoading(false)
        }
    }, [agentSetsAPI, commitGroups])

    const getNextPages = useCallback((setId: string) => {
        const snap = findGroupSnapshot(setId)
        if (!snap) return { typesNextPage: null as number | null, agentsNextPage: null as number | null }
        const { set } = snap
        const typesNextPage = set.types_page?.next_page ?? null
        const agentsNextPage = set.agents_page?.next_page ?? null
        return { typesNextPage, agentsNextPage }
    }, [findGroupSnapshot])

    const loadMoreSetTypes = useCallback(async (setId: string) => {
        const snap = findGroupSnapshot(setId)
        if (!snap) return
        const nextPage = snap.set.types_page?.next_page
        if (nextPage == null) return
        const page = await agentSetsAPI.getSetPage(setId, { typesPage: nextPage })
        const more = page.types_page.items
        if (!more.length) return
        commitGroups((prev) => prev.map((s) =>
            s.version.id === setId
                ? {
                    ...s,
                    types: [...(s.types ?? []), ...more],
                    types_page: page.types_page,
                  }
                : s
        ))
    }, [agentSetsAPI, commitGroups, findGroupSnapshot])

    const loadMoreSetAgents = useCallback(async (setId: string) => {
        const snap = findGroupSnapshot(setId)
        if (!snap) return
        const nextPage = snap.set.agents_page?.next_page
        if (nextPage == null) return
        const page = await agentSetsAPI.getSetPage(setId, { agentsPage: nextPage })
        const more = page.agents_page.items
        if (!more.length) return
        commitGroups((prev) => prev.map((s) =>
            s.version.id === setId
                ? {
                    ...s,
                    agents: [...(s.agents ?? []), ...more],
                    agents_page: page.agents_page,
                  }
                : s
        ))
    }, [agentSetsAPI, commitGroups, findGroupSnapshot])

    const createSet = useCallback(
		async (name: string, description = "") => {
			try {
				const summary = await agentSetsAPI.createSet({
					name,
					description,
					tags: [],
					types: [],
					agents: [],
				})
				const newSet = await agentSetsAPI.getSet(summary.id)
				commitGroups((prev) => [...prev, newSet])
				eventBus.emit("agents:set-created", newSet)
				return newSet.version.id
			} catch (error) {
				if (isNetworkError(error)) {
					console.warn("Failed to create agent set: backend unavailable")
				} else {
					console.error("Failed to create agent set:", error)
				}
				throw error
			}
		},
		[agentSetsAPI, commitGroups, eventBus]
	)

    const updateSet = useCallback(
		(groupId: string, updates: Partial<AgentSet>) => {
			commitGroups((prev) =>
				prev.map((g) =>
					g.version.id === groupId
						? {
								...g,
								...updates,
								version: {
									...g.version,
									...updates.version,
									updated_at: new Date().toISOString(),
								},
						  }
						: g
				)
			)
			eventBus.emit("agents:set-updated", { groupId, updates })
		},
		[commitGroups, eventBus]
	)

    const deleteSet = useCallback(
		async (groupId: string) => {
			try {
				await agentSetsAPI.deleteSet(groupId)
				commitGroups((prev) => prev.filter((g) => g.version.id !== groupId))
				eventBus.emit("agents:set-deleted", { groupId })
			} catch (error) {
				if (isNetworkError(error)) {
					console.warn("Failed to delete group: backend unavailable")
				} else {
					console.error("Failed to delete group:", error)
				}
				throw error
			}
		},
		[agentSetsAPI, commitGroups, eventBus]
	)

    const patchSet = useCallback(
		async (groupId: string, patches: PatchOperation[]) => {
			if (patches.length === 0) {
				return findGroupSnapshot(groupId)?.set
			}

			const snapshot = findGroupSnapshot(groupId)
			if (!snapshot) {
				throw new Error(`Group ${groupId} not found`)
			}

			const { set: originalSet } = snapshot

			const optimisticSet = applyPatch(originalSet, patches)
			const optimisticWithTimestamp: AgentSet = {
				...optimisticSet,
				version: {
					...optimisticSet.version,
					updated_at: new Date().toISOString(),
				},
			}

			commitGroups((prev) =>
				prev.map((g) =>
					g.version.id === groupId ? optimisticWithTimestamp : g
				)
			)

			eventBus.emit("agents:set-patched", { groupId, patches })

        try {
            const typesPageSize = Math.max(originalSet.types?.length ?? 0, 100)
            const agentsPageSize = Math.max(originalSet.agents?.length ?? 0, 100)
            const updatedGroup = await agentSetsAPI.updateSet(
                groupId,
                patches,
                { typesPageSize, agentsPageSize }
            )

				commitGroups((prev) =>
					prev.map((g) =>
						g.version.id === groupId ? updatedGroup : g
					)
				)

				const refreshed =
					(await ensureSetDetail(groupId, updatedGroup)) ?? updatedGroup
				return refreshed
			} catch (error) {
				if (isNetworkError(error)) {
					console.warn("Failed to apply patches: backend unavailable")
				} else {
					console.error("Failed to apply patches:", error)
				}
				commitGroups((prev) =>
					prev.map((g) =>
						g.version.id === groupId ? originalSet : g
					)
				)
				throw error
			}
		},
		[agentSetsAPI, commitGroups, ensureSetDetail, eventBus, findGroupSnapshot]
	)

    const updateSetDetails = useCallback(
		async (groupId: string, details: { name: string; description: string }) => {
			const patches: PatchOperation[] = [
				replacePatch("/version/name", details.name),
				replacePatch("/version/description", details.description),
			]
			return await patchSet(groupId, patches)
		},
		[patchSet]
	)

    const duplicateSet = useCallback(
		async (groupId: string) => {
			const snapshot = findGroupSnapshot(groupId)
			if (!snapshot) {
				return null
			}

			const { set } = snapshot

			const baseName = set.version.name
			const escapedBase = escapeRegExp(baseName)
			const copyPattern = new RegExp(`^${escapedBase}\\s*\\(副本\\s*\\d+\\)$`)
			const existingCopies = groupsRef.current.filter((current) =>
				copyPattern.test(current.version.name)
			)
			const copyNumber = existingCopies.length + 1
			const newName = `${baseName} (副本 ${copyNumber})`
			const description = set.version.description || ""

			try {
            const newGroupId = await createSet(newName, description)

				const timestamp = Date.now()
				const randomSuffix = () => Math.random().toString(36).slice(2, 9)

				const typeIdMap = new Map<string, string>()
				const clonedTypes = set.types.map((type) => {
					const newTypeId = `${type.id}_copy_${timestamp}_${randomSuffix()}`
					typeIdMap.set(type.id, newTypeId)
					return {
						...structuredClone(type),
						id: newTypeId,
					}
				})

				const clonedAgents = set.agents.map((agent) => {
					const newAgentId = `${agent.id}_copy_${timestamp}_${randomSuffix()}`
					const mappedType = typeIdMap.get(agent.type) ?? agent.type
					return {
						...structuredClone(agent),
						id: newAgentId,
						type: mappedType,
					}
				})

				const patches: PatchOperation[] = []

				if (Array.isArray(set.metadata?.tags)) {
					patches.push(
						replacePatch(
							"/metadata/tags",
							structuredClone(set.metadata.tags)
						)
					)
				}

				clonedTypes.forEach((type) => {
					patches.push(appendToArrayPatch("/types", type))
				})

				clonedAgents.forEach((agent) => {
					patches.push(appendToArrayPatch("/agents", agent))
				})

                if (patches.length > 0) {
                    await patchSet(newGroupId, patches)
                }

				eventBus.emit("agents:set-duplicated", {
					sourceId: groupId,
					targetId: newGroupId,
				})

				return newGroupId
			} catch (error) {
				if (isNetworkError(error)) {
					console.warn("Failed to duplicate group: backend unavailable")
				} else {
					console.error("Failed to duplicate group:", error)
				}
				throw error
			}
		},
        [createSet, findGroupSnapshot, patchSet, eventBus]
	)

	const addType = useCallback(
		async (groupId: string, type: AgentType) => {
			const patches: PatchOperation[] = [appendToArrayPatch("/types", type)]
			await patchSet(groupId, patches)
			eventBus.emit("agents:type-added", { groupId, type })
		},
		[eventBus, patchSet]
	)

	const updateType = useCallback(
		async (
			groupId: string,
			typeId: string,
			updates: Partial<AgentType>
		): Promise<AgentType | null> => {
			const snapshot = findGroupSnapshot(groupId)
			if (!snapshot) {
				return null
			}

			const { set } = snapshot
			const typeIndex = set.types.findIndex((t) => t.id === typeId)

			if (typeIndex === -1) {
				return null
			}

			const mergedType: AgentType = {
				...set.types[typeIndex],
				...updates,
			}

			// 清理 undefined 值以避免 JSON Patch 错误
			const cleanedType = removeUndefined(mergedType)

			const patches: PatchOperation[] = [
				replacePatch(buildJsonPointer(["types", typeIndex]), cleanedType),
			]

			const updatedGroup = await patchSet(groupId, patches)
			const updatedType =
				updatedGroup?.types?.[typeIndex] ??
				updatedGroup?.types.find((item) => item.id === mergedType.id) ??
				mergedType

			eventBus.emit("agents:type-updated", {
				groupId,
				typeId: updatedType.id,
				updates: updatedType,
			})
			return updatedType
		},
		[eventBus, findGroupSnapshot, patchSet]
	)

	const deleteType = useCallback(
		async (groupId: string, typeId: string) => {
			const snapshot = findGroupSnapshot(groupId)
			if (!snapshot) {
				return
			}

			const { set } = snapshot
			const typeIndex = set.types.findIndex((t) => t.id === typeId)

			if (typeIndex === -1) {
				return
			}

			const patches: PatchOperation[] = [
				removePatch(buildJsonPointer(["types", typeIndex])),
			]

			const agentIndices = set.agents
				.map((agent, index) => (agent.type === typeId ? index : -1))
				.filter((index) => index !== -1)
				.sort((a, b) => b - a)

			agentIndices.forEach((index) => {
				patches.push(removePatch(buildJsonPointer(["agents", index])))
			})

			await patchSet(groupId, patches)
			eventBus.emit("agents:type-deleted", { groupId, typeId })
		},
		[eventBus, findGroupSnapshot, patchSet]
	)

	const addInstance = useCallback(
		async (groupId: string, instance: AgentInstance) => {
			const patches: PatchOperation[] = [appendToArrayPatch("/agents", instance)]
			await patchSet(groupId, patches)
			eventBus.emit("agents:instance-added", { groupId, instance })
		},
		[eventBus, patchSet]
	)

	const updateInstance = useCallback(
		async (
			groupId: string,
			instanceId: string,
			updates: Partial<AgentInstance>
		) => {
			const snapshot = findGroupSnapshot(groupId)
			if (!snapshot) {
				return
			}

			const { set } = snapshot
			const instanceIndex = set.agents.findIndex(
				(agent) => agent.id === instanceId
			)

			if (instanceIndex === -1) {
				return
			}

			const mergedInstance: AgentInstance = {
				...set.agents[instanceIndex],
				...updates,
			}

			// 清理 undefined 值以避免 JSON Patch 错误
			const cleanedInstance = removeUndefined(mergedInstance)

			const patches: PatchOperation[] = [
				replacePatch(
					buildJsonPointer(["agents", instanceIndex]),
					cleanedInstance
				),
			]

			await patchSet(groupId, patches)
			eventBus.emit("agents:instance-updated", {
				groupId,
				instanceId,
				updates: mergedInstance,
			})
		},
		[eventBus, findGroupSnapshot, patchSet]
	)

	const deleteInstance = useCallback(
		async (groupId: string, instanceId: string) => {
			const snapshot = findGroupSnapshot(groupId)
			if (!snapshot) {
				return
			}

			const { set } = snapshot
			const instanceIndex = set.agents.findIndex(
				(agent) => agent.id === instanceId
			)

			if (instanceIndex === -1) {
				return
			}

			const patches: PatchOperation[] = [
				removePatch(buildJsonPointer(["agents", instanceIndex])),
			]

			await patchSet(groupId, patches)
			eventBus.emit("agents:instance-deleted", {
				groupId,
				instanceId,
			})
		},
		[eventBus, findGroupSnapshot, patchSet]
	)

	const uploadInstances = useCallback(
		async (groupId: string, instances: AgentInstance[]) => {
			if (!instances.length) {
				return
			}

			const patches: PatchOperation[] = instances.map((instance) =>
				appendToArrayPatch("/agents", instance)
			)

			await patchSet(groupId, patches)
			eventBus.emit("agents:instances-uploaded", {
				groupId,
				instances,
			})
		},
		[eventBus, patchSet]
	)

	useEffect(() => {
		loadSets()
	}, [loadSets])

	useEffect(() => {
		if (lastCompleted && lastCompleted.timestamp > (lastProcessedTimestamp.current ?? 0)) {
			console.log("Detected new completed agent asset, reloading sets...")
			loadSets()
			lastProcessedTimestamp.current = lastCompleted.timestamp
			resetResourceTarget("agent_sets")
		}
	}, [lastCompleted, loadSets, resetResourceTarget])

    return {
        sets: groups,
        isLoading,
        hasMoreSets,
        loadSets,
        loadMoreSets,
        getNextPages,
        loadMoreSetTypes,
        loadMoreSetAgents,
        createSet,
        updateSet,
        updateSetDetails,
        duplicateSet,
        deleteSet,
        patchSet,
        undo,
        redo,
        canUndo,
        canRedo,
        addType,
        updateType,
        deleteType,
        addInstance,
        updateInstance,
        deleteInstance,
        uploadInstances,
    }
}
