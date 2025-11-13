/** @format */

"use client"

import { Container } from "lucide-react"

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import type {
  EnvAssetDetail,
  EnvAssetSummary,
  EnvSchemaResponse,
  EnvTypeInfo,
  EnvTypesResponse,
} from "@/src/types/environments"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Skeleton } from "@/components/ui/skeleton"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { PropertyValueField } from "@/app/dashboard/pro/components/agents/property-value-field"
import { SchemaEditor } from "@/app/dashboard/pro/components/agents/schema-editor"
import { validateWithAjv } from "@/app/dashboard/pro/lib/schema-validate"
import { useToast } from "@/hooks/use-toast"

type SavingState = "idle" | "saving" | "saved" | "error"

type EnrichedEnv = EnvAssetSummary & {
  type_display: string
  type_desc: string
}

interface EnvironmentCardProps {
  env: EnrichedEnv
  detail?: EnvAssetDetail
  schema?: EnvSchemaResponse
  typeOptions: EnvTypeInfo[]
  savingState: SavingState
  isDetailLoading: boolean
  fetchDetail: () => void
  onSelect?: (name: string) => void | Promise<unknown>
  onChangeType: (name: string, type: string) => void | Promise<void>
  onUpdateMeta: (name: string, field: string, value: unknown) => Promise<void>
  onUpdateConfig: (name: string, propertyPath: string, value: unknown) => Promise<void>
  onUpdateStateSchema: (
    name: string,
    updates: { properties: Record<string, unknown>; required: string[] }
  ) => Promise<void>
}

const statusLabel = (state: SavingState): ReactNode => {
  if (state === "idle") return null
  if (state === "saving") {
    return <span className="text-xs text-muted-foreground">同步中...</span>
  }
  if (state === "saved") {
    return <span className="text-xs text-emerald-600">已保存</span>
  }
  if (state === "error") {
    return <span className="text-xs text-destructive">保存失败，请稍后重试</span>
  }
  return null
}

