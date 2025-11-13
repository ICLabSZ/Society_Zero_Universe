/** @format */

"use client"

// 环境资产状态管理 Hook（带历史记录与缓存）

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  applyPatch as applyJsonPatchUtil,
  replacePatch,
  addPatch,
  removePatch,
  buildJsonPointer,
  type PatchOperation,
} from "@/app/dashboard/pro/lib/json-patch-utils"
import type {
  EnvAssetDetail,
  EnvAssetSummary,
  EnvSchemaResponse,
  EnvTypesResponse,
} from "@/src/types/environments"
import type {
  EnvironmentAssetsAPI,
  CreateEnvironmentBody,
} from "@/src/lib/api/environmentAssets"
import type { EnvironmentsCatalogAPI } from "@/src/lib/api/environments"
import { generateDefaultState } from "@/app/dashboard/pro/lib/agent-inheritance"
import type { ResourceProcessPayload, OperationSource } from "@/app/dashboard/pro/components/contexts/resource-process-context"
import { useHistoryState } from "./use-history-state"

type SavingStatus = "idle" | "saving" | "saved" | "error"

interface EnvironmentsSnapshot {
  envs: EnvAssetSummary[]
  envsCache: Map<string, EnvAssetDetail>
  currentEnvName: string | null
  schemasByType: Record<string, EnvSchemaResponse>
  typeInfos: EnvTypesResponse
  savingStatus: Record<string, SavingStatus>
}

interface MetaState {
  isLoading: boolean
  error: string | null
}

const CACHE_SIZE_LIMIT = 20

// 帮助函数：确定操作来源类型
function getOperationSource(operation: string, turn?: number, operation_source?: OperationSource): OperationSource {
  // 如果已经明确指定了操作来源，直接使用
  if (operation_source) {
    return operation_source
  }

  // 如果有turn字段，说明是chat流触发的AI操作
  if (typeof turn === "number") {
    return "ai"  // AI操作 - 显示AI构建动画
  }

  // 手动编辑操作 - 不显示UI动画
  const manualEditOperations = ["create", "update", "delete", "patch", "change_type", "duplicate"]
  // 系统数据加载操作 - 显示简单加载动画
  const systemOperations = ["load", "list", "get"]

  if (manualEditOperations.includes(operation)) {
    return "user"  // 手动编辑 - 不显示动画
  } else if (systemOperations.includes(operation)) {
    return "system" // 系统加载 - 显示加载动画
  } else {
    return "system" // 默认为系统操作
  }
}

const INITIAL_SNAPSHOT: EnvironmentsSnapshot = {
  envs: [],
  envsCache: new Map(),
  currentEnvName: null,
  schemasByType: {},
  typeInfos: {},
  savingStatus: {},
}

const INITIAL_META: MetaState = {
  isLoading: false,
  error: null,
}

export interface EnvironmentsState {
  envs: EnvAssetSummary[]
  envsCache: Map<string, EnvAssetDetail>
  currentEnvName: string | null
  currentEnv: EnvAssetDetail | null
  schemasByType: Record<string, EnvSchemaResponse>
  typeInfos: EnvTypesResponse
  savingStatus: Record<string, SavingStatus>
  isLoading: boolean
  error: string | null
}

export interface EnvironmentsActions {
  loadInitialData: () => Promise<void>
  refreshList: () => Promise<void>
  selectEnv: (name: string) => Promise<EnvAssetDetail | null>
  createEnv: (name: string, type: string) => Promise<EnvAssetSummary>
  updateEnv: (name: string, updates: Partial<EnvAssetDetail>) => Promise<EnvAssetDetail>
  deleteEnv: (identifier: string) => Promise<void>
  changeType: (name: string, newType: string) => Promise<void>
  patchEnv: (name: string, patches: PatchOperation[], options?: { silent?: boolean }) => Promise<EnvAssetDetail | null>
  updateConfigProperty: (name: string, propertyPath: string, value: unknown, options?: { silent?: boolean }) => Promise<EnvAssetDetail | null>
  updateConfigProperties: (name: string, updates: Record<string, unknown>, options?: { silent?: boolean }) => Promise<EnvAssetDetail | null>
  duplicateEnv?: (sourceName: string, newName: string) => Promise<void>
  undo: () => void
  redo: () => void
  canUndo: boolean
  canRedo: boolean
  clearHistory: () => void
}

