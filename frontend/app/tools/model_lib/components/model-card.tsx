"use client"

import { HardDrive } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"


export interface ModelInfo {
  id: string
  name: string
  displayName: string
  company: string
  parameters: string
  description: string
  downloads: string
  size: string
  languages: string[]
  rating: number
  category: string // 改为 string 以支持多种类型如 "语言，图像"
  // 新增默认API配置
  defaultApiKey?: string
  defaultBaseUrl?: string
}

interface ModelCardProps {
  model: ModelInfo
  onDetail: () => void
  onChat: () => void
}

export default function ModelCard({ model, onDetail, onChat }: ModelCardProps) {
  const formatDownloads = (downloads: string) => {
    const num = parseFloat(downloads)
    if (num >= 1000000) {
      return `${(num / 1000000).toFixed(1)}M 下载`
    } else if (num >= 1000) {
      return `${(num / 1000).toFixed(1)}K 下载`
    } else {
      return `${downloads} 下载`
    }
  }

  return (
    <Card className="h-full hover:shadow-lg transition-shadow duration-200">
      <CardContent className="p-4 sm:p-6">
        <div className="mb-2 sm:mb-3">
          <h3 className="text-sm sm:text-lg font-semibold text-gray-900 mb-1 truncate">{model.displayName}</h3>
          <p className="text-xs sm:text-sm text-gray-600 truncate">{model.company}</p>
        </div>

        <p className="text-xs sm:text-sm text-gray-700 mb-3 sm:mb-4 line-clamp-2 min-h-[32px] sm:min-h-[40px]">
          {model.description}
        </p>

        <div className="space-y-1 sm:space-y-2 mb-3 sm:mb-4">
          <div className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm text-gray-600">
            <HardDrive className="w-3 h-3 sm:w-4 sm:h-4" />
            <span className="text-xs truncate">参数量: {model.size}</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-1 sm:gap-2 mb-3 sm:mb-4">
          {model.languages.map((lang, index) => (
            <Badge key={index} variant="secondary" className="text-xs px-1 sm:px-2">
              {lang}
            </Badge>
          ))}
        </div>

        <div className="flex gap-2">
          <Button size="sm" className="flex-1 bg-black hover:bg-gray-800 text-white text-xs sm:text-sm" onClick={onChat}>
            问答
          </Button>
        </div>
      </CardContent>
    </Card>
  )
} 