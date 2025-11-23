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
      <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2 sm:py-4">
        {/* Desktop Layout */}
        <div className="hidden sm:flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button variant="outline" size="sm" onClick={onBack} className="h-8">
              <ArrowLeft className="w-4 h-4 mr-1" />
              返回实验蓝图
            </Button>

            <div className="flex items-center gap-2">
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

        {/* Mobile Layout: Compact */}
        <div className="sm:hidden flex flex-col gap-3">
          {/* Top row: Title and Back button */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={onBack} className="h-7 px-2 text-xs">
                <ArrowLeft className="w-3 h-3 mr-1" />
                返回
              </Button>

              <div className="flex items-center gap-1">
                <h1 className="text-base font-semibold">Agent配置</h1>
                {isPopulated && (
                  <Badge variant="secondary" className="text-xs px-1">
                    {agentCount}
                  </Badge>
                )}
              </div>
            </div>
          </div>

          {/* Bottom row: Action buttons */}
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1 flex-1">
              {isPopulated && (
                <>
                  <Button variant="outline" size="sm" onClick={onRegenerate} disabled={isGenerating} className="h-7 px-2 text-xs flex-1">
                    <RotateCcw className="w-3 h-3 sm:mr-1" />
                    <span className="hidden sm:inline">重新生成</span>
                    <span className="sm:hidden">重新</span>
                  </Button>
                  <Button variant="outline" size="sm" onClick={onImport} disabled={isGenerating} className="h-7 px-2 text-xs flex-1">
                    <Upload className="w-3 h-3 sm:mr-1" />
                    <span className="hidden sm:inline">导入</span>
                    <span className="sm:hidden">导入</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={onExport}
                    disabled={isGenerating || !isPopulated}
                    className="h-7 px-2 text-xs flex-1"
                  >
                    <Download className="w-3 h-3 sm:mr-1" />
                    <span className="hidden sm:inline">导出</span>
                    <span className="sm:hidden">导出</span>
                  </Button>
                </>
              )}
            </div>

            <Button
              size="sm"
              onClick={onStartExperiment}
              disabled={!isPopulated || isGenerating}
              className="h-7 px-3 text-xs bg-green-500 hover:bg-green-600 text-white flex-1"
            >
              <Play className="w-3 h-3 mr-1" />
              开始实验
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}