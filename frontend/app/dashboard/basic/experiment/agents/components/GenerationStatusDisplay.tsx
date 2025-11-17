import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Loader2, X } from "lucide-react"
import { GenerationStatus } from "../hooks/useGeneration"

interface GenerationStatusDisplayProps {
  status: GenerationStatus
  onStop: () => void
}

export const GenerationStatusDisplay = ({ status, onStop }: GenerationStatusDisplayProps) => {
  if (status.status !== "in_progress") return null

  return (
    <div className="mb-6 max-w-2xl mx-auto space-y-4 p-4 border bg-white rounded-lg shadow-sm">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />
            <span className="text-sm font-medium">{status.message}</span>
          </div>
          <Progress value={status.progress} className="w-96 h-2" />
          <div className="text-xs text-gray-500">{Math.round(status.progress)}% 完成</div>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={onStop}
          className="text-red-600 hover:text-red-700 hover:bg-red-50"
        >
          <X className="w-4 h-4 mr-1" />
          停止生成
        </Button>
      </div>
    </div>
  )
}