interface ResourceProcessActions {
  update: (event: ResourceProcessPayload) => void
}

export interface EnvironmentsStateDependencies {
  assetsApi: EnvironmentAssetsAPI | null
  catalogApi: EnvironmentsCatalogAPI
  resourceProcess: ResourceProcessActions
}

const pickSummaryFromDetail = (detail: EnvAssetDetail): EnvAssetSummary => ({
  name: detail.name,
  type: detail.type,
  version: detail.version,
  id: detail.id,
  updated_at: detail.updated_at,
  tags: detail.tags,
  author: detail.author,
  description: detail.description,
})

const ensureCacheLimit = (
  cache: Map<string, EnvAssetDetail>,
  currentKey: string
) => {
  while (cache.size > CACHE_SIZE_LIMIT) {
    const oldest = cache.keys().next().value as string | undefined
    if (!oldest || oldest === currentKey) {
      break
    }
    cache.delete(oldest)
  }
}

const cloneSnapshot = (snapshot: EnvironmentsSnapshot): EnvironmentsSnapshot => ({
  envs: [...snapshot.envs],
  envsCache: new Map(snapshot.envsCache),
  currentEnvName: snapshot.currentEnvName,
  schemasByType: { ...snapshot.schemasByType },
  typeInfos: { ...snapshot.typeInfos },
  savingStatus: { ...snapshot.savingStatus },
})

