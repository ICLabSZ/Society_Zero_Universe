"use client"

import type React from "react"

import { useState, useEffect, useRef } from "react"
import { Play, Save, Download } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useEventBus } from "../../core/event-bus"

interface CodeEditorViewProps {
  content?: string
  filename?: string
}

export function CodeEditorView({ content = "", filename = "untitled.tsx" }: CodeEditorViewProps) {
  const [code, setCode] = useState(content)
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [highlightedLines, setHighlightedLines] = useState<Set<number>>(new Set())
  const [agentCursor, setAgentCursor] = useState<number | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const eventBus = useEventBus()

  useEffect(() => {
    setCode(content)
    setHasUnsavedChanges(false)
  }, [content])

  useEffect(() => {
    const unsubscribeApply = eventBus.on("canvas:apply-changes", (data) => {
      if (data.filename === filename) {
        setCode(data.code)
        setHasUnsavedChanges(false)

        // Simulate agent highlighting
        const lines = data.code.split("\n")
        const changedLines = new Set<number>()
        lines.forEach((_line: string, index: number) => {
          if (Math.random() > 0.7) changedLines.add(index)
        })
        setHighlightedLines(changedLines)

        // Clear highlights after 3 seconds
        setTimeout(() => setHighlightedLines(new Set()), 3000)
      }
    })

    const unsubscribeHighlight = eventBus.on("agent:highlight-code", (data) => {
      if (data.filename === filename) {
        setHighlightedLines(new Set(data.lines))
        setAgentCursor(data.cursor)

        setTimeout(() => {
          setHighlightedLines(new Set())
          setAgentCursor(null)
        }, 5000)
      }
    })

    return () => {
      unsubscribeApply()
      unsubscribeHighlight()
    }
  }, [eventBus, filename])

  const handleCodeChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setCode(e.target.value)
    setHasUnsavedChanges(true)
  }

  const handleSave = () => {
    eventBus.emit("file:save", { filename, content: code })
    setHasUnsavedChanges(false)

    // Notify agent of changes
    eventBus.emit("agent:file-changed", { filename, content: code })
  }

  const handleRun = () => {
    eventBus.emit("canvas:run-code", { filename, code, language: "typescript" })
  }

  const handleDownload = () => {
    const blob = new Blob([code], { type: "text/plain" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  }

  const renderCodeWithHighlights = () => {
    const lines = code.split("\n")
    return (
      <div className="relative">
        <Textarea
          ref={textareaRef}
          value={code}
          onChange={handleCodeChange}
          className="h-full resize-none bg-transparent border-none text-[#E0E0E0] font-mono text-sm leading-relaxed relative z-10"
          placeholder="// Start coding..."
          style={{ background: "transparent" }}
        />

        {/* Highlight overlay */}
        <div className="absolute inset-0 pointer-events-none font-mono text-sm leading-relaxed p-3 whitespace-pre-wrap">
          {lines.map((line: string, index: number) => (
            <div
              key={index}
              className={`${highlightedLines.has(index) ? "bg-[#6366F1]/20 border-l-2 border-[#6366F1]" : ""} ${
                agentCursor === index ? "bg-[#10B981]/10 border-l-2 border-[#10B981]" : ""
              }`}
              style={{ minHeight: "1.5rem" }}
            >
              {line || " "}
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col">
      <div className="h-10 border-b border-[#333] flex items-center justify-between px-4 bg-[#252525]">
        <div className="flex items-center gap-2">
          <span className="text-sm text-[#E0E0E0] font-mono">{filename}</span>
          {hasUnsavedChanges && (
            <span className="text-xs text-yellow-500 bg-yellow-500/20 px-2 py-0.5 rounded">Unsaved</span>
          )}
          {highlightedLines.size > 0 && (
            <span className="text-xs text-[#6366F1] bg-[#6366F1]/20 px-2 py-0.5 rounded">Agent Active</span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[#888] hover:text-[#E0E0E0]"
            onClick={handleSave}
            disabled={!hasUnsavedChanges}
          >
            <Save className="w-3 h-3" />
          </Button>
          <Button variant="ghost" size="sm" className="h-7 px-2 text-[#888] hover:text-[#E0E0E0]" onClick={handleRun}>
            <Play className="w-3 h-3" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-[#888] hover:text-[#E0E0E0]"
            onClick={handleDownload}
          >
            <Download className="w-3 h-3" />
          </Button>
        </div>
      </div>

      <div className="flex-1 relative">{renderCodeWithHighlights()}</div>
    </div>
  )
}
