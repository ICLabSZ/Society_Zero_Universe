/** @format */

"use client"

import { useMemo, useRef, useState, useEffect, useCallback } from "react"
// 保留 shadcn Table 可选导入（当前实现改为 CSS Grid）
import { Button } from "@/components/ui/button"
import { Trash2, Edit, Plus, Upload, Download } from "lucide-react"
import type { AgentInstance, AgentType } from "@/app/dashboard/pro/types/agents"
import type { ModelSummary } from "@/app/dashboard/pro/lib/api/models"

interface InstanceTableProps {
	type: AgentType
	instances: AgentInstance[]
	onAddInstance: () => void
	onEditInstance: (instance: AgentInstance) => void
	onDeleteInstance: (instanceId: string) => void
	onUpload: () => void
	onDownloadTemplate: () => void
    availableModels?: ModelSummary[]
}

export function InstanceTable({
	type,
	instances,
	onAddInstance,
	onEditInstance,
	onDeleteInstance,
	onUpload,
	onDownloadTemplate,
    availableModels,
}: InstanceTableProps) {
    const typeInstances = useMemo(
        () => instances.filter((i) => i.type === type.id),
        [instances, type.id]
    )
	const modelList = Array.isArray(availableModels) ? availableModels : []

	// 获取所有可能的 state 字段
	const stateKeys = Object.keys(type.state_schema.properties)

    // 简易虚拟滚动实现（固定行高，填满父容器高度）
    const bodyRef = useRef<HTMLDivElement | null>(null)
    const [scrollTop, setScrollTop] = useState(0)
    const [containerHeight, setContainerHeight] = useState(0)
    const rowHeight = 40 // px
    const overscan = 10

    const onScroll = useCallback(() => {
        const el = bodyRef.current
        if (!el) return
        setScrollTop(el.scrollTop)
    }, [])

    // 动态测量容器高度，保证撑满到底部
    useEffect(() => {
        const el = bodyRef.current
        if (!el) return
        const ro = new ResizeObserver(() => {
            setContainerHeight(el.clientHeight)
        })
        ro.observe(el)
        setContainerHeight(el.clientHeight)
        return () => ro.disconnect()
    }, [])
    const total = typeInstances.length
    const startIndex = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan)
    const visibleCount = Math.ceil(containerHeight / rowHeight) + overscan * 2
    const endIndex = Math.min(total, startIndex + visibleCount)
    const visibleItems = typeInstances.slice(startIndex, endIndex)
    const offsetY = startIndex * rowHeight

    // 列宽定义，确保表头与内容对齐
    // 优化后的列宽：实例ID(140px) 模型(160px) Persona(220px) State字段(自适应) 操作(90px)
    const gridTemplateColumns = `140px 160px 220px repeat(${stateKeys.length}, minmax(100px, 1fr)) 90px`

    const modelNameMap = useMemo(() => {
        const map = new Map<string, string>()
        modelList.forEach((model) => {
            map.set(model.modelId, model.name ?? model.modelId)
        })
        return map
    }, [modelList])

    return (
        <div className="space-y-4 h-full flex flex-col">
			<div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
				<h4 className="text-sm font-semibold">实例列表</h4>
				<div className="flex flex-wrap items-center gap-2">
					<Button
						size="sm"
						variant="outline"
						onClick={onDownloadTemplate}
						className="flex-shrink-0"
					>
						<Download className="h-4 w-4 mr-1 sm:mr-2" />
						<span className="hidden sm:inline">下载模板</span>
						<span className="sm:hidden">模板</span>
					</Button>
					<Button size="sm" variant="outline" onClick={onUpload} className="flex-shrink-0">
						<Upload className="h-4 w-4 mr-1 sm:mr-2" />
						<span className="hidden sm:inline">批量上传</span>
						<span className="sm:hidden">上传</span>
					</Button>
					<Button size="sm" onClick={onAddInstance} className="flex-shrink-0">
						<Plus className="h-4 w-4 mr-1 sm:mr-2" />
						<span className="hidden sm:inline">添加实例</span>
						<span className="sm:hidden">添加</span>
					</Button>
				</div>
			</div>

            {typeInstances.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                    <p className="text-sm">还没有实例</p>
                    <p className="text-xs mt-2">
                        点击"添加实例"或"批量上传"开始创建
                    </p>
                </div>
            ) : (
                <div className="border rounded-lg h-full flex flex-col">
                    {/* 统一的滚动容器 - 包含表头和内容 */}
                    <div
                        ref={bodyRef}
                        className="flex-1 overflow-auto overflow-x-auto"
                        onScroll={onScroll}
                    >
                        {/* 占位整体高度 */}
                        <div style={{ height: total * rowHeight + 40 }}> {/* 额外40px用于表头 */}
                            {/* 上部偏移 + 固定表头 */}
                            <div style={{ height: offsetY }} />

                            {/* 固定表头 */}
                            <div
                                className="sticky top-0 z-10 grid border-b bg-muted/30 text-sm font-medium px-3 py-2"
                                style={{
                                    gridTemplateColumns: gridTemplateColumns,
                                    height: 40,
                                }}
                            >
                                <div className="truncate pr-2">实例 ID</div>
                                <div className="truncate pr-2">模型</div>
                                <div className="truncate pr-2">Persona</div>
                                {stateKeys.map((key) => (
                                    <div key={key} className="truncate pr-2">{key}</div>
                                ))}
                                <div className="truncate text-right pr-2">操作</div>
                            </div>

                            {/* 可见项 */}
                            {visibleItems.map((instance) => (
                                <div
                                    key={instance.id}
                                    className="grid items-center px-3 border-b border-border/50"
                                    style={{
                                        gridTemplateColumns: gridTemplateColumns,
                                        height: rowHeight,
                                    }}
                                >
                                    <div className="font-mono text-xs truncate pr-2">
                                        {instance.id}
                                    </div>
                                    <div className="truncate text-xs pr-2">
                                        {(() => {
                                            const modelId = instance.model?.trim() || type.model?.trim()
                                            if (!modelId) {
                                                return <span className="text-muted-foreground italic">默认</span>
                                            }
                                            const label = modelNameMap.get(modelId)
                                            return label && label !== modelId ? `${label} (${modelId})` : modelId
                                        })()}
                                    </div>
                                    <div className="truncate text-xs pr-2">
                                        {instance.persona || (
                                            <span className="text-muted-foreground italic">
                                                使用类型默认 Persona
                                            </span>
                                        )}
                                    </div>
                                    {stateKeys.map((key) => (
                                        <div key={key} className="truncate text-xs pr-2">
                                            {instance.state && instance.state[key] !== undefined
                                                ? String(
                                                    typeof instance.state[key] === "object"
                                                        ? JSON.stringify(instance.state[key])
                                                        : instance.state[key]
                                                  )
                                                : "-"}
                                        </div>
                                    ))}
                                    <div className="flex items-center justify-end gap-1 pr-2">
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            onClick={() => onEditInstance(instance)}
                                        >
                                            <Edit className="h-3 w-3" />
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            onClick={() => onDeleteInstance(instance.id)}
                                        >
                                            <Trash2 className="h-3 w-3" />
                                        </Button>
                                    </div>
                                </div>
                            ))}
                            {/* 下部剩余占位 */}
                            <div style={{ height: Math.max(0, (total - endIndex) * rowHeight) }} />
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
