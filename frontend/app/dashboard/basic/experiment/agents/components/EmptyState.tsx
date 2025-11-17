import { Button } from "@/components/ui/button"
import { Sparkles, Plus } from "lucide-react"

interface EmptyStateProps {
  onGenerate: () => void
  onImport: () => void
}

export const EmptyState = ({ onGenerate, onImport }: EmptyStateProps) => {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="text-center space-y-6">
        <div className="space-y-4">
          <Button
            onClick={onGenerate}
            size="lg"
            className="bg-blue-500 hover:bg-blue-600 text-white px-8 py-4 text-lg font-medium shadow-lg hover:shadow-xl transition-all duration-200 hover:scale-105"
          >
            <Sparkles className="w-5 h-5 mr-2" />
            AI一键生成
          </Button>

          <div>
            <Button variant="ghost" onClick={onImport} className="text-gray-600 hover:text-gray-800">
              <Plus className="w-4 h-4 mr-2" />
              导入数据
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}