/** @format */

"use client"

import { useEffect, useState } from "react"
import { Loader2, ScrollText, CheckCircle2 } from "lucide-react"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"

import type { ScheduleSummary } from "@/src/types/schedules"

interface TrialRunDialogProps {
  isOpen: boolean
  projectId?: string
  schedulesLoader: (projectId: string) => Promise<ScheduleSummary[]>
  selectedSchedule?: string
  steps: number
  maxAgents: number
  isSubmitting: boolean
  onChangeSchedule: (name: string) => void
  onChangeSteps: (steps: number) => void
  onChangeMaxAgents: (n: number) => void
  onConfirm: () => void
  onClose: () => void
}

export function TrialRunDialog(props: TrialRunDialogProps) {
  const {
    isOpen,
    projectId,
    schedulesLoader,
    selectedSchedule,
    steps,
    maxAgents,
    isSubmitting,
    onChangeSchedule,
    onChangeSteps,
    onChangeMaxAgents,
    onConfirm,
    onClose,
  } = props

  const [scheduleOptions, setScheduleOptions] = useState<ScheduleSummary[]>([])
  const [isLoadingOptions, setIsLoadingOptions] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen || !projectId) return
    let cancelled = false
    const load = async () => {
      setIsLoadingOptions(true)
      setLoadError(null)
      try {
        const items = await schedulesLoader(projectId)
        if (!cancelled) setScheduleOptions(items)
      } catch (error: any) {
        if (!cancelled) setLoadError(error?.message ?? "加载 Schedule 列表失败")
      } finally {
        if (!cancelled) setIsLoadingOptions(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [isOpen, projectId, schedulesLoader])

  const disableConfirm = !selectedSchedule || steps <= 0 || maxAgents <= 0

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="max-w-xl w-[85vw] max-w-[85vw] max-h-[80vh] flex flex-col">
        <DialogHeader>
          <p className="text-xs uppercase text-muted-foreground">Trial Run</p>
          <DialogTitle>快速试运行</DialogTitle>
          <DialogDescription>
            选择一个 Schedule，并设置最小步数与最大智能体数量，进行快速试运行验证。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 flex-1 overflow-y-auto min-h-0 py-4">
          <div className="space-y-2">
            <Label>选择 Schedule</Label>
            {isLoadingOptions ? (
              <div className="flex h-24 items-center justify-center text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            ) : scheduleOptions.length > 0 ? (
              <ScrollArea className="h-60">
                <div className="grid gap-3 grid-cols-1">
                  {scheduleOptions.map((option) => {
                    const isSelected = selectedSchedule === option.name
                    return (
                      <button
                        type="button"
                        key={option.id}
                        onClick={() => onChangeSchedule(option.name)}
                        className={cn(
                          "rounded-lg border text-left transition-all hover:border-primary/60 hover:shadow-sm",
                          isSelected ? "border-primary bg-primary/5 shadow-sm" : "border-border bg-card",
                        )}
                      >
                        <div className="flex items-center justify-between px-4 pt-4">
                          <div className="flex items-center gap-2">
                            <ScrollText className="h-4 w-4 text-primary" />
                            <span className="font-medium">{option.name}</span>
                          </div>
                          {isSelected && <CheckCircle2 className="h-4 w-4 text-primary" />}
                        </div>
                        <div className="px-4 pb-4 pt-3 text-xs text-muted-foreground">
                          更新时间：{new Date(option.updated_at).toLocaleString()}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </ScrollArea>
            ) : (
              <p className="text-sm text-muted-foreground">暂无可用的 Schedule。</p>
            )}
            {loadError && <p className="text-sm text-destructive">{loadError}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="trial-steps">步数</Label>
              <Input
                id="trial-steps"
                type="number"
                min={1}
                value={Number.isFinite(steps) ? steps : ""}
                onChange={(e) => onChangeSteps(Number.parseInt(e.target.value, 10) || 0)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="trial-max-agents">最大智能体数</Label>
              <Input
                id="trial-max-agents"
                type="number"
                min={1}
                value={Number.isFinite(maxAgents) ? maxAgents : ""}
                onChange={(e) => onChangeMaxAgents(Number.parseInt(e.target.value, 10) || 0)}
              />
            </div>
          </div>
        </div>

        <DialogFooter className="space-x-2">
          <Button variant="ghost" type="button" onClick={onClose} disabled={isSubmitting}>
            取消
          </Button>
          <Button type="button" onClick={onConfirm} disabled={disableConfirm || isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                创建并运行
              </>
            ) : (
              "创建并运行"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

