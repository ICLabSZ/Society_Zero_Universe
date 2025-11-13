/** @format */

"use client"

import { useCallback, useMemo, useRef, useState } from "react"
import type { DataAssetsAPI, DataAssetPreviewParams } from "@/src/lib/api/dataAssets"
import type { DataAssetEntry, DataAssetDetail, DataAssetUploadRecord } from "@/src/types/dataAssets"

type SampleMode = "head" | "tail" | "random"

interface PreviewOptions {
  maxLines: number
  chunkOffset: number
  sampleMode: SampleMode
}

const DEFAULT_PREVIEW_OPTIONS: PreviewOptions = {
  maxLines: 200,
  chunkOffset: 0,
  sampleMode: "head",
}

const DATA_PREFIX = "/workspace/assets/data"

const toRelativePath = (value?: string | null): string => {
  if (!value) return ""
  if (value.startsWith(DATA_PREFIX)) {
    const trimmed = value.slice(DATA_PREFIX.length)
    return trimmed.replace(/^\/+/, "")
  }
  return value.replace(/^\/+/, "")
}

const getParentPath = (path: string): string => {
  if (!path) return ""
  const segments = path.split("/")
  segments.pop()
  return segments.join("/")
}

const mergePreviewOptions = (base: PreviewOptions, updates: Partial<PreviewOptions>): PreviewOptions => ({
  maxLines: typeof updates.maxLines === "number" && updates.maxLines > 0 ? updates.maxLines : base.maxLines,
  chunkOffset: typeof updates.chunkOffset === "number" && updates.chunkOffset >= 0 ? updates.chunkOffset : base.chunkOffset,
  sampleMode: (updates.sampleMode ?? base.sampleMode) as SampleMode,
})

export interface DataAssetsState {
  currentPath: string
  breadcrumb: string[]
  entries: DataAssetEntry[]
  selectedPath: string | null
  selectedEntry: DataAssetEntry | null
  detail: DataAssetDetail | null
  previewOptions: PreviewOptions
  isLoadingList: boolean
  isLoadingDetail: boolean
  isUploading: boolean
  error: string | null
  canNavigateUp: boolean
}

export interface DataAssetsActions {
  loadDirectory: (path?: string) => Promise<DataAssetEntry[]>
  openFolder: (entry: DataAssetEntry) => Promise<void>
  openFile: (entry: DataAssetEntry) => Promise<void>
  openFileByPath: (path: string) => Promise<void>
  goUp: () => Promise<void>
  refresh: () => Promise<void>
  uploadFiles: (files: File[]) => Promise<DataAssetUploadRecord[]>
  deleteAsset: (path: string) => Promise<void>
  downloadAsset: (path: string) => Promise<Blob>
  setPreviewOptions: (options: Partial<PreviewOptions>) => Promise<void>
  clearSelection: () => void
}

export interface UseDataAssetsStateDeps {
  api: DataAssetsAPI | null
}

