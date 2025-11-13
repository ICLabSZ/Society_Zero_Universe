"use client"

import { Star, HardDrive } from "lucide-react"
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
  isFavorite: boolean
  onToggleFavorite: () => void
}

export default function ModelCard({ model, onDetail, onChat, isFavorite, onToggleFavorite }: ModelCardProps) {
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
      <CardContent className="p-6">
        <div className="flex items-start justify-between mb-3">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-1">{model.displayName}</h3>
            <p className="text-sm text-gray-600">{model.company}</p>
          </div>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              className={`p-2 hover:bg-transparent ${isFavorite ? 'text-yellow-500' : 'text-gray-400 hover:text-yellow-500'}`}
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                onToggleFavorite()
              }}
            >
              <Star className={`w-5 h-5 ${isFavorite ? 'fill-current' : ''}`} />
            </Button>
          </div>
        </div>

        <p className="text-sm text-gray-700 mb-4 line-clamp-2 min-h-[40px]">
          {model.description}
        </p>

        <div className="space-y-2 mb-4">
          {/* <div className="flex items-center gap-2 text-sm text-gray-600">
            <Download className="w-4 h-4" />
            <span>{formatDownloads(model.downloads)}</span>
          </div> */}
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <HardDrive className="w-4 h-4" />
            <span>模型参数量: {model.size}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 mb-4">
          {model.languages.map((lang, index) => (
            <Badge key={index} variant="secondary" className="text-xs">
              {lang}
            </Badge>
          ))}
        </div>

        <div className="flex gap-2">
          {/* <Button variant="outline" size="sm" className="flex-1" onClick={onDetail}>
            详情
          </Button> */}
          <Button size="sm" className="flex-1 bg-black hover:bg-gray-800 text-white" onClick={onChat}>
            问答
          </Button>
        </div>
      </CardContent>
    </Card>
  )
} 