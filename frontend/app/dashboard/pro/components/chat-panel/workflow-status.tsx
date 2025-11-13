"use client"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { useEventBus } from "../core/event-bus"
import { Workflow, Play, CheckCircle } from "lucide-react"

interface ActionButton {
  text: string
  message: string
  description?: string
}

interface WorkflowStatusProps {
  workflowName: string
  currentState: string
  actionButton?: ActionButton | null
}

export function WorkflowStatus({ 
  workflowName, 
  currentState, 
  actionButton 
}: WorkflowStatusProps) {
  const eventBus = useEventBus()

  const handleActionClick = () => {
    if (actionButton) {
      eventBus.emit("chat:send-message", {
        content: actionButton.message
      })
    }
  }

  // 格式化实验流程名称显示
  const formatWorkflowName = (name: string) => {
    return name
      .replace(/_/g, ' ')
      .replace(/workflow$/i, '')
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ')
      .trim()
  }

  // 格式化状态名称显示
  const formatStateName = (state: string) => {
    return state
      .replace(/_/g, ' ')
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ')
  }

  return (
    <Card className="border-blue-200 bg-blue-50/50 dark:border-blue-800 dark:bg-blue-950/20">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm font-medium text-blue-700 dark:text-blue-300">
          <Workflow className="h-4 w-4" />
          🔄 {formatWorkflowName(workflowName)}
        </CardTitle>
      </CardHeader>
      
      <CardContent className="pt-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-600 dark:text-gray-400">当前步骤:</span>
            <Badge variant="secondary" className="bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200">
              {formatStateName(currentState)}
            </Badge>
          </div>
          
          {actionButton && (
            <Button 
              onClick={handleActionClick}
              size="sm"
              className="bg-blue-600 hover:bg-blue-700 text-white"
              title={actionButton.description}
            >
              <Play className="h-3 w-3 mr-1" />
              {actionButton.text}
            </Button>
          )}
        </div>
        
        {actionButton?.description && (
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
            💡 {actionButton.description}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
