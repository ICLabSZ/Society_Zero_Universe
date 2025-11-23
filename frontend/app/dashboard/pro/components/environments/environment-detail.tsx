/** @format */

"use client"

import { useEffect, useMemo, useState } from "react"
import type {
  EnvAssetDetail,
  EnvSchemaResponse,
  EnvTypesResponse,
} from "@/src/types/environments"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select"
import { PropertyValueField } from "@/app/dashboard/pro/components/agents/property-value-field"
import { SchemaEditor } from "@/app/dashboard/pro/components/agents/schema-editor"
import { validateWithAjv } from "@/app/dashboard/pro/lib/schema-validate"
import { useToast } from "@/hooks/use-toast"
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

type TabKey = "basic" | "config" | "state"

export function EnvironmentDetail({
  env,
  schemasByType,
  typeInfos,
  onChangeType,
  onUpdateMeta,
  onUpdateConfig,
  onUpdateStateSchema,
  savingStatus,
}: {
  env: EnvAssetDetail | null
  schemasByType: Record<string, EnvSchemaResponse>
  typeInfos: EnvTypesResponse
  onChangeType: (name: string, type: string) => void | Promise<void>
  onUpdateMeta: (name: string, field: string, value: unknown) => Promise<void>
  onUpdateConfig: (name: string, propertyPath: string, value: unknown) => Promise<void>
  onUpdateStateSchema: (
    name: string,
    updates: { properties: Record<string, unknown>; required: string[] }
  ) => Promise<void>
  savingStatus: Record<string, "idle" | "saving" | "saved" | "error">
}) {
  const schema = env ? schemasByType[env.type] : undefined
  const [configErrors, setConfigErrors] = useState<{ path: string; message: string }[]>([])
  const { toast } = useToast()
  const [activeTab, setActiveTab] = useState<TabKey>("basic")

  const [metaDraft, setMetaDraft] = useState({
    author: "",
    version: "1.0",
    description: "",
  })

  useEffect(() => {
    if (!env) {
      setMetaDraft({ author: "", version: "1.0", description: "" })
      return
    }
    setMetaDraft({
      author: env.author || "",
      version: env.version || "1.0",
      description: env.description || "",
    })
  }, [env?.author, env?.description, env?.name, env?.version])

  const commitMetaField = async (field: "author" | "version" | "description") => {
    if (!env) return
    const newValue = metaDraft[field]
    const origin = (env as any)[field] ?? (field === "version" ? "1.0" : "")
    if (newValue === origin) return
    try {
      await onUpdateMeta(env.name, field, newValue)
    } catch (error: any) {
      toast({
        variant: "destructive",
        description: error?.message || "更新失败，请重试",
      })
      setMetaDraft((prev) => ({ ...prev, [field]: origin }))
    }
  }

  const handleConfigChange = async (propName: string, newValue: unknown) => {
    if (!env || !schema?.config_schema) return
    const nextConfig = structuredClone(env.config ?? {})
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
  }

  const handleStateSchemaChange = async (properties: Record<string, unknown>, required: string[]) => {
    if (!env) return
    try {
      await onUpdateStateSchema(env.name, { properties, required })
    } catch (error: any) {
      toast({
        variant: "destructive",
        description: error?.message || "保存状态声明失败",
      })
    }
  }

  const statusLabel = (() => {
    if (!env) return null
    const status = savingStatus[env.name] ?? "idle"
    if (status === "idle") return null
    if (status === "saving") return <span className="text-xs text-muted-foreground">同步中...</span>
    if (status === "saved") return <span className="text-xs text-emerald-600">已保存</span>
    if (status === "error") return <span className="text-xs text-destructive">保存失败，请稍后重试</span>
    return null
  })()

  const typeOptions = useMemo(() => Object.values(typeInfos), [typeInfos])

  if (!env) {
    return <div className="h-full overflow-y-auto p-4 text-sm text-muted-foreground">未选择 Environment</div>
  }

  return (
    <div className="h-full flex flex-col">
      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as TabKey)}
        className="flex flex-1 flex-col"
      >
        <div className="border-b px-3 sm:px-4 py-3 flex items-center gap-3 overflow-x-auto">
          <TabsList>
            <TabsTrigger value="basic">基本信息</TabsTrigger>
            <TabsTrigger value="config">环境配置</TabsTrigger>
            <TabsTrigger value="state">额外状态声明</TabsTrigger>
          </TabsList>
          {statusLabel && <div className="ml-auto">{statusLabel}</div>}
        </div>

        <TabsContent
          value="basic"
          forceMount
          hidden={activeTab !== "basic"}
          className="flex flex-1 flex-col overflow-y-auto px-3 sm:px-6 py-4 sm:py-6 gap-4 data-[state=inactive]:hidden"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>名称</Label>
              <Input value={env.name} disabled />
            </div>
            <div className="space-y-1.5">
              <Label>作者</Label>
              <Input
                value={metaDraft.author}
                onChange={(e) => setMetaDraft((prev) => ({ ...prev, author: e.target.value }))}
                onBlur={() => void commitMetaField("author")}
              />
            </div>
            <div className="space-y-1.5">
              <Label>版本</Label>
              <Input
                value={metaDraft.version}
                onChange={(e) => setMetaDraft((prev) => ({ ...prev, version: e.target.value }))}
                onBlur={() => void commitMetaField("version")}
              />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <Label>描述</Label>
              <Textarea
                value={metaDraft.description}
                onChange={(e) => setMetaDraft((prev) => ({ ...prev, description: e.target.value }))}
                onBlur={() => void commitMetaField("description")}
                rows={4}
              />
            </div>
          </div>
        </TabsContent>

        <TabsContent
          value="config"
          forceMount
          hidden={activeTab !== "config"}
          className="flex flex-1 flex-col overflow-y-auto px-3 sm:px-6 py-4 sm:py-6 gap-4 data-[state=inactive]:hidden"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>环境类型</Label>
              <Select value={env.type} onValueChange={(v) => onChangeType(env.name, v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {typeOptions.map((t) => (
                    <SelectItem key={t.type} value={t.type}>{t.display_name}</SelectItem>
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

          {schema?.config_schema?.properties && (
            <div className="space-y-4">
              <div className="space-y-4">
                {Object.entries(schema.config_schema.properties).map(([propName, propSchema]) => (
                  <PropertyValueField
                    key={propName}
                    name={propName}
                    schema={propSchema as any}
                    value={env.config?.[propName]}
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
                      {configErrors.map((e, i) => (
                        <li key={i} className="text-xs">{e.path}: {e.message}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}
            </div>
          )}
        </TabsContent>

        <TabsContent
          value="state"
          forceMount
          hidden={activeTab !== "state"}
          className="flex flex-1 flex-col overflow-y-auto px-6 py-6 gap-3 data-[state=inactive]:hidden"
        >
          <div className="text-xs text-muted-foreground">仅声明扩展状态（不含内置运行态，如 posts/author_to_post_ids 等）。</div>
          <SchemaEditor
            properties={(env as any).state_schema?.properties || {}}
            required={(env as any).state_schema?.required || []}
            onChange={(properties, required) => void handleStateSchemaChange(properties, required)}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}
