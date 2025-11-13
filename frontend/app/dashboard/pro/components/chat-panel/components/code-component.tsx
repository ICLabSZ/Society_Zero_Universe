"use client"

import { useState } from "react"
import { Copy, Play, CheckCircle, XCircle, Clock, GitCompare, Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useEventBus } from "../../core/event-bus"

interface CodeComponentProps {
  language: string
  code: string
  status?: "pending" | "running" | "success" | "error"
  filename?: string
  isDiff?: boolean
  diffData?: {
    added: number[]
    removed: number[]
    modified: number[]
  }
}

export function CodeComponent({
  language,
  code,
  status = "success",
  filename,
  isDiff = false,
  diffData,
}: CodeComponentProps) {
  const [showDiff, setShowDiff] = useState(false)
  const [copied, setCopied] = useState(false)
  const eventBus = useEventBus()

  const getStatusIcon = () => {
    switch (status) {
      case "pending":
        return <Clock className="w-4 h-4 text-yellow-500" />
      case "running":
        return <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      case "success":
        return <CheckCircle className="w-4 h-4 text-green-500" />
      case "error":
        return <XCircle className="w-4 h-4 text-red-500" />
    }
  }

  const handleCopy = async () => {
    await navigator.clipboard.writeText(code)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleRun = () => {
    if (filename) {
      eventBus.emit("canvas:run-code", { filename, code, language })
    } else {
      eventBus.emit("terminal:execute", { command: code })
    }
  }

  const handleApply = () => {
    if (filename) {
      eventBus.emit("canvas:apply-changes", { filename, code })
    }
  }

  const renderCodeWithDiff = () => {
    if (!isDiff || !diffData) {
      return (
        <pre className="p-4 overflow-x-auto">
          <code className="text-sm font-mono text-[#E0E0E0] leading-relaxed">{code}</code>
        </pre>
      )
    }

    const lines = code.split("\n")
    return (
      <pre className="p-4 overflow-x-auto">
        {lines.map((line, index) => {
          let className = "text-sm font-mono leading-relaxed block"

          if (diffData.added.includes(index)) {
            className += " bg-green-500/20 text-green-300 border-l-2 border-green-500 pl-2"
          } else if (diffData.removed.includes(index)) {
            className += " bg-red-500/20 text-red-300 border-l-2 border-red-500 pl-2 line-through"
          } else if (diffData.modified.includes(index)) {
            className += " bg-yellow-500/20 text-yellow-300 border-l-2 border-yellow-500 pl-2"
          } else {
            className += " text-[#E0E0E0]"
          }

          return (
            <code key={index} className={className}>
              {line}
            </code>
          )
        })}
      </pre>
    )
  }

  return (
    <div className="bg-[#252525] rounded-lg border border-[#333] overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 border-b border-[#333]">
        <div className="flex items-center gap-2">
          <span className="text-sm text-[#888] font-mono">{language}</span>
          {filename && <span className="text-sm text-[#6366F1]">{filename}</span>}
          {getStatusIcon()}
        </div>
        <div className="flex items-center gap-1">
          {isDiff && (
            <Button
              variant="ghost"
              size="sm"
              className={`h-7 px-2 ${showDiff ? "text-[#6366F1]" : "text-[#888] hover:text-[#E0E0E0]"}`}
              onClick={() => setShowDiff(!showDiff)}
            >
              <GitCompare className="w-3 h-3" />
            </Button>
          )}
          <Button variant="ghost" size="sm" className="h-7 px-2 text-[#888] hover:text-[#E0E0E0]" onClick={handleCopy}>
            {copied ? <Check className="w-3 h-3 text-green-500" /> : <Copy className="w-3 h-3" />}
          </Button>
          {language === "bash" || language === "sh" ? (
            <Button variant="ghost" size="sm" className="h-7 px-2 text-[#888] hover:text-[#E0E0E0]" onClick={handleRun}>
              <Play className="w-3 h-3" />
            </Button>
          ) : filename ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-[#10B981] hover:text-[#059669]"
              onClick={handleApply}
            >
              Apply
            </Button>
          ) : null}
        </div>
      </div>
      {showDiff && isDiff ? (
        renderCodeWithDiff()
      ) : (
        <pre className="p-4 overflow-x-auto">
          <code className="text-sm font-mono text-[#E0E0E0] leading-relaxed">{code}</code>
        </pre>
      )}
    </div>
  )
}
