/** @format */
"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Target, Globe, Settings, Info } from "lucide-react"
import type { JmespathRoot } from "../types"
import { JsonViewer } from "./JsonViewer"

interface EnvironmentDetailPanelProps {
  step: number
  jmespathRoot: JmespathRoot | null
}

/**
 * 环境详情面板
 *
 * 显示环境的详细信息，包括状态、配置、节点执行情况等
 */
export function EnvironmentDetailPanel({ step, jmespathRoot }: EnvironmentDetailPanelProps) {
  if (!jmespathRoot) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground p-6">
        <div className="text-center space-y-4">
          <Globe className="h-16 w-16 mx-auto opacity-30" />
          <div>
            <h3 className="text-lg font-medium mb-2">暂无环境数据</h3>
            <p className="text-sm">
              等待环境数据加载...
            </p>
          </div>
        </div>
      </div>
    )
  }

  const { world, step_context, debug } = jmespathRoot

  return (
    <div className="h-full overflow-y-auto space-y-4 p-4">
      {/* 环境基本信息 */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Info className="h-4 w-4" />
            环境基本信息
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">环境类型</span>
            <Badge variant="outline">
              {world.environment_data.type || 'unknown'}
            </Badge>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">当前步骤</span>
            <Badge variant="secondary">
              {world.step}
            </Badge>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Agent数量</span>
            <Badge variant="secondary">
              {Object.keys(world.agents_data).length}
            </Badge>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Node数量</span>
            <Badge variant="secondary">
              {Object.keys(jmespathRoot.nodes).length}
            </Badge>
          </div>
        </CardContent>
      </Card>

      {/* 环境状态 */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Settings className="h-4 w-4" />
            环境状态
          </CardTitle>
        </CardHeader>
        <CardContent>
          {world.environment_data.state && Object.keys(world.environment_data.state).length > 0 ? (
            <JsonViewer
              data={world.environment_data.state}
              className="max-h-48 overflow-y-auto"
            />
          ) : (
            <div className="text-center text-muted-foreground py-4">
              <p className="text-sm">环境暂无状态信息</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Step上下文 */}
      {step_context && Object.keys(step_context).length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Target className="h-4 w-4" />
              Step上下文
            </CardTitle>
          </CardHeader>
          <CardContent>
            <JsonViewer
              data={step_context}
              className="max-h-48 overflow-y-auto"
            />
          </CardContent>
        </Card>
      )}

      {/* 节点执行统计 */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Globe className="h-4 w-4" />
            节点执行统计
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {Object.entries(jmespathRoot.nodes).map(([nodeId, nodeData]) => (
            <div key={nodeId} className="flex items-center justify-between text-sm">
              <span className="font-medium">{nodeId}</span>
              <div className="flex items-center gap-2">
                {nodeData.selector && (
                  <Badge variant="outline" className="text-xs">
                    Selector ({nodeData.selector.match_count})
                  </Badge>
                )}
                <Badge variant="outline" className="text-xs">
                  {Object.keys(nodeData.operators).length} Operators
                </Badge>
                {nodeData.converter && (
                  <Badge variant="outline" className="text-xs">
                    Converter
                  </Badge>
                )}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Agent统计 */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium">Agent统计</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {Object.entries(
            Object.values(world.agents_data).reduce((acc, agent) => {
              const type = agent.type || 'unknown'
              acc[type] = (acc[type] || 0) + 1
              return acc
            }, {} as Record<string, number>)
          ).map(([type, count]) => (
            <div key={type} className="flex items-center justify-between text-sm">
              <span>{type}</span>
              <Badge variant="outline">{count}</Badge>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* 调试信息 */}
      {debug && debug.selectors && debug.selectors.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">调试信息</CardTitle>
          </CardHeader>
          <CardContent>
            <JsonViewer
              data={debug}
              className="max-h-32 overflow-y-auto"
            />
          </CardContent>
        </Card>
      )}
    </div>
  )
}