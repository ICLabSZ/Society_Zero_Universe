/** @format */

import type { Schedule } from "@/app/dashboard/pro/lib/schedule/types"
import type { JSONSchemaProperty } from "@/app/dashboard/pro/types/agents"

export type ScheduleSpec = Schedule

export interface ScheduleSummary {
  name: string
  id: string
  updated_at: string
  path: string
}

export interface ScheduleListResponse {
  kind: "schedules"
  items: ScheduleSummary[]
  count: number
}

export interface ScheduleDetailResponse {
  kind: "schedules"
  schedule: ScheduleSpec
}

export interface ScheduleCreateResponse {
  kind: "schedules"
  summary: ScheduleSummary
}

export interface ScheduleContextSelectorEntry {
  display_name: string
  description?: string
  schema: JSONSchemaProperty
}

export interface ScheduleContextOperatorEntry {
  display_name: string
  description?: string
  schema?: JSONSchemaProperty
  module?: string
  name?: string
  func_name?: string
  canonical_id?: string
  source?: "logic" | "environment"
  environment_type?: string
}

export interface ScheduleContextData {
  selectors: Record<string, ScheduleContextSelectorEntry>
  operators: {
    builtins: Record<string, ScheduleContextOperatorEntry>
    rules: ScheduleContextOperatorEntry[]
    behaviors: ScheduleContextOperatorEntry[]
  }
  converters: Record<string, ScheduleContextOperatorEntry>
  actions: ScheduleContextOperatorEntry[]
  fovs: ScheduleContextOperatorEntry[]
  common: {
    operator_common: Record<string, JSONSchemaProperty>
  }
}

export interface ScheduleContextResponse {
  kind: "schedules"
  context: ScheduleContextData
}

export type JSONSchema = Record<string, any>

export interface ScheduleOverviewResponse {
  kind: "schedule_overview"
  overview: ScheduleOverview
}

export interface ScheduleOverview {
  schedule: ScheduleOverviewSchedule
  agents: ScheduleOverviewAgents
  environment: ScheduleOverviewEnvironment
  logics: ScheduleOverviewLogicModule[]
  usage_analysis: ScheduleOverviewUsageAnalysis
}

export interface ScheduleOverviewSchedule {
  name: string
  id: string
  nodes_count: number
  dependencies: {
    agent_set: string
    environment: string
    logics: string[]
  }
}

export interface ScheduleOverviewAgents {
  types: Array<{
    id: string
    name?: string
    archetype?: string
    persona?: string
    count: number
  }>
  state_schema: {
    from_type: Record<
      string,
      {
        schema: JSONSchema
        fields: string[]
      }
    >
    from_environment: {
      schema: JSONSchema
      fields: string[]
      environment_type?: string
    }
    all_fields: Array<{
      name?: string
      type?: string
      source: "type" | "environment"
      type_id?: string
      agent_visible?: boolean
      agent_editable?: boolean
      env_managed?: boolean
      description?: string
    }>
  }
  actions: {
    from_memory: ScheduleOverviewActionMeta[]
    from_environment: ScheduleOverviewActionMeta[]
    from_logics: ScheduleOverviewActionMeta[]
    total_count: number
  }
}

export interface ScheduleOverviewActionMeta {
  canonical_id?: string
  name?: string
  description?: string
  parameters_schema?: JSONSchema
  tags?: string[]
  source?: string
}

export interface ScheduleOverviewEnvironment {
  name?: string
  type?: string
  display_name?: string
  config: {
    schema?: JSONSchema
    current_values?: Record<string, any> | null
    key_fields: Array<{
      name: string
      json_type?: string
      description?: string
      current_value?: any
    }>
  }
  state_schema: {
    declared: {
      schema: JSONSchema
      fields: string[]
    }
    builtin: {
      fields: Array<{
        name?: string
        type?: string
        description?: string
      }>
    }
    all_fields: Array<{
      name?: string
      type?: string
      source: "declared" | "builtin"
      description?: string
    }>
  }
  capabilities: {
    actions: ScheduleOverviewCapabilityMeta[]
    fovs: ScheduleOverviewCapabilityMeta[]
    rules: ScheduleOverviewCapabilityMeta[]
    behaviors: ScheduleOverviewCapabilityMeta[]
  }
}

export interface ScheduleOverviewCapabilityMeta {
  canonical_id?: string
  name?: string
  description?: string
  func_name?: string
  parameters_schema?: JSONSchema
  tags?: string[]
  source?: string
}

export interface ScheduleOverviewLogicFunction {
  canonical_id?: string
  name?: string
  description?: string
  parameters_schema?: JSONSchema
  tags?: string[]
}

export interface ScheduleOverviewLogicModule {
  module_name?: string
  display_name?: string
  functions: {
    rules: ScheduleOverviewLogicFunction[]
    behaviors: ScheduleOverviewLogicFunction[]
    actions: ScheduleOverviewLogicFunction[]
    fovs: ScheduleOverviewLogicFunction[]
    selectors: ScheduleOverviewLogicFunction[]
  }
}

export interface ScheduleOverviewUsageAnalysis {
  used_capabilities: {
    actions: ScheduleOverviewCapabilityMeta[]
    fovs: ScheduleOverviewCapabilityMeta[]
    rules: ScheduleOverviewCapabilityMeta[]
    behaviors: ScheduleOverviewCapabilityMeta[]
    selectors: Array<{
      type?: string
      used_count?: number
    }>
  }
  unused_capabilities: {
    actions: ScheduleOverviewCapabilityMeta[]
    fovs: ScheduleOverviewCapabilityMeta[]
    rules: ScheduleOverviewCapabilityMeta[]
    behaviors: ScheduleOverviewCapabilityMeta[]
  }
  nodes_summary: Array<{
    node_id?: string
    selector_type?: string
    operators: Array<{
      id?: string
      type?: string
      uses_fovs?: string[]
      uses_actions?: string[]
      actions_unrestricted?: boolean
      action_tags?: string[]
      function_ref?: string
    }>
  }>
}
