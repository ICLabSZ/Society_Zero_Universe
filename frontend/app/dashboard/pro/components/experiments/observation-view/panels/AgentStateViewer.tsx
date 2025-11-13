/** @format */
"use client"

import { useState, useMemo } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Search, ChevronDown, ChevronUp, Target, Settings, Info } from "lucide-react"
import type { SelectorResult } from "../types"

interface AgentStateViewerProps {
  agentId: string
  state: Record<string, any>
  selectorHistory: SelectorResult[]
}

/**
 * Agent状态查看器
 *
 * 显示Agent的当前状态信息和选择历史
 */
export function AgentStateViewer({ agentId, state, selectorHistory }: AgentStateViewerProps) {
  const [searchTerm, setSearchTerm] = useState("")
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(["基本信息", "核心状态"]))

  // 过滤状态键
  const filteredStateKeys = useMemo(() => {
    if (!searchTerm) return Object.keys(state)

    const term = searchTerm.toLowerCase()
    return Object.keys(state).filter(key =>
      key.toLowerCase().includes(term) ||
      JSON.stringify(state[key]).toLowerCase().includes(term)
    )
  }, [state, searchTerm])

  // 将状态键分组
  const groupedState = useMemo(() => {
    const groups: Record<string, Record<string, any>> = {
      "基本信息": {},
      "核心状态": {},
      "属性": {},
      "其他": {}
    }

    filteredStateKeys.forEach(key => {
      const value = state[key]

      // 基本信息
      if (["id", "name", "type", "archetype", "persona"].includes(key)) {
        groups["基本信息"][key] = value
      }
      // 核心状态（数值型状态）
      else if (typeof value === "number" ||
               (key.includes("health") || key.includes("energy") ||
                key.includes("mood") || key.includes("score"))) {
        groups["核心状态"][key] = value
      }
      // 属性信息
      else if (key.includes("position") || key.includes("location") ||
               key.includes("role") || key.includes("skill")) {
        groups["属性"][key] = value
      }
      // 其他
      else {
        groups["其他"][key] = value
      }
    })

    // 移除空组
    Object.keys(groups).forEach(groupName => {
      if (Object.keys(groups[groupName]).length === 0) {
        delete groups[groupName]
      }
    })

    return groups
  }, [filteredStateKeys, state])

  // 切换分组展开状态
  const toggleSection = (section: string) => {
    setExpandedSections(prev => {
      const newSet = new Set(prev)
      if (newSet.has(section)) {
        newSet.delete(section)
      } else {
        newSet.add(section)
      }
      return newSet
    })
  }

  // 渲染状态值
  const renderStateValue = (key: string, value: any): React.ReactNode => {
    // 处理不同类型的值
    if (value === null || value === undefined) {
      return <span className="text-muted-foreground italic">null</span>
    }

    if (typeof value === "boolean") {
      return <Badge variant={value ? "default" : "secondary"}>{String(value)}</Badge>
    }

    if (typeof value === "number") {
      return <span className="font-mono">{value}</span>
    }

    if (typeof value === "string") {
      // 检查是否是长文本
      if (value.length > 100) {
        return (
          <div className="space-y-2">
            <p className="text-sm">{value.substring(0, 100)}...</p>
            <Button variant="ghost" size="sm" className="text-xs h-6">
              查看完整内容
            </Button>
          </div>
        )
      }
      return <span className="text-sm">{value}</span>
    }

    if (Array.isArray(value)) {
      return (
        <div className="space-y-1">
          <Badge variant="outline" className="text-xs">
            数组 ({value.length} 项)
          </Badge>
          {value.length > 0 && value.length <= 5 && (
            <ul className="text-xs space-y-1 ml-4">
              {value.slice(0, 3).map((item, index) => (
                <li key={index} className="text-muted-foreground">
                  {typeof item === "object" ? JSON.stringify(item) : String(item)}
                </li>
              ))}
              {value.length > 3 && (
                <li className="text-muted-foreground italic">... 还有 {value.length - 3} 项</li>
              )}
            </ul>
          )}
        </div>
      )
    }

    if (typeof value === "object") {
      return (
        <div className="space-y-1">
          <Badge variant="outline" className="text-xs">
            对象 ({Object.keys(value).length} 键)
          </Badge>
          <div className="text-xs space-y-1 ml-4">
            {Object.entries(value).slice(0, 3).map(([subKey, subValue]) => (
              <div key={subKey} className="text-muted-foreground">
                <span className="font-medium">{subKey}:</span> {typeof subValue === "object" ? "[Object]" : String(subValue)}
              </div>
            ))}
            {Object.keys(value).length > 3 && (
              <div className="text-muted-foreground italic">... 还有 {Object.keys(value).length - 3} 个键</div>
            )}
          </div>
        </div>
      )
    }

    return <span className="text-sm">{String(value)}</span>
  }

  return (
    <div className="h-full flex flex-col space-y-4">
      {/* 搜索框 */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="搜索状态项..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="pl-10"
        />
      </div>

      {/* 状态信息 */}
      <div className="flex-1 overflow-y-auto space-y-3">
        {Object.entries(groupedState).map(([groupName, groupState]) => (
          <Card key={groupName}>
            <Collapsible
              open={expandedSections.has(groupName)}
              onOpenChange={() => toggleSection(groupName)}
            >
              <CollapsibleTrigger className="w-full">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm font-medium flex items-center gap-2">
                      {groupName === "基本信息" && <Info className="h-4 w-4" />}
                      {groupName === "核心状态" && <Target className="h-4 w-4" />}
                      {groupName === "属性" && <Settings className="h-4 w-4" />}
                      {groupName}
                      <Badge variant="outline" className="text-xs">
                        {Object.keys(groupState).length}
                      </Badge>
                    </CardTitle>
                    {expandedSections.has(groupName) ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </div>
                </CardHeader>
              </CollapsibleTrigger>

              <CollapsibleContent>
                <CardContent className="pt-0">
                  <div className="space-y-3">
                    {Object.entries(groupState).map(([key, value]) => (
                      <div key={key} className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-medium">{key}</span>
                          {typeof value === "number" && (
                            <Badge
                              variant={value > 0 ? "default" : "secondary"}
                              className="text-xs"
                            >
                              {value > 0 ? "+" : ""}{value}
                            </Badge>
                          )}
                        </div>
                        <div className="text-sm text-muted-foreground">
                          {renderStateValue(key, value)}
                        </div>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </CollapsibleContent>
            </Collapsible>
          </Card>
        ))}
      </div>

      {/* 选择历史 */}
      {selectorHistory.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Target className="h-4 w-4" />
              选择历史
              <Badge variant="outline" className="text-xs">
                {selectorHistory.length}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="space-y-2">
              {selectorHistory.map((selector, index) => (
                <div key={selector.nodeId} className="flex items-center justify-between text-xs">
                  <span className="font-medium">{selector.nodeId}</span>
                  <Badge variant="outline" className="text-xs">
                    已选择
                  </Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* 空状态 */}
      {Object.keys(groupedState).length === 0 && (
        <Card>
          <CardContent className="py-8">
            <div className="text-center text-muted-foreground">
              <Settings className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">暂无状态信息</p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}