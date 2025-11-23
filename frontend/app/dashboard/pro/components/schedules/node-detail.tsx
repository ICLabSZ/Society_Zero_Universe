/** @format */

"use client"

import { useMemo } from "react"
import type { ScheduleSpec, ScheduleContextData } from "@/src/types/schedules"
import type { ValidationIssue } from "@/app/dashboard/pro/lib/schema-validate"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select"
import { PropertyValueField } from "@/app/dashboard/pro/components/agents/property-value-field"
import type { SelectorOption, OperatorOption, ConverterOption } from "@/app/dashboard/pro/lib/schedules/editor-utils"
import { cn } from "@/lib/utils"
import { Trash2 } from "lucide-react"

interface NodeDetailPanelProps {
  node: ScheduleSpec["nodes"][number] | null
  schedule: ScheduleSpec | null
  scheduleContext: ScheduleContextData | null
  selectorOptions: { options: SelectorOption[]; byValue: Record<string, SelectorOption> }
  operatorOptions: { options: OperatorOption[]; byValue: Record<string, OperatorOption> }
  converterOptions: { options: ConverterOption[]; byValue: Record<string, ConverterOption> }
  allNodes: ScheduleSpec["nodes"]
  onDependenciesChange: (nodeId: string, deps: string[]) => void
  onNodeMetaChange: (nodeId: string, updates: Partial<ScheduleSpec["nodes"][number]>) => void
  onSelectorTypeChange: (nodeId: string, type: string) => void
  onSelectorValueChange: (nodeId: string, key: string, value: any) => void
  onOperatorTypeChange: (nodeId: string, operatorIndex: number, value: string) => void
  onOperatorValueChange: (nodeId: string, operatorIndex: number, key: string, value: any) => void
  onAddOperator: (nodeId: string) => void
  onRemoveOperator: (nodeId: string, operatorIndex: number) => void
  onConverterTypeChange: (nodeId: string, type: string | null) => void
  onConverterValueChange: (nodeId: string, key: string, value: any) => void
  issues: ValidationIssue[]
}

