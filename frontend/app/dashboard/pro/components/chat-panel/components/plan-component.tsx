"use client"

import { useState } from "react"
import { CheckCircle, Play, Circle, ChevronDown, ChevronRight, AlertCircle } from "lucide-react"
import { Button } from "@/components/ui/button"

interface Step {
  title: string
  status: "pending" | "running" | "completed" | "error"
  logs?: string[]
  error?: string
}

interface PlanComponentProps {
  steps: Step[]
  onStepClick?: (stepIndex: number) => void
}

export function PlanComponent({ steps, onStepClick }: PlanComponentProps) {
  const [expandedSteps, setExpandedSteps] = useState<Set<number>>(new Set())

  const getStepIcon = (status: Step["status"]) => {
    switch (status) {
      case "completed":
        return <CheckCircle className="w-4 h-4 text-green-500" />
      case "running":
        return <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
      case "error":
        return <AlertCircle className="w-4 h-4 text-red-500" />
      case "pending":
        return <Circle className="w-4 h-4 text-[#888]" />
    }
  }

  const toggleStepExpansion = (stepIndex: number) => {
    const newExpanded = new Set(expandedSteps)
    if (newExpanded.has(stepIndex)) {
      newExpanded.delete(stepIndex)
    } else {
      newExpanded.add(stepIndex)
    }
    setExpandedSteps(newExpanded)
  }

  const hasExpandableContent = (step: Step) => {
    return (step.logs && step.logs.length > 0) || step.error
  }

  return (
    <div className="bg-[#252525] rounded-lg border border-[#333] p-4">
      <div className="flex items-center gap-2 mb-3">
        <Play className="w-4 h-4 text-[#6366F1]" />
        <span className="font-medium text-[#E0E0E0]">Execution Plan</span>
        <div className="text-xs text-[#888]">
          {steps.filter((s) => s.status === "completed").length}/{steps.length} completed
        </div>
      </div>

      <div className="space-y-2">
        {steps.map((step, index) => (
          <div key={index} className="space-y-1">
            <div className="flex items-center gap-3">
              {getStepIcon(step.status)}
              <span
                className={`text-sm flex-1 cursor-pointer ${
                  step.status === "completed"
                    ? "text-[#E0E0E0] line-through opacity-75"
                    : step.status === "running"
                      ? "text-[#E0E0E0] font-medium"
                      : step.status === "error"
                        ? "text-red-400"
                        : "text-[#888]"
                }`}
                onClick={() => onStepClick?.(index)}
              >
                {step.title}
              </span>
              {hasExpandableContent(step) && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 w-6 p-0 text-[#888] hover:text-[#E0E0E0]"
                  onClick={() => toggleStepExpansion(index)}
                >
                  {expandedSteps.has(index) ? (
                    <ChevronDown className="w-3 h-3" />
                  ) : (
                    <ChevronRight className="w-3 h-3" />
                  )}
                </Button>
              )}
            </div>

            {/* Expandable logs/error section */}
            {expandedSteps.has(index) && hasExpandableContent(step) && (
              <div className="ml-7 mt-2 p-3 bg-[#1A1A1A] rounded border border-[#333]">
                {step.error && (
                  <div className="mb-2">
                    <div className="text-xs text-red-400 font-medium mb-1">Error:</div>
                    <div className="text-xs text-red-300 font-mono">{step.error}</div>
                  </div>
                )}
                {step.logs && step.logs.length > 0 && (
                  <div>
                    <div className="text-xs text-[#888] font-medium mb-1">Execution Log:</div>
                    <div className="space-y-1">
                      {step.logs.map((log, logIndex) => (
                        <div key={logIndex} className="text-xs text-[#E0E0E0] font-mono">
                          {log}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
