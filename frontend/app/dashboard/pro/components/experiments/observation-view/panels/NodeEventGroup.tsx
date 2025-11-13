/** @format */
"use client"

import { useState } from "react"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Box,
  ChevronDown,
  ChevronUp,
  User,
  Target,
  MessageSquare,
  MessageCircle,
  Cpu,
  Settings,
  Clock,
  Eye,
  Copy
} from "lucide-react"
import { cn } from "@/lib/utils"
import type { EventGroup, EventItem, EventGroupBy } from "../types"

interface NodeEventGroupProps {
  group: EventGroup
  groupBy: EventGroupBy
  isExpanded: boolean
  onToggleExpand: () => void
}

/**
 * Node事件组组件
 *
 * 显示单个分组（Node/Type/Agent）的事件
 */
export function NodeEventGroup({ group, groupBy, isExpanded, onToggleExpand }: NodeEventGroupProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null)

  // 复制内容到剪贴板
  const copyToClipboard = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch (error) {
      console.error("Failed to copy to clipboard:", error)
    }
  }

  // 获取分组标题
  const getGroupTitle = () => {
    switch (groupBy) {
      case 'node':
        return `节点: ${group.nodeId}`
      case 'type':
        return `类型: ${group.nodeId}`
      case 'agent':
        return `Agent: ${group.nodeId}`
      default:
        return group.nodeId
    }
  }

  // 获取分组图标
  const getGroupIcon = () => {
    switch (groupBy) {
      case 'node':
        return <Box className="h-4 w-4" />
      case 'type':
        return getEventIcon(group.nodeId)
      case 'agent':
        return <User className="h-4 w-4" />
      default:
        return <Box className="h-4 w-4" />
    }
  }

  // 获取事件图标
  const getEventIcon = (type: string) => {
    switch (type) {
      case 'selector':
        return <Target className="h-3 w-3 text-blue-600" />
      case 'instruct':
        return <MessageSquare className="h-3 w-3 text-green-600" />
      case 'interview':
        return <MessageCircle className="h-3 w-3 text-purple-600" />
      case 'converter':
        return <Cpu className="h-3 w-3 text-orange-600" />
      default:
        return <Settings className="h-3 w-3 text-gray-600" />
    }
  }

  // 获取事件名称
  const getEventDisplayName = (event: EventItem): string => {
    switch (event.type) {
      case 'selector':
        return `Selector: ${event.data.matchCount} agents selected`
      case 'instruct':
        return `Instruct: ${event.data.operatorId}`
      case 'interview':
        return `Interview: ${event.data.operatorId}`
      case 'converter':
        return `Converter Output`
      default:
        return `${event.type}: ${event.data.operatorId || 'Unknown'}`
    }
  }

  // 获取事件摘要
  const getEventSummary = (event: EventItem): string => {
    switch (event.type) {
      case 'selector':
        return `Parameters: ${JSON.stringify(event.data.params || {})}`
      case 'instruct':
      case 'interview':
        const output = event.data.result?.performative_output
        return output ?
          (output.length > 80 ? output.substring(0, 80) + '...' : output) :
          'No output'
      case 'converter':
        return `Output keys: ${Object.keys(event.data.output || {}).join(', ')}`
      default:
        return JSON.stringify(event.data).substring(0, 80) + '...'
    }
  }

  return (
    <Card>
      <Collapsible open={isExpanded} onOpenChange={onToggleExpand}>
        <CollapsibleTrigger className="w-full">
          <CardHeader className="pb-3 cursor-pointer hover:bg-muted/50 transition-colors">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {getGroupIcon()}
                <span className="font-medium text-sm">{getGroupTitle()}</span>
                <Badge variant="secondary" className="text-xs">
                  {group.events.length} 事件
                </Badge>
              </div>

              <div className="flex items-center gap-2">
                {/* 事件类型统计 */}
                <div className="flex gap-1">
                  {Object.entries(group.summary.typeCounts).map(([type, count]) => (
                    <Badge key={type} variant="outline" className="text-xs px-1 py-0">
                      {getEventIcon(type)} {count}
                    </Badge>
                  ))}
                </div>

                {/* 执行时间 */}
                {group.summary.totalExecutionTime > 0 && (
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    <span>{group.summary.totalExecutionTime.toFixed(3)}s</span>
                  </div>
                )}

                {/* Agent数量 */}
                {groupBy !== 'agent' && group.summary.uniqueAgents > 0 && (
                  <Badge variant="outline" className="text-xs">
                    <User className="h-3 w-3 mr-1" />
                    {group.summary.uniqueAgents}
                  </Badge>
                )}

                {isExpanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </div>
            </div>
          </CardHeader>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <CardContent className="pt-0 space-y-2">
            {group.events.map((event, index) => (
              <div key={event.id}>
                <div
                  className="p-3 border rounded-lg hover:bg-muted/30 transition-colors cursor-pointer"
                  onClick={() => {
                    // 这里可以添加事件点击处理逻辑，比如显示详情弹窗
                    console.log('Event clicked:', event)
                  }}
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5">
                      {getEventIcon(event.type)}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-medium truncate">
                          {getEventDisplayName(event)}
                        </span>
                        <div className="flex items-center gap-2">
                          {/* 状态标识 */}
                          {event.data.status && (
                            <Badge
                              variant={event.data.status === 'success' ? 'default' : 'destructive'}
                              className="text-xs"
                            >
                              {event.data.status}
                            </Badge>
                          )}

                          {/* 复制按钮 */}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 w-6 p-0"
                            onClick={(e) => {
                              e.stopPropagation()
                              const text = getEventSummary(event)
                              copyToClipboard(text, event.id)
                            }}
                          >
                            {copiedId === event.id ? (
                              <span className="text-green-600 text-xs">✓</span>
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                          </Button>
                        </div>
                      </div>

                      {/* Agent列表 */}
                      {event.agentIds.length > 0 && (
                        <div className="flex flex-wrap gap-1 mb-2">
                          {event.agentIds.slice(0, 3).map(agentId => (
                            <Badge key={agentId} variant="outline" className="text-xs">
                              <User className="h-3 w-3 mr-1" />
                              {agentId}
                            </Badge>
                          ))}
                          {event.agentIds.length > 3 && (
                            <Badge variant="outline" className="text-xs">
                              +{event.agentIds.length - 3}
                            </Badge>
                          )}
                        </div>
                      )}

                      {/* 关键信息摘要 */}
                      <div className="text-xs text-muted-foreground">
                        {getEventSummary(event)}
                      </div>

                      {/* 执行时间 */}
                      {event.data.executionTime && (
                        <div className="text-xs text-muted-foreground mt-1">
                          <Clock className="h-3 w-3 inline mr-1" />
                          {event.data.executionTime.toFixed(3)}s
                        </div>
                      )}

                      {/* 节点信息（非Node分组时显示） */}
                      {groupBy !== 'node' && event.data.nodeId && (
                        <div className="text-xs text-muted-foreground mt-1">
                          <Box className="h-3 w-3 inline mr-1" />
                          节点: {event.data.nodeId}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {index < group.events.length - 1 && <Separator className="my-2" />}
              </div>
            ))}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  )
}
