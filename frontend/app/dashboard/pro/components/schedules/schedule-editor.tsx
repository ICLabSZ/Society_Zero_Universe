/** @format */

"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import type { ScheduleSpec, ScheduleContextData } from "@/src/types/schedules"
import { ScheduleCanvasWithProvider } from "@/app/dashboard/pro/components/schedule/ScheduleCanvas"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { cloneSchedule, createDefaultNode, createDefaultOperator, ensureUniqueNodeId, ensureUniqueOperatorId, buildSelectorOptions, buildOperatorOptions, buildConverterOptions, applySchemaSnapshot, pruneEntityBySchema } from "@/app/dashboard/pro/lib/schedules/editor-utils"
import type { ValidationIssue } from "@/app/dashboard/pro/lib/schema-validate"
import { validateWithAjv } from "@/app/dashboard/pro/lib/schema-validate"
import type { JSONSchemaProperty } from "@/app/dashboard/pro/types/agents"
import { ScheduleOverviewContent } from "@/app/dashboard/pro/components/schedules/overview/schedule-overview-content"
import { NodeDetailPanel } from "./node-detail"
import { useToast } from "@/hooks/use-toast"

export interface ScheduleEditorProps {
  projectId: string | null
  schedule: ScheduleSpec | null
  scheduleContext: ScheduleContextData | null
  onBack: () => void
  onSave: (schedule: ScheduleSpec) => void | Promise<void>
  onRequestRefresh: () => void | Promise<void>
  selectedNodeId: string | null
  setSelectedNodeId: (nodeId: string | null) => void
}

interface ValidationState {
  issues: ValidationIssue[]
  timestamp: number
}

type ViewMode = "edit" | "preview"

const RESERVED_SELECTOR_KEYS = ["type", "desc"]
const RESERVED_OPERATOR_KEYS = ["type", "desc", "id", "module", "name", "func_name", "environment_type", "source"]
const RESERVED_CONVERTER_KEYS = ["type", "desc"]

