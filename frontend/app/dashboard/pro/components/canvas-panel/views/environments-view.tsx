/** @format */

"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useEventBus } from "@/app/dashboard/pro/components/core/event-bus"
import { useCurrentProject } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { useEnvironmentsState } from "@/hooks/use-environments-state"
import { EnvironmentsList } from "@/app/dashboard/pro/components/environments/environments-list"
import { EnvironmentEditor } from "@/app/dashboard/pro/components/environments/environment-editor"
import { EnvironmentsProcessingOverlay } from "@/app/dashboard/pro/components/environments/processing-overlay"
import type { EnvSchemaResponse, EnvTypesResponse } from "@/src/types/environments"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/hooks/use-toast"
import { useResourceProcess, useResourceProcessActions } from "@/app/dashboard/pro/components/contexts/resource-process-context"
import { createEnvironmentAssetsAPI } from "@/src/lib/api/environmentAssets"
import { createEnvironmentsCatalogAPI } from "@/src/lib/api/environments"
import { addPatch, replacePatch } from "@/app/dashboard/pro/lib/json-patch-utils"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

interface EnvHighlightInfo {
  resourceName: string | null
  message: string
}

const HIGHLIGHT_CLEAR_DELAY = 4000

export function EnvironmentsView() {
  const { projectId } = useCurrentProject()
  const { update: updateResourceProcess, resetTarget: resetResourceTarget } = useResourceProcessActions()
  const assetsApi = useMemo(
    () => (projectId ? createEnvironmentAssetsAPI(projectId) : null),
    [projectId]
  )
  const catalogApi = useMemo(() => createEnvironmentsCatalogAPI(), [])
  const resourceProcess = useMemo(
    () => ({ update: updateResourceProcess }),
    [updateResourceProcess]
  )
  const [state, actions] = useEnvironmentsState({
    assetsApi,
    catalogApi,
    resourceProcess,
  })
  const { lastCompleted } = useResourceProcess("environments")
  const {
    loadInitialData,
    refreshList,
    selectEnv,
    createEnv,
    updateEnv,
    deleteEnv,
    changeType,
    duplicateEnv,
    patchEnv,
    updateConfigProperty,
    undo,
    redo,
    canUndo,
    canRedo,
  } = actions
  const [view, setView] = useState<"list" | "editor">("list")
  const [selectedName, setSelectedName] = useState<string | null>(null)
  const eventBus = useEventBus()
  const [highlightInfo, setHighlightInfo] = useState<EnvHighlightInfo | null>(null)
  const [showCreateDialog, setShowCreateDialog] = useState(false)
  const [createForm, setCreateForm] = useState<{ name: string; type: string; description: string }>({
    name: "",
    type: "",
    description: "",
  })
  const [showEditDialog, setShowEditDialog] = useState(false)
  const [editTarget, setEditTarget] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<{ description: string; author: string; version: string; tags: string }>(
    { description: "", author: "", version: "1.0", tags: "" })
  const [showDuplicateDialog, setShowDuplicateDialog] = useState(false)
  const [duplicateForm, setDuplicateForm] = useState<{ source: string; name: string }>({ source: "", name: "" })
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)
  const deleteTargetDisplayName = useMemo(() => {
    if (!deleteTarget) return ""
    const match = state.envs.find((env) => env.id === deleteTarget || env.name === deleteTarget)
    return match?.name ?? deleteTarget
  }, [deleteTarget, state.envs])
  const { toast } = useToast()
  const lastProcessedTimestampRef = useRef<number>(0)

  // 仅在项目变更时加载一次，避免因 actions 引用变化造成的重复请求
  useEffect(() => {
    if (!projectId || !assetsApi) return
    void loadInitialData()
  }, [assetsApi, loadInitialData, projectId])

  useEffect(() => {
    if (!lastCompleted) {
      return
    }
    if (lastCompleted.status !== "finished") {
      return
    }
    if (lastCompleted.timestamp <= lastProcessedTimestampRef.current) {
      return
    }
    lastProcessedTimestampRef.current = lastCompleted.timestamp
    void (async () => {
      await refreshList()
      resetResourceTarget("environments")
      setSelectedName((prev) => {
        if (prev) {
          return prev
        }
        return typeof lastCompleted.resource_id === "string"
          ? lastCompleted.resource_id
          : prev
      })
    })()
  }, [lastCompleted, refreshList, resetResourceTarget])

  // 事件：聚焦某个环境
  useEffect(() => {
    const off = eventBus.on("environments:focus", (data: { name?: string } | undefined) => {
      const name = data?.name
      if (!name || !assetsApi) return
      void (async () => {
        await selectEnv(name)
        setSelectedName(name)
        setView("editor")
      })()
    })
    return off
  }, [assetsApi, eventBus, selectEnv])

  // 事件：高亮提示
  useEffect(() => {
    const off = eventBus.on(
      "environments:highlight",
      (data: { name?: string; message?: string } | undefined) => {
        const name = data?.name ?? null
        const message = data?.message ?? "环境配置已更新"
        setHighlightInfo({ resourceName: name, message })
        if (name && assetsApi) {
          void (async () => {
            await selectEnv(name)
            setSelectedName(name)
            setView("editor")
          })()
        }
      },
    )
    return off
  }, [assetsApi, eventBus, selectEnv])

  // 自动清除高亮
  useEffect(() => {
    if (!highlightInfo) return
    const timer = window.setTimeout(() => setHighlightInfo(null), HIGHLIGHT_CLEAR_DELAY)
    return () => window.clearTimeout(timer)
  }, [highlightInfo])

  const selectedEnv = useMemo(() => {
    if (!selectedName) return null
    if (state.currentEnv && state.currentEnv.name === selectedName) return state.currentEnv
    return null
  }, [state.currentEnv, selectedName])

  const handleOpen = async (name: string) => {
    if (!assetsApi) return
    await selectEnv(name)
    setSelectedName(name)
    setView("editor")
  }

  const resolvePointer = (segments: string[]) =>
    "/" + segments.map((segment) => segment.replace(/~/g, "~0").replace(/\//g, "~1")).join("/")

  const handleUpdateMetaField = async (name: string, field: string, value: unknown) => {
    if (!state.currentEnv || state.currentEnv.name !== name) {
      await patchEnv(name, [replacePatch(resolvePointer([field]), value)], { silent: true })
      return
    }
    const hasField = Object.prototype.hasOwnProperty.call(state.currentEnv, field)
    const patch = hasField
      ? replacePatch(resolvePointer([field]), value)
      : addPatch(resolvePointer([field]), value)
    await patchEnv(name, [patch], { silent: true })
  }

  const handleUpdateConfigProperty = async (name: string, propertyPath: string, value: unknown) => {
    await updateConfigProperty(name, propertyPath, value, { silent: true })
  }

  const handleUpdateStateSchema = async (
    name: string,
    payload: { properties: Record<string, unknown>; required: string[] }
  ) => {
    await patchEnv(name, [
      replacePatch(
        resolvePointer(["state_schema"]),
        {
          type: "object",
          properties: payload.properties,
          required: payload.required,
        }
      ),
    ], { silent: true })
  }

  const schemasByType: Record<string, EnvSchemaResponse> = state.schemasByType
  const typeInfos: EnvTypesResponse = state.typeInfos
  const typeKeys = Object.keys(typeInfos)
  const ensureCreateDefaults = () => {
    setCreateForm((prev) => ({
      name: prev.name,
      type: prev.type || (typeKeys[0] || ""),
      description: prev.description || "",
    }))
  }

  const openCreateDialog = () => {
    ensureCreateDefaults()
    setShowCreateDialog(true)
  }

  const submitCreate = async () => {
    const name = createForm.name.trim()
    const type = createForm.type.trim()
    if (!name || !type) return
    try {
      if (!assetsApi) return
      await createEnv(name, type)
      toast({ description: `已创建 Environment '${name}'` })
      setShowCreateDialog(false)
      setCreateForm({ name: "", type: typeKeys[0] || "", description: "" })
      setSelectedName(name)
      setView("editor")
    } catch (e: any) {
      toast({ variant: "destructive", description: e?.message || "创建失败" })
    }
  }

  const openEditMetadata = async (name: string) => {
    if (!assetsApi) return
    await selectEnv(name)
    const env = state.currentEnv
    if (!env) return
    setEditTarget(name)
    setEditForm({
      description: env.description || "",
      author: env.author || "",
      version: env.version || "1.0",
      tags: (env.tags || []).join(", "),
    })
    setShowEditDialog(true)
  }

  const submitEditMetadata = async () => {
    if (!editTarget) return
    try {
      await updateEnv(editTarget, {
        description: editForm.description,
        author: editForm.author,
        version: editForm.version,
        tags: editForm.tags.split(",").map((t) => t.trim()).filter(Boolean),
      } as any)
      toast({ description: "已更新信息" })
      setShowEditDialog(false)
    } catch (e: any) {
      toast({ variant: "destructive", description: e?.message || "更新失败" })
    }
  }

  const openDuplicate = async (name: string) => {
    setDuplicateForm({ source: name, name: `${name}_copy` })
    setShowDuplicateDialog(true)
  }

  const submitDuplicate = async () => {
    if (!duplicateEnv) return setShowDuplicateDialog(false)
    if (!duplicateForm.name.trim()) return
    try {
      await duplicateEnv(duplicateForm.source, duplicateForm.name.trim())
      toast({ description: "已复制 Environment" })
      setShowDuplicateDialog(false)
    } catch (e: any) {
      toast({ variant: "destructive", description: e?.message || "复制失败，请换个名称" })
    }
  }

  const renderEditorSkeleton = () => (
    <div className="h-full space-y-4 px-3 sm:px-6 pt-4 pb-6">
      <Skeleton className="h-6 w-48" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-52 rounded-lg" />
        ))}
      </div>
    </div>
  )

  return (
    <div className="h-full flex flex-col bg-background">
      <div className="px-3 sm:px-6 pt-6 pb-2 flex-shrink-0">
        <div>
          <h2 className="text-2xl font-bold">模拟空间(Environment)</h2>
          <p className="text-muted-foreground text-sm">模拟实验中对模拟环境的设置</p>
        </div>
      </div>

      <EnvironmentsProcessingOverlay />
      {highlightInfo && (
        <div className="px-3 sm:px-6 pt-2 pb-4 flex-shrink-0">
          <Alert>
            <AlertTitle>Environment</AlertTitle>
            <AlertDescription>{highlightInfo.message}</AlertDescription>
          </Alert>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-hidden overflow-x-auto">
        {view === "list" ? (
          <div className="h-full overflow-auto">
            <EnvironmentsList
              envs={state.envs}
              typeInfos={typeInfos}
              schemasByType={schemasByType}
              savingStatus={state.savingStatus}
              isLoading={state.isLoading}
              envDetailsMap={state.envsCache}
              onEnsureDetail={selectEnv}
              onSelect={handleOpen}
              onChangeType={(name: string, nextType: string) => changeType(name, nextType)}
              onUpdateMeta={(name: string, field: string, value: unknown) =>
              handleUpdateMetaField(name, field, value)
            }
            onUpdateConfig={(name: string, propertyPath: string, value: unknown) =>
              handleUpdateConfigProperty(name, propertyPath, value)
            }
            onUpdateStateSchema={(name: string, updates) =>
              handleUpdateStateSchema(name, updates)
            }
          />
        </div>
      ) : state.isLoading && !selectedEnv ? (
          <div className="h-full overflow-auto">
            {renderEditorSkeleton()}
          </div>
        ) : (
          <div className="h-full overflow-auto">
            <EnvironmentEditor
              env={selectedEnv}
              schemasByType={schemasByType}
              typeInfos={typeInfos}
              onBack={() => setView("list")}
              onChangeType={(name: string, nextType: string) => changeType(name, nextType)}
              onUpdateMeta={(name: string, field: string, value: unknown) =>
                handleUpdateMetaField(name, field, value)
              }
              onUpdateConfig={(name: string, propertyPath: string, value: unknown) =>
                handleUpdateConfigProperty(name, propertyPath, value)
              }
              onUpdateStateSchema={(name: string, updates) =>
                handleUpdateStateSchema(name, updates)
              }
              canUndo={canUndo}
              canRedo={canRedo}
              onUndo={undo}
              onRedo={redo}
              savingStatus={state.savingStatus}
            />
          </div>
        )}
      </div>

      {/* 新建 Environment 对话框 */}
      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent className="max-w-md w-[85vw] max-w-[85vw] flex flex-col max-h-[75vh]">
          <DialogHeader>
            <DialogTitle>新建 Environment</DialogTitle>
            <DialogDescription>为环境资产指定名称与类型，配置值将依据类型 Schema 自动生成默认值。</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2 flex-1 overflow-y-auto min-h-0">
            <div className="space-y-2">
              <Label htmlFor="env-name">名称</Label>
              <Input id="env-name" placeholder="例如：my_social_env" value={createForm.name} onChange={(e) => setCreateForm((f) => ({ ...f, name: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="env-type">类型</Label>
              <Select value={createForm.type || (typeKeys[0] || "")} onValueChange={(v) => setCreateForm((f) => ({ ...f, type: v }))}>
                <SelectTrigger id="env-type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.values(typeInfos).map((t) => (
                    <SelectItem key={t.type} value={t.type}>{t.display_name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreateDialog(false)}>取消</Button>
            <Button onClick={submitCreate} disabled={!createForm.name || !createForm.type}>创建</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 编辑信息 对话框 */}
      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent className="max-w-md w-[85vw] max-w-[85vw] flex flex-col max-h-[75vh]">
          <DialogHeader>
            <DialogTitle>编辑 Environment 信息</DialogTitle>
            <DialogDescription>修改环境的说明、作者、版本与标签（逗号分隔）。</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 flex-1 overflow-y-auto min-h-0">
            <div className="space-y-2">
              <Label htmlFor="env-description">描述</Label>
              <Input id="env-description" value={editForm.description} onChange={(e) => setEditForm((f) => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label htmlFor="env-author">作者</Label>
                <Input id="env-author" value={editForm.author} onChange={(e) => setEditForm((f) => ({ ...f, author: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="env-version">版本</Label>
                <Input id="env-version" value={editForm.version} onChange={(e) => setEditForm((f) => ({ ...f, version: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="env-tags">标签（逗号分隔）</Label>
                <Input id="env-tags" value={editForm.tags} onChange={(e) => setEditForm((f) => ({ ...f, tags: e.target.value }))} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditDialog(false)}>取消</Button>
            <Button onClick={submitEditMetadata}>保存</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 复制 对话框 */}
      <Dialog open={showDuplicateDialog} onOpenChange={setShowDuplicateDialog}>
        <DialogContent className="max-w-md w-[85vw] max-w-[85vw] flex flex-col max-h-[75vh]">
          <DialogHeader>
            <DialogTitle>复制 Environment</DialogTitle>
            <DialogDescription>为复制的环境指定一个新名称</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 flex-1 overflow-y-auto min-h-0">
            <div className="space-y-2">
              <Label>来源</Label>
              <Input value={duplicateForm.source} disabled />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dup-name">新名称</Label>
              <Input id="dup-name" value={duplicateForm.name} onChange={(e) => setDuplicateForm((f) => ({ ...f, name: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDuplicateDialog(false)}>取消</Button>
            <Button onClick={submitDuplicate} disabled={!duplicateForm.name.trim()}>复制</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* 删除确认 */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent className="max-w-sm mx-4">
          <AlertDialogHeader>
            <AlertDialogTitle>删除 Environment</AlertDialogTitle>
            <AlertDialogDescription>
              此操作不可撤销，确定要删除 {deleteTarget ? `'$deleteTargetDisplayName'` : ''} 吗？
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteTarget(null)}>取消</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
                if (!deleteTarget) return
                try {
                  await deleteEnv(deleteTarget)
                  toast({ description: "已删除 Environment" })
                } catch (e: any) {
                  toast({ variant: "destructive", description: e?.message || "删除失败" })
                } finally {
                  setDeleteTarget(null)
                }
              }}
            >
              确认删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <EnvironmentsProcessingOverlay />
    </div>
  )
}
