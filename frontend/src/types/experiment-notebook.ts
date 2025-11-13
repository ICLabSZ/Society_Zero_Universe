export interface ExperimentNotebookMeta {
  experiment_id: string
  experiment_name: string
  schedule_name?: string
  agent_set_name?: string
  environment_name?: string
  steps?: number | null
  created_at?: string | null
  created_at_display?: string | null
  is_trail_run: boolean
  description?: string
  trail_config?: Record<string, unknown> | null
  trail_reduction?: Record<string, unknown> | null
}

export interface ExperimentNotebookRoleGroup {
  type: string
  display_name: string
  description: string
  persona: string
  icon: string
  count: number
  examples: string[]
}

export interface ExperimentNotebookScenario {
  title: string
  description: string
  participants: {
    total_count: number
    role_groups: ExperimentNotebookRoleGroup[]
  }
  environment: {
    type?: string
    display_name?: string | null
    description: string
    key_config: { name: string; value: unknown }[]
    initial_state: Record<string, unknown>
  }
}

export interface ExperimentNotebookWorkflowStep {
  step_number: number
  node_id?: string | null
  title: string
  participants: string
  action: string
  details: {
    detail_display?: string
    primary_operator?: Record<string, unknown> | null
  }
}

export interface ExperimentNotebookWorkflow {
  summary: string[] | null
  steps: ExperimentNotebookWorkflowStep[]
}

export interface ExperimentNotebookTechnicalDetails {
  available_assets: {
    key: string
    label: string
    path: string
    format: string
  }[]
  raw_assets?: Record<string, string> | null
}

export interface ExperimentNotebookTrailRun {
  summary: {
    original_agent_count?: number
    reduced_agent_count?: number
    required_agent_ids: string[]
    required_agent_types: string[]
    required_archetypes: string[]
    exceed_limit?: boolean
  }
  role_groups: ExperimentNotebookRoleGroup[]
}

export interface ExperimentNotebook {
  experiment_meta: ExperimentNotebookMeta
  scenario: ExperimentNotebookScenario
  workflow: ExperimentNotebookWorkflow
  technical_details: ExperimentNotebookTechnicalDetails
  trail_run?: ExperimentNotebookTrailRun
}
