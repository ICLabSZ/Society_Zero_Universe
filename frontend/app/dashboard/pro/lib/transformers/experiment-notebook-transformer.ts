import type {
  ExperimentNotebook,
  ExperimentNotebookRoleGroup,
  ExperimentNotebookTechnicalDetails,
  ExperimentNotebookWorkflowStep,
} from "@/src/types/experiment-notebook"

const DEFAULT_ICON = "👥"

export interface NotebookRoleGroupView {
  type: string
  label: string
  description: string
  persona: string
  icon: string
  count: number
  examples: string[]
}

export interface NotebookEnvironmentView {
  name: string
  description: string
  keyConfig: { name: string; value: string }[]
  initialState: Record<string, unknown>
}

export interface NotebookWorkflowStepView {
  stepNumber: number
  title: string
  participants: string
  action: string
  detail: string
  operator?: Record<string, unknown> | null
}

export interface NotebookSummaryView {
  title: string
  createdAt?: string
  createdAtDisplay?: string | null
  description?: string
  isTrailRun: boolean
  steps?: number | null
}

export interface NotebookTechnicalAssetsView extends ExperimentNotebookTechnicalDetails {}

export interface ExperimentNotebookViewModel {
  summary: NotebookSummaryView
  participants: {
    totalCount: number
    groups: NotebookRoleGroupView[]
  }
  environment: NotebookEnvironmentView
  workflow: {
    summary?: string[] | null
    steps: NotebookWorkflowStepView[]
  }
  technical: NotebookTechnicalAssetsView
  trailRun?: {
    originalAgentCount?: number
    reducedAgentCount?: number
    requiredAgentIds: string[]
    requiredAgentTypes: string[]
    requiredArchetypes: string[]
    exceedLimit?: boolean
  }
}

export function buildNotebookViewModel(notebook: ExperimentNotebook): ExperimentNotebookViewModel {
  return {
    summary: extractNotebookSummary(notebook),
    participants: extractRoleGroups(notebook.scenario.participants.role_groups, notebook.scenario.participants.total_count),
    environment: extractEnvironmentSummary(notebook),
    workflow: extractWorkflowSteps(notebook),
    technical: notebook.technical_details,
    trailRun: extractTrailRun(notebook),
  }
}

export function extractNotebookSummary(notebook: ExperimentNotebook): NotebookSummaryView {
  const meta = notebook.experiment_meta
  return {
    title: meta.experiment_name || meta.schedule_name || notebook.scenario.title,
    createdAt: meta.created_at ?? undefined,
    createdAtDisplay: meta.created_at_display ?? meta.created_at ?? null,
    description: meta.description || notebook.scenario.description || undefined,
    isTrailRun: meta.is_trail_run,
    steps: meta.steps ?? null,
  }
}

export function extractRoleGroups(
  roleGroups: ExperimentNotebookRoleGroup[],
  totalCount: number
): { totalCount: number; groups: NotebookRoleGroupView[] } {
  const groups = roleGroups.map((group) => ({
    type: group.type,
    label: group.display_name,
    description: group.description,
    persona: group.persona,
    icon: group.icon || DEFAULT_ICON,
    count: group.count,
    examples: group.examples ?? [],
  }))
  return { totalCount, groups }
}

export function extractEnvironmentSummary(notebook: ExperimentNotebook): NotebookEnvironmentView {
  const environment = notebook.scenario.environment
  const name = environment.display_name || environment.type || "未命名环境"
  return {
    name,
    description: environment.description ?? "",
    keyConfig: environment.key_config.map(({ name: key, value }) => ({
      name: key,
      value: formatValue(value),
    })),
    initialState: environment.initial_state,
  }
}

export function extractWorkflowSteps(notebook: ExperimentNotebook): {
  summary?: string[] | null
  steps: NotebookWorkflowStepView[]
} {
  const { workflow } = notebook
  const steps = workflow.steps.map((step: ExperimentNotebookWorkflowStep) => {
    const detail = formatOperatorDetail(step.action, step.details?.detail_display)
    return {
      stepNumber: step.step_number,
      title: step.title,
      participants: formatSelector(step.participants),
      action: formatOperator(step.action),
      detail,
      operator: step.details?.primary_operator ?? null,
    }
  })
  return {
    summary: workflow.summary,
    steps,
  }
}

export function extractTrailRun(notebook: ExperimentNotebook):
  | ExperimentNotebookViewModel["trailRun"]
  | undefined {
  if (!notebook.trail_run) {
    return undefined
  }
  const summary = notebook.trail_run.summary
  return {
    originalAgentCount: summary.original_agent_count,
    reducedAgentCount: summary.reduced_agent_count,
    requiredAgentIds: summary.required_agent_ids ?? [],
    requiredAgentTypes: summary.required_agent_types ?? [],
    requiredArchetypes: summary.required_archetypes ?? [],
    exceedLimit: summary.exceed_limit ?? undefined,
  }
}

export function formatSelector(value: string): string {
  if (!value) return "未指定对象"
  return value
}

export function formatOperator(value: string): string {
  const mapping: Record<string, string> = {
    instruct: "进行指令任务",
    interview: "完成问卷调查",
    rule: "执行规则",
  }
  if (value in mapping) {
    return mapping[value]
  }
  return value || "未知操作"
}

function formatOperatorDetail(action: string, detail?: string | null): string {
  if (detail) {
    return detail
  }
  if (action === "执行规则") {
    return "执行规则"
  }
  if (action === "进行指令任务") {
    return "执行指令"
  }
  return ""
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) {
    return ""
  }
  if (typeof value === "string") {
    return value
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value)
  }
  try {
    return JSON.stringify(value)
  } catch (error) {
    return String(value)
  }
}
