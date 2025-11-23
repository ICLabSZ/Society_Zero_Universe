"use client"

import { useEffect, useMemo, useState } from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { getScheduleOverview } from "@/app/dashboard/pro/lib/api/schedules"
import type {
  ScheduleOverview,
  ScheduleOverviewActionMeta,
  ScheduleOverviewCapabilityMeta,
  ScheduleOverviewLogicFunction,
} from "@/src/types/schedules"
import { cn } from "@/lib/utils"

interface ScheduleOverviewContentProps {
  projectId: string
  scheduleName: string
}

export function ScheduleOverviewContent({
  projectId,
  scheduleName,
}: ScheduleOverviewContentProps) {
  const [overview, setOverview] = useState<ScheduleOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let mounted = true
    async function fetchOverview() {
      try {
        setLoading(true)
        setError(null)
        const data = await getScheduleOverview(projectId, scheduleName)
        if (mounted) {
          setOverview(data)
        }
      } catch (err: any) {
        const message = err?.message || "加载 Schedule Overview 失败"
        if (mounted) {
          setError(message)
        }
      } finally {
        if (mounted) {
          setLoading(false)
        }
      }
    }
    fetchOverview()
    return () => {
      mounted = false
    }
  }, [projectId, scheduleName])

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (error) {
    return (
      <Card className="border-destructive/40 bg-destructive/5">
        <CardHeader>
          <CardTitle>加载失败</CardTitle>
          <CardDescription>{error}</CardDescription>
        </CardHeader>
      </Card>
    )
  }

  if (!overview) {
    return null
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">
          {overview.schedule?.name ?? scheduleName}
        </h1>
        <p className="text-muted-foreground">
          {overview.schedule?.dependencies?.agent_set
            ? `依赖 Agent Set「${overview.schedule.dependencies.agent_set}」`
            : "未声明 Agent Set"}
        </p>
      </header>

      <Tabs defaultValue="summary">
        <TabsList>
          <TabsTrigger value="summary">总览</TabsTrigger>
          <TabsTrigger value="composition">构成</TabsTrigger>
          <TabsTrigger value="flow">流程</TabsTrigger>
        </TabsList>

        <TabsContent value="summary" className="mt-6">
          <SummaryTab overview={overview} />
        </TabsContent>

        <TabsContent value="composition" className="mt-6">
          <CompositionTab overview={overview} />
        </TabsContent>

        <TabsContent value="flow" className="mt-6">
          <FlowTab overview={overview} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function SummaryTab({ overview }: { overview: ScheduleOverview }) {
  const dependencies = overview.schedule?.dependencies
  const usage = overview.usage_analysis
  const usedCounts = useMemo(() => {
    return {
      actions: usage?.used_capabilities?.actions?.length ?? 0,
      fovs: usage?.used_capabilities?.fovs?.length ?? 0,
      rules: usage?.used_capabilities?.rules?.length ?? 0,
      behaviors: usage?.used_capabilities?.behaviors?.length ?? 0,
    }
  }, [usage])
  const unusedCounts = useMemo(() => {
    return {
      actions: usage?.unused_capabilities?.actions?.length ?? 0,
      fovs: usage?.unused_capabilities?.fovs?.length ?? 0,
      rules: usage?.unused_capabilities?.rules?.length ?? 0,
      behaviors: usage?.unused_capabilities?.behaviors?.length ?? 0,
    }
  }, [usage])

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>依赖资产</CardTitle>
          <CardDescription>Overview 解析出的 Schedule 依赖关系</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <InfoRow label="Agent Set" value={dependencies?.agent_set ?? "未声明"} />
          <InfoRow label="Environment" value={dependencies?.environment ?? "未声明"} />
          <div>
            <div className="text-sm font-medium text-foreground">Logic 模块</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {(dependencies?.logics ?? []).length > 0 ? (
                dependencies!.logics!.map((module) => (
                  <Badge key={module} variant="secondary">
                    {module}
                  </Badge>
                ))
              ) : (
                <span className="text-sm text-muted-foreground">无声明</span>
              )}
            </div>
          </div>
          <InfoRow
            label="节点数量"
            value={overview.schedule?.nodes_count?.toString() ?? "0"}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>能力使用概览</CardTitle>
          <CardDescription>
            静态推断的 FoV / Action / Rule / Behavior 使用概况
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <UsageStat title="Actions" used={usedCounts.actions} unused={unusedCounts.actions} />
            <UsageStat title="FoVs" used={usedCounts.fovs} unused={unusedCounts.fovs} />
            <UsageStat title="Rules" used={usedCounts.rules} unused={unusedCounts.rules} />
            <UsageStat
              title="Behaviors"
              used={usedCounts.behaviors}
              unused={unusedCounts.behaviors}
            />
          </div>
        </CardContent>
      </Card>

      <Card className="xl:col-span-2">
        <CardHeader>
          <CardTitle>节点流程摘要</CardTitle>
          <CardDescription>来自 schedule.nodes 及 usage_analysis.nodes_summary</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {(overview.usage_analysis?.nodes_summary ?? []).map((node) => (
            <div key={node.node_id ?? Math.random()} className="rounded-lg border p-4">
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="text-base font-semibold">
                  {node.node_id ?? "未命名节点"}
                </h3>
                {node.selector_type ? (
                  <Badge variant="outline">Selector: {node.selector_type}</Badge>
                ) : null}
              </div>
              <div className="mt-3 space-y-3">
                {node.operators?.map((op, index) => (
                  <div
                    key={op.id ?? `${node.node_id}-${op.type}-${index}`}
                    className="rounded-md border border-dashed p-3"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      <span className="text-foreground">
                        {op.type ?? "operator"}
                      </span>
                      {op.id ? (
                        <Badge variant="secondary">#{op.id}</Badge>
                      ) : null}
                    </div>
                    <OperatorDetails operator={op} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

function CompositionTab({ overview }: { overview: ScheduleOverview }) {
  const agentActions = overview.agents?.actions
  const env = overview.environment
  const logics = overview.logics ?? []

  return (
    <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Agent 类型</CardTitle>
            <CardDescription>统计同一类型的实例数量与 archetype</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {(overview.agents?.types ?? []).map((type) => (
              <div
                key={type.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed px-4 py-3"
              >
                <div className="space-y-1">
                  <div className="text-sm font-medium">{type.name ?? type.id}</div>
                  <div className="text-xs text-muted-foreground">
                    Archetype: {type.archetype ?? "unknown"}
                  </div>
                  {type.persona ? (
                    <div className="text-xs text-muted-foreground">
                      Persona: {type.persona}
                    </div>
                  ) : null}
                </div>
                <Badge variant="outline">{type.count ?? 0} 实例</Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Agent 状态字段</CardTitle>
            <CardDescription>整合 type.state_schema 与 environment.agent_managed_fields</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {(overview.agents?.state_schema?.all_fields ?? []).map((field, idx) => (
              <div
                key={`${field.name ?? "field"}-${idx}`}
                className="flex flex-col gap-1 rounded-lg border border-border/60 px-4 py-3"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{field.name ?? "未命名字段"}</span>
                  <Badge variant="secondary">{field.source === "environment" ? "Env" : "Type"}</Badge>
                  {field.type ? <Badge variant="outline">{field.type}</Badge> : null}
                  {field.type_id ? (
                    <Badge variant="outline">类型: {field.type_id}</Badge>
                  ) : null}
                </div>
                {field.description ? (
                  <p className="text-xs text-muted-foreground">{field.description}</p>
                ) : null}
                <div className="flex flex-wrap gap-2 text-[11px] text-muted-foreground">
                  {field.agent_visible === true ? <Badge variant="outline">agent_visible</Badge> : null}
                  {field.agent_editable === true ? <Badge variant="outline">agent_editable</Badge> : null}
                  {field.env_managed === true ? <Badge variant="outline">env_managed</Badge> : null}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Agent 动作能力</CardTitle>
            <CardDescription>按来源拆分 Memory / Environment / Logics</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 lg:grid-cols-3">
            <ActionList title="Memory" actions={agentActions?.from_memory ?? []} />
            <ActionList title="Environment" actions={agentActions?.from_environment ?? []} />
            <ActionList title="Logics" actions={agentActions?.from_logics ?? []} />
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Environment 配置概览</CardTitle>
            <CardDescription>
              {env?.display_name ?? env?.type ?? "未知环境"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {(env?.config?.key_fields ?? []).map((field) => (
              <div
                key={field.name}
                className="flex flex-col gap-1 rounded-md border border-dashed px-4 py-2 text-sm"
              >
                <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  <span>{field.name}</span>
                  {field.json_type ? (
                    <Badge variant="outline">{field.json_type}</Badge>
                  ) : null}
                </div>
                {field.description ? (
                  <p className="text-xs text-muted-foreground">{field.description}</p>
                ) : null}
                {field.current_value !== undefined ? (
                  <p className="text-xs text-muted-foreground">
                    当前值:{" "}
                    <span className="font-mono">
                      {formatValue(field.current_value)}
                    </span>
                  </p>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Environment 状态字段</CardTitle>
            <CardDescription>包含显式声明与 builtin_state_fields</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {(env?.state_schema?.all_fields ?? []).map((field, idx) => (
              <div
                key={`${field.name ?? "env-field"}-${idx}`}
                className="rounded-md border px-4 py-3"
              >
                <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  <span>{field.name ?? "未命名字段"}</span>
                  {field.type ? <Badge variant="outline">{field.type}</Badge> : null}
                  <Badge variant="secondary">
                    {field.source === "builtin" ? "内置" : "声明"}
                  </Badge>
                </div>
                {field.description ? (
                  <p className="mt-1 text-xs text-muted-foreground">{field.description}</p>
                ) : null}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Environment 能力</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <CapabilityGroup
              title="Actions"
              capabilities={env?.capabilities?.actions ?? []}
            />
            <CapabilityGroup
              title="FoVs"
              capabilities={env?.capabilities?.fovs ?? []}
            />
            <CapabilityGroup
              title="Rules"
              capabilities={env?.capabilities?.rules ?? []}
            />
            <CapabilityGroup
              title="Behaviors"
              capabilities={env?.capabilities?.behaviors ?? []}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Logic 模块</CardTitle>
            <CardDescription>按模块列出 Rule / Behavior / Action / FoV / Selector</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {logics.map((module, index) => (
              <div key={module.module_name ?? index} className="space-y-2 rounded-lg border p-4">
                <div className="flex flex-col">
                  <span className="text-sm font-semibold">
                    {module.display_name ?? module.module_name ?? "未命名模块"}
                  </span>
                  {module.module_name ? (
                    <span className="text-xs text-muted-foreground">
                      {module.module_name}
                    </span>
                  ) : null}
                </div>
                <LogicFunctionList title="Rules" functions={module.functions?.rules ?? []} />
                <LogicFunctionList title="Behaviors" functions={module.functions?.behaviors ?? []} />
                <LogicFunctionList title="Actions" functions={module.functions?.actions ?? []} />
                <LogicFunctionList title="FoVs" functions={module.functions?.fovs ?? []} />
                <LogicFunctionList
                  title="Selectors"
                  functions={module.functions?.selectors ?? []}
                />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function FlowTab({ overview }: { overview: ScheduleOverview }) {
  const usage = overview.usage_analysis
  const unused = usage?.unused_capabilities

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>节点执行详情</CardTitle>
          <CardDescription>结合 selector 与 operator，预览静态使用关系</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {(usage?.nodes_summary ?? []).map((node, index) => (
            <div key={node.node_id ?? index} className="rounded-md border px-4 py-4">
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="text-base font-semibold">{node.node_id ?? `节点 ${index + 1}`}</h3>
                {node.selector_type ? (
                  <Badge variant="outline">{node.selector_type}</Badge>
                ) : null}
              </div>
              <div className="mt-4 space-y-3">
                {node.operators?.map((op, opIndex) => (
                  <div
                    key={op.id ?? `${node.node_id}-${op.type}-${opIndex}`}
                    className="rounded-lg border border-dashed px-4 py-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center gap-2 font-medium">
                      <span>{op.type ?? "operator"}</span>
                      {op.id ? <Badge variant="secondary">#{op.id}</Badge> : null}
                    </div>
                    <OperatorDetails operator={op} condensed />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>未使用的能力提醒</CardTitle>
          <CardDescription>静态未匹配到的能力，便于排查冗余或遗漏</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <UnusedCapabilityGroup
            title="Actions"
            capabilities={unused?.actions ?? []}
          />
          <UnusedCapabilityGroup
            title="FoVs"
            capabilities={unused?.fovs ?? []}
          />
          <UnusedCapabilityGroup
            title="Rules"
            capabilities={unused?.rules ?? []}
          />
          <UnusedCapabilityGroup
            title="Behaviors"
            capabilities={unused?.behaviors ?? []}
          />
        </CardContent>
      </Card>
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium text-foreground">{value}</span>
    </div>
  )
}

function UsageStat({
  title,
  used,
  unused,
}: {
  title: string
  used: number
  unused: number
}) {
  const total = used + unused
  return (
    <div className="flex flex-col gap-1 rounded-md border px-4 py-3">
      <div className="text-sm font-medium">{title}</div>
      <div className="text-xs text-muted-foreground">共 {total}</div>
      <div className="mt-2 flex items-center gap-4 text-xs">
        <span className="text-emerald-600 dark:text-emerald-400">已使用 {used}</span>
        <span className="text-muted-foreground">未使用 {unused}</span>
      </div>
    </div>
  )
}

function ActionList({ title, actions }: { title: string; actions: ScheduleOverviewActionMeta[] }) {
  return (
    <div className="space-y-2">
      <div className="text-sm font-semibold">{title}</div>
      <div className="space-y-2 rounded-lg border p-3">
        {actions.length === 0 ? (
          <p className="text-xs text-muted-foreground">暂无动作</p>
        ) : (
          actions.map((action, index) => (
            <div key={action.canonical_id ?? index} className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                <span>{action.name ?? action.canonical_id ?? "未命名动作"}</span>
                {action.tags?.map((tag) => (
                  <Badge key={tag} variant="outline">
                    {tag}
                  </Badge>
                ))}
              </div>
              {action.description ? (
                <p className="text-xs text-muted-foreground">{action.description}</p>
              ) : null}
            </div>
          ))
        )}
      </div>
    </div>
  )
}

function CapabilityGroup({
  title,
  capabilities,
}: {
  title: string
  capabilities: ScheduleOverviewCapabilityMeta[]
}) {
  return (
    <div>
      <div className="text-sm font-semibold">{title}</div>
      <div className="mt-2 space-y-2 rounded-md border border-dashed p-3">
        {capabilities.length === 0 ? (
          <p className="text-xs text-muted-foreground">暂无能力</p>
        ) : (
          capabilities.map((cap, index) => (
            <div key={cap.canonical_id ?? index} className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                <span>{cap.name ?? cap.canonical_id ?? "未命名能力"}</span>
                {cap.tags?.map((tag) => (
                  <Badge key={tag} variant="outline">
                    {tag}
                  </Badge>
                ))}
              </div>
              {cap.description ? (
                <p className="text-xs text-muted-foreground">{cap.description}</p>
              ) : null}
            </div>
          ))
        )}
      </div>
    </div>
  )
}

function LogicFunctionList({
  title,
  functions,
}: {
  title: string
  functions: ScheduleOverviewLogicFunction[]
}) {
  if (!functions.length) {
    return null
  }
  return (
    <div className="space-y-1">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </div>
      <div className="space-y-1">
        {functions.map((fn, index) => (
          <div key={fn.canonical_id ?? index} className="flex flex-wrap items-center gap-2 text-sm">
            <span>{fn.name ?? fn.canonical_id ?? "未命名函数"}</span>
            {fn.tags?.map((tag) => (
              <Badge key={tag} variant="outline">
                {tag}
              </Badge>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function OperatorDetails({
  operator,
  condensed = false,
}: {
  operator: {
    uses_fovs?: string[]
    uses_actions?: string[]
    actions_unrestricted?: boolean
    action_tags?: string[]
    function_ref?: string
  }
  condensed?: boolean
}) {
  const hasFovs = (operator.uses_fovs ?? []).length > 0
  const hasActions = (operator.uses_actions ?? []).length > 0
  const actionTags = operator.action_tags ?? []

  return (
    <div className={cn("mt-2 space-y-2 text-xs text-muted-foreground", condensed && "mt-1")}>
      {operator.actions_unrestricted ? (
        <div className="flex items-center gap-2">
          <Badge variant="outline">未限制动作</Badge>
          <span>该节点向 LLM 暴露了全部可用动作</span>
        </div>
      ) : null}
      {actionTags.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>Action tags:</span>
          {actionTags.map((tag) => (
            <Badge key={tag} variant="outline">
              {tag}
            </Badge>
          ))}
        </div>
      ) : null}
      {hasActions ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>可用 Actions:</span>
          {operator.uses_actions!.map((action) => (
            <Badge key={action} variant="secondary">
              {action}
            </Badge>
          ))}
        </div>
      ) : null}
      {hasFovs ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>FoVs:</span>
          {operator.uses_fovs!.map((fov) => (
            <Badge key={fov} variant="secondary">
              {fov}
            </Badge>
          ))}
        </div>
      ) : null}
      {operator.function_ref ? (
        <div>
          <span>引用: {operator.function_ref}</span>
        </div>
      ) : null}
    </div>
  )
}

function UnusedCapabilityGroup({
  title,
  capabilities,
}: {
  title: string
  capabilities: ScheduleOverviewCapabilityMeta[]
}) {
  return (
    <div className="space-y-2">
      <div className="text-sm font-semibold">{title}</div>
      <div className="flex flex-wrap gap-2">
        {capabilities.length === 0 ? (
          <span className="text-xs text-muted-foreground">全部已使用</span>
        ) : (
          capabilities.map((cap, index) => (
            <Badge key={cap.canonical_id ?? index} variant="outline">
              {cap.name ?? cap.canonical_id ?? "未命名"}
            </Badge>
          ))
        )}
      </div>
    </div>
  )
}

function formatValue(value: unknown): string {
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
