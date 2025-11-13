import type { ExperimentNotebook } from "@/src/types/experiment-notebook"
import type { ScheduleSpec } from "@/src/types/schedules"
import type { AgentInstance, AgentSet, AgentSetDetailPage, AgentType } from "@/types/agents"
import type { EnvAssetDetail } from "@/src/types/environments"

interface NotebookPreviewInput {
  schedule: ScheduleSpec
  agentSet: AgentSet | null
  environment: EnvAssetDetail | null
  steps?: number
  experimentName?: string
}

type MaybeArray<T> = T[] | AgentSetDetailPage<T> | undefined

function collectItems<T>(payload: MaybeArray<T>, fallback: T[] = []): T[] {
  if (!payload) {
    return fallback
  }
  if (Array.isArray(payload)) {
    return payload
  }
  if (Array.isArray(payload.items)) {
    return payload.items
  }
  return fallback
}

const ICON_MAP: Record<string, string> = {
  journalist: "📰",
  influencer: "⭐",
  ordinary_user: "👤",
}

function resolveIcon(type: string): string {
  const key = type.toLowerCase()
  return ICON_MAP[key] ?? "👤"
}

function friendlySelector(selector: Record<string, any> | undefined, typeNames: Record<string, string>): string {
  if (!selector) return "未指定对象"
  const selectorType = selector.type
  switch (selectorType) {
    case "all_agents":
      return "所有参与者"
    case "environment":
      return "环境系统"
    case "by_type": {
      const typeId = selector.agent_type
      if (typeof typeId === "string" && typeId) {
        const display = typeNames[typeId] ?? typeId
        return `所有${display}`
      }
      break
    }
    case "by_archetype": {
      const archetype = selector.archetype
      if (typeof archetype === "string" && archetype) {
        return `${archetype} 原型成员`
      }
      break
    }
    case "by_id": {
      const ids = Array.isArray(selector.agent_ids) ? selector.agent_ids.filter(Boolean) : []
      if (ids.length) {
        const display = ids.slice(0, 3).join(", ")
        return `指定角色: ${display}${ids.length > 3 ? "…" : ""}`
      }
      break
    }
    default:
      break
  }
  return typeof selectorType === "string" ? selectorType : "未识别对象"
}

function friendlyOperator(operator: Record<string, any> | undefined): { action: string; detail: string } {
  if (!operator) {
    return { action: "未知操作", detail: "" }
  }
  const type = operator.type
  if (type === "instruct") {
    return {
      action: "进行指令任务",
      detail: String(operator.instruction ?? operator.content ?? ""),
    }
  }
  if (type === "interview") {
    const survey = operator.survey ?? operator.question
    return { action: "完成问卷调查", detail: survey ? `问卷：${survey}` : "" }
  }
  if (type === "rule") {
    const name = operator.name
    return { action: "执行规则", detail: name ? `执行规则：${name}` : "" }
  }
  if (typeof type === "string" && type) {
    return { action: type, detail: "" }
  }
  return { action: "未知操作", detail: "" }
}

function pickExamples(agents: AgentInstance[]): Record<string, string[]> {
  const examples: Record<string, string[]> = {}
  for (const agent of agents) {
    const id = typeof agent.id === "string" ? agent.id : ""
    const type = typeof agent.type === "string" ? agent.type : ""
    if (!id || !type) continue
    if (!examples[type]) {
      examples[type] = []
    }
    if (examples[type].length < 3) {
      examples[type].push(id)
    }
  }
  return examples
}

export function buildNotebookPreview({
  schedule,
  agentSet,
  environment,
  steps,
  experimentName,
}: NotebookPreviewInput): ExperimentNotebook {
  const agentTypes = collectItems<AgentType>(agentSet?.types ?? agentSet?.types_page)
  const agentInstances = collectItems<AgentInstance>(agentSet?.agents ?? agentSet?.agents_page)
  const totalAgents =
    agentInstances.length ||
    agentSet?.counts?.agents ||
    collectItems(agentSet?.agents_page).length ||
    0

  const typeNames: Record<string, string> = {}
  for (const agentType of agentTypes) {
    if (agentType && typeof agentType.id === "string") {
      typeNames[agentType.id] = agentType.name ?? agentType.id
    }
  }

  const grouped: Record<string, AgentInstance[]> = {}
  for (const agent of agentInstances) {
    if (!agent || typeof agent.type !== "string") continue
    const typeId = agent.type
    grouped[typeId] = grouped[typeId] ?? []
    grouped[typeId].push(agent)
  }

  const examplesByType = pickExamples(agentInstances)

  const roleGroups = Object.entries(grouped)
    .map(([typeId, members]) => {
      const definition = agentTypes.find((entry) => entry.id === typeId)
      return {
        type: typeId,
        display_name: definition?.name ?? typeId,
        description: definition?.persona ?? definition?.archetype ?? "",
        icon: resolveIcon(typeId),
        count: members.length,
        examples: examplesByType[typeId] ?? [],
      }
    })
    .sort((a, b) => b.count - a.count)

  const envConfig = environment?.config ?? {}

  const nodes = Array.isArray(schedule.nodes) ? schedule.nodes : []
  const stepsData = nodes.map((node, index) => {
    const selector = typeof node.selector === "object" ? node.selector : undefined
    const operators = Array.isArray(node.operators) ? node.operators : []
    const primaryOperator = operators[0]
    const friendly = friendlyOperator(primaryOperator)
    return {
      step_number: index + 1,
      node_id: typeof node.id === "string" ? node.id : undefined,
      title:
        (typeof node.desc === "string" && node.desc) ||
        (typeof node.name === "string" && node.name) ||
        (typeof node.id === "string" && node.id) ||
        `步骤 ${index + 1}`,
      participants: friendlySelector(selector, typeNames),
      action: friendly.action,
      details: {
        detail_display: friendly.detail,
        primary_operator: primaryOperator ?? null,
      },
    }
  })

  const notebook: ExperimentNotebook = {
    experiment_meta: {
      experiment_id: "",
      experiment_name: experimentName ?? schedule.name ?? "实验预览",
      schedule_name: schedule.name,
      agent_set_name: agentSet?.version?.name ?? schedule.dependencies?.agent_set,
      environment_name: environment?.name ?? schedule.dependencies?.environment,
      steps: steps ?? null,
      created_at: null,
      created_at_display: null,
      is_trail_run: false,
      description: schedule.desc ?? "",
      trail_config: null,
      trail_reduction: null,
    },
    scenario: {
      title: schedule.name ?? "实验预览",
      description: schedule.desc ?? "",
      participants: {
        total_count: totalAgents,
        role_groups: roleGroups,
      },
      environment: {
        type: environment?.type ?? schedule.dependencies?.environment,
        display_name: environment?.name ?? environment?.display_name ?? "",
        description: environment?.description ?? "",
        key_config: Object.entries(envConfig).map(([name, value]) => ({
          name,
          value,
        })),
        initial_state: {},
      },
    },
    workflow: {
      summary: Array.isArray(schedule.running_steps) ? schedule.running_steps : null,
      steps: stepsData,
    },
    technical_details: {
      available_assets: [],
      raw_assets: null,
    },
  }

  return notebook
}
