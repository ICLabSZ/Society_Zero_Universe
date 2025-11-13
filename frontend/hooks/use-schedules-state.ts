/** @format */

"use client"

import { useCallback, useMemo, useState, useRef, useEffect } from "react"
import { useCurrentProject } from "@/app/dashboard/pro/components/contexts/app-state-context"
import type { ScheduleSpec, ScheduleSummary, ScheduleContextData } from "@/src/types/schedules"
import {
  listSchedules,
  getSchedule,
  createSchedule as apiCreateSchedule,
  updateSchedule as apiUpdateSchedule,
  deleteSchedule as apiDeleteSchedule,
  getScheduleContext,
} from "@/app/dashboard/pro/lib/api/schedules"
import { useResourceProcess, useResourceProcessActions, type OperationSource } from "@/app/dashboard/pro/components/contexts/resource-process-context"

export interface SchedulesState {
  schedules: ScheduleSummary[]
  currentSchedule: ScheduleSpec | null
  scheduleContext: ScheduleContextData | null
  selectedNodeId: string | null
  isLoading: boolean
  error: string | null
}

export interface CreateScheduleOptions {
  name: string
  description?: string
}

export interface SchedulesActions {
  loadInitialData: (projectId: string) => Promise<void>
  refreshList: (projectId: string) => Promise<void>
  selectSchedule: (projectId: string, name: string) => Promise<ScheduleSpec | null>
  createSchedule: (projectId: string, options: CreateScheduleOptions) => Promise<ScheduleSummary>
  updateSchedule: (projectId: string, name: string, schedule: ScheduleSpec) => Promise<ScheduleSpec>
  deleteSchedule: (projectId: string, name: string) => Promise<void>
  duplicateSchedule: (projectId: string, sourceName: string, newName: string) => Promise<void>
  selectNode: (nodeId: string | null) => void
  clearError: () => void
}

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
  const manualEditOperations = ["create", "update", "delete", "duplicate"]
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

const EMPTY_STATE: SchedulesState = {
  schedules: [],
  currentSchedule: null,
  scheduleContext: null,
  selectedNodeId: null,
  isLoading: false,
  error: null,
}

function createEmptySchedule(name: string, description?: string): ScheduleSpec {
  return {
    id: name,
    name,
    desc: description ?? "",
    nodes: [],
  }
}

