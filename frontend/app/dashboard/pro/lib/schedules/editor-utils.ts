/** @format */

import type { ScheduleSpec, ScheduleContextData, ScheduleContextOperatorEntry } from "@/src/types/schedules"
import type { JSONSchemaProperty } from "@/app/dashboard/pro/types/agents"
import { generateDefaultState } from "@/app/dashboard/pro/lib/agent-inheritance"

export function cloneSchedule(spec: ScheduleSpec | null | undefined): ScheduleSpec | null {
  if (!spec) return null
  return JSON.parse(JSON.stringify(spec)) as ScheduleSpec
}

export function ensureUniqueId(base: string, existing: Set<string>): string {
  const normalized = base.replace(/[^a-zA-Z0-9_-]+/g, "_") || "item"
  if (!existing.has(normalized)) {
    return normalized
  }
  let index = 1
  let candidate = `${normalized}_${index}`
  while (existing.has(candidate)) {
    index += 1
    candidate = `${normalized}_${index}`
  }
  return candidate
}

export function ensureUniqueNodeId(schedule: ScheduleSpec, base: string): string {
  const ids = new Set(schedule.nodes.map((node) => node.id))
  return ensureUniqueId(base, ids)
}

export function ensureUniqueOperatorId(node: { operators: { id?: string }[] }, base: string): string {
  const ids = new Set(node.operators.map((op, index) => op.id ?? `op_${index}`))
  return ensureUniqueId(base, ids)
}

export function defaultsFromSchema(schema?: JSONSchemaProperty): Record<string, any> {
  if (!schema || schema.type !== "object" || !schema.properties) {
    return {}
  }
  return generateDefaultState({
    type: "object",
    properties: schema.properties,
    required: schema.required || [],
  })
}

export function applySchemaSnapshot<T extends Record<string, any>>(
  entity: T,
  schema: JSONSchemaProperty | undefined,
  reservedKeys: string[],
): T {
  if (!schema || schema.type !== "object" || !schema.properties) {
    return { ...entity }
  }

  const result: Record<string, any> = {}
  for (const key of reservedKeys) {
    if (entity[key] !== undefined) {
      result[key] = entity[key]
    }
  }

  const defaults = defaultsFromSchema(schema)
  for (const key of Object.keys(schema.properties)) {
    if (entity[key] !== undefined) {
      result[key] = entity[key]
    } else if (defaults[key] !== undefined) {
      result[key] = defaults[key]
    }
  }
  return result as T
}

export interface SelectorOption {
  value: string
  label: string
  description?: string
  schema?: JSONSchemaProperty
}

export interface OperatorOption {
  value: string
  label: string
  description?: string
  group: "builtins" | "rules" | "behaviors"
  schema?: JSONSchemaProperty
  module?: string
  name?: string
  funcName?: string
  canonicalId?: string
  source?: "logic" | "environment"
  environmentType?: string
  type: string
}

export interface ConverterOption {
  value: string
  label: string
  description?: string
  schema?: JSONSchemaProperty
}

export function buildSelectorOptions(context: ScheduleContextData | null): {
  options: SelectorOption[]
  byValue: Record<string, SelectorOption>
} {
  if (!context) {
    return { options: [], byValue: {} }
  }
  const options: SelectorOption[] = Object.entries(context.selectors).map(([type, entry]) => ({
    value: type,
    label: entry.display_name || type,
    description: entry.description,
    schema: entry.schema,
  }))

  const byValue = options.reduce<Record<string, SelectorOption>>((acc, option) => {
    acc[option.value] = option
    return acc
  }, {})
  return { options, byValue }
}

