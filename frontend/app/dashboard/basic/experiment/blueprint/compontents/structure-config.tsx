"use client"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip"
import { Building, Network, Settings, MapPin, Hash, ToggleLeft, HelpCircle, Loader2, ChevronDown, ChevronRight } from "lucide-react"
import { useState, useEffect, useCallback } from "react"
import apiClient from "@/app/dashboard/basic/lib/api/client"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Button } from "@/components/ui/button"

// Base interfaces for schema
interface Field {
  name: string
  label: string
  description: string
  type: string
  defaultValue?: any
  helpText?: string
  options?: Option[]
  subFields?: Field[]
}

interface Option {
  label: string
  value: string
  helpText?: string
  subFields?: Field[]
}

interface Schema {
  name: string
  description: string
  fields: Field[]
}

interface StructureConfigProps {
  structureType: string
  config: Record<string, any>
  onTypeChange: (type: string) => void
  onConfigChange: (config: Record<string, any>) => void
}

// 帮助提示组件
function HelpTooltip({ content }: { content: string }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <HelpCircle className="w-3 h-3 text-gray-400 hover:text-gray-600 cursor-help" />
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">
          <p className="text-xs">{content}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

// 深度获取/设置配置值的辅助函数
const getDeepValue = (obj: Record<string, any>, path: string[], defaultValue: any) => {
  let current = obj
  for (const key of path) {
    if (current === undefined || current === null) return defaultValue
    current = current[key]
  }
  return current ?? defaultValue
}

const setDeepValue = (obj: Record<string, any>, path: string[], value: any): Record<string, any> => {
  const newObj = JSON.parse(JSON.stringify(obj))
  let current = newObj
  for (let i = 0; i < path.length - 1; i++) {
    const key = path[i]
    if (current[key] === undefined || typeof current[key] !== "object" || current[key] === null) {
      current[key] = {}
    }
    current = current[key]
  }
  current[path[path.length - 1]] = value
  return newObj
}

// 根据 schema 生成默认配置
const generateDefaultConfig = (fields: Field[]): Record<string, any> => {
  const config: Record<string, any> = {}
  for (const field of fields) {
    if (field.type === "group" && field.subFields) {
      config[field.name] = generateDefaultConfig(field.subFields)
    } else if (field.type === "select" && field.options) {
      const defaultValue = field.defaultValue
      const defaultOption = field.options.find((opt) => opt.value === defaultValue)
      config[field.name] = {
        type: defaultValue,
        params: defaultOption?.subFields ? generateDefaultConfig(defaultOption.subFields) : {},
      }
    } else if (field.defaultValue !== undefined) {
      config[field.name] = field.defaultValue
    }
  }
  return config
}

export function StructureConfig({ structureType, config = {}, onTypeChange, onConfigChange }: StructureConfigProps) {
  const [schemas, setSchemas] = useState<Schema[]>([])
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    apiClient
      .get("/structures")
      .then((res) => {
        setSchemas(res)
      })
      .catch((err) => console.error("Failed to fetch structure schemas:", err))
      .finally(() => setIsLoading(false))
  }, [])

  const handleDeepChange = useCallback(
    (path: string[], value: any) => {
      const newConfig = setDeepValue(config, path, value)
      onConfigChange(newConfig)
    },
    [config, onConfigChange],
  )

  const handleTypeChange = (newType: string) => {
    const newSchema = schemas.find((s) => s.name === newType)
    if (newSchema) {
      const defaultConfig = generateDefaultConfig(newSchema.fields)
      onConfigChange(defaultConfig)
    }
    // Notify parent last, after config is prepared
    onTypeChange(newType)
  }

  const currentSchema = schemas.find((schema) => schema.name === structureType)

  const getFieldIcon = (type: string) => {
    switch (type) {
      case "array-number":
        return <MapPin className="w-3 h-3" />
      case "integer":
      case "number":
        return <Hash className="w-3 h-3" />
      case "boolean":
        return <ToggleLeft className="w-3 h-3" />
      case "select":
      case "group":
        return <Settings className="w-3 h-3" />
      default:
        return <Settings className="w-3 h-3" />
    }
  }

  const renderFields = (fields: Field[], pathPrefix: string[] = []) => {
    return fields.map((field) => {
      const currentPath = [...pathPrefix, field.name]
      const value = getDeepValue(config, currentPath, field.defaultValue)

      const fieldComponent = () => {
        switch (field.type) {
          case "array-number":
            const arrayValue = Array.isArray(value) ? value : field.defaultValue || []
            return (
              <div className="flex gap-2">
                {arrayValue.map((val: number, index: number) => (
                  <Input
                    key={index}
                    type="number"
                    step="any"
                    value={val}
                    onChange={(e) => {
                      const newArray = [...arrayValue]
                      newArray[index] = Number.parseFloat(e.target.value) || 0
                      handleDeepChange(currentPath, newArray)
                    }}
                    className="text-sm"
                    placeholder={index === 0 ? "经度" : "纬度"}
                  />
                ))}
              </div>
            )
          case "integer":
            return (
              <Input
                type="number"
                step="1"
                value={value}
                onChange={(e) =>
                  handleDeepChange(currentPath, Number.parseInt(e.target.value) || field.defaultValue)
                }
                className="text-sm max-w-xs"
              />
            )
          case "number":
            return (
              <Input
                type="number"
                step="any"
                value={value}
                onChange={(e) =>
                  handleDeepChange(currentPath, Number.parseFloat(e.target.value) || field.defaultValue)
                }
                className="text-sm max-w-xs"
              />
            )
          case "boolean":
            return (
              <div className="flex items-center space-x-2">
                <Switch checked={value} onCheckedChange={(checked) => handleDeepChange(currentPath, checked)} />
                <span className="text-sm text-gray-600">{value ? "是" : "否"}</span>
              </div>
            )
          case "select":
            const selectObject = getDeepValue(config, currentPath, { type: field.defaultValue, params: {} })
            const selectType = typeof selectObject === 'object' && selectObject !== null ? selectObject.type : selectObject
            const selectedOption = field.options?.find((opt) => opt.value === selectType)

            const handleSelectValueChange = (newType: string) => {
              const newSelectedOption = field.options?.find((opt) => opt.value === newType)
              const newParams =
                newSelectedOption?.subFields && newSelectedOption.subFields.length > 0
                  ? generateDefaultConfig(newSelectedOption.subFields)
                  : {}
              const newValue = {
                type: newType,
                params: newParams,
              }
              handleDeepChange(currentPath, newValue)
            }

            return (
              <div className="space-y-4">
                <Select value={selectType} onValueChange={handleSelectValueChange}>
                  <SelectTrigger className="max-w-xs">
                    <SelectValue placeholder={`选择${field.label}`} />
                  </SelectTrigger>
                  <SelectContent>
                    {field.options?.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedOption?.subFields && selectedOption.subFields.length > 0 && (
                  <Card className="bg-gray-50 border-gray-200 ml-4">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-sm flex items-center gap-2">{selectedOption.label} 参数</CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0">
                      <Collapsible defaultOpen={false} className="w-full">
                        <CollapsibleTrigger asChild>
                          <Button variant="ghost" size="sm" className="flex items-center justify-between w-full border rounded-md px-3 py-1 mb-2">
                            <span className="text-xs font-medium">
                              {selectedOption.subFields.length} 个配置参数
                            </span>
                            <span className="flex items-center text-xs text-gray-500">
                              点击展开/折叠
                            </span>
                          </Button>
                        </CollapsibleTrigger>
                        <CollapsibleContent>
                          <div className="space-y-4">
                            {renderFields(selectedOption.subFields, [...currentPath, "params"])}
                          </div>
                        </CollapsibleContent>
                      </Collapsible>
                    </CardContent>
                  </Card>
                )}
              </div>
            )
          case "group":
            return (
              <Card className="bg-gray-50 border-gray-200">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">{field.label} 组参数</CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  <Collapsible defaultOpen={false} className="w-full">
                    <CollapsibleTrigger asChild>
                      <Button variant="ghost" size="sm" className="flex items-center justify-between w-full border rounded-md px-3 py-1 mb-2">
                        <span className="text-xs font-medium">
                          {field.subFields?.length || 0} 个配置参数
                        </span>
                        <span className="flex items-center text-xs text-gray-500">
                          点击展开/折叠
                        </span>
                      </Button>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <div className="space-y-3">
                        {renderFields(field.subFields || [], currentPath)}
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                </CardContent>
              </Card>
            )
          default:
            return (
              <Input
                value={value}
                onChange={(e) => handleDeepChange(currentPath, e.target.value)}
                className="text-sm max-w-xs"
              />
            )
        }
      }

      return (
        <div key={field.name}>
          <div className="flex items-center gap-1 mb-2">
            <label className="text-xs font-medium flex items-center gap-1">
              {getFieldIcon(field.type)}
              {field.label}
            </label>
            <HelpTooltip content={field.helpText || field.description} />
          </div>
          {fieldComponent()}
        </div>
      )
    })
  }

  const getSchemaIcon = (schemaName: string) => {
    switch (schemaName) {
      case "City":
        return <Building className="w-4 h-4 text-blue-500" />
      case "Network":
        return <Network className="w-4 h-4 text-purple-500" />
      default:
        return <Settings className="w-4 h-4" />
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8 bg-gray-50 rounded-lg">
        <Loader2 className="w-6 h-6 animate-spin text-gray-400" />
        <p className="ml-2 text-sm text-gray-500">正在加载场景配置...</p>
      </div>
    )
  }

  return (
    <TooltipProvider>
      <div className="space-y-4">
        <div>
          <div className="flex items-center gap-1 mb-2">
            <label className="text-sm font-medium">场景类型</label>
            <HelpTooltip content="选择实验的空间结构类型。城市结构适合地理位置相关的实验，网络结构适合社交关系和信息传播实验。" />
          </div>
          <Select value={structureType} onValueChange={handleTypeChange}>
            <SelectTrigger className="max-w-xs">
              <SelectValue placeholder="选择Structure类型" />
            </SelectTrigger>
            <SelectContent>
              {schemas.map((schema) => (
                <SelectItem key={schema.name} value={schema.name}>
                  <div className="flex items-center gap-2">
                    {getSchemaIcon(schema.name)}
                    {schema.name}
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {currentSchema && (
          <div className="space-y-4 p-4 bg-gray-50 rounded-lg border">
            <div className="flex items-center gap-2">
              {getSchemaIcon(currentSchema.name)}
              <h4 className="text-sm font-semibold">{currentSchema.name} 配置</h4>
              <Badge variant="outline" className="text-xs">
                动态生成
              </Badge>
            </div>
            <p className="text-xs text-gray-600">{currentSchema.description}</p>
            <div className="space-y-4">{renderFields(currentSchema.fields)}</div>
          </div>
        )}

        {!structureType && !isLoading && (
          <div className="text-center py-6 text-gray-500 bg-gray-50 rounded-lg">
            <p className="text-sm">请先选择一个Structure类型以开始配置</p>
          </div>
        )}
      </div>
    </TooltipProvider>
  )
}