export function ScheduleEditor({
  projectId,
  schedule,
  scheduleContext,
  onBack,
  onSave,
  onRequestRefresh,
  selectedNodeId,
  setSelectedNodeId,
}: ScheduleEditorProps) {
  const [draft, setDraft] = useState<ScheduleSpec | null>(cloneSchedule(schedule))
  const [isDirty, setIsDirty] = useState(false)
  const [activeNodeId, setActiveNodeId] = useState<string | null>(selectedNodeId)
  const [validationState, setValidationState] = useState<ValidationState>({ issues: [], timestamp: Date.now() })
  const [viewMode, setViewMode] = useState<ViewMode>("edit")
  const [previewRefreshToken, setPreviewRefreshToken] = useState(0)
  const [pendingViewMode, setPendingViewMode] = useState<ViewMode | null>(null)
  const [viewModeConfirmOpen, setViewModeConfirmOpen] = useState(false)
  const [isSwitchingWithSave, setIsSwitchingWithSave] = useState(false)
  const [nodeDetailDialogOpen, setNodeDetailDialogOpen] = useState(false)
  const lastScheduleNameRef = useRef<string | null>(schedule?.name ?? null)
  const { toast } = useToast()
  const selectorOptions = useMemo(() => buildSelectorOptions(scheduleContext), [scheduleContext])
  const operatorOptions = useMemo(() => buildOperatorOptions(scheduleContext), [scheduleContext])
  const converterOptions = useMemo(() => buildConverterOptions(scheduleContext), [scheduleContext])

  useEffect(() => {
    const cloned = cloneSchedule(schedule)
    setDraft(cloned)
    setIsDirty(false)
    if (cloned && cloned.nodes.length > 0) {
      const nextId = selectedNodeId && cloned.nodes.some((n) => n.id === selectedNodeId)
        ? selectedNodeId
        : cloned.nodes[0].id
      setActiveNodeId(nextId)
      setSelectedNodeId(nextId)
    } else {
      setActiveNodeId(null)
      setSelectedNodeId(null)
    }
    setValidationState({ issues: [], timestamp: Date.now() })
    const currentScheduleName = schedule?.name ?? null
    if (currentScheduleName !== lastScheduleNameRef.current) {
      setViewMode("edit")
      setPreviewRefreshToken(0)
      lastScheduleNameRef.current = currentScheduleName
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schedule?.name, schedule?.nodes.length])

  useEffect(() => {
    if (!selectedNodeId) return
    setActiveNodeId(selectedNodeId)
  }, [selectedNodeId])

  const activeNode = useMemo(() => {
    if (!draft || !activeNodeId) return null
    return draft.nodes.find((node) => node.id === activeNodeId) ?? null
  }, [draft, activeNodeId])

  const setNodeSelection = (nodeId: string | null) => {
    setActiveNodeId(nodeId)
    setSelectedNodeId(nodeId)
    if (nodeId) {
      setNodeDetailDialogOpen(true)
    }
  }

  const updateDraft = (updater: (current: ScheduleSpec) => ScheduleSpec) => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = updater(prev)
      setIsDirty(true)
      return next
    })
  }

  const updateNode = (nodeId: string, mutate: (node: any) => any) => {
    updateDraft((current) => {
      const idx = current.nodes.findIndex((n) => n.id === nodeId)
      if (idx === -1) return current
      const nextNodes = [...current.nodes]
      const nextNode = mutate(nextNodes[idx])
      nextNodes[idx] = nextNode
      return { ...current, nodes: nextNodes }
    })
  }

  const updateNodeMeta = (nodeId: string, updates: Record<string, any>) => {
    updateNode(nodeId, (node) => ({
      ...node,
      ...updates,
    }))
  }

  const addNode = () => {
    if (!draft) return
    updateDraft((current) => {
      const nextNodes = [...current.nodes]
      const node = createDefaultNode(current, scheduleContext)
      nextNodes.push(node as any)
      const nextSchedule = { ...current, nodes: nextNodes }
      setNodeSelection(node.id)
      return nextSchedule
    })
  }

  const deleteNode = (nodeId: string) => {
    if (!draft) return
    updateDraft((current) => {
      const nextNodes = current.nodes.filter((node) => node.id !== nodeId)
      const cleaned = nextNodes.map((node) => ({
        ...node,
        dependencies: (node.dependencies || []).filter((dep) => dep !== nodeId),
      }))
      const nextSchedule = { ...current, nodes: cleaned }
      if (activeNodeId === nodeId) {
        const fallback = cleaned[0]?.id ?? null
        setNodeSelection(fallback)
      }
      return nextSchedule
    })
  }

  const reorderNodes = (sourceId: string, targetId: string) => {
    if (!draft || sourceId === targetId) return
    updateDraft((current) => {
      const nodes = [...current.nodes]
      const sourceIndex = nodes.findIndex((node) => node.id === sourceId)
      const targetIndex = nodes.findIndex((node) => node.id === targetId)
      if (sourceIndex === -1 || targetIndex === -1) return current
      const [moved] = nodes.splice(sourceIndex, 1)
      nodes.splice(targetIndex, 0, moved)
      return { ...current, nodes }
    })
  }

  const duplicateNode = (nodeId: string) => {
    if (!draft) return
    updateDraft((current) => {
      const idx = current.nodes.findIndex((node) => node.id === nodeId)
      if (idx === -1) return current
      const source = current.nodes[idx]
      const nextNodes = [...current.nodes]
      const clone = JSON.parse(JSON.stringify(source))
      clone.id = ensureUniqueNodeId(current, `${source.id}_copy`)
      clone.operators = clone.operators.map((op: any, index: number) => ({
        ...op,
        id: ensureUniqueOperatorId({ operators: clone.operators }, op.id ?? `op_${index}`),
      }))
      nextNodes.splice(idx + 1, 0, clone)
      setNodeSelection(clone.id)
      return { ...current, nodes: nextNodes }
    })
  }

  const updateDependencies = (nodeId: string, deps: string[]) => {
    updateNode(nodeId, (node) => ({
      ...node,
      dependencies: deps,
    }))
  }

  const updateSelectorType = (nodeId: string, type: string) => {
    const schema = selectorOptions.byValue[type]?.schema
    updateNode(nodeId, (node) => {
      const base = {
        ...(node.selector || {}),
        type,
        desc: node.selector?.desc ?? "",
      }
      const merged = applySchemaSnapshot(base, schema as JSONSchemaProperty, RESERVED_SELECTOR_KEYS)
      const sanitized = pruneEntityBySchema({ ...merged }, schema as JSONSchemaProperty, RESERVED_SELECTOR_KEYS)
      return {
        ...node,
        selector: sanitized,
      }
    })
  }

  const updateSelectorValue = (nodeId: string, key: string, value: any) => {
    updateNode(nodeId, (node) => ({
      ...node,
      selector: {
        ...node.selector,
        [key]: value,
      },
    }))
  }

  const updateOperatorType = (nodeId: string, operatorIndex: number, value: string) => {
    const option = operatorOptions.byValue[value]
    if (!option) return
    updateNode(nodeId, (node) => {
      const operators = [...node.operators]
      const current = operators[operatorIndex] || {}
      const base: Record<string, any> = {
        ...current,
        type: option.type,
        desc: current.desc ?? "",
        id: current.id ?? ensureUniqueOperatorId(node, `${option.type}_op`),
      }
      if (option.group === "rules" || option.group === "behaviors") {
        if (option.module) {
          base.module = option.module
        } else {
          delete base.module
        }
        if (option.funcName) {
          base.func_name = option.funcName
        } else {
          delete base.func_name
        }
        if (option.environmentType) {
          base.environment_type = option.environmentType
        } else {
          delete base.environment_type
        }
        if (option.source) {
          base.source = option.source
        } else {
          delete base.source
        }
        base.name = option.canonicalId ?? option.value
      } else {
        delete base.module
        delete base.func_name
        delete base.environment_type
        delete base.source
        delete base.name
      }
      const schema = option.schema as JSONSchemaProperty | undefined
      const merged = applySchemaSnapshot(base, schema, RESERVED_OPERATOR_KEYS)
      const sanitized = pruneEntityBySchema(merged, schema, RESERVED_OPERATOR_KEYS)
      operators[operatorIndex] = sanitized
      return { ...node, operators }
    })
  }

  const updateOperatorValue = (nodeId: string, operatorIndex: number, key: string, value: any) => {
    updateNode(nodeId, (node) => {
      const operators = [...node.operators]
      if (!operators[operatorIndex]) return node
      operators[operatorIndex] = {
        ...operators[operatorIndex],
        [key]: value,
      }
      return { ...node, operators }
    })
  }

  const addOperator = (nodeId: string) => {
    updateNode(nodeId, (node) => {
      const operator = createDefaultOperator(scheduleContext)
      operator.id = ensureUniqueOperatorId(node, operator.id || "operator")
      return {
        ...node,
        operators: [...node.operators, operator],
      }
    })
  }

	  const removeOperator = (nodeId: string, operatorIndex: number) => {
	    updateNode(nodeId, (node) => {
      const operators = node.operators.filter((_operator: typeof node.operators[number], idx: number) => idx !== operatorIndex)
	      return { ...node, operators }
	    })
	  }

  const updateConverterType = (nodeId: string, type: string | null) => {
    updateNode(nodeId, (node) => {
      if (!type) {
        const { converter, ...rest } = node
        return rest
      }
      const schema = converterOptions.byValue[type]?.schema
      const entity = applySchemaSnapshot({ type, desc: node.converter?.desc ?? "" }, schema as JSONSchemaProperty, RESERVED_CONVERTER_KEYS)
      const sanitized = pruneEntityBySchema(entity, schema as JSONSchemaProperty, RESERVED_CONVERTER_KEYS)
      return {
        ...node,
        converter: sanitized,
      }
    })
  }

  const updateConverterValue = (nodeId: string, key: string, value: any) => {
    updateNode(nodeId, (node) => {
      if (!node.converter) return node
      return {
        ...node,
        converter: {
          ...node.converter,
          [key]: value,
        },
      }
    })
  }

  const validateSchedule = async (): Promise<ValidationIssue[]> => {
    if (!draft) return []
    const issues: ValidationIssue[] = []
    for (let i = 0; i < draft.nodes.length; i += 1) {
      const node = draft.nodes[i]
      const selectorSchema = selectorOptions.byValue[node.selector?.type ?? ""]?.schema
      if (selectorSchema) {
        const result = await validateWithAjv(node.selector, selectorSchema as JSONSchemaProperty, { basePath: `nodes.${i}.selector` })
        if (!result.valid) {
          issues.push(...result.errors)
        }
      }
      for (let j = 0; j < node.operators.length; j += 1) {
        const operator = node.operators[j]
        const option = operatorOptions.options.find((opt) => {
          if (opt.group === "builtins") {
            return opt.type === operator.type
          }
          if (operator.type === "rule" || operator.type === "behavior") {
            const canonical = typeof operator.name === "string" ? operator.name : ""
            return opt.type === operator.type && opt.value === canonical
          }
          return false
        })
        const schema = option?.schema
        if (schema) {
          const result = await validateWithAjv(operator, schema as JSONSchemaProperty, { basePath: `nodes.${i}.operators[${j}]` })
          if (!result.valid) {
            issues.push(...result.errors)
          }
        }
      }
      if (node.converter) {
        const schema = converterOptions.byValue[node.converter.type || ""]?.schema
        if (schema) {
          const result = await validateWithAjv(node.converter, schema as JSONSchemaProperty, { basePath: `nodes.${i}.converter` })
          if (!result.valid) {
            issues.push(...result.errors)
          }
        }
      }
    }
    return issues
  }

  const handleSave = async (): Promise<boolean> => {
    if (!draft) return false
    const issues = await validateSchedule()
    if (issues.length > 0) {
      setValidationState({ issues, timestamp: Date.now() })
      toast({ variant: "destructive", description: "Schedule 校验失败，请检查高亮字段" })
      return false
    }
    setValidationState({ issues: [], timestamp: Date.now() })
    try {
      await onSave(draft)
      setIsDirty(false)
      return true
    } catch (error: any) {
      toast({ variant: "destructive", description: error?.message || "保存失败，请稍后重试" })
      return false
    }
  }

  const nodeIssues = useMemo(() => {
    if (!activeNode || !draft) return []
    const nodeIndex = draft.nodes.findIndex((node) => node.id === activeNode.id)
    if (nodeIndex === -1) return []
    const prefix = `nodes.${nodeIndex}`
    return validationState.issues.filter((issue) => issue.path.startsWith(prefix))
  }, [activeNode, draft, validationState.issues])

  const nodeDependencies = useMemo(() => draft?.nodes ?? [], [draft])
  const scheduleName = schedule?.name ?? draft?.name ?? ""
  const previewDisabled = !projectId || !scheduleName

  const applyViewMode = (mode: ViewMode) => {
    setViewMode(mode)
    if (mode === "preview") {
      setPreviewRefreshToken((token) => token + 1)
      void onRequestRefresh()
    }
  }

  const requestViewModeChange = (mode: ViewMode) => {
    if (mode === viewMode) return
    if (mode === "preview" && previewDisabled) return
    if (mode === "preview" && viewMode === "edit" && isDirty) {
      setPendingViewMode(mode)
      setViewModeConfirmOpen(true)
      return
    }
    applyViewMode(mode)
  }

  const closeViewModeDialog = () => {
    setViewModeConfirmOpen(false)
    setPendingViewMode(null)
    setIsSwitchingWithSave(false)
  }

  const commitViewModeChange = (mode: ViewMode) => {
    applyViewMode(mode)
    closeViewModeDialog()
  }

  const handleConfirmDiscard = () => {
    if (!pendingViewMode) return
    commitViewModeChange(pendingViewMode)
  }

  const handleConfirmSaveAndSwitch = async () => {
    if (!pendingViewMode) return
    setIsSwitchingWithSave(true)
    const success = await handleSave()
    if (success) {
      commitViewModeChange(pendingViewMode)
      return
    }
    setIsSwitchingWithSave(false)
  }

  return (
    <div className='flex h-full flex-col'>
      {viewMode === "edit" ? (
        <>
          <div className='flex-1 overflow-hidden'>
            <div className='h-full w-full'>
              {(!draft || !draft.nodes || draft.nodes.length === 0) ? (
                <div className="flex items-center justify-center h-full text-muted-foreground">
                  <div className="text-center">
                    <div className="text-lg font-medium mb-2">暂无流程图</div>
                    <div className="text-sm">当前实验流程没有节点，请创建新的流程节点</div>
                  </div>
                </div>
              ) : (
                <ScheduleCanvasWithProvider
                  schedule={draft}
                  onNodeClick={(event, node) => {
                    const nodeId = node.id;
                    setNodeSelection(nodeId);
                  }}
                />
              )}
            </div>
          </div>
        </>
      ) : (
        <div className='flex-1 overflow-auto p-6'>
          {projectId && scheduleName ? (
            <ScheduleOverviewContent
              key={`${scheduleName}-${previewRefreshToken}`}
              projectId={projectId}
              scheduleName={scheduleName}
            />
          ) : (
            <div className='text-sm text-muted-foreground'>预览暂不可用，请先选择有效的 Project 和 Schedule。</div>
          )}
        </div>
      )}

      <AlertDialog open={viewModeConfirmOpen} onOpenChange={(open) => {
        if (!open) {
          closeViewModeDialog()
        } else {
          setViewModeConfirmOpen(true)
        }
      }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>检测到未保存的更改</AlertDialogTitle>
            <AlertDialogDescription>
              切换到预览前需要处理当前编辑内容。请选择保存、放弃或取消操作。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSwitchingWithSave}>取消</AlertDialogCancel>
            <Button variant='outline' onClick={handleConfirmDiscard} disabled={isSwitchingWithSave}>
              放弃更改并切换
            </Button>
            <Button onClick={handleConfirmSaveAndSwitch} disabled={isSwitchingWithSave}>
              {isSwitchingWithSave ? "保存中..." : "保存并切换"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 环节详情对话框 */}
      <Dialog open={nodeDetailDialogOpen} onOpenChange={setNodeDetailDialogOpen}>
        <DialogContent className="max-w-full md:max-w-6xl lg:max-w-7xl max-h-[80vh] overflow-y-auto bg-background w-[calc(100vw-1.5rem)] sm:w-auto p-3 sm:p-6 min-w-[unset] md:min-w-[unset]">
          <DialogHeader>
            <DialogTitle>
              环节详情 - {activeNode?.id || 'Unknown'}
            </DialogTitle>
            <DialogDescription>
              编辑环节的选择器、操作符和转换器配置
            </DialogDescription>
          </DialogHeader>
          {activeNode && (
            <div className="mt-4 w-full min-w-max">
              <NodeDetailPanel
                node={activeNode}
                schedule={draft}
                scheduleContext={scheduleContext}
                selectorOptions={selectorOptions}
                operatorOptions={operatorOptions}
                converterOptions={converterOptions}
                onDependenciesChange={updateDependencies}
                onNodeMetaChange={updateNodeMeta}
                onSelectorTypeChange={updateSelectorType}
                onSelectorValueChange={updateSelectorValue}
                onOperatorTypeChange={updateOperatorType}
                onOperatorValueChange={updateOperatorValue}
                onAddOperator={addOperator}
                onRemoveOperator={removeOperator}
                onConverterTypeChange={updateConverterType}
                onConverterValueChange={updateConverterValue}
                issues={nodeIssues}
                allNodes={nodeDependencies}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
