/** @format */
"use client"

import { useState, useMemo, useCallback, useEffect } from "react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Search, Filter, Box, User } from "lucide-react"
import type { JmespathRoot, EventFilter, EventGroup, EventItem, EventGroupBy } from "../types"
import { NodeEventGroup } from "./NodeEventGroup"

interface EventPanelProps {
  step: number
  jmespathRoot: JmespathRoot | null
  groupBy?: EventGroupBy
  onGroupByChange?: (groupBy: EventGroupBy) => void
}

/**
 * 事件面板
 *
 * 按Node分组展示实验执行过程中的所有事件
 */
export function EventPanel({ step, jmespathRoot, groupBy, onGroupByChange }: EventPanelProps) {
  const [filter, setFilter] = useState<EventFilter>({
    types: [],
    agents: [],
    search: ''
  })
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())
  const [internalGroupBy, setInternalGroupBy] = useState<EventGroupBy>(groupBy ?? 'node')

  useEffect(() => {
    if (groupBy) {
      setInternalGroupBy(groupBy)
    }
  }, [groupBy])

  const activeGroupBy = groupBy ?? internalGroupBy

  // 按Node组织事件
  const organizeEventsByNode = useCallback((root: JmespathRoot): Map<string, EventGroup> => {
    const groups = new Map<string, EventGroup>()

    Object.entries(root.nodes).forEach(([nodeId, nodeData]) => {
      const events: EventItem[] = []

      // Selector事件
      if (nodeData.selector) {
        events.push({
          id: `${nodeId}-selector`,
          type: 'selector',
          timestamp: null, // 同步执行，无具体时间戳
          agentIds: nodeData.selector.matched_ids || [],
          data: {
            params: nodeData.selector.params,
            matchCount: nodeData.selector.match_count,
            inputs: nodeData.inputs
          }
        })
      }

      // Operator事件
      Object.entries(nodeData.operators).forEach(([operatorId, operatorData]) => {
        operatorData.executions.forEach((execution, execIndex) => {
          events.push({
            id: `${nodeId}-${operatorId}-${execIndex}`,
            type: operatorData.type,
            timestamp: execution.metadata?.timestamp || null,
            agentIds: [execution.agent_id],
            data: {
              operatorId,
              operatorType: operatorData.type,
              status: execution.status,
              result: execution.result || {},
              structuredOutput: execution.structured_output,
              executionTime: execution.execution_time,
              errorMessage: execution.error_message,
              inputs: execution.inputs
            }
          })
        })
      })

      // Converter事件
      if (nodeData.converter?.output) {
        events.push({
          id: `${nodeId}-converter`,
          type: 'converter',
          timestamp: null,
          agentIds: [], // Converter不针对特定agent
          data: {
            output: nodeData.converter.output
          }
        })
      }

      if (events.length > 0) {
        // 按执行顺序排序：selector -> operators -> converter
        const sortedEvents = events.sort((a, b) => {
          const order = { 'selector': 0, 'instruct': 1, 'interview': 2, 'converter': 3 }
          const aOrder = order[a.type] ?? 999
          const bOrder = order[b.type] ?? 999
          return aOrder - bOrder
        })

        groups.set(nodeId, {
          nodeId,
          events: sortedEvents,
          summary: summarizeNodeEvents(sortedEvents)
        })
      }
    })

    return groups
  }, [])

  // 按Type组织事件
  const organizeEventsByType = useCallback((root: JmespathRoot): Map<string, EventGroup> => {
    const groups = new Map<string, EventGroup>()
    const allEvents: EventItem[] = []

    // 收集所有事件
    Object.entries(root.nodes).forEach(([nodeId, nodeData]) => {
      // Selector事件
      if (nodeData.selector) {
        allEvents.push({
          id: `${nodeId}-selector`,
          type: 'selector',
          timestamp: null,
          agentIds: nodeData.selector.matched_ids || [],
          data: {
            nodeId,
            params: nodeData.selector.params,
            matchCount: nodeData.selector.match_count,
            inputs: nodeData.inputs
          }
        })
      }

      // Operator事件
      Object.entries(nodeData.operators).forEach(([operatorId, operatorData]) => {
        operatorData.executions.forEach((execution, execIndex) => {
          allEvents.push({
            id: `${nodeId}-${operatorId}-${execIndex}`,
            type: operatorData.type,
            timestamp: execution.metadata?.timestamp || null,
            agentIds: [execution.agent_id],
            data: {
              nodeId,
              operatorId,
              operatorType: operatorData.type,
              status: execution.status,
              result: execution.result || {},
              structuredOutput: execution.structured_output,
              executionTime: execution.execution_time,
              errorMessage: execution.error_message,
              inputs: execution.inputs
            }
          })
        })
      })

      // Converter事件
      if (nodeData.converter?.output) {
        allEvents.push({
          id: `${nodeId}-converter`,
          type: 'converter',
          timestamp: null,
          agentIds: [],
          data: {
            nodeId,
            output: nodeData.converter.output
          }
        })
      }
    })

    // 按类型分组
    const typeGroups: Record<string, EventItem[]> = {}
    allEvents.forEach(event => {
      if (!typeGroups[event.type]) {
        typeGroups[event.type] = []
      }
      typeGroups[event.type].push(event)
    })

    Object.entries(typeGroups).forEach(([eventType, events]) => {
      groups.set(eventType, {
        nodeId: eventType,
        events,
        summary: summarizeNodeEvents(events)
      })
    })

    return groups
  }, [])

  // 按Agent组织事件
  const organizeEventsByAgent = useCallback((root: JmespathRoot): Map<string, EventGroup> => {
    const groups = new Map<string, EventGroup>()
    const agentEvents: Record<string, EventItem[]> = {}

    // 收集所有事件并按agent分组
    Object.entries(root.nodes).forEach(([nodeId, nodeData]) => {
      // Selector事件
      if (nodeData.selector) {
        nodeData.selector.matched_ids?.forEach(agentId => {
          if (!agentEvents[agentId]) agentEvents[agentId] = []
          agentEvents[agentId].push({
            id: `${nodeId}-selector-${agentId}`,
            type: 'selector',
            timestamp: null,
            agentIds: [agentId],
            data: {
              nodeId,
              params: nodeData.selector.params,
              matchCount: nodeData.selector.match_count,
              inputs: nodeData.inputs
            }
          })
        })
      }

      // Operator事件
      Object.entries(nodeData.operators).forEach(([operatorId, operatorData]) => {
        operatorData.executions.forEach((execution, execIndex) => {
          const agentId = execution.agent_id
          if (!agentEvents[agentId]) agentEvents[agentId] = []
          agentEvents[agentId].push({
            id: `${nodeId}-${operatorId}-${execIndex}`,
            type: operatorData.type,
            timestamp: execution.metadata?.timestamp || null,
            agentIds: [agentId],
            data: {
              nodeId,
              operatorId,
              operatorType: operatorData.type,
              status: execution.status,
              result: execution.result || {},
              structuredOutput: execution.structured_output,
              executionTime: execution.execution_time,
              errorMessage: execution.error_message,
              inputs: execution.inputs
            }
          })
        })
      })
    })

    // 创建分组
    Object.entries(agentEvents).forEach(([agentId, events]) => {
      const sortedEvents = events.sort((a, b) => {
        const order = { 'selector': 0, 'instruct': 1, 'interview': 2, 'converter': 3 }
        const aOrder = order[a.type] ?? 999
        const bOrder = order[b.type] ?? 999
        return aOrder - bOrder
      })

      groups.set(agentId, {
        nodeId: agentId,
        events: sortedEvents,
        summary: summarizeNodeEvents(sortedEvents)
      })
    })

    return groups
  }, [])

  // 获取可用的事件类型
  const getAvailableEventTypes = useCallback((root: JmespathRoot | null): string[] => {
    if (!root) return []

    const types = new Set<string>()
    Object.values(root.nodes).forEach(node => {
      if (node.selector) types.add('selector')
      Object.values(node.operators).forEach(op => types.add(op.type))
      if (node.converter) types.add('converter')
    })
    return Array.from(types).sort()
  }, [])

  // 获取可用的Agent ID
  const getAvailableAgents = useCallback((root: JmespathRoot | null): string[] => {
    if (!root) return []

    return Object.keys(root.world.agents_data).sort()
  }, [])

  // 组织事件数据
  const eventGroups = useMemo(() => {
    if (!jmespathRoot) return new Map()

    switch (activeGroupBy) {
      case 'node':
        return organizeEventsByNode(jmespathRoot)
      case 'type':
        return organizeEventsByType(jmespathRoot)
      case 'agent':
        return organizeEventsByAgent(jmespathRoot)
      default:
        return organizeEventsByNode(jmespathRoot)
    }
  }, [jmespathRoot, activeGroupBy, organizeEventsByNode, organizeEventsByType, organizeEventsByAgent])

  // 应用过滤器
  const filteredGroups = useMemo(() => {
    const filtered = new Map<string, EventGroup>()

    eventGroups.forEach((group, groupId) => {
      const filteredEvents = group.events.filter(event => {
        // 类型过滤
        if (filter.types.length > 0 && !filter.types.includes(event.type)) {
          return false
        }

        // Agent过滤
        if (filter.agents.length > 0 && !event.agentIds.some(id => filter.agents.includes(id))) {
          return false
        }

        // 搜索过滤
        if (filter.search) {
          const searchLower = filter.search.toLowerCase()
          const searchText = JSON.stringify(event.data).toLowerCase()
          if (!searchText.includes(searchLower)) {
            return false
          }
        }

        return true
      })

      if (filteredEvents.length > 0) {
        filtered.set(groupId, {
          ...group,
          events: filteredEvents,
          summary: summarizeNodeEvents(filteredEvents)
        })
      }
    })

    return filtered
  }, [eventGroups, filter])

  // 切换分组展开状态
  const toggleGroupExpansion = (groupId: string) => {
    setExpandedGroups(prev => {
      const newSet = new Set(prev)
      if (newSet.has(groupId)) {
        newSet.delete(groupId)
      } else {
        newSet.add(groupId)
      }
      return newSet
    })
  }

  // 清除所有过滤器
  const clearFilters = () => {
    setFilter({
      types: [],
      agents: [],
      search: ''
    })
  }

  if (!jmespathRoot) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground p-6">
        <div className="text-center space-y-4">
          <Box className="h-16 w-16 mx-auto opacity-30" />
          <div>
            <h3 className="text-lg font-medium mb-2">暂无事件数据</h3>
            <p className="text-sm">
              等待事件数据加载...
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col">
      {/* 过滤控件 */}
      <div className="p-4 border-b space-y-3">
        {/* 搜索框 */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="搜索事件内容..."
            value={filter.search}
            onChange={(e) => setFilter(prev => ({ ...prev, search: e.target.value }))}
            className="pl-10"
          />
        </div>

        {/* 分组方式选择 */}
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">分组方式:</span>
          <Select
            value={activeGroupBy}
            onValueChange={(value) => {
              const next = value as EventGroupBy
              if (onGroupByChange) {
                onGroupByChange(next)
              } else {
                setInternalGroupBy(next)
              }
            }}
          >
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="node">按节点</SelectItem>
              <SelectItem value="type">按类型</SelectItem>
              <SelectItem value="agent">按Agent</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* 类型过滤 */}
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">事件类型:</span>
          <div className="flex flex-wrap gap-1">
            {getAvailableEventTypes(jmespathRoot).map(type => (
              <Badge
                key={type}
                variant={filter.types.includes(type) ? "default" : "outline"}
                className="cursor-pointer text-xs"
                onClick={() => {
                  setFilter(prev => ({
                    ...prev,
                    types: prev.types.includes(type)
                      ? prev.types.filter(t => t !== type)
                      : [...prev.types, type]
                  }))
                }}
              >
                {getEventIcon(type)} {type}
              </Badge>
            ))}
          </div>
        </div>

        {/* Agent过滤 */}
        {getAvailableAgents(jmespathRoot).length > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">Agent:</span>
            <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
              {getAvailableAgents(jmespathRoot).map(agentId => (
                <Badge
                  key={agentId}
                  variant={filter.agents.includes(agentId) ? "default" : "outline"}
                  className="cursor-pointer text-xs"
                  onClick={() => {
                    setFilter(prev => ({
                      ...prev,
                      agents: prev.agents.includes(agentId)
                        ? prev.agents.filter(a => a !== agentId)
                        : [...prev.agents, agentId]
                    }))
                  }}
                >
                  <User className="h-3 w-3 mr-1" />
                  {agentId}
                </Badge>
              ))}
            </div>
          </div>
        )}

        {/* 清除过滤器 */}
        {(filter.types.length > 0 || filter.agents.length > 0 || filter.search) && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            <Filter className="h-4 w-4 mr-1" />
            清除过滤器
          </Button>
        )}
      </div>

      {/* 事件列表 */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {Array.from(filteredGroups.entries()).map(([groupId, group]) => (
          <NodeEventGroup
            key={groupId}
            group={group}
            groupBy={activeGroupBy}
            isExpanded={expandedGroups.has(groupId)}
            onToggleExpand={() => toggleGroupExpansion(groupId)}
          />
        ))}

        {filteredGroups.size === 0 && (
          <div className="text-center text-muted-foreground py-8">
            <Box className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>没有找到符合条件的事件</p>
            <Button variant="ghost" size="sm" onClick={clearFilters} className="mt-2">
              清除所有过滤器
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

// 辅助函数：获取事件图标
function getEventIcon(type: string) {
  const icons = {
    'selector': '🎯',
    'instruct': '💬',
    'interview': '🗣️',
    'converter': '⚙️'
  }
  return icons[type] || '📋'
}

// 辅助函数：汇总节点事件
function summarizeNodeEvents(events: EventItem[]) {
  const typeCounts: Record<string, number> = {}
  const agentIds = new Set<string>()
  let totalExecutionTime = 0

  events.forEach(event => {
    typeCounts[event.type] = (typeCounts[event.type] || 0) + 1
    event.agentIds.forEach(id => agentIds.add(id))
    if (event.data.executionTime) {
      totalExecutionTime += event.data.executionTime
    }
  })

  return {
    typeCounts,
    uniqueAgents: agentIds.size,
    totalExecutionTime
  }
}
