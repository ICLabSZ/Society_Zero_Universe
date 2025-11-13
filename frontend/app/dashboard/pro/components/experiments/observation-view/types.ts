/** @format */

/**
 * ObservationView 相关的类型定义
 */

// JMESPath Root 数据结构（基于 libs/simengine/src/simengine/jmespath_context.py）
export interface JmespathRoot {
  step: {
    number: number
  }
  nodes: Record<string, NodeSnapshot>
  operators: Record<string, OperatorSnapshot>
  world: WorldSnapshot
  step_context: Record<string, any>
  debug: {
    selectors: Array<Record<string, any>>
  }
}

export interface NodeSnapshot {
  id: string
  inputs: Record<string, any>
  selector?: SelectorSnapshot
  operators: Record<string, OperatorSnapshot>
  converter?: {
    output: Record<string, any>
  }
}

export interface SelectorSnapshot {
  params: Record<string, any>
  match_count: number
  matched_ids: string[]
  diagnostics: Record<string, any>
}

export interface OperatorSnapshot {
  id: string
  node_id: string
  type: string
  description?: string
  name?: string
  executions: OperatorExecutionRecord[]
}

export interface OperatorExecutionRecord {
  agent_id: string
  status: 'success' | 'error' | 'partial'
  output: Record<string, any>
  result: Record<string, any>
  structured_output?: Record<string, any>
  error_message?: string
  execution_time?: number
  metadata: Record<string, any>
  inputs?: Record<string, any>
  extras?: Record<string, any>
}

export interface WorldSnapshot {
  agents_data: Record<string, AgentData>
  environment_data: Record<string, any>
  step: number
}

export interface AgentData {
  id: string
  type: string
  archetype: string
  state: Record<string, any>
  properties: Record<string, any>
  reminders: any[]
  persona?: string
  reasoning_stages?: any[]
  model?: string
}

// ObservationView 组件 Props
export interface ObservationViewProps {
  projectId: string
  experimentId: string
  environmentType: string
  width?: number
  height?: number
}

// Agent 详情相关类型
export interface AgentDetailData {
  basicInfo: {
    id: string
    type: string
    archetype: string
    step: number
  }
  state: Record<string, any>
  instructResults: InstructResult[]
  interviewResults: InterviewResult[]
  operatorResults: OperatorResult[]
  selectorHistory: SelectorResult[]
}

export interface InstructResult {
  operatorId: string
  nodeId: string
  agent_id: string
  status: string
  output: {
    performative_output: string
    structured_output?: Record<string, any>
    phases: Record<string, any>
    total_turns: number
    fovs_used: string[]
    actions_taken: Record<string, any>[]
    finish_instruction_called: boolean
  }
  execution_time?: number
  inputs?: Record<string, any>
}

export interface InterviewResult {
  operatorId: string
  nodeId: string
  agent_id: string
  status: string
  output: {
    performative_output: string
    structured_output?: Record<string, any>
    phases: Record<string, any>
    total_turns: number
  }
  execution_time?: number
  inputs?: Record<string, any>
}

export interface OperatorResult {
  operatorId: string
  operatorType: string
  nodeId: string
  agent_id: string
  status: string
  result: Record<string, any>
  structured_output?: Record<string, any>
  execution_time?: number
  inputs?: Record<string, any>
}

export interface SelectorResult {
  nodeId: string
  selectorParams: Record<string, any>
  inputs: Record<string, any>
}

// 事件面板相关类型
export interface EventItem {
  id: string
  type: string
  timestamp: string | null
  agentIds: string[]
  data: Record<string, any>
}

export interface EventGroup {
  nodeId: string
  events: EventItem[]
  summary: {
    typeCounts: Record<string, number>
    uniqueAgents: number
    totalExecutionTime: number
  }
}

export interface EventFilter {
  types: string[]
  agents: string[]
  search: string
}

export type EventGroupBy = 'node' | 'type' | 'agent'

// 环境可视化组件 Props
export interface EnvironmentVisualizationProps {
  environmentType: string
  nodes: Array<{
    id: string
    name?: string
    type?: string
    [key: string]: any
  }>
  links: Array<{
    source: string
    target: string
    [key: string]: any
  }>
  width?: number
  height?: number
  currentStep: number
  selectedAgentId?: string | null
  onAgentSelect?: (agentId: string) => void
  onAgentDeselect?: () => void
}

// 面板相关类型
export type PanelTab = 'agent' | 'environment' | 'events'

export interface ObservationViewState {
  currentStep: number
  selectedAgentId: string | null
  activeTab: PanelTab
  eventGroupBy: EventGroupBy
  observationData: import("@/lib/api/experiments").ObservationData | null
  loading: boolean
  error: string | null
}