export function useEnvironmentsState(
  dependencies: EnvironmentsStateDependencies
): [EnvironmentsState, EnvironmentsActions] {
  const { assetsApi, catalogApi, resourceProcess } = dependencies

  const [
    snapshot,
    setSnapshot,
    undo,
    redo,
    canUndo,
    canRedo,
    clearHistory,
  ] = useHistoryState<EnvironmentsSnapshot>(INITIAL_SNAPSHOT)

  const snapshotRef = useRef(snapshot)
  useEffect(() => {
    snapshotRef.current = snapshot
  }, [snapshot])

  const [meta, setMeta] = useState<MetaState>(INITIAL_META)

  const getAssetsApi = useCallback(() => {
    if (!assetsApi) {
      throw new Error("EnvironmentAssetsAPI 尚未初始化（缺少 projectId）")
    }
    return assetsApi
  }, [assetsApi])

  const updateProcess = useCallback(
    (payload: ResourceProcessPayload) => {
      resourceProcess.update(payload)
    },
    [resourceProcess]
  )

  const resolveEnvIdentifier = useCallback(
    (identifier: string): { id: string; name: string } => {
      const current = snapshotRef.current
      const fromList = current.envs.find(
        (env) => env.id === identifier || env.name === identifier
      )
      if (fromList) {
        return {
          id: fromList.id || identifier,
          name: fromList.name || identifier,
        }
      }
      for (const detail of current.envsCache.values()) {
        if (detail.id === identifier || detail.name === identifier) {
          return {
            id: detail.id || identifier,
            name: detail.name || identifier,
          }
        }
      }
      return { id: identifier, name: identifier }
    },
    []
  )

  const mergeEnvSummary = useCallback(
    (envs: EnvAssetSummary[], detail: EnvAssetDetail): EnvAssetSummary[] => {
      const summary = pickSummaryFromDetail(detail)
      const index = envs.findIndex((item) => item.name === detail.name)
      if (index === -1) {
        return [...envs, summary]
      }
      const next = [...envs]
      next[index] = { ...next[index], ...summary }
      return next
    },
    []
  )

  const loadInitialData = useCallback(async () => {
    const api = getAssetsApi()
    setMeta({ isLoading: true, error: null })
    try {
      updateProcess({
        kind: "resource_process_status",
        target: "environments",
        operation: "load",
        operation_source: getOperationSource("load"),
        status: "started",
      })
      const [envList, schemas, typeInfos] = await Promise.all([
        api.listEnvironments(),
        catalogApi.listAllSchemas(),
        catalogApi.listTypes(),
      ])

      setSnapshot((prev) => {
        const draft = cloneSnapshot(prev)
        const validNames = new Set(envList.map((item) => item.name))

        for (const key of draft.envsCache.keys()) {
          if (!validNames.has(key)) {
            draft.envsCache.delete(key)
          }
        }

        const nextSavingStatus: Record<string, SavingStatus> = {}
        for (const key of Object.keys(draft.savingStatus)) {
          if (validNames.has(key)) {
            nextSavingStatus[key] = draft.savingStatus[key]
          }
        }

        draft.envs = envList
        draft.schemasByType = schemas
        draft.typeInfos = typeInfos
        draft.savingStatus = nextSavingStatus
        for (const env of envList) {
          if (!draft.savingStatus[env.name]) {
            draft.savingStatus[env.name] = "idle"
          }
        }
        if (draft.currentEnvName && !validNames.has(draft.currentEnvName)) {
          draft.currentEnvName = null
        }
        return draft
      })

      setMeta({ isLoading: false, error: null })
      updateProcess({
        kind: "resource_process_status",
        target: "environments",
        operation: "load",
        operation_source: getOperationSource("load"),
        status: "finished",
      })
      clearHistory()
    } catch (error: any) {
      const message = error?.message || String(error)
      setMeta({ isLoading: false, error: message })
      updateProcess({
        kind: "resource_process_status",
        target: "environments",
        operation: "load",
        operation_source: getOperationSource("load"),
        status: "failed",
        error: message,
      })
    }
  }, [catalogApi, clearHistory, getAssetsApi, setSnapshot, updateProcess])

  const refreshList = useCallback(async () => {
    const api = getAssetsApi()
    try {
      updateProcess({
        kind: "resource_process_status",
        target: "environments",
        operation: "list",
        operation_source: getOperationSource("list"),
        status: "started",
      })
      const envList = await api.listEnvironments()
      setSnapshot((prev) => {
        const draft = cloneSnapshot(prev)
        const validNames = new Set(envList.map((item) => item.name))
        draft.envs = envList
        for (const key of draft.envsCache.keys()) {
          if (!validNames.has(key)) {
            draft.envsCache.delete(key)
          }
        }
        draft.savingStatus = Object.fromEntries(
          Object.entries(draft.savingStatus).filter(([key]) =>
            validNames.has(key)
          )
        )
        for (const env of envList) {
          if (!draft.savingStatus[env.name]) {
            draft.savingStatus[env.name] = "idle"
          }
        }
        if (draft.currentEnvName && !validNames.has(draft.currentEnvName)) {
          draft.currentEnvName = null
        }
        return draft
      })
      updateProcess({
        kind: "resource_process_status",
        target: "environments",
        operation: "list",
        operation_source: getOperationSource("list"),
        status: "finished",
      })
    } catch (error: any) {
      const message = error?.message || String(error)
      setMeta((prev) => ({ ...prev, error: message }))
      updateProcess({
        kind: "resource_process_status",
        target: "environments",
        operation: "list",
        operation_source: getOperationSource("list"),
        status: "failed",
        error: message,
      })
    }
  }, [getAssetsApi, setSnapshot, updateProcess])

  const selectEnv = useCallback(
    async (name: string) => {
      const api = getAssetsApi()
      const cached = snapshotRef.current.envsCache.get(name)
      if (cached) {
        setSnapshot((prev) => {
          if (prev.currentEnvName === name) return prev
          const draft = cloneSnapshot(prev)
          draft.currentEnvName = name
          return draft
        })
        setMeta((prev) => ({ ...prev, isLoading: false, error: null }))
        return cached
      }

      setMeta({ isLoading: true, error: null })
      try {
        updateProcess({
          kind: "resource_process_status",
          target: "environments",
          operation: "get",
          status: "started",
          resource_id: name,
          operation_source: getOperationSource("get"),
        })
        const env = await api.getEnvironment(name)
        setSnapshot((prev) => {
          const draft = cloneSnapshot(prev)
          if (draft.envsCache.has(name)) {
            draft.envsCache.delete(name)
          }
          draft.envsCache.set(name, env)
          ensureCacheLimit(draft.envsCache, name)
          draft.currentEnvName = name
          draft.envs = mergeEnvSummary(draft.envs, env)
          draft.savingStatus[name] = draft.savingStatus[name] ?? "idle"
          return draft
        })
        setMeta({ isLoading: false, error: null })
        updateProcess({
          kind: "resource_process_status",
          target: "environments",
          operation: "get",
          status: "finished",
          resource_id: name,
          operation_source: getOperationSource("get"),
        })
        return env
      } catch (error: any) {
        const message = error?.message || String(error)
        setMeta({ isLoading: false, error: message })
        updateProcess({
          kind: "resource_process_status",
          target: "environments",
          operation: "get",
          status: "failed",
          resource_id: name,
          operation_source: getOperationSource("get"),
          error: message,
        })
        throw error
      }
    },
    [getAssetsApi, mergeEnvSummary, setSnapshot, updateProcess]
  )

  const createEnvAction = useCallback(
    async (name: string, type: string) => {
      const api = getAssetsApi()
      const baseSchema =
        snapshotRef.current.schemasByType[type] ||
        (await catalogApi.getSchema(type))
      const configSchema = baseSchema?.config_schema as any
      const defaultConfig =
        configSchema && configSchema.type === "object"
          ? generateDefaultState({
              type: "object",
              properties: configSchema.properties || {},
              required: configSchema.required || [],
            })
          : {}

      updateProcess({
        kind: "resource_process_status",
        target: "environments",
        operation: "create",
        status: "started",
        operation_source: getOperationSource("create"),
        resource_id: name,
      })

      try {
        const body: CreateEnvironmentBody = {
          name,
          type,
          config: defaultConfig,
          state_schema: { type: "object", properties: {} },
        }
        const summary = await api.createEnvironment(body)
        setSnapshot((prev) => {
          const draft = cloneSnapshot(prev)
          draft.envs = mergeEnvSummary(draft.envs, {
            ...summary,
            config: defaultConfig,
            state_schema: { type: "object", properties: {} },
          } as EnvAssetDetail)
          draft.savingStatus[name] = "idle"
          return draft
        })
        setMeta((prev) => ({ ...prev, error: null }))
        updateProcess({
          kind: "resource_process_status",
          target: "environments",
          operation: "create",
          status: "finished",
          resource_id: name,
          operation_source: getOperationSource("create"),
        })
        return summary
      } catch (error: any) {
        const message = error?.message || String(error)
        setMeta((prev) => ({ ...prev, error: message }))
        updateProcess({
          kind: "resource_process_status",
          target: "environments",
          operation: "create",
          status: "failed",
          resource_id: name,
          operation_source: getOperationSource("create"),
          error: message,
        })
        throw error
      }
    },
    [catalogApi, getAssetsApi, mergeEnvSummary, setSnapshot, updateProcess]
  )

  const updateEnvAction = useCallback(
    async (name: string, updates: Partial<EnvAssetDetail>) => {
      const api = getAssetsApi()
      const current =
        snapshotRef.current.envsCache.get(name) ?? (await api.getEnvironment(name))

      updateProcess({
        kind: "resource_process_status",
        target: "environments",
        operation: "update",
        status: "started",
        operation_source: getOperationSource("update"),
        resource_id: name,
      })

      try {
        const next = await api.updateEnvironment(name, {
          description: updates.description ?? current.description ?? "",
          author: updates.author ?? current.author ?? "",
          version: updates.version ?? current.version ?? "1.0",
          tags: updates.tags ?? current.tags ?? [],
          config: (updates as any).config ?? current.config ?? {},
          state_schema:
            (updates as any).state_schema ??
            (current as any).state_schema ??
            { type: "object", properties: {} },
        })

        setSnapshot((prev) => {
          const draft = cloneSnapshot(prev)
          if (draft.envsCache.has(name)) {
            draft.envsCache.delete(name)
          }
          draft.envsCache.set(name, next)
          ensureCacheLimit(draft.envsCache, name)
          draft.currentEnvName = name
          draft.envs = mergeEnvSummary(draft.envs, next)
          draft.savingStatus[name] = "saved"
          return draft
        })
        setMeta((prev) => ({ ...prev, error: null }))

        updateProcess({
          kind: "resource_process_status",
          target: "environments",
          operation: "update",
          status: "finished",
          resource_id: name,
          operation_source: getOperationSource("update"),
        })
        return next
      } catch (error: any) {
        const message = error?.message || String(error)
        setMeta((prev) => ({ ...prev, error: message }))
        updateProcess({
          kind: "resource_process_status",
          target: "environments",
          operation: "update",
          status: "failed",
          resource_id: name,
          operation_source: getOperationSource("update"),
          error: message,
        })
        throw error
      }
    },
    [getAssetsApi, mergeEnvSummary, setSnapshot, updateProcess]
  )

  const deleteEnvAction = useCallback(
    async (identifier: string) => {
      const api = getAssetsApi()
      const { id: targetId, name: targetName } = resolveEnvIdentifier(identifier)
      updateProcess({
        kind: "resource_process_status",
        target: "environments",
        operation: "delete",
        status: "started",
        operation_source: getOperationSource("delete"),
        resource_id: targetId,
      })
      try {
        await api.deleteEnvironment(identifier)
        setSnapshot((prev) => {
          const draft = cloneSnapshot(prev)
          draft.envs = draft.envs.filter(
            (env) =>
              env.id !== targetId &&
              env.name !== targetName &&
              env.id !== identifier &&
              env.name !== identifier
          )
          draft.envsCache.delete(targetName)
          draft.envsCache.delete(identifier)
          delete draft.savingStatus[targetName]
          delete draft.savingStatus[identifier]
          if (
            draft.currentEnvName === targetName ||
            draft.currentEnvName === identifier
          ) {
            draft.currentEnvName = null
          }
          return draft
        })
        setMeta((prev) => ({ ...prev, error: null }))
        updateProcess({
          kind: "resource_process_status",
          target: "environments",
          operation: "delete",
          status: "finished",
          resource_id: targetId,
          operation_source: getOperationSource("delete"),
        })
      } catch (error: any) {
        const message = error?.message || String(error)
        setMeta((prev) => ({ ...prev, error: message }))
        updateProcess({
          kind: "resource_process_status",
          target: "environments",
          operation: "delete",
          status: "failed",
          resource_id: targetId,
          operation_source: getOperationSource("delete"),
          error: message,
        })
        throw error
      }
    },
    [getAssetsApi, resolveEnvIdentifier, setSnapshot, updateProcess]
  )

  const patchEnv = useCallback(
    async (name: string, patches: PatchOperation[], options?: { silent?: boolean }) => {
      if (patches.length === 0) {
        return snapshotRef.current.envsCache.get(name) ?? null
      }
      const api = getAssetsApi()

      const original =
        snapshotRef.current.envsCache.get(name) ??
        (await api.getEnvironment(name))

      const optimistic = applyJsonPatchUtil(original, patches)

      if (!options?.silent) {
        updateProcess({
          kind: "resource_process_status",
          target: "environments",
          operation: "patch",
          status: "started",
          operation_source: getOperationSource("patch"),
          resource_id: name,
        })
      }

      setSnapshot((prev) => {
        const draft = cloneSnapshot(prev)
        if (draft.envsCache.has(name)) {
          draft.envsCache.delete(name)
        }
        draft.envsCache.set(name, optimistic)
        ensureCacheLimit(draft.envsCache, name)
        draft.currentEnvName = name
        draft.envs = mergeEnvSummary(draft.envs, optimistic)
        draft.savingStatus[name] = "saving"
        return draft
      })

      try {
        const updated = await api.patchEnvironment(name, patches)
        setSnapshot((prev) => {
          const draft = cloneSnapshot(prev)
          if (draft.envsCache.has(name)) {
            draft.envsCache.delete(name)
          }
          draft.envsCache.set(name, updated)
          ensureCacheLimit(draft.envsCache, name)
          draft.currentEnvName = name
          draft.envs = mergeEnvSummary(draft.envs, updated)
          draft.savingStatus[name] = "saved"
          return draft
        })
        setMeta((prev) => ({ ...prev, error: null }))
        if (!options?.silent) {
          updateProcess({
            kind: "resource_process_status",
            target: "environments",
            operation: "patch",
            status: "finished",
            resource_id: name,
            operation_source: getOperationSource("patch"),
          })
        }
        return updated
      } catch (error: any) {
        const message = error?.message || String(error)
        setSnapshot((prev) => {
          const draft = cloneSnapshot(prev)
          if (draft.envsCache.has(name)) {
            draft.envsCache.delete(name)
          }
          draft.envsCache.set(name, original)
          ensureCacheLimit(draft.envsCache, name)
          draft.currentEnvName = name
          draft.envs = mergeEnvSummary(draft.envs, original)
          draft.savingStatus[name] = "error"
          return draft
        })
        setMeta((prev) => ({ ...prev, error: message }))
        if (!options?.silent) {
          updateProcess({
            kind: "resource_process_status",
            target: "environments",
            operation: "patch",
            status: "failed",
            resource_id: name,
            operation_source: getOperationSource("patch"),
            error: message,
          })
        }
        throw error
      }
    },
    [getAssetsApi, mergeEnvSummary, setSnapshot, updateProcess]
  )

  const updateConfigProperty = useCallback(
    async (name: string, propertyPath: string, value: unknown, options?: { silent?: boolean }) => {
      const segments = propertyPath
        .split(".")
        .map((segment) => segment.trim())
        .filter(Boolean)

      const pointer = buildJsonPointer(["config", ...segments])

      const original = snapshotRef.current.envsCache.get(name)
      let cursor: any = original?.config
      for (const segment of segments) {
        if (cursor == null || typeof cursor !== "object") {
          cursor = undefined
          break
        }
        cursor = cursor[segment]
      }
      const hasValue = cursor !== undefined

      if (value === undefined) {
        if (!hasValue) {
          return original ?? null
        }
        return patchEnv(name, [removePatch(pointer)], options)
      }

      const patch = hasValue
        ? replacePatch(pointer, value)
        : addPatch(pointer, value)
      return patchEnv(name, [patch], options)
    },
    [patchEnv]
  )

  const updateConfigProperties = useCallback(
    async (name: string, updates: Record<string, unknown>, options?: { silent?: boolean }) => {
      const original = snapshotRef.current.envsCache.get(name)
      const patches: PatchOperation[] = []

      const resolveValuePresence = (segments: string[]) => {
        let cursor: any = original?.config
        for (const segment of segments) {
          if (cursor == null || typeof cursor !== "object") {
            return false
          }
          cursor = cursor[segment]
        }
        return cursor !== undefined
      }

      for (const [key, value] of Object.entries(updates)) {
        const segments = key
          .split(".")
          .map((segment) => segment.trim())
          .filter(Boolean)
        const pointer = buildJsonPointer(["config", ...segments])
        const hasValue = resolveValuePresence(segments)

        if (value === undefined) {
          if (hasValue) {
            patches.push(removePatch(pointer))
          }
          continue
        }

        patches.push(
          hasValue ? replacePatch(pointer, value) : addPatch(pointer, value)
        )
      }

      if (patches.length === 0) {
        return original ?? null
      }
      return patchEnv(name, patches, options)
    },
    [patchEnv]
  )

  const changeType = useCallback(
    async (name: string, newType: string) => {
      const schema =
        snapshotRef.current.schemasByType[newType] ||
        (await catalogApi.getSchema(newType))
      const configSchema = schema?.config_schema as any
      const defaultConfig =
        configSchema && configSchema.type === "object"
          ? generateDefaultState({
              type: "object",
              properties: configSchema.properties || {},
              required: configSchema.required || [],
            })
          : {}

      updateProcess({
        kind: "resource_process_status",
        target: "environments",
        operation: "change_type",
        status: "started",
        operation_source: getOperationSource("change_type"),
        resource_id: name,
      })

      try {
        await updateEnvAction(name, {
          type: newType as any,
          config: defaultConfig,
        } as Partial<EnvAssetDetail>)
        await selectEnv(name)

        updateProcess({
          kind: "resource_process_status",
          target: "environments",
          operation: "change_type",
          status: "finished",
          resource_id: name,
          operation_source: getOperationSource("change_type"),
        })
      } catch (error: any) {
        const message = error?.message || String(error)
        setMeta((prev) => ({ ...prev, error: message }))
        updateProcess({
          kind: "resource_process_status",
          target: "environments",
          operation: "change_type",
          status: "failed",
          resource_id: name,
          operation_source: getOperationSource("change_type"),
          error: message,
        })
        throw error
      }
    },
    [catalogApi, selectEnv, updateEnvAction, updateProcess]
  )

  const duplicateEnv = useCallback(
    async (sourceName: string, newName: string) => {
      const api = getAssetsApi()
      updateProcess({
        kind: "resource_process_status",
        target: "environments",
        operation: "duplicate",
        status: "started",
        operation_source: getOperationSource("duplicate"),
        resource_id: sourceName,
      })
      try {
        const src =
          snapshotRef.current.envsCache.get(sourceName) ??
          (await api.getEnvironment(sourceName))
        const summary = await api.createEnvironment({
          name: newName,
          type: src.type,
          config: src.config || {},
          state_schema:
            (src as any).state_schema ?? { type: "object", properties: {} },
          description: src.description || "",
          author: src.author || "",
          version: src.version || "1.0",
          tags: src.tags || [],
        })
        setSnapshot((prev) => {
          const draft = cloneSnapshot(prev)
          draft.envs = mergeEnvSummary(
            draft.envs,
            {
              ...summary,
              config: src.config || {},
              state_schema:
                (src as any).state_schema ?? {
                  type: "object",
                  properties: {},
                },
            } as EnvAssetDetail
          )
          draft.savingStatus[newName] = "idle"
          return draft
        })
        setMeta((prev) => ({ ...prev, error: null }))
        updateProcess({
          kind: "resource_process_status",
          target: "environments",
          operation: "duplicate",
          status: "finished",
          resource_id: sourceName,
          operation_source: getOperationSource("duplicate"),
        })
      } catch (error: any) {
        const message = error?.message || String(error)
        setMeta((prev) => ({ ...prev, error: message }))
        updateProcess({
          kind: "resource_process_status",
          target: "environments",
          operation: "duplicate",
          status: "failed",
          resource_id: sourceName,
          operation_source: getOperationSource("duplicate"),
          error: message,
        })
        throw error
      }
    },
    [getAssetsApi, setSnapshot, updateProcess]
  )

  const state: EnvironmentsState = useMemo(() => {
    const currentEnv =
      snapshot.currentEnvName &&
      snapshot.envsCache.get(snapshot.currentEnvName)
        ? snapshot.envsCache.get(snapshot.currentEnvName)!
        : null
    return {
      envs: snapshot.envs,
      envsCache: snapshot.envsCache,
      currentEnvName: snapshot.currentEnvName,
      currentEnv,
      schemasByType: snapshot.schemasByType,
      typeInfos: snapshot.typeInfos,
      savingStatus: snapshot.savingStatus,
      isLoading: meta.isLoading,
      error: meta.error,
    }
  }, [meta.error, meta.isLoading, snapshot])

  const actions: EnvironmentsActions = useMemo(
    () => ({
      loadInitialData,
      refreshList,
      selectEnv,
      createEnv: createEnvAction,
      updateEnv: updateEnvAction,
      deleteEnv: deleteEnvAction,
      changeType,
      patchEnv,
      updateConfigProperty,
      updateConfigProperties,
      duplicateEnv,
      undo,
      redo,
      canUndo,
      canRedo,
      clearHistory,
    }),
    [
      canRedo,
      canUndo,
      changeType,
      clearHistory,
      createEnvAction,
      deleteEnvAction,
      duplicateEnv,
      loadInitialData,
      patchEnv,
      redo,
      refreshList,
      selectEnv,
      undo,
      updateConfigProperties,
      updateConfigProperty,
      updateEnvAction,
    ]
  )

  return [state, actions]
}
