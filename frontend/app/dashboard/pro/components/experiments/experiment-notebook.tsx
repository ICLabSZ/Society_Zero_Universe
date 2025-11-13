"use client"

import { useEffect, useMemo, useState } from "react"
import { createExperimentsAPI, type ExperimentNotebookAsset } from "@/app/dashboard/pro/lib/api/experiments"
import {
  buildNotebookViewModel,
  type ExperimentNotebookViewModel,
} from "@/app/dashboard/pro/lib/transformers/experiment-notebook-transformer"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Download, Users } from "lucide-react"
import type { ExperimentNotebook as NotebookData } from "@/src/types/experiment-notebook"

interface ExperimentNotebookProps {
  projectId?: string
  experimentId?: string
  initialNotebook?: NotebookData
  compact?: boolean
  showTechnicalDetails?: boolean
}

type AssetState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "loaded"; asset: ExperimentNotebookAsset; expanded: boolean }
  | { status: "error"; message: string }

export function ExperimentNotebook({
  projectId,
  experimentId,
  initialNotebook,
  compact = false,
  showTechnicalDetails = true,
}: ExperimentNotebookProps) {
  const enableRemote = Boolean(projectId && experimentId)
  const [viewModel, setViewModel] = useState<ExperimentNotebookViewModel | null>(
    initialNotebook ? buildNotebookViewModel(initialNotebook) : null
  )
  const [loading, setLoading] = useState(!initialNotebook || enableRemote)
  const [error, setError] = useState<string | null>(null)
  const [assetStates, setAssetStates] = useState<Record<string, AssetState>>({})
  const [isExporting, setIsExporting] = useState(false)

  const api = useMemo(() => {
    if (!projectId) return null
    return createExperimentsAPI(projectId)
  }, [projectId])

  useEffect(() => {
    if (initialNotebook) {
      setViewModel(buildNotebookViewModel(initialNotebook))
      setLoading(false)
      setError(null)
    }
  }, [initialNotebook])

  useEffect(() => {
    if (!enableRemote || !api || !experimentId) {
      setLoading((prev) => (initialNotebook ? false : prev))
      if (!initialNotebook && !enableRemote) {
        setError("缺少实验标识，无法加载记录本。")
      }
      return
    }

    let mounted = true
    async function load() {
      try {
        setLoading(true)
        setError(null)
        setViewModel(null)
        setAssetStates({})
        const notebook = await api.getNotebookSummary(experimentId)
        if (!mounted) return
        setViewModel(buildNotebookViewModel(notebook))
      } catch (err: any) {
        if (!mounted) return
        setError(err?.message ?? "加载实验记录本失败")
      } finally {
        if (mounted) {
          setLoading(false)
        }
      }
    }
    void load()
    return () => {
      mounted = false
    }
  }, [api, experimentId, enableRemote, initialNotebook])

  const handleToggleAsset = async (key: string) => {
    const current = assetStates[key]
    if (current?.status === "loaded") {
      setAssetStates((prev) => ({
        ...prev,
        [key]: { ...current, expanded: !current.expanded },
      }))
      return
    }
    if (current?.status === "loading") {
      return
    }
    if (!enableRemote || !api || !experimentId) {
      return
    }
    setAssetStates((prev) => {
      if (prev[key]?.status === "loaded") {
        return prev
      }
      return { ...prev, [key]: { status: "loading" } }
    })
    try {
      const asset = await api.getNotebookAsset(experimentId, key)
      setAssetStates((prev) => ({
        ...prev,
        [key]: { status: "loaded", asset, expanded: true },
      }))
    } catch (err: any) {
      setAssetStates((prev) => ({
        ...prev,
        [key]: { status: "error", message: err?.message ?? "加载失败" },
      }))
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full" />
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

  if (!viewModel) {
    return null
  }

  const convertToMarkdown = (vm: ExperimentNotebookViewModel, states: Record<string, AssetState>): string => {
    const lines: string[] = []

    // 标题和描述
    lines.push(`# ${vm.summary.title}`)
    lines.push("")
    if (vm.summary.description) {
      lines.push(vm.summary.description)
      lines.push("")
    }
    if (vm.summary.createdAtDisplay) {
      lines.push(`**创建时间**: ${vm.summary.createdAtDisplay}`)
      lines.push("")
    }

    // 试运行信息
    if (vm.trailRun) {
      lines.push("## 🧪 试运行信息")
      lines.push("")
      lines.push(`- 原始人数：${vm.trailRun.originalAgentCount ?? "未知"}`)
      lines.push(`- 缩减后人数：${vm.trailRun.reducedAgentCount ?? "未知"}`)
      if (vm.trailRun.exceedLimit) {
        lines.push("- ⚠️ 超过试运行人数上限")
      }
      if (vm.trailRun.requiredAgentIds.length > 0) {
        lines.push(`- 强制保留：${vm.trailRun.requiredAgentIds.join(", ")}`)
      }
      lines.push("")
    }

    // 参与角色
    lines.push("## 参与角色")
    lines.push("")
    lines.push(`共 ${vm.participants.totalCount} 人`)
    lines.push("")
    vm.participants.groups.forEach((group) => {
      lines.push(`### ${group.icon} ${group.label} (${group.count}人)`)
      lines.push("")
      if (group.description) {
        lines.push(group.description)
        lines.push("")
      }
      if (group.persona) {
        lines.push("**角色人设**:")
        lines.push("")
        lines.push(group.persona)
        lines.push("")
      }
      if (group.examples.length > 0) {
        lines.push(`**例如**: ${group.examples.join("、")}`)
        lines.push("")
      }
    })

    // 环境设置
    lines.push("## 环境设置")
    lines.push("")
    lines.push(`**环境名称**: ${vm.environment.name}`)
    lines.push("")
    if (vm.environment.description) {
      lines.push(vm.environment.description)
      lines.push("")
    }

    if (vm.environment.keyConfig.length > 0) {
      lines.push("### 关键配置")
      lines.push("")
      vm.environment.keyConfig.forEach((item) => {
        lines.push(`- **${item.name}**: ${item.value || "—"}`)
      })
      lines.push("")
    }

    if (vm.environment.initialState && Object.keys(vm.environment.initialState).length > 0) {
      lines.push("### 初始状态")
      lines.push("")
      lines.push("```json")
      lines.push(JSON.stringify(vm.environment.initialState, null, 2))
      lines.push("```")
      lines.push("")
    }

    // 实验流程
    lines.push("## 实验流程")
    lines.push("")
    if (vm.workflow.summary && vm.workflow.summary.length > 0) {
      lines.push(`每轮包括：${vm.workflow.summary.join(" → ")}`)
      lines.push("")
    }

    vm.workflow.steps.forEach((step) => {
      lines.push(`### 第 ${step.stepNumber} 步：${step.title}`)
      lines.push("")
      lines.push(`- **参与对象**: ${step.participants}`)
      lines.push(`- **执行动作**: ${step.action}`)
      if (step.detail) {
        lines.push(`- **详情**: ${step.detail}`)
      }
      lines.push("")
    })

    // 技术细节
    if (vm.technical.available_assets.length > 0) {
      lines.push("## 技术细节")
      lines.push("")
      vm.technical.available_assets.forEach((asset) => {
        lines.push(`### ${asset.label}`)
        lines.push("")
        lines.push(`**路径**: \`${asset.path}\``)
        lines.push("")
        lines.push(`**格式**: ${asset.format.toUpperCase()}`)
        lines.push("")

        // 如果该 asset 已经加载，则输出其内容
        const state = states[asset.key]
        if (state?.status === "loaded" && state.asset.content) {
          lines.push("**内容**:")
          lines.push("")
          lines.push("```" + asset.format)
          lines.push(state.asset.content)
          lines.push("```")
          lines.push("")
        } else if (state?.status === "error") {
          lines.push(`*（加载失败: ${state.message}）*`)
          lines.push("")
        }
      })
    }

    return lines.join("\n")
  }

  const handleDownload = async () => {
    if (!viewModel) return

    setIsExporting(true)
    try {
      // 如果启用了远程加载，自动加载所有未加载的 asset
      if (enableRemote && api && experimentId) {
        const assetsToLoad = viewModel.technical.available_assets.filter((asset) => {
          const state = assetStates[asset.key]
          return !state || state.status !== "loaded"
        })

        if (assetsToLoad.length > 0) {
          // 并行加载所有未加载的 asset
          const loadPromises = assetsToLoad.map(async (asset) => {
            try {
              const loadedAsset = await api.getNotebookAsset(experimentId, asset.key)
              return { key: asset.key, asset: loadedAsset, success: true }
            } catch (err: any) {
              console.warn(`Failed to load asset ${asset.key}:`, err)
              return { key: asset.key, error: err?.message ?? "加载失败", success: false }
            }
          })

          const results = await Promise.all(loadPromises)

          // 更新 assetStates - 注意：下载时加载数据但保持折叠状态，不影响 UI 展示
          const newStates: Record<string, AssetState> = { ...assetStates }
          for (const result of results) {
            if (result.success && "asset" in result) {
              newStates[result.key] = { status: "loaded", asset: result.asset, expanded: false }
            } else if ("error" in result) {
              newStates[result.key] = { status: "error", message: result.error }
            }
          }
          setAssetStates(newStates)

          // 使用更新后的 states 生成 markdown
          const markdown = convertToMarkdown(viewModel, newStates)
          downloadMarkdown(markdown)
        } else {
          // 所有 asset 已加载，直接导出
          const markdown = convertToMarkdown(viewModel, assetStates)
          downloadMarkdown(markdown)
        }
      } else {
        // 没有启用远程加载，直接使用当前状态导出
        const markdown = convertToMarkdown(viewModel, assetStates)
        downloadMarkdown(markdown)
      }
    } catch (err: any) {
      console.error("导出失败:", err)
      alert(`导出失败: ${err?.message ?? "未知错误"}`)
    } finally {
      setIsExporting(false)
    }
  }

  const downloadMarkdown = (markdown: string) => {
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    const filename = `实验记录本_${experimentId || "未知"}_${new Date().toISOString().split("T")[0]}.md`
    a.download = filename
    document.body.appendChild(a)
    a.click()
    window.URL.revokeObjectURL(url)
    document.body.removeChild(a)
  }

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)]">
      <div className="flex-1 min-h-0">
        {compact ? (
          <Card className="h-full">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">实验记录本</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <div className={cn("flex flex-col gap-4")}>
                <NotebookSummaryCard view={viewModel} compact={compact} />
                <ParticipantsSection view={viewModel} />
                <EnvironmentSection view={viewModel} />
                <WorkflowSection view={viewModel} />
                {showTechnicalDetails ? (
                  <TechnicalSection
                    view={viewModel}
                    assetStates={assetStates}
                    onToggleAsset={handleToggleAsset}
                    enableRemote={enableRemote}
                  />
                ) : null}
              </div>
            </CardContent>
          </Card>
        ) : (
          <ScrollArea className="h-full">
            <div className={cn("flex flex-col gap-6 pr-4 pb-4")}>
              <NotebookSummaryCard view={viewModel} compact={compact} />
              <div className={cn("grid gap-6 lg:grid-cols-[1.5fr_1fr] [&>*]:min-w-0")}>
                <ParticipantsSection view={viewModel} />
                <EnvironmentSection view={viewModel} />
              </div>
              <WorkflowSection view={viewModel} />
              {showTechnicalDetails ? (
                <TechnicalSection
                  view={viewModel}
                  assetStates={assetStates}
                  onToggleAsset={handleToggleAsset}
                  enableRemote={enableRemote}
                />
              ) : null}
            </div>
          </ScrollArea>
        )}
      </div>

      {/* 底部操作按钮区域 */}
      <div className="border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 p-4">
        <div className="flex justify-center">
          <Button
            variant="outline"
            size="sm"
            onClick={handleDownload}
            disabled={isExporting}
            className="gap-2"
          >
            <Download className="h-4 w-4" />
            {isExporting ? "正在导出..." : "导出"}
          </Button>
        </div>
      </div>
    </div>
  )
}