function EnvironmentCard({
  env,
  detail,
  schema,
  typeOptions,
  savingState,
  isDetailLoading,
  fetchDetail,
  onSelect,
  onChangeType,
  onUpdateMeta,
  onUpdateConfig,
  onUpdateStateSchema,
}: EnvironmentCardProps) {
  const { toast } = useToast()
  const [metaDraft, setMetaDraft] = useState({
    author: env.author || "",
    version: env.version || "1.0",
    description: env.description || "",
  })
  const [configErrors, setConfigErrors] = useState<{ path: string; message: string }[]>([])
  const [openSections, setOpenSections] = useState<string[]>(["basic"])
  const fetchDetailRef = useRef(fetchDetail)

  useEffect(() => {
    fetchDetailRef.current = fetchDetail
  }, [fetchDetail])

  useEffect(() => {
    setMetaDraft({
      author: detail?.author || env.author || "",
      version: detail?.version || env.version || "1.0",
      description: detail?.description || env.description || "",
    })
  }, [
    detail?.author,
    detail?.description,
    detail?.version,
    env.author,
    env.description,
    env.version,
    env.name,
  ])

  useEffect(() => {
    if (!detail && (openSections.includes("config") || openSections.includes("state"))) {
      fetchDetailRef.current()
    }
  }, [detail, openSections])

  const commitMetaField = useCallback(
    async (field: "author" | "version" | "description") => {
      const newValue = metaDraft[field]
      const origin =
        (detail as any)?.[field] ??
        (env as any)[field] ??
        (field === "version" ? "1.0" : "")
      if (newValue === origin) {
        return
      }
      try {
        await onUpdateMeta(env.name, field, newValue)
      } catch (error: any) {
        toast({
          variant: "destructive",
          description: error?.message || "更新失败，请重试",
        })
        setMetaDraft((prev) => ({ ...prev, [field]: origin }))
      }
    },
    [detail, env, metaDraft, onUpdateMeta, toast]
  )

  const handleConfigChange = useCallback(
    async (propName: string, newValue: unknown) => {
      if (!schema?.config_schema) return
      const sourceConfig = detail?.config ?? {}
      const nextConfig = structuredClone(sourceConfig)
      if (newValue === undefined) {
        delete nextConfig[propName]
      } else {
        nextConfig[propName] = newValue
      }
      const result = await validateWithAjv(nextConfig, schema.config_schema as any)
      if (!result.valid) {
        setConfigErrors(result.errors)
        toast({
          variant: "destructive",
          description: "配置不符合 Schema 要求，请检查提示",
        })
        return
      }
      setConfigErrors([])
      try {
        await onUpdateConfig(env.name, propName, newValue)
      } catch (error: any) {
        toast({
          variant: "destructive",
          description: error?.message || "保存配置失败",
        })
      }
    },
    [detail?.config, env.name, onUpdateConfig, schema?.config_schema, toast]
  )

  const handleStateSchemaChange = useCallback(
    async (properties: Record<string, unknown>, required: string[]) => {
      try {
        await onUpdateStateSchema(env.name, { properties, required })
      } catch (error: any) {
        toast({
          variant: "destructive",
          description: error?.message || "保存状态声明失败",
        })
      }
    },
    [env.name, onUpdateStateSchema, toast]
  )

  const handleSectionChange = useCallback(
    (values: string[]) => {
      setOpenSections(values)
      if (!detail && (values.includes("config") || values.includes("state"))) {
        fetchDetailRef.current()
      }
    },
    [detail]
  )

  const handleSelect = () => {
    if (!onSelect) return
    void onSelect(env.name)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!onSelect) return
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      void onSelect(env.name)
    }
  }

  const detailAvailable = Boolean(detail)
  const status = statusLabel(savingState)

  return (
    <div
      className="flex flex-col"
    >
      <div className="flex items-center justify-end p-1">
      {status && <div>{status}</div>}
    </div>

      <div className="mt-4 pr-1">
        <Accordion
          type="multiple"
          value={openSections}
          onValueChange={handleSectionChange}
          className="space-y-2"
        >
        <AccordionItem value="basic" className="border border-border/60 rounded-md bg-card">
          <AccordionTrigger className="flex items-center justify-center gap-3 px-3 py-2">
            <span className="text-sm font-medium text-foreground">基础信息</span>
          </AccordionTrigger>
          <AccordionContent className="space-y-4 border-t border-border/60 bg-background/80 px-4 py-4 text-sm">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label>名称</Label>
                <Input value={env.name} disabled />
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label>描述</Label>
                <Textarea
                  value={metaDraft.description}
                  onChange={(e) =>
                    setMetaDraft((prev) => ({ ...prev, description: e.target.value }))
                  }
                  onBlur={() => void commitMetaField("description")}
                  rows={4}
                />
              </div>
            </div>
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="config" className="border border-border/60 rounded-md bg-muted">
          <AccordionTrigger className="flex items-center justify-center gap-3 px-3 py-2">
            <span className="text-sm font-medium text-foreground">环境配置</span>
          </AccordionTrigger>
          <AccordionContent className="space-y-4 border-t border-border/60 bg-background/80 px-4 py-4 text-sm">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label>环境类型</Label>
                <Select
                  value={env.type}
                  onValueChange={(value) => void onChangeType(env.name, value)}
                >
                  <SelectTrigger className="bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {typeOptions.map((t) => (
                      <SelectItem key={t.type} value={t.type}>
                        {t.display_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {schema?.description && (
                  <div className="text-xs text-muted-foreground mt-1">{schema.description}</div>
                )}
              </div>
              <div className="space-y-1.5">
                <Label>类型标识</Label>
                <Input value={env.type} disabled />
              </div>
            </div>

            {schema?.config_schema?.properties ? (
              detailAvailable ? (
                <div className="space-y-4">
                  <div className="space-y-4">
                    {Object.entries(schema.config_schema.properties).map(([propName, propSchema]) => (
                      <PropertyValueField
                        key={propName}
                        name={propName}
                        schema={propSchema as any}
                        value={detail?.config?.[propName]}
                        onChange={(newValue) => void handleConfigChange(propName, newValue)}
                        level={0}
                      />
                    ))}
                  </div>
                  {configErrors.length > 0 && (
                    <Alert variant="destructive">
                      <AlertTitle>配置校验失败</AlertTitle>
                      <AlertDescription>
                        <ul className="list-disc list-inside space-y-1">
                          {configErrors.map((e, index) => (
                            <li key={index} className="text-xs">
                              {e.path}: {e.message}
                            </li>
                          ))}
                        </ul>
                      </AlertDescription>
                    </Alert>
                  )}
                </div>
              ) : isDetailLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : (
                <p className="text-xs text-muted-foreground">展开后将自动加载环境配置。</p>
              )
            ) : (
              <p className="text-xs text-muted-foreground">当前环境类型暂无配置 Schema。</p>
            )}
          </AccordionContent>
        </AccordionItem>

        <AccordionItem value="state" className="border border-border/60 rounded-md bg-card">
          <AccordionTrigger className="flex items-center justify-center gap-3 px-3 py-2">
            <span className="text-sm font-medium text-foreground">额外状态声明</span>
          </AccordionTrigger>
          <AccordionContent className="space-y-3 border-t border-border/60 bg-background/80 px-4 py-4 text-sm">
            <div className="text-xs text-muted-foreground">
              仅声明扩展状态（不含内置运行态，如 posts/author_to_post_ids 等）。
            </div>
            {detailAvailable ? (
              <SchemaEditor
                properties={(detail as any).state_schema?.properties || {}}
                required={(detail as any).state_schema?.required || []}
                onChange={(properties, required) =>
                  void handleStateSchemaChange(properties, required)
                }
              />
            ) : isDetailLoading ? (
              <Skeleton className="h-24 w-full" />
            ) : (
              <p className="text-xs text-muted-foreground">展开后将自动加载状态声明。</p>
            )}
          </AccordionContent>
        </AccordionItem>
        </Accordion>
      </div>
    </div>
  )
}

