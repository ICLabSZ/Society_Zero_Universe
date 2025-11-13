/** @format */

// AJV 优先的 JSON Schema 校验器，AJV 不可用时回退到简单校验
import type { JSONSchemaProperty } from "@/app/dashboard/pro/types/agents"
import { validateConfig as simpleValidate } from "@/app/dashboard/pro/lib/simple-schema-validate"

export interface ValidationIssue { path: string; message: string }
export interface ValidationResult {
  valid: boolean
  errors: ValidationIssue[]
  errorMap: Record<string, string[]>
}

interface ValidationOptions {
  basePath?: string
}

export async function validateWithAjv(
  value: any,
  schema: JSONSchemaProperty,
  options: ValidationOptions = {},
): Promise<ValidationResult> {
  const basePath = options.basePath ?? "config"
  try {
    const mod = await import("ajv")
    const Ajv = mod.default
    const ajv = new Ajv({ allErrors: true, strict: false })
    const validate = ajv.compile(schema as any)
    const ok = validate(value)
    if (ok) {
      return { valid: true, errors: [], errorMap: {} }
    }
    const errors: ValidationIssue[] = (validate.errors || []).map((e) => ({
      path: normalizePath(basePath, e.instancePath || ""),
      message: e.message || "配置不合法",
    }))
    return { valid: false, errors, errorMap: buildErrorMap(errors) }
  } catch {
    const fallback = simpleValidate(value, schema, basePath)
    return fallback
  }
}

function normalizePath(basePath: string, instancePath: string): string {
  const trimmed = instancePath.replace(/^\//, "").replaceAll("/", ".")
  return trimmed ? `${basePath}.${trimmed}` : basePath
}

function buildErrorMap(errors: ValidationIssue[]): Record<string, string[]> {
  return errors.reduce<Record<string, string[]>>((acc, err) => {
    if (!acc[err.path]) {
      acc[err.path] = []
    }
    acc[err.path].push(err.message)
    return acc
  }, {})
}

