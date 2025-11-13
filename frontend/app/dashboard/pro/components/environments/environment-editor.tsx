/** @format */

"use client"

import { useEffect } from "react"
import type {
  EnvAssetDetail,
  EnvSchemaResponse,
  EnvTypesResponse,
} from "@/src/types/environments"
import { EnvironmentDetail } from "./environment-detail"
import { Button } from "@/components/ui/button"
import { Undo2, Redo2 } from "lucide-react"
import {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbSeparator,
  BreadcrumbLink,
  BreadcrumbPage,
} from "@/components/ui/breadcrumb"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { useToast } from "@/hooks/use-toast"
import { ScrollArea } from "@/components/ui/scroll-area"

type EnvironmentEditorEditableProps = {
  env: EnvAssetDetail | null
  schemasByType: Record<string, EnvSchemaResponse>
  typeInfos: EnvTypesResponse
  onBack: () => void
  onChangeType: (name: string, t: string) => void | Promise<void>
  onUpdateMeta: (name: string, field: string, value: unknown) => Promise<void>
  onUpdateConfig: (name: string, propertyPath: string, value: unknown) => Promise<void>
  onUpdateStateSchema: (
    name: string,
    updates: {
      properties: Record<string, unknown>
      required: string[]
    }
  ) => Promise<void>
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  savingStatus: Record<string, "idle" | "saving" | "saved" | "error">
  isReadOnly?: false
}

type EnvironmentEditorReadonlyProps = {
  env: EnvAssetDetail | null
  isReadOnly: true
}

type EnvironmentEditorProps = EnvironmentEditorEditableProps | EnvironmentEditorReadonlyProps

export function EnvironmentEditor(props: EnvironmentEditorProps) {
  if (props.isReadOnly) {
    return <EnvironmentReadOnlyView env={props.env} />
  }

  const {
    env,
    schemasByType,
    typeInfos,
    onBack,
    onChangeType,
    onUpdateMeta,
    onUpdateConfig,
    onUpdateStateSchema,
    canUndo,
    canRedo,
    onUndo,
    onRedo,
    savingStatus,
  } = props
  const { toast } = useToast()

  const selectedEnv = env

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (!target) return
      if (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable
      ) {
        return
      }

      const isMac = window.navigator.platform.toUpperCase().includes("MAC")
      const modKey = isMac ? event.metaKey : event.ctrlKey

      if (modKey && event.key.toLowerCase() === "z" && !event.shiftKey) {
        event.preventDefault()
        if (canUndo) {
          onUndo()
          toast({ description: "已撤销操作", duration: 1800 })
        }
      }
      if (
        (modKey && event.key.toLowerCase() === "z" && event.shiftKey) ||
        (modKey && event.key.toLowerCase() === "y")
      ) {
        event.preventDefault()
        if (canRedo) {
          onRedo()
          toast({ description: "已重做操作", duration: 1800 })
        }
      }
    }

    window.addEventListener("keydown", handler)
    return () => window.removeEventListener("keydown", handler)
  }, [canRedo, canUndo, onRedo, onUndo, toast])

  return (
    <div className="h-full flex flex-col">
      <div className="border-b px-4 py-2 flex items-center justify-between">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink onClick={onBack} className="cursor-pointer">Environment</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{selectedEnv?.name ?? env?.name ?? "未选择"}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <div className="flex items-center gap-2">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    onUndo()
                    toast({ description: "已撤销操作", duration: 1800 })
                  }}
                  disabled={!canUndo}
                  className="h-8 w-8 p-0"
                >
                  <Undo2 className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>撤销（⌘/Ctrl + Z）</TooltipContent>
            </Tooltip>
          </TooltipProvider>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    onRedo()
                    toast({ description: "已重做操作", duration: 1800 })
                  }}
                  disabled={!canRedo}
                  className="h-8 w-8 p-0"
                >
                  <Redo2 className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>重做（⌘/Ctrl + Shift + Z 或 Y）</TooltipContent>
            </Tooltip>
          </TooltipProvider>
          <Button variant="ghost" size="sm" onClick={onBack}>返回列表</Button>
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        <EnvironmentDetail
          env={selectedEnv || env}
          schemasByType={schemasByType}
          typeInfos={typeInfos}
          onChangeType={onChangeType}
          onUpdateMeta={onUpdateMeta}
          onUpdateConfig={onUpdateConfig}
          onUpdateStateSchema={onUpdateStateSchema}
          savingStatus={savingStatus}
        />
      </div>
    </div>
  )
}

function EnvironmentReadOnlyView({ env }: { env: EnvAssetDetail | null }) {
  const formatJson = (value: unknown) => {
    try {
      return JSON.stringify(value, null, 2)
    } catch (error) {
      return String(value ?? "")
    }
  }

  if (!env) {
    return (
      <div className='flex h-full items-center justify-center text-sm text-muted-foreground'>
        未选择 Environment。
      </div>
    )
  }

  return (
    <div className='space-y-6 p-4'>
      <div className='space-y-1'>
        <p className='text-xs uppercase text-muted-foreground tracking-wide'>基础信息</p>
        <div className='rounded-md border bg-card px-3 py-2 text-sm'>
          <p className='font-medium'>{env.name}</p>
          <p className='text-xs text-muted-foreground mt-1'>类型：{env.type}</p>
          <p className='text-xs text-muted-foreground mt-1'>版本：{env.version || "-"}</p>
          {env.author && <p className='text-xs text-muted-foreground mt-1'>作者：{env.author}</p>}
          {env.description && (
            <p className='text-xs text-muted-foreground mt-2 leading-relaxed'>{env.description}</p>
          )}
        </div>
      </div>

      <div className='space-y-2'>
        <p className='text-xs uppercase text-muted-foreground tracking-wide'>环境配置</p>
        <ScrollArea className='max-h-48 rounded-md border bg-muted/20'>
          <pre className='whitespace-pre-wrap break-words p-3 text-xs font-mono leading-relaxed'>
            {formatJson(env.config)}
          </pre>
        </ScrollArea>
      </div>

      <div className='space-y-2'>
        <p className='text-xs uppercase text-muted-foreground tracking-wide'>状态声明</p>
        <ScrollArea className='max-h-48 rounded-md border bg-muted/20'>
          <pre className='whitespace-pre-wrap break-words p-3 text-xs font-mono leading-relaxed'>
            {formatJson(env.state_schema)}
          </pre>
        </ScrollArea>
      </div>
    </div>
  )
}
