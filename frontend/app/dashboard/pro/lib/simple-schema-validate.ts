/** @format */

import type { JSONSchemaProperty } from "@/types/agents"

export interface ValidationIssue {
  path: string
  message: string
}

export interface ValidationResult {
  valid: boolean
  errors: ValidationIssue[]
  errorMap: Record<string, string[]>
}

export function validateConfig(value: any, schema: JSONSchemaProperty, basePath = "config"): ValidationResult {
  const errors: ValidationIssue[] = []
  validateValue(value, schema, basePath, errors)
  return { valid: errors.length === 0, errors, errorMap: groupErrors(errors) }
}

function validateValue(value: any, schema: JSONSchemaProperty, path: string, errors: ValidationIssue[]) {
  if (!schema) return

  if (value === undefined || value === null) {
    if ((schema.required as any)?.length) {
      // 允许对象校验处理
    }
  }

  // const
  if (schema.const !== undefined && value !== schema.const) {
    errors.push({ path, message: `必须为常量 ${String(schema.const)}` })
    return
  }
  // enum
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push({ path, message: `必须为枚举中的一个值: ${schema.enum.join(", ")}` })
    return
  }

  switch (schema.type) {
    case "string": {
      if (typeof value !== "string") {
        errors.push({ path, message: `期望 string，实际 ${typeof value}` })
        return
      }
      const min = (schema as any).minLength
      const max = (schema as any).maxLength
      if (typeof min === "number" && value.length < min) {
        errors.push({ path, message: `长度不能小于 ${min}` })
      }
      if (typeof max === "number" && value.length > max) {
        errors.push({ path, message: `长度不能大于 ${max}` })
      }
      break
    }
    case "number":
    case "integer": {
      const isNum = typeof value === "number" && !Number.isNaN(value)
      if (!isNum) {
        errors.push({ path, message: `期望 ${schema.type}，实际 ${typeof value}` })
        return
      }
      if (schema.type === "integer" && !Number.isInteger(value)) {
        errors.push({ path, message: `期望整数` })
      }
      const min = schema.minimum
      const max = schema.maximum
      if (typeof min === "number" && value < min) {
        errors.push({ path, message: `不能小于 ${min}` })
      }
      if (typeof max === "number" && value > max) {
        errors.push({ path, message: `不能大于 ${max}` })
      }
      break
    }
    case "boolean": {
      if (typeof value !== "boolean") {
        errors.push({ path, message: `期望 boolean，实际 ${typeof value}` })
      }
      break
    }
    case "array": {
      if (!Array.isArray(value)) {
        errors.push({ path, message: `期望 array，实际 ${typeof value}` })
        return
      }
      const itemSchema = schema.items
      if (itemSchema && !Array.isArray(itemSchema)) {
        value.forEach((item, i) => validateValue(item, itemSchema as JSONSchemaProperty, `${path}[${i}]`, errors))
      }
      break
    }
    case "object": {
      if (typeof value !== "object" || value === null || Array.isArray(value)) {
        errors.push({ path, message: `期望 object，实际 ${typeof value}` })
        return
      }
      const props = schema.properties || {}
      const required = schema.required || []
      for (const req of required) {
        if (!(req in (value as Record<string, unknown>))) {
          errors.push({ path: `${path}.${req}`, message: `必填字段缺失` })
        }
      }
      for (const [k, subSchema] of Object.entries(props)) {
        validateValue((value as Record<string, unknown>)[k], subSchema, `${path}.${k}`, errors)
      }
      break
    }
    default: {
      // 未知类型，忽略
      break
    }
  }
}

function groupErrors(errors: ValidationIssue[]): Record<string, string[]> {
  return errors.reduce<Record<string, string[]>>((acc, err) => {
    if (!acc[err.path]) {
      acc[err.path] = []
    }
    acc[err.path].push(err.message)
    return acc
  }, {})
}

