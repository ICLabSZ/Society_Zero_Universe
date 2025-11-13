/** @format */

"use client"

import { useMemo } from "react"
import type { ScheduleSpec } from "@/src/types/schedules"
import type { ValidationIssue } from "@/app/dashboard/pro/lib/schema-validate"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Plus, Trash2, Copy, GripVertical } from "lucide-react"
import { cn } from "@/lib/utils"

export interface NodeListPanelProps {
  nodes: ScheduleSpec["nodes"]
  selectedNodeId: string | null
  onSelect: (nodeId: string | null) => void
  onAddNode: () => void
  onDeleteNode: (nodeId: string) => void
  onDuplicateNode: (nodeId: string) => void
  onReorder: (sourceId: string, targetId: string) => void
  validationIssues: ValidationIssue[]
}

export function NodeListPanel({
  nodes,
  selectedNodeId,
  onSelect,
  onAddNode,
  onDeleteNode,
  onDuplicateNode,
  onReorder,
  validationIssues,
}: NodeListPanelProps) {
  const nodeErrorMap = useMemo(() => {
    return nodes.reduce<Record<string, number>>((acc, node, index) => {
      const prefix = `nodes.${index}`
      acc[node.id] = validationIssues.filter((issue) => issue.path.startsWith(prefix)).length
      return acc
    }, {})
  }, [nodes, validationIssues])

  const handleDragStart = (event: React.DragEvent<HTMLDivElement>, nodeId: string) => {
    event.dataTransfer.setData("text/plain", nodeId)
    event.dataTransfer.effectAllowed = "move"
  }

  const handleDrop = (event: React.DragEvent<HTMLDivElement>, targetId: string) => {
    event.preventDefault()
    const sourceId = event.dataTransfer.getData("text/plain")
    if (sourceId) {
      onReorder(sourceId, targetId)
    }
  }

  return (
    <div className='h-full flex flex-col'>
      <div className='flex items-center justify-between px-3 py-2 border-b'>
        <div>
          <h3 className='text-sm font-semibold'>节点列表</h3>
          <p className='text-xs text-muted-foreground'>点击选择节点，支持拖拽重新排序</p>
        </div>
        <Button size='sm' variant='outline' onClick={onAddNode}>
          <Plus className='h-4 w-4 mr-1' /> 新增
        </Button>
      </div>
      <div className='flex-1 overflow-auto space-y-2 p-3'>
        {nodes.map((node, index) => {
          const hasError = (nodeErrorMap[node.id] ?? 0) > 0
          const operatorCount = node.operators?.length ?? 0
          return (
            <div
              key={node.id}
              className={cn(
                "rounded-md border bg-card shadow-sm transition-colors",
                selectedNodeId === node.id ? "border-primary ring-2 ring-primary/20" : "hover:border-primary/40",
                hasError && "border-destructive/70 ring-1 ring-destructive/40",
              )}
              role='button'
              tabIndex={0}
              onClick={() => onSelect(node.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault()
                  onSelect(node.id)
                }
              }}
              draggable
              onDragStart={(event) => handleDragStart(event, node.id)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => handleDrop(event, node.id)}
            >
              <div className='flex items-start justify-between gap-2 px-3 py-2 border-b bg-muted/50'>
                <div className='flex items-center gap-2'>
                  <GripVertical className='h-3 w-3 text-muted-foreground' />
                  <span className='text-sm font-medium'>{node.id}</span>
                  {hasError ? <Badge variant='destructive' className='text-xs'>校验失败</Badge> : null}
                </div>
                <Badge variant='outline' className='text-xs'>{operatorCount} ops</Badge>
              </div>
              <div className='space-y-2 px-3 py-2 text-xs text-muted-foreground'>
                <div className='line-clamp-2'>{node.desc || "无描述"}</div>
                <div className='flex flex-wrap items-center gap-2'>
                  <Badge variant='secondary' className='text-xs'>selector: {node.selector?.type}</Badge>
                  {node.converter?.type ? (
                    <Badge variant='outline' className='text-xs'>converter: {node.converter.type}</Badge>
                  ) : null}
                </div>
                {node.dependencies && node.dependencies.length > 0 ? (
                  <div>依赖：{node.dependencies.join(", ")}</div>
                ) : (
                  <div className='text-muted-foreground/70'>无依赖</div>
                )}
              </div>
              <div className='flex items-center justify-end gap-2 border-t px-3 py-2'>
                <Button size='icon' variant='ghost' onClick={(event) => {
                  event.stopPropagation()
                  onDuplicateNode(node.id)
                }}>
                  <Copy className='h-4 w-4' />
                </Button>
                <Button size='icon' variant='ghost' onClick={(event) => {
                  event.stopPropagation()
                  onDeleteNode(node.id)
                }}>
                  <Trash2 className='h-4 w-4 text-destructive' />
                </Button>
              </div>
            </div>
          )
        })}
        {nodes.length === 0 ? (
          <div className='flex h-full min-h-[120px] flex-col items-center justify-center rounded-md border border-dashed text-center text-sm text-muted-foreground'>
            暂无节点，点击“新增”按钮创建第一个环节
          </div>
        ) : null}
      </div>
    </div>
  )
}