export function useDataAssetsState(deps: UseDataAssetsStateDeps): [DataAssetsState, DataAssetsActions] {
  const { api } = deps

  const [currentPath, setCurrentPath] = useState<string>("")
  const currentPathRef = useRef<string>("")

  const [entries, setEntries] = useState<DataAssetEntry[]>([])
  const entriesRef = useRef<DataAssetEntry[]>([])

  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const selectedPathRef = useRef<string | null>(null)

  const [selectedEntry, setSelectedEntry] = useState<DataAssetEntry | null>(null)

  const [detail, setDetail] = useState<DataAssetDetail | null>(null)

  const [previewOptions, setPreviewOptionsState] = useState<PreviewOptions>(DEFAULT_PREVIEW_OPTIONS)
  const previewOptionsRef = useRef<PreviewOptions>(DEFAULT_PREVIEW_OPTIONS)

  const [isLoadingList, setIsLoadingList] = useState(false)
  const [isLoadingDetail, setIsLoadingDetail] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const ensureApi = useCallback(() => {
    if (!api) {
      throw new Error("DataAssetsAPI 尚未初始化（缺少 projectId）")
    }
    return api
  }, [api])

  const updateEntries = useCallback((items: DataAssetEntry[]) => {
    entriesRef.current = items
    setEntries(items)
  }, [])

  const updateCurrentPath = useCallback((value: string) => {
    currentPathRef.current = value
    setCurrentPath(value)
  }, [])

  const updateSelectedPath = useCallback((value: string | null) => {
    selectedPathRef.current = value
    setSelectedPath(value)
  }, [])

  const updatePreviewOptions = useCallback((value: PreviewOptions) => {
    previewOptionsRef.current = value
    setPreviewOptionsState(value)
  }, [])

  const loadDirectory = useCallback(
    async (path?: string) => {
      const apiClient = ensureApi()
      const normalized = (path ?? "").replace(/^\/+/, "")
      setIsLoadingList(true)
      setError(null)
      try {
        const response = await apiClient.list(normalized || undefined)
        if (!response.exists && normalized) {
          const parent = getParentPath(normalized)
          if (parent !== normalized) {
            return await loadDirectory(parent)
          }
        }
        const relative = toRelativePath(response.path) || normalized
        updateCurrentPath(relative)
        const entries = response.entries ?? []
        updateEntries(entries)
        updateSelectedPath(null)
        setSelectedEntry(null)
        setDetail(null)
        return entries
      } catch (err) {
        const message = err instanceof Error ? err.message : "加载数据资产失败"
        setError(message)
        throw err
      } finally {
        setIsLoadingList(false)
      }
    },
    [ensureApi, updateCurrentPath, updateEntries, updateSelectedPath],
  )

  const fetchDetail = useCallback(
    async (relativePath: string, overrides?: Partial<PreviewOptions>) => {
      const apiClient = ensureApi()
      const mergedOptions = overrides ? mergePreviewOptions(previewOptionsRef.current, overrides) : previewOptionsRef.current
      setIsLoadingDetail(true)
      setError(null)
      try {
        const response = await apiClient.get(relativePath, {
          maxLines: mergedOptions.maxLines,
          chunkOffset: mergedOptions.chunkOffset,
          sampleMode: mergedOptions.sampleMode,
        } as DataAssetPreviewParams)
        const asset = response.asset
        setDetail(asset)
        updateSelectedPath(relativePath)
        return asset
      } catch (err) {
        const message = err instanceof Error ? err.message : "加载数据详情失败"
        setError(message)
        throw err
      } finally {
        setIsLoadingDetail(false)
      }
    },
    [ensureApi, updateSelectedPath],
  )

  const openFolder = useCallback(
    async (entry: DataAssetEntry) => {
      if (entry.kind !== "directory") {
        return
      }
      const relative = entry.relative_path ?? toRelativePath(entry.path)
      await loadDirectory(relative)
    },
    [loadDirectory],
  )

  const openFile = useCallback(
    async (entry: DataAssetEntry) => {
      if (entry.kind !== "file") {
        return
      }
      const relative = entry.relative_path ?? toRelativePath(entry.path)
      setSelectedEntry(entry)
      await fetchDetail(relative)
    },
    [fetchDetail],
  )

  const openFileByPath = useCallback(
    async (path: string) => {
      const relative = path.replace(/^\/+/, "")
      const entry =
        entriesRef.current.find(
          (item) => (item.relative_path ?? toRelativePath(item.path)) === relative,
        ) ?? null
      setSelectedEntry(entry)
      await fetchDetail(relative)
    },
    [fetchDetail],
  )

  const goUp = useCallback(async () => {
    const parent = getParentPath(currentPathRef.current)
    await loadDirectory(parent)
  }, [loadDirectory])

  const refresh = useCallback(async () => {
    const current = currentPathRef.current
    const selected = selectedPathRef.current
    await loadDirectory(current)
    if (selected) {
      try {
        await openFileByPath(selected)
      } catch {
        updateSelectedPath(null)
        setSelectedEntry(null)
        setDetail(null)
      }
    }
  }, [loadDirectory, openFileByPath, updateSelectedPath])

  const uploadFiles = useCallback(
    async (files: File[]) => {
      if (!files.length) {
        return []
      }
      const apiClient = ensureApi()
      setIsUploading(true)
      setError(null)
      try {
        const uploaded = await apiClient.upload(files, currentPathRef.current || undefined)
        await loadDirectory(currentPathRef.current)
        if (uploaded.length === 1 && uploaded[0].relative_path) {
          await openFileByPath(uploaded[0].relative_path)
        }
        return uploaded
      } catch (err) {
        const message = err instanceof Error ? err.message : "上传失败"
        setError(message)
        throw err
      } finally {
        setIsUploading(false)
      }
    },
    [ensureApi, loadDirectory, openFileByPath],
  )

  const deleteAsset = useCallback(
    async (path: string) => {
      const apiClient = ensureApi()
      const relative = path.replace(/^\/+/, "")
      await apiClient.delete(relative)
      if (selectedPathRef.current && (selectedPathRef.current === relative || selectedPathRef.current.startsWith(`${relative}/`))) {
        updateSelectedPath(null)
        setSelectedEntry(null)
        setDetail(null)
      }
      await loadDirectory(currentPathRef.current)
    },
    [ensureApi, loadDirectory, updateSelectedPath],
  )

  const downloadAsset = useCallback(
    async (path: string) => {
      const apiClient = ensureApi()
      const relative = path.replace(/^\/+/, "")
      return await apiClient.download(relative)
    },
    [ensureApi],
  )

  const setPreview = useCallback(
    async (options: Partial<PreviewOptions>) => {
      const next = mergePreviewOptions(previewOptionsRef.current, options)
      updatePreviewOptions(next)
      if (selectedPathRef.current) {
        await fetchDetail(selectedPathRef.current, next)
      }
    },
    [fetchDetail, updatePreviewOptions],
  )

  const clearSelection = useCallback(() => {
    updateSelectedPath(null)
    setSelectedEntry(null)
    setDetail(null)
  }, [updateSelectedPath])

  const breadcrumb = useMemo(
    () => (currentPath ? currentPath.split("/") : []),
    [currentPath],
  )

  const state: DataAssetsState = {
    currentPath,
    breadcrumb,
    entries,
    selectedPath,
    selectedEntry,
    detail,
    previewOptions: previewOptionsRef.current,
    isLoadingList,
    isLoadingDetail,
    isUploading,
    error,
    canNavigateUp: currentPath.length > 0,
  }

  const actions: DataAssetsActions = useMemo(
    () => ({
      loadDirectory,
      openFolder,
      openFile,
      openFileByPath,
      goUp,
      refresh,
      uploadFiles,
      deleteAsset,
      downloadAsset,
      setPreviewOptions: setPreview,
      clearSelection,
    }),
    [loadDirectory, openFolder, openFile, openFileByPath, goUp, refresh, uploadFiles, deleteAsset, downloadAsset, setPreview, clearSelection],
  )

  return [state, actions]
}
