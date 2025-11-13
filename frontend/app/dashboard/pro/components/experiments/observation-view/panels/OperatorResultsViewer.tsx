/** @format */
"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Cpu, Clock, Settings } from "lucide-react"
import type { OperatorResult } from "../types"
import { JsonViewer } from "./JsonViewer"

interface OperatorResultsViewerProps {
  results: OperatorResult[]
}

/**
 * 其他操作结果查看器
 *
 * 显示Agent的其他operator执行结果
 */
export function OperatorResultsViewer({ results }: OperatorResultsViewerProps) {
  if (results.length === 0) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground p-6">
        <div className="text-center space-y-4">
          <Cpu className="h-16 w-16 mx-auto opacity-30" />
          <div>
            <h3 className="text-lg font-medium mb-2">暂无其他操作</h3>
            <p className="text-sm">
              该Agent在当前步骤中没有执行其他类型的操作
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
                <Settings className="h-4 w-4" />
                <CardTitle className="text-sm font-medium">
                  {result.operatorId}
                </CardTitle>
                <Badge variant="outline" className="text-xs">
                  {result.operatorType}
                </Badge>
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
            {/* 执行结果 */}
            {result.result && Object.keys(result.result).length > 0 && (
              <div>
                <h4 className="text-sm font-medium mb-2">执行结果</h4>
                <JsonViewer
                  data={result.result}
                  className="max-h-32 overflow-y-auto"
                />
              </div>
            )}

            {/* 结构化输出 */}
            {result.structured_output && (
              <div>
                <h4 className="text-sm font-medium mb-2">结构化输出</h4>
                <JsonViewer
                  data={result.structured_output}
                  className="max-h-32 overflow-y-auto"
                />
              </div>
            )}

            {/* 输入参数 */}
            {result.inputs && Object.keys(result.inputs).length > 0 && (
              <div>
                <h4 className="text-sm font-medium mb-2">输入参数</h4>
                <JsonViewer
                  data={result.inputs}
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