"use client"

import { useState } from "react"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { X, ChevronDown } from "lucide-react"

// 更新预定义的MCPs列表为更真实的mock数据
const AVAILABLE_MCPS = [
  // { id: "coming", name: "敬请期待...", description: "敬请期待..." },
  { id: "AMap", name: "高德地图", description: "高德地图，能够获取真实的天气、交通、POI等信息" },
  { id: "executor", name: "代码执行", description: "代码执行，能够执行一段Python代码，并获取stdout输出" },
  // { id: "filesystem", name: "filesystem", description: "文件系统操作和管理" },
  // { id: "database", name: "database", description: "数据库连接和查询" },
  // { id: "web-scraper", name: "web-scraper", description: "网页内容抓取和解析" },
  // { id: "email-client", name: "email-client", description: "邮件发送和接收服务" },
  // { id: "calendar-sync", name: "calendar-sync", description: "日历同步和事件管理" },
  // { id: "weather-api", name: "weather-api", description: "实时天气数据获取" },
  // { id: "translation", name: "translation", description: "多语言翻译服务" },
  // { id: "image-generator", name: "image-generator", description: "AI图像生成和处理" },
  // { id: "code-executor", name: "code-executor", description: "代码执行和调试环境" },
  // { id: "rest-client", name: "rest-client", description: "RESTful API客户端" },
  // { id: "ssh-terminal", name: "ssh-terminal", description: "SSH远程终端连接" },
  // { id: "git-manager", name: "git-manager", description: "Git版本控制操作" },
  // { id: "pdf-processor", name: "pdf-processor", description: "PDF文档处理和解析" },
  // { id: "excel-handler", name: "excel-handler", description: "Excel表格数据处理" },
  // { id: "slack-bot", name: "slack-bot", description: "Slack机器人集成" },
  // { id: "discord-bot", name: "discord-bot", description: "Discord机器人服务" },
  // { id: "twitter-api", name: "twitter-api", description: "Twitter社交媒体API" },
  // { id: "youtube-dl", name: "youtube-dl", description: "YouTube视频下载器" },
  // { id: "crypto-tracker", name: "crypto-tracker", description: "加密货币价格追踪" },
  // { id: "stock-market", name: "stock-market", description: "股票市场数据获取" },
  // { id: "news-aggregator", name: "news-aggregator", description: "新闻聚合和分析" },
  // { id: "sentiment-analyzer", name: "sentiment-analyzer", description: "文本情感分析" },
  // { id: "ocr-engine", name: "ocr-engine", description: "光学字符识别引擎" },
  // { id: "voice-synthesis", name: "voice-synthesis", description: "语音合成和TTS" },
  // { id: "speech-recognition", name: "speech-recognition", description: "语音识别和STT" },
  // { id: "blockchain-client", name: "blockchain-client", description: "区块链客户端接口" },
  // { id: "mqtt-broker", name: "mqtt-broker", description: "MQTT消息代理" },
  // { id: "redis-cache", name: "redis-cache", description: "Redis缓存管理" },
  // { id: "docker-manager", name: "docker-manager", description: "Docker容器管理" },
  // { id: "kubernetes-client", name: "kubernetes-client", description: "Kubernetes集群客户端" },
]

interface McpSelectorProps {
  selectedMcps: string[]
  onMcpsChange: (mcps: string[]) => void
  placeholder?: string
}

export function McpSelector({ selectedMcps = [], onMcpsChange, placeholder = "搜索MCP..." }: McpSelectorProps) {
  const [open, setOpen] = useState(false)
  const [searchValue, setSearchValue] = useState("")

  const filteredMcps = AVAILABLE_MCPS.filter(
    (mcp) =>
      mcp.name.toLowerCase().includes(searchValue.toLowerCase()) ||
      mcp.description.toLowerCase().includes(searchValue.toLowerCase()),
  )

  const handleSelect = (mcpName: string) => {
    if (!selectedMcps.includes(mcpName)) {
      onMcpsChange([...selectedMcps, mcpName])
    }
    setSearchValue("")
    setOpen(false)
  }

  const removeMcp = (mcpToRemove: string) => {
    onMcpsChange(selectedMcps.filter((mcp) => mcp !== mcpToRemove))
  }

  return (
    <div className="space-y-3">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <div className="relative">
            <Input
              placeholder={placeholder}
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              onFocus={() => setOpen(true)}
              className="pr-8"
            />
            <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          </div>
        </PopoverTrigger>
        <PopoverContent className="w-80 sm:w-96 p-0" align="start">
          <Command>
            <CommandInput placeholder="搜索MCP..." value={searchValue} onValueChange={setSearchValue} />
            <CommandList>
              <CommandEmpty>未找到匹配的MCP</CommandEmpty>
              <CommandGroup>
                {filteredMcps.map((mcp) => (
                  <CommandItem
                    key={mcp.id}
                    onSelect={() => handleSelect(mcp.name)}
                    disabled={selectedMcps.includes(mcp.name)}
                    className="flex flex-col items-start gap-1 py-2"
                  >
                    <div className="font-medium text-sm">{mcp.name}</div>
                    <div className="text-xs text-gray-500 leading-relaxed max-w-[200px] sm:max-w-[250px] break-words">
                      {mcp.description.length > 40
                        ? mcp.description.slice(0, 40) + "..."
                        : mcp.description}
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {selectedMcps.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selectedMcps.map((mcp, index) => {
            const mcpInfo = AVAILABLE_MCPS.find((m) => m.name === mcp)
            const displayName = mcp.length > 12 ? mcp.slice(0, 12) + "..." : mcp
            return (
              <Badge
                key={`${mcp}-${index}`}
                variant="secondary"
                className="flex items-center gap-1 text-xs max-w-[120px] sm:max-w-[200px] pr-1"
                title={`${mcp} - ${mcpInfo?.description}`}
              >
                <span className="truncate">{displayName}</span>
                <button
                  onClick={() => removeMcp(mcp)}
                  className="ml-1 hover:bg-gray-300 rounded-full p-0.5 flex-shrink-0"
                  title={`移除 ${mcp}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </Badge>
            )
          })}
        </div>
      )}
    </div>
  )
}
