/** @format */
"use client"

import { useMemo, useCallback } from "react"
import { visualizerRegistry, getVisualizer } from "@/app/dashboard/pro/components/experiments/visualizers/registry"
import type { EnvironmentVisualizationProps } from "./types"

/**
 * 环境可视化组件
 *
 * 根据环境类型选择合适的可视化器，并提供Agent选择交互功能
 */
export function EnvironmentVisualization(props: EnvironmentVisualizationProps) {
  const { environmentType, nodes, links, selectedAgentId, onAgentSelect, onAgentDeselect } = props

  // 获取对应环境的可视化组件
  const VisualizerComponent = useMemo(() => {
    return getVisualizer(environmentType)
  }, [environmentType])

  // 处理节点点击事件
  const handleNodeClick = useCallback((nodeId: string) => {
    if (selectedAgentId === nodeId) {
      // 如果点击已选中的节点，则取消选择
      onAgentDeselect?.()
    } else {
      // 选择新的节点
      onAgentSelect?.(nodeId)
    }
  }, [selectedAgentId, onAgentSelect, onAgentDeselect])

  // 构建交互对象
  const interaction = useMemo(() => ({
    selectedNodeId: selectedAgentId,
    onNodeSelect: handleNodeClick
  }), [selectedAgentId, handleNodeClick])

  // 如果没有找到合适的可视化器，显示默认提示
  if (!VisualizerComponent) {
    return (
      <div className="flex items-center justify-center h-full bg-muted/10">
        <div className="text-center space-y-4">
          <div className="text-6xl">🔬</div>
          <h3 className="text-lg font-medium">不支持的环境类型</h3>
          <p className="text-muted-foreground max-w-md">
            环境类型 "{environmentType}" 暂无可用的可视化器。
            请检查环境配置或联系管理员添加支持。
          </p>
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">当前可用环境类型:</p>
            <div className="flex flex-wrap gap-1 justify-center">
              {Array.from(visualizerRegistry.keys()).map(type => (
                <span
                  key={type}
                  className="px-2 py-1 bg-muted rounded text-xs"
                >
                  {type}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    )
  }

  // 渲染对应环境的可视化组件
  return (
    <div className="w-full h-full">
      <VisualizerComponent
        nodes={nodes}
        links={links}
        interaction={interaction}
        width={props.width}
        height={props.height}
      />
    </div>
  )
}