function NotebookSummaryCard({
  view,
  compact,
  onDownload,
  isExporting
}: {
  view: ExperimentNotebookViewModel
  compact: boolean
  onDownload?: () => void
  isExporting?: boolean
}) {
  const { summary, trailRun } = view
  return (
    <Card>
      <CardHeader>
        <div className="flex-1 min-w-0">
          <CardTitle className="flex flex-wrap items-center gap-2 text-xl">
            {summary.title}
            {summary.isTrailRun ? <Badge variant="outline">试运行</Badge> : null}
          </CardTitle>
          <CardDescription>
            {summary.description ? (
              <span className="block text-sm text-muted-foreground">{summary.description}</span>
            ) : null}
            {summary.createdAtDisplay ? (
              <span className="mt-1 block text-xs text-muted-foreground">
                创建于 {summary.createdAtDisplay}
              </span>
            ) : null}
          </CardDescription>
        </div>
      </CardHeader>
      {trailRun ? (
        <CardContent className={cn("rounded-md border bg-muted/30 px-4 py-3 text-sm", compact && "text-xs")}>
          <div className="font-medium">🧪 试运行信息</div>
          <div className="mt-2 grid gap-1 sm:grid-cols-2">
            <span>
              原始人数：{trailRun.originalAgentCount ?? "未知"} → 缩减后：
              {trailRun.reducedAgentCount ?? "未知"}
            </span>
            {trailRun.exceedLimit ? <span>⚠️ 超过试运行人数上限</span> : null}
          </div>
          {trailRun.requiredAgentIds.length ? (
            <div className="mt-2 text-xs text-muted-foreground">
              强制保留：{trailRun.requiredAgentIds.join(", ")}
            </div>
          ) : null}
        </CardContent>
      ) : null}
    </Card>
  )
}

