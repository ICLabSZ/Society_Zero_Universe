/** @format */

"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { ArrowUp, Download, FileText, Folder, RefreshCw, Trash2, Upload, AlertTriangle } from "lucide-react"

import { useCurrentProject } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { useDataAssetsState } from "@/hooks/use-data-assets-state"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Skeleton } from "@/components/ui/skeleton"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"
import type { DataAssetEntry } from "@/src/types/dataAssets"
import { createDataAssetsAPI } from "@/src/lib/api/dataAssets"

const formatFileSize = (bytes?: number | null): string => {
  if (bytes === null || bytes === undefined) return "--"
  if (bytes === 0) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const size = bytes / Math.pow(1024, idx)
  return `${size.toFixed(size >= 10 ? 0 : 1)} ${units[idx]}`
}

const formatTimestamp = (value?: string | null): string => {
  if (!value) return "--"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString()
}

const relativeFromEntry = (entry: DataAssetEntry): string =>
  (entry.relative_path ?? "").replace(/^\/+/, "") ||
  entry.path.replace(/^\/?workspace\/assets\/data\/?/, "")

type SampleModeOption = "head" | "tail" | "random"

export function DataAssetsView() {
  const { projectId } = useCurrentProject()
  const assetsApi = useMemo(() => (projectId ? createDataAssetsAPI(projectId) : null), [projectId])
  const [state, actions] = useDataAssetsState({ api: assetsApi })

  const {
    loadDirectory,
    openFolder,
    openFile,
    goUp,
    refresh,
    uploadFiles,
    deleteAsset,
    downloadAsset,
    setPreviewOptions,
    clearSelection,
  } = actions
  const { toast } = useToast()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [previewForm, setPreviewForm] = useState<{
    maxLines: string
    chunkOffset: string
    sampleMode: SampleModeOption
  }>({
    maxLines: state.previewOptions.maxLines.toString(),
    chunkOffset: state.previewOptions.chunkOffset.toString(),
    sampleMode: state.previewOptions.sampleMode,
  })

  useEffect(() => {
    if (!projectId) {
      clearSelection()
      return
    }
    void loadDirectory("")
  }, [projectId, loadDirectory, clearSelection])

  useEffect(() => {
    setPreviewForm({
      maxLines: state.previewOptions.maxLines.toString(),
      chunkOffset: state.previewOptions.chunkOffset.toString(),
      sampleMode: state.previewOptions.sampleMode,
    })
  }, [state.previewOptions])

  const handleUploadClick = () => {
    fileInputRef.current?.click()
  }

  const handleUploadChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files
    if (!files || !files.length) {
      return
    }
    try {
      const uploaded = await uploadFiles(Array.from(files))
      toast({
        title: "上传完成",
        description: `共上传 ${uploaded.length} 个文件`,
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : "上传失败"
      toast({
        title: "上传失败",
        description: message,
        variant: "destructive",
      })
    } finally {
      // 允许选择相同文件再次上传
      event.target.value = ""
    }
  }

  const handleRefresh = async () => {
    try {
      await refresh()
      toast({
        title: "已刷新",
        description: state.currentPath ? `当前目录：${state.currentPath}` : "位于根目录",
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : "刷新失败"
      toast({
        title: "刷新失败",
        description: message,
        variant: "destructive",
      })
    }
  }

  const handleNavigateUp = async () => {
    try {
      await goUp()
    } catch (err) {
      const message = err instanceof Error ? err.message : "返回上一级失败"
      toast({
        title: "操作失败",
        description: message,
        variant: "destructive",
      })
    }
  }

  const handleDelete = async () => {
    if (!state.selectedPath) {
      return
    }
    const confirmed = window.confirm("确认删除该文件或目录？此操作不可撤销。")
    if (!confirmed) {
      return
    }
    try {
      await deleteAsset(state.selectedPath)
      toast({
        title: "删除成功",
        description: state.selectedPath,
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : "删除失败"
      toast({
        title: "删除失败",
        description: message,
        variant: "destructive",
      })
    }
  }

  const handleDownload = async () => {
    if (!state.selectedPath) {
      return
    }
    try {
      const blob = await downloadAsset(state.selectedPath)
      const link = document.createElement("a")
      const url = URL.createObjectURL(blob)
      const filename =
        state.detail?.metadata?.["original_name"] ??
        state.selectedEntry?.original_name ??
        state.selectedEntry?.name ??
        "data"
      link.href = url
      link.download = String(filename)
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
    } catch (err) {
      const message = err instanceof Error ? err.message : "下载失败"
      toast({
        title: "下载失败",
        description: message,
        variant: "destructive",
      })
    }
  }

  const handleApplyPreview = async () => {
    const maxLines = Number.parseInt(previewForm.maxLines, 10)
    const chunkOffset = Number.parseInt(previewForm.chunkOffset, 10)
    try {
      await setPreviewOptions({
        maxLines: Number.isNaN(maxLines) ? undefined : maxLines,
        chunkOffset: Number.isNaN(chunkOffset) ? undefined : chunkOffset,
        sampleMode: previewForm.sampleMode,
      })
      toast({
        title: "预览已更新",
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : "更新预览失败"
      toast({
        title: "更新失败",
        description: message,
        variant: "destructive",
      })
    }
  }

  const handleEntryClick = async (entry: DataAssetEntry) => {
    if (entry.kind === "directory") {
      await openFolder(entry)
    } else {
      await openFile(entry)
    }
  }

  const renderEntry = (entry: DataAssetEntry) => {
    const relative = relativeFromEntry(entry)
    const isActive = state.selectedPath === relative
    const isFile = entry.kind === "file"
    return (
      <button
        key={`${entry.path}`}
        className={cn(
          "flex w-full items-center gap-3 rounded-md px-3 py-2 text-left transition-colors",
          isActive ? "bg-primary/10 text-primary" : "hover:bg-muted",
        )}
        onClick={() => handleEntryClick(entry)}
      >
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-muted">
          {isFile ? <FileText className="h-4 w-4" /> : <Folder className="h-4 w-4" />}
        </div>
        <div className="flex flex-1 flex-col overflow-hidden">
          <span className="truncate text-sm font-medium">{entry.name}</span>
          <span className="truncate text-xs text-muted-foreground">
            {isFile
              ? `${formatFileSize(entry.size)} · ${formatTimestamp(entry.uploaded_at)}`
              : `${entry.children_count ?? 0} 项 · 目录`}
          </span>
        </div>
      </button>
    )
  }

  const metadata = (state.detail?.metadata ?? {}) as Record<string, unknown>
  const previewMeta = state.detail?.preview?.meta
  const previewContent = state.detail?.preview?.content ?? ""

  return (
    <div className="flex h-full bg-background text-foreground">
      <aside className="flex w-[320px] flex-col border-r bg-muted/20">
        <div className="flex items-start justify-between gap-2 border-b px-4 py-3">
          <div>
            <h2 className="text-base font-semibold">Data Assets</h2>
            <p className="text-xs text-muted-foreground">
              {state.currentPath ? `/${state.currentPath}` : "/"}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleRefresh}
              disabled={state.isLoadingList}
              title="刷新"
            >
              <RefreshCw className={cn("h-4 w-4", state.isLoadingList && "animate-spin")} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleNavigateUp}
              disabled={!state.canNavigateUp}
              title="返回上一级"
            >
              <ArrowUp className="h-4 w-4" />
            </Button>
            <Button size="icon" onClick={handleUploadClick} title="上传" disabled={state.isUploading}>
              <Upload className="h-4 w-4" />
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={handleUploadChange}
            />
          </div>
        </div>

        {state.error && (
          <Alert variant="destructive" className="mx-4 mt-3">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>操作失败</AlertTitle>
            <AlertDescription>{state.error}</AlertDescription>
          </Alert>
        )}

        <ScrollArea className="flex-1 px-2 py-3">
          {state.isLoadingList ? (
            <div className="space-y-2 px-1">
              {Array.from({ length: 6 }).map((_, idx) => (
                <Skeleton key={idx} className="h-12 w-full rounded-md" />
              ))}
            </div>
          ) : state.entries.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
              <Folder className="h-10 w-10 text-muted-foreground/60" />
              <p className="max-w-[200px]">目录为空，点击上传按钮添加文件。</p>
            </div>
          ) : (
            <div className="space-y-1 px-1">
              {state.entries.map((entry) => renderEntry(entry))}
            </div>
          )}
        </ScrollArea>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b px-6 py-4">
          <div className="min-w-0">
            <h3 className="truncate text-lg font-semibold">
              {state.selectedEntry?.name ?? "未选择文件"}
            </h3>
            <p className="truncate text-xs text-muted-foreground">
              {state.selectedPath ? `/${state.selectedPath}` : "请在左侧选择文件查看详情"}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleDownload}
              disabled={!state.selectedPath}
            >
              <Download className="mr-2 h-4 w-4" />
              下载
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDelete}
              disabled={!state.selectedPath}
            >
              <Trash2 className="mr-2 h-4 w-4" />
              删除
            </Button>
          </div>
        </header>

        <div className="flex flex-1 flex-col gap-4 overflow-auto px-6 py-4">
          {state.isLoadingDetail ? (
            <div className="space-y-4">
              <Skeleton className="h-6 w-1/3" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : !state.detail || state.detail.kind !== "file" ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-sm text-muted-foreground">
              <FileText className="mb-3 h-10 w-10 text-muted-foreground/60" />
              <p>选择一个文件即可查看元数据与内容预览。</p>
            </div>
          ) : (
            <>
              <div className="grid gap-4 rounded-lg border bg-muted/10 p-4 md:grid-cols-2">
                <div>
                  <p className="text-xs text-muted-foreground">原始文件名</p>
                  <p className="text-sm font-medium">
                    {String(metadata["original_name"] ?? state.selectedEntry?.original_name ?? "--")}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">大小</p>
                  <p className="text-sm font-medium">{formatFileSize(state.detail.size ?? state.selectedEntry?.size)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">上传时间</p>
                  <p className="text-sm font-medium">{formatTimestamp(String(metadata["uploaded_at"] ?? state.selectedEntry?.uploaded_at ?? ""))}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">MD5</p>
                  <p className="text-sm font-medium break-all">
                    {String(metadata["md5"] ?? state.selectedEntry?.md5 ?? "--")}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border p-4">
                <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <p className="text-xs text-muted-foreground mb-1">最大行数</p>
                      <Input
                        type="number"
                        min={1}
                        value={previewForm.maxLines}
                        onChange={(event) => setPreviewForm((prev) => ({ ...prev, maxLines: event.target.value }))}
                      />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground mb-1">偏移</p>
                      <Input
                        type="number"
                        min={0}
                        value={previewForm.chunkOffset}
                        onChange={(event) =>
                          setPreviewForm((prev) => ({ ...prev, chunkOffset: event.target.value }))
                        }
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <p className="text-xs text-muted-foreground mb-1">采样</p>
                      <Select
                        value={previewForm.sampleMode}
                        onValueChange={(value: SampleModeOption) =>
                          setPreviewForm((prev) => ({ ...prev, sampleMode: value }))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="选择策略" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="head">从开头</SelectItem>
                          <SelectItem value="tail">从末尾</SelectItem>
                          <SelectItem value="random">随机块</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <Button variant="outline" onClick={handleApplyPreview}>
                    更新预览
                  </Button>
                </div>

                <div className="mt-4 rounded-md border bg-background p-3">
                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <span>模式：{previewMeta?.sample_mode ?? state.previewOptions.sampleMode}</span>
                    <span>范围：{previewMeta?.start_line ?? 1} 起</span>
                    <span>
                      行数：{previewMeta?.lines_read ?? "--"} / {previewMeta?.total_lines ?? "--"}
                    </span>
                    {previewMeta?.is_truncated && <span className="text-amber-600">内容已截断</span>}
                  </div>
                  {previewMeta?.columns && previewMeta.columns.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {previewMeta.columns.map((column) => (
                        <span
                          key={column}
                          className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground"
                        >
                          {column}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="mt-3 max-h-[360px] overflow-auto rounded border bg-muted/10 p-3 text-sm">
                    <pre className="whitespace-pre-wrap font-mono text-xs leading-6">{previewContent}</pre>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  )
}
