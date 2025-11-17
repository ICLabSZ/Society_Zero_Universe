"use client"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ChevronDown, ChevronUp, Radio } from "lucide-react"

interface GlobalBroadcastProps {
  message: string
  isCollapsed: boolean
  onToggleCollapse: () => void
}

export function GlobalBroadcast({ message, isCollapsed, onToggleCollapse }: GlobalBroadcastProps) {
  // if (isCollapsed) {
  return (
    <div className=" flex flex-col items-start gap-2 mt-3 w-80">
      <Card className="bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-700 shadow-sm">
        <Button
          variant="outline"
          size="sm"
          onClick={onToggleCollapse}
          className="bg-transparent border-transparent text-blue-700 dark:text-blue-300 w-full flex justify-between"
        >
            <Radio className="h-4 w-4 mr-2 animate-pulse" />
          <span className="text-sm font-medium text-blue-800 dark:text-blue-300">全局广播</span>
          <div className="flex-1"></div>
          {isCollapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
        </Button>
        {isCollapsed && (
          <div className="p-2 text-sm text-blue-700 dark:text-blue-300 flex-1 line-clamp-1 md:line-clamp-none">{message}</div>
        )}
        </Card>
      </div>
    )
}