export function buildOperatorOptions(context: ScheduleContextData | null): {
  options: OperatorOption[]
  byValue: Record<string, OperatorOption>
} {
  if (!context) {
    return { options: [], byValue: {} }
  }
  const options: OperatorOption[] = []
  for (const [type, entry] of Object.entries(context.operators.builtins)) {
    options.push({
      value: `builtin:${type}`,
      label: entry.display_name || type,
      description: entry.description,
      schema: entry.schema,
      group: "builtins",
      type,
    })
  }

  const buildEntryLabel = (entry: ScheduleContextOperatorEntry, canonical: string, group: "rules" | "behaviors") => {
    const isEnv = entry.source === "environment"
    const baseLabel = entry.display_name
      || (isEnv ? entry.name : entry.module && (entry.func_name || entry.name)
        ? `${entry.module}.${entry.func_name ?? entry.name}`
        : entry.name)
      || canonical
    return isEnv ? `${baseLabel} (env)` : baseLabel
  }

  for (const entry of context.operators.rules) {
    const canonical = entry.canonical_id
      || (entry.module && (entry.func_name || entry.name)
        ? `${entry.module}.${entry.func_name ?? entry.name}`
        : entry.name || "")
    if (!canonical) {
      continue
    }
    options.push({
      value: canonical,
      label: buildEntryLabel(entry, canonical, "rules"),
      description: entry.description,
      schema: entry.schema,
      group: "rules",
      module: entry.module,
      name: entry.name ?? entry.func_name ?? canonical,
      funcName: entry.func_name,
      canonicalId: canonical,
      source: entry.source === "environment" ? "environment" : "logic",
      environmentType: entry.environment_type,
      type: "rule",
    })
  }

  for (const entry of context.operators.behaviors) {
    const canonical = entry.canonical_id
      || (entry.module && (entry.func_name || entry.name)
        ? `${entry.module}.${entry.func_name ?? entry.name}`
        : entry.name || "")
    if (!canonical) {
      continue
    }
    options.push({
      value: canonical,
      label: buildEntryLabel(entry, canonical, "behaviors"),
      description: entry.description,
      schema: entry.schema,
      group: "behaviors",
      module: entry.module,
      name: entry.name ?? entry.func_name ?? canonical,
      funcName: entry.func_name,
      canonicalId: canonical,
      source: entry.source === "environment" ? "environment" : "logic",
      environmentType: entry.environment_type,
      type: "behavior",
    })
  }

  const byValue = options.reduce<Record<string, OperatorOption>>((acc, option) => {
    acc[option.value] = option
    return acc
  }, {})
  return { options, byValue }
}

export function buildConverterOptions(context: ScheduleContextData | null): {
  options: ConverterOption[]
  byValue: Record<string, ConverterOption>
} {
  if (!context) {
    return { options: [], byValue: {} }
  }
  const options: ConverterOption[] = Object.entries(context.converters).map(([type, entry]) => ({
    value: type,
    label: entry.display_name || type,
    description: entry.description,
    schema: entry.schema,
  }))

  const byValue = options.reduce<Record<string, ConverterOption>>((acc, option) => {
    acc[option.value] = option
    return acc
  }, {})
  return { options, byValue }
}

export function pruneEntityBySchema<T extends Record<string, any>>(
  entity: T,
  schema: JSONSchemaProperty | undefined,
  reserved: string[],
): T {
  if (!schema || schema.type !== "object" || !schema.properties) {
    return entity
  }
  const allowed = new Set([...reserved, ...Object.keys(schema.properties)])
  return Object.fromEntries(
    Object.entries(entity).filter(([key]) => allowed.has(key)),
  ) as T
}

function composeEntity(
  base: Record<string, any>,
  schema: JSONSchemaProperty | undefined,
  reserved: string[],
): Record<string, any> {
  const snap = applySchemaSnapshot(base, schema, reserved)
  return pruneEntityBySchema(snap, schema, reserved)
}

export function createDefaultSelector(context: ScheduleContextData | null): Record<string, any> {
  const { options, byValue } = buildSelectorOptions(context)
  const first = options[0]
  const type = first?.value ?? "all_agents"
  const schema = byValue[type]?.schema
  return composeEntity({ type }, schema, ["type", "desc"])
}

export function createDefaultOperator(context: ScheduleContextData | null): Record<string, any> {
  const { options } = buildOperatorOptions(context)
  const preferred = options.find((opt) => opt.type === "instruct") || options[0]
  const type = preferred?.type ?? "instruct"
  const schema = preferred?.schema
  const base: Record<string, any> = {
    type,
    id: preferred?.type ? `${preferred.type}_op` : "operator",
  }
  if (preferred?.group === "rules" || preferred?.group === "behaviors") {
    if (preferred.module) base.module = preferred.module
    if (preferred.funcName) base.func_name = preferred.funcName
    if (preferred.environmentType) base.environment_type = preferred.environmentType
    if (preferred.source) base.source = preferred.source
    base.name = preferred.canonicalId ?? preferred.value
  }
  return composeEntity(base, schema, ["type", "desc", "id", "module", "name", "func_name", "environment_type", "source"])
}

export function createDefaultConverter(context: ScheduleContextData | null): Record<string, any> | undefined {
  const { options, byValue } = buildConverterOptions(context)
  if (options.length === 0) return undefined
  const first = options[0]
  const schema = byValue[first.value]?.schema
  return composeEntity({ type: first.value }, schema, ["type", "desc"])
}

export function createDefaultNode(schedule: ScheduleSpec, context: ScheduleContextData | null) {
  const selector = createDefaultSelector(context)
  const operator = createDefaultOperator(context)
  const id = ensureUniqueNodeId(schedule, "node")
  if (!operator.id) {
    operator.id = `${id}_op`
  }
  return {
    id,
    desc: "",
    dependencies: [],
    selector,
    operators: [operator],
  }
}