export function NodeDetailPanel({
  node,
  schedule,
  selectorOptions,
  operatorOptions,
  converterOptions,
  allNodes,
  onDependenciesChange,
  onNodeMetaChange,
  onSelectorTypeChange,
  onSelectorValueChange,
  onOperatorTypeChange,
  onOperatorValueChange,
  onAddOperator,
  onRemoveOperator,
  onConverterTypeChange,
  onConverterValueChange,
  issues,
}: NodeDetailPanelProps) {
  const nodeIndex = useMemo(() => {
    if (!schedule || !node) return -1
    return schedule.nodes.findIndex((item) => item.id === node.id)
  }, [schedule, node])

  const selectorSchema = node?.selector?.type ? selectorOptions.byValue[node.selector.type]?.schema : undefined

  const operatorSchemas = useMemo(() => {
    if (!node) return []
    return node.operators.map((operator) => {
      if (!operator) return undefined
      if (operator.type === "rule" || operator.type === "behavior") {
        const canonical = typeof operator.name === "string" ? operator.name : ""
        return operatorOptions.options.find((option) => option.type === operator.type && option.value === canonical)?.schema
      }
      return operatorOptions.options.find((option) => option.group === "builtins" && option.type === operator.type)?.schema
    })
  }, [node, operatorOptions])

  const converterSchema = node?.converter?.type ? converterOptions.byValue[node.converter.type]?.schema : undefined

  const sectionIssues = (prefix: string) => {
    if (!prefix) return []
    return issues.filter((issue) => issue.path.startsWith(prefix))
  }
  const selectorIssues = sectionIssues(nodeIndex >= 0 ? `nodes.${nodeIndex}.selector` : "")

  const operatorIssueMap = useMemo(() => {
    if (nodeIndex < 0) return {}
    const map: Record<number, ValidationIssue[]> = {}
    issues.forEach((issue) => {
      const match = issue.path.match(new RegExp(`^nodes\\.${nodeIndex}\\.operators\\[(\\d+)\\]`))
      if (!match) return
      const index = Number(match[1])
      if (!map[index]) map[index] = []
      map[index].push(issue)
    })
    return map
  }, [issues, nodeIndex])

  const converterIssues = sectionIssues(nodeIndex >= 0 ? `nodes.${nodeIndex}.converter` : "")

  if (!node) {
    return (
      <div className='flex h-full items-center justify-center text-sm text-muted-foreground'>
        请选择一个环节以编辑详细配置
      </div>
    )
  }

  const dependencies = node.dependencies || []

  return (
    <div className='overflow-auto space-y-4 p-4 w-full max-w-[min(960px,100vw-2rem)] mx-auto'>
      <Card className={cn("w-full", selectorIssues.length > 0 && "border-destructive/60") }>
        <CardHeader>
          <CardTitle className='flex items-center gap-2'>
            Selector
            <Badge variant='outline'>{node.selector?.type ?? "未选择"}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className='space-y-3'>
          <div className='space-y-1.5'>
            <Label>类型</Label>
            <Select value={node.selector?.type} onValueChange={(value) => onSelectorTypeChange(node.id, value)}>
              <SelectTrigger className='w-full'>
                <SelectValue placeholder='选择 selector 类型' />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel>内置 Selector</SelectLabel>
                  {selectorOptions.options.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      <div className='flex flex-col'>
                        <span>{option.label}</span>
                        {option.description ? <span className='text-xs text-muted-foreground'>{option.description}</span> : null}
                      </div>
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          {selectorSchema && selectorSchema.properties ? (
            <div className='space-y-3'>
              {Object.entries(selectorSchema.properties).map(([key, schema]) => {
                const fieldPath = `nodes.${nodeIndex}.selector.${key}`
                const fieldErrors = selectorIssues.filter((issue) => issue.path === fieldPath)
                return (
                  <div key={key} className={cn(fieldErrors.length > 0 && "rounded-md border border-destructive/60 bg-destructive/5 p-2") }>
                    <PropertyValueField
                      name={key}
                      schema={schema as any}
                      value={(node.selector as any)?.[key]}
                      onChange={(value) => onSelectorValueChange(node.id, key, value)}
                    />
                    {fieldErrors.length > 0 ? (
                      <ul className='mt-1 space-y-1 text-xs text-destructive'>
                        {fieldErrors.map((issue, index) => (
                          <li key={index}>{issue.message}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                )
              })}
            </div>
          ) : (
            <div className='text-xs text-muted-foreground'>该 selector 无额外参数。</div>
          )}
        </CardContent>
      </Card>

      <Card className="w-full">
        <CardHeader>
          <CardTitle>Operators</CardTitle>
        </CardHeader>
        <CardContent className='space-y-3'>
          {node.operators.map((operator, index) => {
            const optionValue = determineOperatorValue(operator, operatorOptions.options)
            const schema = operatorSchemas[index]
            const issuesForOperator = operatorIssueMap[index] || []
            return (
              <div key={operator.id ?? index} className={cn("rounded-md border p-3 space-y-3", issuesForOperator.length > 0 && "border-destructive/60") }>
                <div className='flex items-center justify-between gap-3'>
                  <div className='space-y-1.5 flex-1'>
                    <Label>类型</Label>
                    <Select value={optionValue} onValueChange={(value) => onOperatorTypeChange(node.id, index, value)}>
                      <SelectTrigger className='w-full'>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectLabel>内置</SelectLabel>
                          {operatorOptions.options.filter((opt) => opt.group === "builtins").map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                          ))}
                        </SelectGroup>
                        <SelectGroup>
                          <SelectLabel>Rules</SelectLabel>
                          {operatorOptions.options.filter((opt) => opt.group === "rules").map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                          ))}
                        </SelectGroup>
                        <SelectGroup>
                          <SelectLabel>Behaviors</SelectLabel>
                          {operatorOptions.options.filter((opt) => opt.group === "behaviors").map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                  <Button variant='ghost' size='icon' onClick={() => onRemoveOperator(node.id, index)}>
                    <Trash2 className='h-4 w-4 text-destructive' />
                  </Button>
                </div>
                <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
                  <div className='space-y-1.5'>
                    <Label>操作 ID</Label>
                    <Input value={operator.id ?? ""} onChange={(event) => onOperatorValueChange(node.id, index, "id", event.target.value)} />
                  </div>
                  <div className='space-y-1.5'>
                    <Label>描述</Label>
                    <Input value={operator.desc ?? ""} onChange={(event) => onOperatorValueChange(node.id, index, "desc", event.target.value)} />
                  </div>
                </div>
                {schema && schema.properties ? (
                  <div className='space-y-3'>
                    {Object.entries(schema.properties).map(([key, propertySchema]) => {
                      const fieldPath = `nodes.${nodeIndex}.operators[${index}].${key}`
                      const fieldErrors = issuesForOperator.filter((issue) => issue.path === fieldPath)
                      return (
                        <div key={key} className={cn(fieldErrors.length > 0 && "rounded-md border border-destructive/60 bg-destructive/5 p-2") }>
                          <PropertyValueField
                            name={key}
                            schema={propertySchema as any}
                            value={(operator as any)[key]}
                            onChange={(value) => onOperatorValueChange(node.id, index, key, value)}
                          />
                          {fieldErrors.length > 0 ? (
                            <ul className='mt-1 space-y-1 text-xs text-destructive'>
                              {fieldErrors.map((issue, errIndex) => (
                                <li key={errIndex}>{issue.message}</li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className='text-xs text-muted-foreground'>无需额外参数。</div>
                )}
              </div>
            )
          })}
          <Button variant='outline' onClick={() => onAddOperator(node.id)}>新增 Operator</Button>
        </CardContent>
      </Card>

      <Card className={cn("w-full", converterIssues.length > 0 && "border-destructive/60") }>
        <CardHeader>
          <CardTitle className='flex items-center gap-2'>
            Converter
            {node.converter?.type ? <Badge variant='outline'>{node.converter.type}</Badge> : <Badge variant='secondary'>未配置</Badge>}
          </CardTitle>
        </CardHeader>
        <CardContent className='space-y-3'>
          <div className='space-y-1.5'>
            <Label>类型</Label>
            <Select value={node.converter?.type} onValueChange={(value) => onConverterTypeChange(node.id, value)}>
              <SelectTrigger className='w-full'>
                <SelectValue placeholder='选择 converter 类型' />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectLabel>可用 Converter</SelectLabel>
                  {converterOptions.options.map((option) => (
                    <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {node.converter?.type ? (
              <Button variant='link' size='sm' className='px-0 text-destructive' onClick={() => onConverterTypeChange(node.id, null)}>清除转换器</Button>
            ) : null}
          </div>
          {node.converter && converterSchema && converterSchema.properties ? (
            <div className='space-y-3'>
              {Object.entries(converterSchema.properties).map(([key, propertySchema]) => {
                const fieldPath = `nodes.${nodeIndex}.converter.${key}`
                const fieldErrors = converterIssues.filter((issue) => issue.path === fieldPath)
                return (
                  <div key={key} className={cn(fieldErrors.length > 0 && "rounded-md border border-destructive/60 bg-destructive/5 p-2") }>
                    <PropertyValueField
                      name={key}
                      schema={propertySchema as any}
                      value={(node.converter as any)[key]}
                      onChange={(value) => onConverterValueChange(node.id, key, value)}
                    />
                    {fieldErrors.length > 0 ? (
                      <ul className='mt-1 space-y-1 text-xs text-destructive'>
                        {fieldErrors.map((issue, errIndex) => (
                          <li key={errIndex}>{issue.message}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                )
              })}
            </div>
          ) : node.converter ? (
            <div className='text-xs text-muted-foreground'>该 converter 无额外参数。</div>
          ) : (
            <div className='text-xs text-muted-foreground'>尚未配置 converter。</div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function determineOperatorValue(operator: any, options: OperatorOption[]): string {
  if (operator.type === "rule" || operator.type === "behavior") {
    const canonical = typeof operator.name === "string" ? operator.name : ""
    const matched = options.find((option) => option.type === operator.type && option.value === canonical)
    return matched?.value ?? canonical
  }
  const matched = options.find((option) => option.group === "builtins" && option.type === operator.type)
  return matched?.value ?? `builtin:${operator.type}`
}
