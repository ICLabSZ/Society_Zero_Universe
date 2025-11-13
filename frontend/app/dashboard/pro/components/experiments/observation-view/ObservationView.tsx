/** @format */
"use client"

import { useState, useCallback, useMemo } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Eye, User, Target, MessageSquare } from "lucide-react"
import type {
  ObservationViewProps,
  ObservationViewState,
  EventGroupBy
} from "./types"

// 导入子组件
import { StepTimelineNavigator } from "./StepTimelineNavigator"
import { AgentDetailPanel } from "./panels/AgentDetailPanel"
import { EnvironmentDetailPanel } from "./panels/EnvironmentDetailPanel"
import { EventPanel } from "./panels/EventPanel"
import { useObservationData } from "./hooks/useObservationData"
import { EnvironmentVisualization } from "./EnvironmentVisualization"

/**
 * ObservationView - 实验观察主界面
 *
 * 提供上下分区布局：上方展示可视化图，下方集中展示Agent详情、环境信息与事件列表。
 */
export function ObservationView({
  projectId,
  experimentId,
  environmentType,
  width,
  height
}: ObservationViewProps) {
  const [state, setState] = useState<ObservationViewState>({
    currentStep: 0,
    selectedAgentId: null,
    activeTab: 'agent',
    eventGroupBy: 'node',
    observationData: null,
    loading: false,
    error: null
  })

  // 使用自定义Hook管理数据
  const {
    observationData,
    currentStep,
    totalSteps,
    loading,
    error,
    navigateToStep,
    nextStep,
    previousStep,
    refreshCurrentStep
  } = useObservationData(projectId, experimentId, {
    onStepChange: (step) => setState(prev => ({ ...prev, currentStep: step })),
    onObservationDataUpdate: (data) => setState(prev => ({ ...prev, observationData: data }))
  })

  // 处理Agent选择
  const handleAgentSelect = useCallback((agentId: string) => {
    setState(prev => ({
      ...prev,
      selectedAgentId: agentId,
      activeTab: 'agent'
    }))
  }, [])

  // 处理Agent取消选择
  const handleAgentDeselect = useCallback(() => {
    setState(prev => ({
      ...prev,
      selectedAgentId: null
    }))
  }, [])

  // 处理标签页切换
  const handleTabChange = useCallback((tab: typeof state.activeTab) => {
    setState(prev => ({
      ...prev,
      activeTab: tab
    }))
  }, [])

  const handleEventGroupChange = useCallback((group: EventGroupBy) => {
    setState(prev => ({
      ...prev,
      eventGroupBy: group
    }))
  }, [])

  // 将新的observationData转换为兼容的JMESPath格式（临时适配器）
  const jmespathRoot = useMemo(() => {
    if (!observationData) return null

    return {
      step: {
        number: observationData.step.number
      },
      nodes: observationData.step_flow.nodes.reduce((acc, node) => {
        acc[node.id] = {
          id: node.id,
          inputs: node.inputs,
          selector: node.selector,
          operators: node.operators.reduce((opAcc, operator) => {
            opAcc[operator.id] = {
              id: operator.id,
              type: operator.type,
              executions: operator.executions
            }
            return opAcc
          }, {} as any),
          converter: node.converter
        }
        return acc
      }, {} as any),
      world: {
        step: observationData.step.number,
        agents_data: observationData.agents_data,
        environment_data: observationData.environment_data
      },
      step_context: {},  // 保留为空，因为新结构不再使用
      debug: { selectors: [] }
    }
  }, [observationData])

  // 从jmespathRoot提取环境可视化数据（保持原有逻辑）
  const environmentData = useMemo(() => {
    if (!jmespathRoot) return { nodes: [], links: [] }

    const agents = Object.values(jmespathRoot.world.agents_data)
    const nodes = agents.map(agent => ({
      id: agent.id,
      name: agent.id,
      type: agent.type,
      ...agent.state
    }))

    // 这里可以根据环境类型提取不同的连接关系
    const links: Array<{ source: string; target: string; [key: string]: any }> = []

    return { nodes, links }
  }, [jmespathRoot])

  // 处理加载状态
  if (loading && !jmespathRoot) {
    return (
      <div className="observation-view h-full flex items-center justify-center">
        <div className="text-center space-y-4">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
          <p className="text-muted-foreground">加载实验数据中...</p>
        </div>
      </div>
    )
  }

  // 处理错误状态
  if (error) {
    return (
      <div className="observation-view h-full flex items-center justify-center">
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle className="text-destructive">加载失败</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground">{error}</p>
            <div className="mt-4 space-x-2">
              <Button
                variant="outline"
                onClick={() => window.location.reload()}
              >
                重新加载页面
              </Button>
              <Button onClick={() => refreshCurrentStep()}>
                重试
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="observation-view h-full flex flex-col">
      {/* 主要内容区域 - 环境可视化占据全部空间 */}
      <div className="flex-1 relative overflow-hidden">
        {/* 顶部时间轴导航 */}
        <div className="absolute top-0 left-0 right-0 z-10 bg-background/95 backdrop-blur-sm border-b">
          <StepTimelineNavigator
            currentStep={currentStep}
            totalSteps={totalSteps}
            onStepChange={navigateToStep}
            onNextStep={nextStep}
            onPreviousStep={previousStep}
            loading={loading}
          />
        </div>

        {/* 环境可视化区域 */}
        <div className="w-full h-full pt-16 pb-4">
          <EnvironmentVisualization
            environmentType={environmentType}
            nodes={environmentData.nodes}
            links={environmentData.links}
            width={width}
            height={height}
            currentStep={currentStep}
            selectedAgentId={state.selectedAgentId}
            onAgentSelect={handleAgentSelect}
            onAgentDeselect={handleAgentDeselect}
          />
        </div>
      </div>

      {/* 底部详情面板 */}
      <div className="border-t bg-background/95 backdrop-blur-sm shadow-inner">
        <div className="w-full px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2 mb-4">
            <Eye className="h-5 w-5 text-muted-foreground" />
            <span className="text-sm font-medium text-muted-foreground">
              观察面板
            </span>
          </div>

          <Tabs
            value={state.activeTab}
            onValueChange={handleTabChange}
            className="flex flex-col"
          >
            <TabsList className="grid w-full gap-2 grid-cols-1 sm:gap-4 sm:w-auto sm:inline-grid sm:grid-cols-3">
              <TabsTrigger value="agent" className="flex items-center gap-2 px-4">
                <User className="h-4 w-4" />
                Agent
              </TabsTrigger>
              <TabsTrigger value="environment" className="flex items-center gap-2 px-4">
                <Target className="h-4 w-4" />
                环境
              </TabsTrigger>
              <TabsTrigger value="events" className="flex items-center gap-2 px-4">
                <MessageSquare className="h-4 w-4" />
                事件
              </TabsTrigger>
            </TabsList>

            <div className="mt-4 space-y-4">
              <TabsContent value="agent" className="mt-0">
                <AgentDetailPanel
                  agentId={state.selectedAgentId}
                  step={currentStep}
                  jmespathRoot={jmespathRoot}
                />
              </TabsContent>

              <TabsContent value="environment" className="mt-0">
                <EnvironmentDetailPanel
                  step={currentStep}
                  jmespathRoot={jmespathRoot}
                />
              </TabsContent>

              <TabsContent value="events" className="mt-0">
                <EventPanel
                  step={currentStep}
                  jmespathRoot={jmespathRoot}
                  groupBy={state.eventGroupBy}
                  onGroupByChange={handleEventGroupChange}
                />
              </TabsContent>
            </div>
          </Tabs>
        </div>
      </div>
    </div>
  )
}
