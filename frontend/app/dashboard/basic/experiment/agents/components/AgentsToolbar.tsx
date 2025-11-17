import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ArrowLeft, Bot, RotateCcw, Upload, Download, Play } from "lucide-react"

interface AgentsToolbarProps {
  agentCount: number
  isGenerating: boolean
  isPopulated: boolean
  onBack: () => void
  onRegenerate: () => void
  onImport: () => void
  onExport: () => void
  onStartExperiment: () => void
}

export const AgentsToolbar = ({
  agentCount,
  isGenerating,
  isPopulated,
  onBack,
  onRegenerate,
  onImport,
  onExport,
  onStartExperiment,
}: AgentsToolbarProps) => {
  return (
    <div className="sticky top-0 z-50 bg-white border-b shadow-sm">
      <div className="max-w-7xl mx-auto px-4 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button variant="outline" size="sm" onClick={onBack} className="h-8">
              <ArrowLeft className="w-4 h-4 mr-1" />
              返回实验蓝图
            </Button>

            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5 text-blue-500" />
              <h1 className="text-lg font-semibold">Agent配置</h1>
              {isPopulated && (
                <Badge variant="secondary" className="text-xs">
                  {agentCount} 个Agent
                </Badge>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isPopulated && (
              <>
                <Button variant="outline" size="sm" onClick={onRegenerate} disabled={isGenerating} className="h-8">
                  <RotateCcw className="w-4 h-4 mr-1" />
                  重新生成
                </Button>
                <Button variant="outline" size="sm" onClick={onImport} disabled={isGenerating} className="h-8">
                  <Upload className="w-4 h-4 mr-1" />
                  导入
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onExport}
                  disabled={isGenerating || !isPopulated}
                  className="h-8"
                >
                  <Download className="w-4 h-4 mr-1" />
                  导出全部
                </Button>
              </>
            )}

            <Button
              size="sm"
              onClick={onStartExperiment}
              disabled={!isPopulated || isGenerating}
              className="h-8 bg-green-500 hover:bg-green-600 text-white"
            >
              <Play className="w-4 h-4 mr-1" />
              开始实验
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}