function ParticipantsSection({ view }: { view: ExperimentNotebookViewModel }) {
  const { participants } = view
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">参与智能体列表</CardTitle>
        <CardDescription className="text-xs">共 {participants.totalCount} 人</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2 md:grid-cols-2">
        {participants.groups.map((group) => (
          <div key={group.type} className="rounded-lg border px-3 py-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Users className="h-3 w-3" />
              <span>{group.label}</span>
              <Badge variant="secondary" className="text-xs">{group.count}</Badge>
            </div>
            {group.description ? (
              <p className="mt-1 text-xs text-muted-foreground">{group.description}</p>
            ) : null}
            {group.persona ? (
              <p className="mt-2 text-xs text-muted-foreground leading-relaxed">{group.persona}</p>
            ) : null}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function EnvironmentSection({ view }: { view: ExperimentNotebookViewModel }) {
  const { environment } = view
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">模拟空间设置</CardTitle>
        <CardDescription className="text-xs">{environment.name}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-xs">
        {environment.description ? (
          <p className="break-words text-muted-foreground">{environment.description}</p>
        ) : null}
        <div className="space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            关键配置
          </div>
          <div className="space-y-1">
            {environment.keyConfig.map((item) => (
              <div key={item.name} className="flex items-center justify-between gap-2">
                <span className="break-words text-xs">{item.name}</span>
                <span className="font-mono text-[10px] text-muted-foreground break-all">{item.value || "—"}</span>
              </div>
            ))}
            {!environment.keyConfig.length ? (
              <span className="text-xs text-muted-foreground">无显式配置</span>
            ) : null}
          </div>
        </div>
        {Object.keys(environment.initialState ?? {}).length ? (
          <div className="space-y-1">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              初始状态
            </div>
            <ScrollArea className="max-h-32 rounded-md bg-muted">
              <pre className="whitespace-pre-wrap break-words px-2 py-1 text-[10px]">
                {JSON.stringify(environment.initialState, null, 2)}
              </pre>
            </ScrollArea>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

function WorkflowSection({ view }: { view: ExperimentNotebookViewModel }) {
  const { workflow } = view
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">实验流程</CardTitle>
        <CardDescription className="text-xs">
          {workflow.summary ? `每轮包括：${workflow.summary.join(" → ")}` : "根据 Schedule 节点排序"}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {workflow.steps.map((step) => (
          <div key={step.stepNumber} className="rounded-lg border px-3 py-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span>第 {step.stepNumber} 步：{step.title}</span>
            </div>
            <div className="mt-1 flex flex-col gap-0.5 text-[10px] text-muted-foreground">
              <span>参与对象：{step.participants}</span>
              <span>执行动作：{step.action}</span>
              {step.detail ? <span>详情：{step.detail}</span> : null}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function TechnicalSection({
  view,
  assetStates,
  onToggleAsset,
  enableRemote,
}: {
  view: ExperimentNotebookViewModel
  assetStates: Record<string, AssetState>
  onToggleAsset: (key: string) => void
  enableRemote: boolean
}) {
  const assets = view.technical.available_assets
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">技术细节</CardTitle>
        <CardDescription className="text-xs">点击加载原始配置，按需查看</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {assets.map((asset) => {
          const state = assetStates[asset.key] ?? { status: "idle" }
          return (
            <div key={asset.key} className="rounded-lg border px-3 py-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium">{asset.label}</span>
                <Badge variant="outline" className="text-[10px]">{asset.format.toUpperCase()}</Badge>
                <span className="text-[10px] text-muted-foreground truncate max-w-[200px]">{asset.path}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onToggleAsset(asset.key)}
                  disabled={state.status === "loading" || !enableRemote}
                  className="h-6 text-[10px]"
                >
                  {!enableRemote
                    ? "仅支持实际实验查看"
                    : state.status === "loading"
                      ? "加载中…"
                      : state.status === "loaded"
                        ? state.expanded
                          ? "折叠"
                          : "展开"
                        : "展开"}
                </Button>
              </div>
              {state.status === "error" ? (
                <p className="mt-2 text-[10px] text-destructive">{state.message}</p>
              ) : null}
              {state.status === "loaded" && state.expanded ? (
                <AssetContent asset={state.asset} />
              ) : null}
            </div>
          )
        })}
        {!assets.length ? <span className="text-xs text-muted-foreground">未找到可用资产</span> : null}
      </CardContent>
    </Card>
  )
}

function AssetContent({ asset }: { asset: ExperimentNotebookAsset }) {
  const syntaxLabel =
    asset.format === "python"
      ? "python"
      : asset.format === "yaml"
        ? "yaml"
        : asset.format === "json"
          ? "json"
          : "text"
  return (
    <div className="mt-2 overflow-hidden rounded-md border">
      <div className="flex items-center justify-between border-b bg-muted px-2 py-1 text-[10px] uppercase tracking-wide text-muted-foreground">
        <span className="truncate">{asset.path}</span>
        <span>{syntaxLabel}</span>
      </div>
      <ScrollArea className="max-h-[240px]">
        <pre className="whitespace-pre-wrap px-2 py-2 text-[10px] leading-relaxed">
          {asset.content}
        </pre>
      </ScrollArea>
    </div>
  )
}
