/** @format */
"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { User, Settings, MessageSquare, MessageCircle, Cpu, Clock, Eye } from "lucide-react"
import { useAgentDetailData } from "../hooks/useAgentDetailData"
import type { JmespathRoot } from "../types"

// 导入子组件
import { AgentStateViewer } from "./AgentStateViewer"
import { InstructResultsViewer } from "./InstructResultsViewer"
import { InterviewResultsViewer } from "./InterviewResultsViewer"
import { OperatorResultsViewer } from "./OperatorResultsViewer"

interface AgentDetailPanelProps {
  agentId: string | null
  step: number
  jmespathRoot: JmespathRoot | null
}

/**
 * Agent详情面板
 *
 * 显示选中Agent的详细信息，包括状态、指令结果、访谈记录等
 */
export function AgentDetailPanel({ agentId, step, jmespathRoot }: AgentDetailPanelProps) {
  const agentData = useAgentDetailData(agentId, step, jmespathRoot)

  // 如果没有选择Agent，显示提示信息
  if (!agentId || !agentData) {
    return (
      <div className="flex items-center justify-center h-full text-muted-foreground p-6">
        <div className="text-center space-y-4">
          <User className="h-16 w-16 mx-auto opacity-30" />
          <div>
            <h3 className="text-lg font-medium mb-2">选择一个Agent</h3>
            <p className="text-sm">
              在左侧可视化界面中点击任意Agent节点，即可查看其详细信息
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col space-y-4">
      {/* Agent基本信息卡片 */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center gap-3">
            <Avatar className="h-12 w-12">
              <AvatarFallback className="bg-primary text-primary-foreground">
                {agentData.basicInfo.id.slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <CardTitle className="text-lg truncate">
                {agentData.basicInfo.id}
              </CardTitle>
              <div className="flex items-center gap-2 mt-1">
                <Badge variant="secondary" className="text-xs">
                  {agentData.basicInfo.type}
                </Badge>
                <Badge variant="outline" className="text-xs">
                  {agentData.basicInfo.archetype}
                </Badge>
              </div>
            </div>
            <Button variant="ghost" size="sm">
              <Eye className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
      </Card>

      {/* 详细信息标签页 */}
      <div className="flex-1 overflow-hidden">
        <Tabs defaultValue="state" className="h-full flex flex-col">
          <TabsList className="grid w-full grid-cols-4 h-auto">
            <TabsTrigger value="state" className="flex items-center gap-1 text-xs">
              <Settings className="h-3 w-3" />
              状态
            </TabsTrigger>
            <TabsTrigger value="instruct" className="flex items-center gap-1 text-xs">
              <MessageSquare className="h-3 w-3" />
              指令
              {agentData.instructResults.length > 0 && (
                <Badge variant="secondary" className="ml-1 h-4 w-4 p-0 text-[10px]">
                  {agentData.instructResults.length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="interview" className="flex items-center gap-1 text-xs">
              <MessageCircle className="h-3 w-3" />
              访谈
              {agentData.interviewResults.length > 0 && (
                <Badge variant="secondary" className="ml-1 h-4 w-4 p-0 text-[10px]">
                  {agentData.interviewResults.length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="operators" className="flex items-center gap-1 text-xs">
              <Cpu className="h-3 w-3" />
              操作
              {agentData.operatorResults.length > 0 && (
                <Badge variant="secondary" className="ml-1 h-4 w-4 p-0 text-[10px]">
                  {agentData.operatorResults.length}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          <div className="flex-1 mt-4 overflow-hidden">
            <TabsContent value="state" className="h-full mt-0">
              <AgentStateViewer
                agentId={agentData.basicInfo.id}
                state={agentData.state}
                selectorHistory={agentData.selectorHistory}
              />
            </TabsContent>

            <TabsContent value="instruct" className="h-full mt-0">
              <InstructResultsViewer results={agentData.instructResults} />
            </TabsContent>

            <TabsContent value="interview" className="h-full mt-0">
              <InterviewResultsViewer results={agentData.interviewResults} />
            </TabsContent>

            <TabsContent value="operators" className="h-full mt-0">
              <OperatorResultsViewer results={agentData.operatorResults} />
            </TabsContent>
          </div>
        </Tabs>
      </div>

      {/* 底部信息栏 */}
      <Card className="mt-auto">
        <CardContent className="py-3">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <div className="flex items-center gap-4">
              <span>步骤: {agentData.basicInfo.step}</span>
              <div className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                <span>
                  总执行时间: {
                    [
                      ...agentData.instructResults,
                      ...agentData.interviewResults,
                      ...agentData.operatorResults
                    ]
                      .filter(r => r.execution_time)
                      .reduce((sum, r) => sum + (r.execution_time || 0), 0)
                      .toFixed(3)
                  }s
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span>ID: {agentData.basicInfo.id}</span>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}