export function useSchedulesState(): [SchedulesState, SchedulesActions] {
  const [state, setState] = useState<SchedulesState>(EMPTY_STATE)
  const { update: updateProcess } = useResourceProcessActions()
  const { projectId } = useCurrentProject()
  const { lastCompleted } = useResourceProcess("schedules")
  const lastProcessedTimestamp = useRef<number | undefined>()

  const loadInitialData = useCallback(async (projectId: string) => {
    setState((prev) => ({ ...prev, isLoading: true, error: null }))
    // 只有在有实际实验流程时才触发资源处理状态
    let shouldTriggerProcess = false

    try {
      const [items, context] = await Promise.all([
        listSchedules(projectId),
        getScheduleContext(projectId),
      ])

      // 只有当有实际的实验流程项目时才触发
      if (items.length > 0) {
        shouldTriggerProcess = true
        updateProcess({
          kind: "resource_process_status",
          target: "schedules",
          operation: "load",
          status: "started",
          operation_source: getOperationSource("load"),
        })
      }

      setState((prev) => ({
        ...prev,
        schedules: items,
        scheduleContext: context,
        isLoading: false,
      }))

      if (shouldTriggerProcess) {
        updateProcess({
          kind: "resource_process_status",
          target: "schedules",
          operation: "load",
          status: "finished",
        })
      }
    } catch (error: any) {
      const message = error?.message || String(error)
      setState((prev) => ({ ...prev, isLoading: false, error: message }))
      // 只有在有实际实验流程时才触发失败状态
      if (shouldTriggerProcess) {
        updateProcess({
          kind: "resource_process_status",
          target: "schedules",
          operation: "load",
          status: "failed",
          error: message,
        })
      }
    }
  }, [updateProcess])

  const refreshList = useCallback(async (projectId: string) => {
    updateProcess({
      kind: "resource_process_status",
      target: "schedules",
      operation: "list",
      status: "started",
    })
    try {
      const items = await listSchedules(projectId)
      setState((prev) => ({ ...prev, schedules: items }))
      updateProcess({
        kind: "resource_process_status",
        target: "schedules",
        operation: "list",
        status: "finished",
      })
    } catch (error: any) {
      const message = error?.message || String(error)
      setState((prev) => ({ ...prev, error: message }))
      updateProcess({
        kind: "resource_process_status",
        target: "schedules",
        operation: "list",
        status: "failed",
        error: message,
      })
    }
  }, [updateProcess])

  const selectSchedule = useCallback(async (projectId: string, name: string) => {
    setState((prev) => ({ ...prev, isLoading: true, error: null }))
    updateProcess({
      kind: "resource_process_status",
      target: "schedules",
      operation: "get",
      resource_id: name,
      status: "started",
    })
    try {
      const schedule = await getSchedule(projectId, name)
      setState((prev) => ({
        ...prev,
        currentSchedule: schedule,
        isLoading: false,
        selectedNodeId: null,
      }))
      updateProcess({
        kind: "resource_process_status",
        target: "schedules",
        operation: "get",
        resource_id: name,
        status: "finished",
      })
      return schedule
    } catch (error: any) {
      const message = error?.message || String(error)
      setState((prev) => ({ ...prev, isLoading: false, error: message }))
      updateProcess({
        kind: "resource_process_status",
        target: "schedules",
        operation: "get",
        resource_id: name,
        status: "failed",
        error: message,
      })
      return null
    }
  }, [updateProcess])

  const createScheduleAction = useCallback(async (projectId: string, options: CreateScheduleOptions) => {
    const { name, description } = options
    const schedule = createEmptySchedule(name, description)
    updateProcess({
      kind: "resource_process_status",
      target: "schedules",
      operation: "create",
      resource_id: name,
      status: "started",
    })
    try {
      const summary = await apiCreateSchedule(projectId, name, schedule)
      await refreshList(projectId)
      updateProcess({
        kind: "resource_process_status",
        target: "schedules",
        operation: "create",
        resource_id: name,
        status: "finished",
      })
      return summary
    } catch (error: any) {
      const message = error?.message || String(error)
      updateProcess({
        kind: "resource_process_status",
        target: "schedules",
        operation: "create",
        resource_id: name,
        status: "failed",
        error: message,
      })
      throw error
    }
  }, [refreshList, updateProcess])

  const updateScheduleAction = useCallback(async (projectId: string, name: string, schedule: ScheduleSpec) => {
    updateProcess({
      kind: "resource_process_status",
      target: "schedules",
      operation: "update",
      resource_id: name,
      status: "started",
    })
    try {
      const next = await apiUpdateSchedule(projectId, name, schedule)
      setState((prev) => ({ ...prev, currentSchedule: next }))
      await refreshList(projectId)
      updateProcess({
        kind: "resource_process_status",
        target: "schedules",
        operation: "update",
        resource_id: name,
        status: "finished",
      })
      return next
    } catch (error: any) {
      const message = error?.message || String(error)
      updateProcess({
        kind: "resource_process_status",
        target: "schedules",
        operation: "update",
        resource_id: name,
        status: "failed",
        error: message,
      })
      throw error
    }
  }, [refreshList, updateProcess])

  const deleteScheduleAction = useCallback(async (projectId: string, name: string) => {
    updateProcess({
      kind: "resource_process_status",
      target: "schedules",
      operation: "delete",
      resource_id: name,
      status: "started",
    })
    try {
      await apiDeleteSchedule(projectId, name)
      setState((prev) => ({
        ...prev,
        currentSchedule: prev.currentSchedule?.name === name ? null : prev.currentSchedule,
        selectedNodeId: prev.currentSchedule?.name === name ? null : prev.selectedNodeId,
      }))
      await refreshList(projectId)
      updateProcess({
        kind: "resource_process_status",
        target: "schedules",
        operation: "delete",
        resource_id: name,
        status: "finished",
      })
    } catch (error: any) {
      const message = error?.message || String(error)
      updateProcess({
        kind: "resource_process_status",
        target: "schedules",
        operation: "delete",
        resource_id: name,
        status: "failed",
        error: message,
      })
      throw error
    }
  }, [refreshList, updateProcess])

  const duplicateSchedule = useCallback(async (projectId: string, sourceName: string, newName: string) => {
    updateProcess({
      kind: "resource_process_status",
      target: "schedules",
      operation: "duplicate",
      resource_id: sourceName,
      status: "started",
    })
    try {
      const source = await getSchedule(projectId, sourceName)
      const cloned = JSON.parse(JSON.stringify(source)) as ScheduleSpec
      cloned.name = newName
      cloned.id = newName
      await apiCreateSchedule(projectId, newName, cloned)
      await refreshList(projectId)
      updateProcess({
        kind: "resource_process_status",
        target: "schedules",
        operation: "duplicate",
        resource_id: sourceName,
        status: "finished",
      })
    } catch (error: any) {
      const message = error?.message || String(error)
      updateProcess({
        kind: "resource_process_status",
        target: "schedules",
        operation: "duplicate",
        resource_id: sourceName,
        status: "failed",
        error: message,
      })
      throw error
    }
  }, [refreshList, updateProcess])

  const selectNode = useCallback((nodeId: string | null) => {
    setState((prev) => ({ ...prev, selectedNodeId: nodeId }))
  }, [])

  const clearError = useCallback(() => {
    setState((prev) => ({ ...prev, error: null }))
  }, [])

  useEffect(() => {
    if (lastCompleted && lastCompleted.timestamp > (lastProcessedTimestamp.current ?? 0)) {
      if (lastCompleted.operation !== 'list' && lastCompleted.operation !== 'get') {
        console.log("Detected new completed schedule asset, reloading schedules...")
        if (projectId) {
          refreshList(projectId)
        }
      }
      lastProcessedTimestamp.current = lastCompleted.timestamp
    }
  }, [lastCompleted, refreshList, projectId])

  const actions: SchedulesActions = useMemo(() => ({
    loadInitialData,
    refreshList,
    selectSchedule,
    createSchedule: createScheduleAction,
    updateSchedule: updateScheduleAction,
    deleteSchedule: deleteScheduleAction,
    duplicateSchedule,
    selectNode,
    clearError,
  }), [
    loadInitialData,
    refreshList,
    selectSchedule,
    createScheduleAction,
    updateScheduleAction,
    deleteScheduleAction,
    duplicateSchedule,
    selectNode,
    clearError,
  ])

  return [state, actions]
}