export function EnvironmentsList({
  envs,
  typeInfos,
  schemasByType,
  savingStatus,
  isLoading,
  envDetailsMap,
  onEnsureDetail,
  onSelect,
  onChangeType,
  onUpdateMeta,
  onUpdateConfig,
  onUpdateStateSchema,
}: {
  envs: EnvAssetSummary[]
  typeInfos: EnvTypesResponse
  schemasByType: Record<string, EnvSchemaResponse>
  savingStatus: Record<string, SavingState>
  isLoading: boolean
  envDetailsMap?: Map<string, EnvAssetDetail>
  onEnsureDetail?: (name: string) => void | Promise<unknown>
  onSelect?: (name: string) => void | Promise<unknown>
  onChangeType: (name: string, type: string) => void | Promise<void>
  onUpdateMeta: (name: string, field: string, value: unknown) => Promise<void>
  onUpdateConfig: (name: string, propertyPath: string, value: unknown) => Promise<void>
  onUpdateStateSchema: (
    name: string,
    updates: { properties: Record<string, unknown>; required: string[] }
  ) => Promise<void>
}) {
  const enriched = useMemo<EnrichedEnv[]>(
    () =>
      envs
        .filter((env) => env.name)
        .map((env) => ({
          ...env,
          type_display: typeInfos[env.type]?.display_name || env.type,
          type_desc: typeInfos[env.type]?.description || "",
        })),
    [envs, typeInfos]
  )

  const typeOptions = useMemo<EnvTypeInfo[]>(() => Object.values(typeInfos), [typeInfos])
  const hasItems = Array.isArray(envs) && envs.length > 0
  const [loadingDetails, setLoadingDetails] = useState<Record<string, boolean>>({})
  const [activeEnvName, setActiveEnvName] = useState<string | null>(null)

  useEffect(() => {
    if (!activeEnvName && enriched.length > 0) {
      setActiveEnvName(enriched[0].name)
    }
  }, [enriched, activeEnvName])

  const ensureDetail = useCallback(
    async (name: string) => {
      if (!onEnsureDetail) return
      if (envDetailsMap?.has(name)) return
      setLoadingDetails((prev) => ({ ...prev, [name]: true }))
      try {
        await onEnsureDetail(name)
      } finally {
        setLoadingDetails((prev) => ({ ...prev, [name]: false }))
      }
    },
    [envDetailsMap, onEnsureDetail]
  )

  const renderLoadingSkeleton = () => (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 3 }).map((_, index) => (
        <Skeleton key={index} className="h-52 rounded-lg" />
      ))}
    </div>
  )

  return (
    <div className="h-full flex flex-col p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold">模拟空间</h2>
          <p className="text-muted-foreground text-sm">
            配置实验所在模拟空间
          </p>
        </div>
      </div>

      {/* Environment Selector */}
      {hasItems && (
        (() => {
          const env = enriched.find((e) => e.name === activeEnvName)
          if (!env) return null
          return (
            <div className="flex flex-col md:flex-row md:items-center gap-4 mb-6 pt-2">
              <Label htmlFor="environment-selector" className="text-sm font-medium whitespace-nowrap">当前模拟空间:</Label>
              <Select value={activeEnvName ?? ""} onValueChange={setActiveEnvName}>
                <SelectTrigger className="w-full md:w-[300px]">
                  <SelectValue placeholder="选择一个环境..." />
                </SelectTrigger>
                <SelectContent>
                  {enriched.map((env) => (
                    <SelectItem key={env.id} value={env.name}>
                      {env.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="text-sm text-muted-foreground flex-1">
                {env.type_desc || `${env.type_display} 环境类型`}
              </div>
            </div>
          )
        })()
      )}

      <div className="flex-1 space-y-4">
        {!hasItems && isLoading ? (
          renderLoadingSkeleton()
        ) : hasItems && activeEnvName ? (
          (() => {
            const env = enriched.find((e) => e.name === activeEnvName)
            if (!env) return null

            const detail = envDetailsMap?.get(env.name)
            const isDetailLoading = !!loadingDetails[env.name] && !detail
            return (
              <div className="h-full overflow-auto pb-6">
                <EnvironmentCard
                  key={env.id}
                  env={env}
                  detail={detail}
                  schema={schemasByType[env.type]}
                  typeOptions={typeOptions}
                  savingState={savingStatus[env.name] ?? "idle"}
                  isDetailLoading={isDetailLoading}
                  fetchDetail={() => void ensureDetail(env.name)}
                  onSelect={onSelect}
                  onChangeType={onChangeType}
                  onUpdateMeta={onUpdateMeta}
                  onUpdateConfig={onUpdateConfig}
                  onUpdateStateSchema={onUpdateStateSchema}
                />
              </div>
            )
          })()
        ) : (
          <div className="flex h-full items-center justify-center">
            <div className="flex flex-col items-center text-center p-8 max-w-md space-y-6">
              <div className="text-muted-foreground/50">
                <Container size={64} />
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-semibold">暂无可用模拟空间</h2>
                <p className="text-muted-foreground text-sm">
                  与AI沟通一下吧
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
