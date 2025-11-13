/** @format */
"use client"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  MessageSquare,
  Code,
  Clock,
  ChevronDown,
  ChevronUp,
  Eye,
  Copy,
  CheckCircle,
  XCircle,
  AlertCircle
} from "lucide-react"
import type { InstructResult } from "../types"
import { MarkdownRenderer } from "./MarkdownRenderer"
import { JsonViewer } from "./JsonViewer"

interface InstructResultsViewerProps {
  results: InstructResult[]
}

/**
 * Instruct结果查看器
 *
 * 显示Agent的指令执行结果，包括回复内容、结构化输出、推理过程等
 */
export function InstructResultsViewer({ results }: InstructResultsViewerProps) {
  const [expandedResults, setExpandedResults] = useState<Set<string>>(new Set())
  const [copiedId, setCopiedId] = useState<string | null>(null)

  // 切换结果展开状态
  const toggleResult = (resultId: string) => {
    setExpandedResults(prev => {
      const newSet = new Set(prev)
      if (newSet.has(resultId)) {
        newSet.delete(resultId)
      } else {
        newSet.add(resultId)
      }
      return newSet
    })
  }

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

  // 获取状态图标
  const getStatusIcon = (status: string) => {
    switch (status) {
      case "success":
        return <CheckCircle className="h-4 w-4 text-green-600" />
      case "error":
        return <XCircle className="h-4 w-4 text-red-600" />
      default:
        return <AlertCircle className="h-4 w-4 text-yellow-600" />
    }
  }

  if (results.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground p-6">
        <div className="text-center space-y-4">
          <MessageSquare className="h-16 w-16 mx-auto opacity-30" />
          <div>
            <h3 className="text-lg font-medium mb-2">暂无指令记录</h3>
            <p className="text-sm">
              该Agent在当前步骤中没有执行任何指令操作
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <ScrollArea className="h-full">
      <div className="space-y-4 p-4">
        {results.map((result, index) => {
          const resultId = `${result.operatorId}-${index}`
          const isExpanded = expandedResults.has(resultId)
          const isCopied = copiedId === resultId

          return (
            <Card key={resultId} className="overflow-hidden">
              <Collapsible open={isExpanded} onOpenChange={() => toggleResult(resultId)}>
                <CollapsibleTrigger className="w-full">
                  <CardHeader className="pb-3 hover:bg-muted/50 transition-colors">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-2">
                          {getStatusIcon(result.status)}
                          <CardTitle className="text-sm font-medium truncate">
                            {result.operatorId}
                          </CardTitle>
                          <Badge variant="outline" className="text-xs">
                            {result.nodeId}
                          </Badge>
                        </div>

                        {/* 回复内容预览 */}
                        <div className="text-sm text-muted-foreground line-clamp-2">
                          {result.output.performative_output || "无回复内容"}
                        </div>

                        {/* 元信息 */}
                        <div className="flex items-center gap-4 mt-2 text-xs text-muted-foreground">
                          {result.execution_time && (
                            <div className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              <span>{result.execution_time.toFixed(3)}s</span>
                            </div>
                          )}
                          {result.output.total_turns > 0 && (
                            <div className="flex items-center gap-1">
                              <MessageSquare className="h-3 w-3" />
                              <span>{result.output.total_turns} 轮对话</span>
                            </div>
                          )}
                          {result.output.fovs_used.length > 0 && (
                            <div className="flex items-center gap-1">
                              <Eye className="h-3 w-3" />
                              <span>{result.output.fovs_used.length} 上下文</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation()
                            copyToClipboard(
                              result.output.performative_output || "",
                              `${resultId}-content`
                            )
                          }}
                          className="h-8 w-8 p-0"
                        >
                          {isCopied ? (
                            <CheckCircle className="h-4 w-4 text-green-600" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                        </Button>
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
                  <CardContent className="pt-0 space-y-4">
                    {/* 完整回复内容 */}
                    <div>
                      <h4 className="text-sm font-medium mb-2 flex items-center gap-2">
                        <MessageSquare className="h-4 w-4" />
                        回复内容
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => copyToClipboard(result.output.performative_output || "", `${resultId}-full`)}
                          className="h-6 px-2 text-xs"
                        >
                          {copiedId === `${resultId}-full` ? "已复制" : "复制"}
                        </Button>
                      </h4>
                      <div className="p-3 bg-muted rounded-lg">
                        <MarkdownRenderer
                          content={result.output.performative_output || "无回复内容"}
                          className="text-sm max-h-64 overflow-y-auto"
                        />
                      </div>
                    </div>

                    {/* 结构化输出 */}
                    {result.output.structured_output && (
                      <div>
                        <h4 className="text-sm font-medium mb-2 flex items-center gap-2">
                          <Code className="h-4 w-4" />
                          结构化输出
                        </h4>
                        <JsonViewer
                          data={result.output.structured_output}
                          className="max-h-48 overflow-y-auto"
                        />
                      </div>
                    )}

                    {/* 推理过程 */}
                    {result.output.phases && Object.keys(result.output.phases).length > 0 && (
                      <div>
                        <Collapsible>
                          <CollapsibleTrigger className="w-full">
                            <h4 className="text-sm font-medium flex items-center justify-between p-2 hover:bg-muted/50 rounded">
                              <span className="flex items-center gap-2">
                                <MessageSquare className="h-4 w-4" />
                                推理过程
                              </span>
                              <ChevronDown className="h-4 w-4" />
                            </h4>
                          </CollapsibleTrigger>
                          <CollapsibleContent>
                            <div className="p-3 bg-muted rounded-lg">
                              <JsonViewer
                                data={result.output.phases}
                                className="max-h-48 overflow-y-auto"
                              />
                            </div>
                          </CollapsibleContent>
                        </Collapsible>
                      </div>
                    )}

                    {/* 使用的上下文 (FoV) */}
                    {result.output.fovs_used.length > 0 && (
                      <div>
                        <h4 className="text-sm font-medium mb-2">使用的上下文 (FoV)</h4>
                        <div className="flex flex-wrap gap-1">
                          {result.output.fovs_used.map((fov, fovIndex) => (
                            <Badge key={fovIndex} variant="outline" className="text-xs">
                              {fov}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 执行的动作 */}
                    {result.output.actions_taken.length > 0 && (
                      <div>
                        <Collapsible>
                          <CollapsibleTrigger className="w-full">
                            <h4 className="text-sm font-medium flex items-center justify-between p-2 hover:bg-muted/50 rounded">
                              <span className="flex items-center gap-2">
                                <Code className="h-4 w-4" />
                                执行的动作 ({result.output.actions_taken.length})
                              </span>
                              <ChevronDown className="h-4 w-4" />
                            </h4>
                          </CollapsibleTrigger>
                          <CollapsibleContent>
                            <div className="space-y-2">
                              {result.output.actions_taken.map((action, actionIndex) => (
                                <div key={actionIndex} className="p-2 bg-muted rounded text-xs">
                                  <JsonViewer data={action} />
                                </div>
                              ))}
                            </div>
                          </CollapsibleContent>
                        </Collapsible>
                      </div>
                    )}

                    {/* 输入参数 */}
                    {result.inputs && Object.keys(result.inputs).length > 0 && (
                      <div>
                        <Collapsible>
                          <CollapsibleTrigger className="w-full">
                            <h4 className="text-sm font-medium flex items-center justify-between p-2 hover:bg-muted/50 rounded">
                              <span>输入参数</span>
                              <ChevronDown className="h-4 w-4" />
                            </h4>
                          </CollapsibleTrigger>
                          <CollapsibleContent>
                            <JsonViewer data={result.inputs} />
                          </CollapsibleContent>
                        </Collapsible>
                      </div>
                    )}
                  </CardContent>
                </CollapsibleContent>
              </Collapsible>
            </Card>
          )
        })}
      </div>
    </ScrollArea>
  )
}