/** @format */

"use client"

import { useEffect, useMemo, useState } from "react"
import { useCurrentProject } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { useEventBus } from "@/app/dashboard/pro/components/core/event-bus"
import { useSchedulesState } from "@/hooks/use-schedules-state"
import { SchedulesList } from "@/app/dashboard/pro/components/schedules/schedules-list"
import { ScheduleEditor } from "@/app/dashboard/pro/components/schedules/schedule-editor"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useToast } from "@/hooks/use-toast"
import { SchedulesProcessingOverlay } from "@/app/dashboard/pro/components/schedules/processing-overlay"

interface HighlightInfo {
  resourceName: string | null
  message: string
}

const HIGHLIGHT_CLEAR_DELAY = 4000

export function SchedulesView() {
  const { projectId } = useCurrentProject()
  const [state, actions] = useSchedulesState()
  const [view, setView] = useState<"list" | "editor">("list")
  const [selectedName, setSelectedName] = useState<string | null>(null)
  const eventBus = useEventBus()
  const { toast } = useToast()

  const [highlightInfo, setHighlightInfo] = useState<HighlightInfo | null>(null)
  const [showCreateDialog, setShowCreateDialog] = useState(false)
  const [createForm, setCreateForm] = useState({ name: "", description: "" })
  const [showEditDialog, setShowEditDialog] = useState(false)
  const [editForm, setEditForm] = useState({ name: "", description: "" })
  const [showDuplicateDialog, setShowDuplicateDialog] = useState(false)
  const [duplicateForm, setDuplicateForm] = useState({ source: "", name: "" })
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)

  useEffect(() => {
    if (!projectId) return
    void actions.loadInitialData(projectId)
  }, [actions, projectId])

  // 自动选择第一个 schedule
  useEffect(() => {
    if (state.schedules.length > 0 && !selectedName && projectId) {
      const firstSchedule = state.schedules[0]
      console.log("SchedulesView: Auto-selecting first schedule:", firstSchedule.name)
      setSelectedName(firstSchedule.name)
      void actions.selectSchedule(projectId, firstSchedule.name)
      setView("editor")
    }
  }, [state.schedules, selectedName, projectId, actions])

  useEffect(() => {
    if (state.schedules.length === 0) {
      setSelectedName((prev) => (prev === null ? prev : null))
      setView((prev) => (prev === "list" ? prev : "list"))
    }
  }, [state.schedules.length])

  useEffect(() => {
    const offFocus = eventBus.on("schedules:focus", (data: { name?: string; resourceId?: string } | undefined) => {
      const name = data?.name ?? data?.resourceId
      if (!name || !projectId) return
      void (async () => {
        await actions.selectSchedule(projectId, name)
        setSelectedName(name)
        setView("editor")
      })()
    })

    const offHighlight = eventBus.on("schedules:highlight", (data: { name?: string; resourceId?: string; message?: string } | undefined) => {
      const name = (data?.name ?? data?.resourceId) ?? null
      const message = data?.message ?? "Schedule 已更新"
      setHighlightInfo({ resourceName: name, message })
      if (name && projectId) {
        void (async () => {
          await actions.selectSchedule(projectId, name)
          setSelectedName(name)
          setView("editor")
        })()
      }
    })

    return () => {
      offFocus()
      offHighlight()
    }
  }, [actions, eventBus, projectId])

  useEffect(() => {
    if (!highlightInfo) return
    const timer = window.setTimeout(() => setHighlightInfo(null), HIGHLIGHT_CLEAR_DELAY)
    return () => window.clearTimeout(timer)
  }, [highlightInfo])

  const selectedSchedule = useMemo(() => {
    if (!selectedName) return null
    if (state.currentSchedule && state.currentSchedule.name === selectedName) {
      return state.currentSchedule
    }
    return null
  }, [selectedName, state.currentSchedule])

  const handleOpen = async (name: string) => {
    if (!projectId) return
    const scheduleDetail = await actions.selectSchedule(projectId, name)
    setSelectedName(name)
    setView("editor")
    return scheduleDetail
  }

  const submitCreate = async () => {
    if (!projectId) return
    const name = createForm.name.trim()
    if (!name) return
    try {
      await actions.createSchedule(projectId, { name, description: createForm.description.trim() || undefined })
      toast({ description: `已创建 Schedule '${name}'` })
      setShowCreateDialog(false)
      setCreateForm({ name: "", description: "" })
      await handleOpen(name)
    } catch (error: any) {
      toast({ variant: "destructive", description: error?.message || "创建失败" })
    }
  }

	const openEditMetadata = async (name: string) => {
		if (!projectId) return
		const schedule = await actions.selectSchedule(projectId, name)
		if (!schedule) return
		if (!schedule.name) {
			return
		}
		setEditForm({ name: schedule.name, description: schedule.desc || "" })
		setShowEditDialog(true)
	}

  const submitEditMetadata = async () => {
    if (!projectId) return
		const schedule = state.currentSchedule
		if (!schedule || !schedule.name) return
		try {
			const updated = { ...schedule, desc: editForm.description }
			await actions.updateSchedule(projectId, schedule.name, updated)
			toast({ description: "已更新信息" })
			setShowEditDialog(false)
    } catch (error: any) {
      toast({ variant: "destructive", description: error?.message || "更新失败" })
    }
  }

  const openDuplicate = (name: string) => {
    setDuplicateForm({ source: name, name: `${name}_copy` })
    setShowDuplicateDialog(true)
  }

  const submitDuplicate = async () => {
    if (!projectId) return
    const targetName = duplicateForm.name.trim()
    if (!targetName) return
    try {
      await actions.duplicateSchedule(projectId, duplicateForm.source, targetName)
      toast({ description: "已复制 Schedule" })
      setShowDuplicateDialog(false)
    } catch (error: any) {
      toast({ variant: "destructive", description: error?.message || "复制失败，请换个名称" })
    }
  }

  const confirmDelete = (name: string) => setDeleteTarget(name)

  return (
    <div className='relative h-full overflow-hidden flex flex-col'>
      <div className="px-3 sm:px-6 pt-6 pb-2 flex-shrink-0">
        <div>
          <h2 className="text-2xl font-bold">实验流程(Schedule)</h2>
          <p className="text-muted-foreground text-sm">对模拟实验的实验流程进行设计</p>
        </div>
      </div>

      <SchedulesProcessingOverlay />
      {highlightInfo && (
        <div className='px-3 sm:px-6 pt-2 pb-4 flex-shrink-0'>
          <div className='rounded-md border bg-muted/20 px-3 py-2 text-sm text-muted-foreground'>
            {highlightInfo.message}
          </div>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-hidden">
        {view === "list" ? (
          <div className="h-full overflow-auto">
            <SchedulesList
              schedules={state.schedules}
              isLoading={state.isLoading}
              onCreate={() => setShowCreateDialog(true)}
              onOpen={handleOpen}
              onEditMetadata={openEditMetadata}
              onDuplicate={openDuplicate}
              onDelete={confirmDelete}
              hideHeader
            />
          </div>
        ) : (
          <div className="h-full flex flex-col overflow-hidden">
            {/* Schedule 选择器 */}
            {state.schedules.length > 0 && (
              <div className="px-3 sm:px-6 flex-shrink-0">
                <div className="flex flex-col md:flex-row md:items-center gap-4 pt-2 pb-4">
                  <div className="flex items-center gap-2">
                    <Label htmlFor="schedule-selector">当前实验流程:</Label>
                    <Select
                      value={selectedName || ""}
                      onValueChange={(value) => {
                        if (value) {
                          setSelectedName(value)
                          void actions.selectSchedule(projectId, value)
                        }
                      }}
                    >
                      <SelectTrigger id="schedule-selector" className="w-64">
                        <SelectValue placeholder="选择实验流程" />
                      </SelectTrigger>
                      <SelectContent>
                        {state.schedules.map((schedule) => (
                          <SelectItem key={schedule.id} value={schedule.name}>
                            {schedule.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="text-sm text-muted-foreground flex-1">
                    {selectedSchedule?.desc || "暂无描述"}
                  </div>
                </div>
              </div>
            )}

            <div className="flex-1 min-h-0 overflow-auto">
              <ScheduleEditor
                projectId={projectId}
                schedule={selectedSchedule}
                scheduleContext={state.scheduleContext}
                onBack={() => {
                  // 可以循环切换到下一个 schedule
                  if (state.schedules.length > 1) {
                    const currentIndex = state.schedules.findIndex(s => s.name === selectedName)
                    const nextIndex = (currentIndex + 1) % state.schedules.length
                    const nextSchedule = state.schedules[nextIndex]
                    if (nextSchedule) {
                      setSelectedName(nextSchedule.name)
                      void actions.selectSchedule(projectId, nextSchedule.name)
                    }
                  }
                }}
                onSave={async (updated) => {
                  if (!projectId || !updated || !updated.name) return
                  try {
                    await actions.updateSchedule(projectId, updated.name, updated)
                    toast({ description: "Schedule 已保存" })
                  } catch (error: any) {
                    toast({ variant: "destructive", description: error?.message || "保存失败" })
                  }
                }}
                onRequestRefresh={async () => {
                  if (!projectId || !selectedName) return
                  await actions.selectSchedule(projectId, selectedName)
                }}
                setSelectedNodeId={actions.selectNode}
                selectedNodeId={state.selectedNodeId}
              />
            </div>
          </div>
        )}
      </div>

      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>新建 Schedule</DialogTitle>
            <DialogDescription>为新的调度流程指定名称与可选描述。</DialogDescription>
          </DialogHeader>
          <div className='space-y-4 py-2'>
            <div className='space-y-2'>
              <Label htmlFor='schedule-name'>名称</Label>
              <Input id='schedule-name' value={createForm.name} onChange={(e) => setCreateForm((prev) => ({ ...prev, name: e.target.value }))} placeholder='例如：main_flow' />
            </div>
            <div className='space-y-2'>
              <Label htmlFor='schedule-desc'>描述</Label>
              <Textarea id='schedule-desc' rows={3} value={createForm.description} onChange={(e) => setCreateForm((prev) => ({ ...prev, description: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant='outline' onClick={() => setShowCreateDialog(false)}>取消</Button>
            <Button onClick={submitCreate} disabled={!createForm.name.trim()}>创建</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showEditDialog} onOpenChange={setShowEditDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>编辑 Schedule 信息</DialogTitle>
            <DialogDescription>更新调度流程的描述信息。</DialogDescription>
          </DialogHeader>
          <div className='space-y-4'>
            <div className='space-y-2'>
              <Label>名称</Label>
              <Input value={editForm.name} disabled />
            </div>
            <div className='space-y-2'>
              <Label htmlFor='schedule-edit-desc'>描述</Label>
              <Textarea id='schedule-edit-desc' rows={4} value={editForm.description} onChange={(e) => setEditForm((prev) => ({ ...prev, description: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant='outline' onClick={() => setShowEditDialog(false)}>取消</Button>
            <Button onClick={submitEditMetadata}>保存</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showDuplicateDialog} onOpenChange={setShowDuplicateDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>复制 Schedule</DialogTitle>
            <DialogDescription>创建一个新的 Schedule 副本，可在名称中区分版本。</DialogDescription>
          </DialogHeader>
          <div className='space-y-4'>
            <div className='space-y-2'>
              <Label>来源</Label>
              <Input value={duplicateForm.source} disabled />
            </div>
            <div className='space-y-2'>
              <Label htmlFor='schedule-dup-name'>新名称</Label>
              <Input id='schedule-dup-name' value={duplicateForm.name} onChange={(e) => setDuplicateForm((prev) => ({ ...prev, name: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant='outline' onClick={() => setShowDuplicateDialog(false)}>取消</Button>
            <Button onClick={submitDuplicate} disabled={!duplicateForm.name.trim()}>复制</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除 Schedule</AlertDialogTitle>
            <AlertDialogDescription>此操作不可撤销，确定要删除 {deleteTarget ? `'${deleteTarget}'` : ""} 吗？</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteTarget(null)}>取消</AlertDialogCancel>
            <AlertDialogAction className='bg-destructive text-destructive-foreground hover:bg-destructive/90' onClick={async () => {
              if (!projectId || !deleteTarget) return
              try {
                await actions.deleteSchedule(projectId, deleteTarget)
                toast({ description: "Schedule 已删除" })
                if (selectedName === deleteTarget) {
                  setSelectedName(null)
                  setView("list")
                }
              } catch (error: any) {
                toast({ variant: "destructive", description: error?.message || "删除失败" })
              } finally {
                setDeleteTarget(null)
              }
            }}>确认删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
