/** @format */
"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { MessageCircle, Clock, User } from "lucide-react"
import type { InterviewResult } from "../types"
import { MarkdownRenderer } from "./MarkdownRenderer"
import { JsonViewer } from "./JsonViewer"

interface InterviewResultsViewerProps {
  results: InterviewResult[]
}

/**
 * 访谈结果查看器
 *
 * 显示Agent的访谈执行结果
 */
export function InterviewResultsViewer({ results }: InterviewResultsViewerProps) {
  if (results.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground p-6">
        <div className="text-center space-y-4">
          <MessageCircle className="h-16 w-16 mx-auto opacity-30" />
          <div>
            <h3 className="text-lg font-medium mb-2">暂无访谈记录</h3>
            <p className="text-sm">
              该Agent在当前步骤中没有接受任何访谈
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4 p-4">
      {results.map((result, index) => (
        <Card key={`${result.operatorId}-${index}`}>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4" />
                <CardTitle className="text-sm font-medium">
                  {result.operatorId}
                </CardTitle>
                <Badge variant="outline" className="text-xs">
                  {result.nodeId}
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                <Badge
                  variant={result.status === "success" ? "default" : "destructive"}
                  className="text-xs"
                >
                  {result.status}
                </Badge>
                {result.execution_time && (
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    <span>{result.execution_time.toFixed(3)}s</span>
                  </div>
                )}
              </div>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* 访谈回复 */}
            <div>
              <h4 className="text-sm font-medium mb-2 flex items-center gap-2">
                <MessageCircle className="h-4 w-4" />
                访谈回复
              </h4>
              <div className="p-3 bg-muted rounded-lg">
                <MarkdownRenderer
                  content={result.output.performative_output || "无回复内容"}
                  className="text-sm max-h-48 overflow-y-auto"
                />
              </div>
            </div>

            {/* 结构化输出 */}
            {result.output.structured_output && (
              <div>
                <h4 className="text-sm font-medium mb-2">结构化输出</h4>
                <JsonViewer
                  data={result.output.structured_output}
                  className="max-h-32 overflow-y-auto"
                />
              </div>
            )}

            {/* 推理过程 */}
            {result.output.phases && Object.keys(result.output.phases).length > 0 && (
              <div>
                <h4 className="text-sm font-medium mb-2">推理过程 ({result.output.total_turns} 轮)</h4>
                <JsonViewer
                  data={result.output.phases}
                  className="max-h-32 overflow-y-auto"
                />
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}