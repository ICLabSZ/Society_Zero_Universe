/** @format */

import type {
  ScheduleContextData,
  ScheduleContextOperatorEntry,
  ScheduleSpec,
  ScheduleSummary,
  ScheduleOverview,
} from "@/src/types/schedules"

type RawValue = Record<string, any>

function ensureObject<T = Record<string, any>>(value: unknown, fallback: T): T {
  return value && typeof value === "object" ? (value as T) : fallback
}

export function normalizeScheduleSummary(raw: unknown): ScheduleSummary | null {
  if (!raw || typeof raw !== "object") {
    return null
  }
  const source = raw as RawValue
  const name = typeof source.name === "string" ? source.name : null
  if (!name) {
    return null
  }
  const id = typeof source.id === "string" ? source.id : name
  const updatedAt = typeof source.updated_at === "string"
    ? source.updated_at
    : typeof source.updatedAt === "string"
      ? source.updatedAt
      : new Date().toISOString()
  const path = typeof source.path === "string" ? source.path : ""

  return {
    id,
    name,
    updated_at: updatedAt,
    path,
  }
}

export function normalizeScheduleSpec(raw: unknown): ScheduleSpec | null {
  if (!raw || typeof raw !== "object") {
    return null
  }
  const source = raw as RawValue
  const name = typeof source.name === "string" ? source.name : null
  if (!name || !Array.isArray(source.nodes)) {
    return null
  }

  const desc = typeof source.desc === "string"
    ? source.desc
    : typeof source.description === "string"
      ? source.description
      : ""

  const runningStepsRaw = Array.isArray(source.running_steps) ? source.running_steps : []
  const runningSteps = runningStepsRaw
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((item) => item.length > 0)

  const dependenciesRaw = ensureObject(source.dependencies, null as any)
  let dependencies: ScheduleSpec["dependencies"] | undefined
  if (dependenciesRaw) {
    const agentSet = typeof dependenciesRaw.agent_set === "string" ? dependenciesRaw.agent_set : null
    const environment = typeof dependenciesRaw.environment === "string" ? dependenciesRaw.environment : null
    const logicsRaw = Array.isArray(dependenciesRaw.logics) ? dependenciesRaw.logics : []
    const logics = logicsRaw
      .map((item) => (typeof item === "string" ? item : null))
      .filter((item): item is string => !!item)

    if (agentSet && environment) {
      dependencies = {
        agent_set: agentSet,
        environment,
        logics: logics.length > 0 ? logics : undefined,
      }
    }
  }

  return {
    id: typeof source.id === "string" ? source.id : name,
    name,
    desc,
    dependencies,
    running_steps: runningSteps.length > 0 ? runningSteps : undefined,
    nodes: source.nodes,
  }
}

export function normalizeScheduleContext(raw: unknown): ScheduleContextData | null {
  if (!raw || typeof raw !== "object") {
    return null
  }

  const context = raw as RawValue
  const selectors = ensureObject(context.selectors, {})
  const operatorsRaw = ensureObject(context.operators, {})
  const converters = ensureObject(context.converters, {})
  const commonRaw = ensureObject(context.common, {})
  const operatorCommon = ensureObject(commonRaw.operator_common, {})

  const builtins = ensureObject(operatorsRaw.builtins, {})

  const normalizeEntry = (entry: any, fallbackDisplay: string, defaultSource: "logic" | "environment") => {
    if (!entry || typeof entry !== "object") {
      return null
    }
    const canonical = typeof entry.canonical_id === "string"
      ? entry.canonical_id
      : typeof entry.id === "string"
        ? entry.id
        : null
    const display = typeof entry.display_name === "string"
      ? entry.display_name
      : canonical ?? fallbackDisplay
    const moduleName = typeof entry.module === "string" ? entry.module : undefined
    const funcName = typeof entry.func_name === "string" ? entry.func_name : undefined
    const environmentType = typeof entry.environment_type === "string" ? entry.environment_type : undefined
    const name = typeof entry.name === "string" ? entry.name : funcName ?? canonical ?? fallbackDisplay
    const source = entry.source === "environment" ? "environment" : defaultSource

    return {
      display_name: display ?? "",
      description: typeof entry.description === "string" ? entry.description : undefined,
      schema: entry.schema && typeof entry.schema === "object" ? (entry.schema as JSONSchemaProperty) : undefined,
      module: moduleName,
      name,
      func_name: funcName,
      canonical_id: canonical ?? fallbackDisplay,
      source,
      environment_type: environmentType,
    }
  }

  const rulesRaw = Array.isArray(operatorsRaw.rules) ? operatorsRaw.rules : []
  const behaviorsRaw = Array.isArray(operatorsRaw.behaviors) ? operatorsRaw.behaviors : []

  const rules = rulesRaw
    .map((entry, index) => normalizeEntry(entry, `rule_${index}`, "logic"))
    .filter((entry): entry is ScheduleContextOperatorEntry => entry !== null)

  const behaviors = behaviorsRaw
    .map((entry, index) => normalizeEntry(entry, `behavior_${index}`, "logic"))
    .filter((entry): entry is ScheduleContextOperatorEntry => entry !== null)

  const actionsRaw = Array.isArray(context.actions) ? context.actions : []
  const actions = actionsRaw
    .map((entry, index) => normalizeEntry(entry, `action_${index}`, "environment"))
    .filter((entry): entry is ScheduleContextOperatorEntry => entry !== null)

  const fovsRaw = Array.isArray(context.fovs) ? context.fovs : []
  const fovs = fovsRaw
    .map((entry, index) => normalizeEntry(entry, `fov_${index}`, "environment"))
    .filter((entry): entry is ScheduleContextOperatorEntry => entry !== null)

  return {
    selectors,
    operators: {
      builtins,
      rules,
      behaviors,
    },
    converters,
    actions,
    fovs,
    common: {
      operator_common: operatorCommon,
    },
  }
}

export function normalizeScheduleOverview(raw: unknown): ScheduleOverview | null {
  if (!raw || typeof raw !== "object") {
    return null
  }
  const source = raw as RawValue
  const overview = source.overview && typeof source.overview === "object"
    ? (source.overview as ScheduleOverview)
    : (source as unknown as ScheduleOverview)
  if (!overview || typeof overview !== "object") {
    return null
  }
  return overview
}
