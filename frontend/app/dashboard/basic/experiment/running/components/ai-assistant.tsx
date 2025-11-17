"use client"

import { useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { Send, X, Target, HelpCircle, Menu, Bot } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"

interface AiAssistantProps {
  isOpen: boolean
  onToggle: () => void
  experiment: any
  currentTick: number
}

interface ChatMessage {
  id: string
  type: "user" | "assistant"
  content: string
  timestamp: Date
}

export function AiAssistant({ isOpen, onToggle, experiment, currentTick }: AiAssistantProps) {
  const [input, setInput] = useState("")
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [isLoading, setIsLoading] = useState(false)

  const handleSend = async () => {
    if (!input.trim()) return

    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      type: "user",
      content: input,
      timestamp: new Date(),
    }

    setMessages((prev) => [...prev, userMessage])
    setInput("")
    setIsLoading(true)

    setTimeout(() => {
      const aiMessage: ChatMessage = {
        id: (Date.now() + 1).toString(),
        type: "assistant",
        content: `我理解您的指令："${input}"。正在分析当前实验状态并执行相关操作...`,
        timestamp: new Date(),
      }
      setMessages((prev) => [...prev, aiMessage])
      setIsLoading(false)
    }, 1500)
  }

  const quickCommands = [
    "查询所有Actor的当前状态",
    "在市中心触发交通事故事件",
    "修改全局天气参数为雨天",
    "分析当前人口分布情况",
    "暂停所有车辆移动",
    "重置实验到初始状态",
  ]

  // FAB 悬浮按钮
  if (!isOpen) {
    return (
      <div className="fixed bottom-6 right-6 z-50">
        <Button
          onClick={onToggle}
          className="h-14 w-14 rounded-full bg-gradient-to-r from-purple-500 to-blue-500 hover:from-purple-600 hover:to-blue-600 text-white shadow-lg hover:shadow-xl transition-all duration-300 animate-in zoom-in-50"
          title="模拟器智能体"
        >
          <Bot className="h-6 w-6" />
        </Button>
      </div>
    )
  }

  return (
    <div className="fixed bottom-6 right-6 w-96 z-50 animate-in slide-in-from-bottom-4 duration-300">
      {/* 对话气泡 */}
      {messages.length > 0 && (
        <div className="mb-4 space-y-2 max-h-40 overflow-y-auto">
          {messages.slice(-5).map((message) => (
            <div
              key={message.id}
              className={`p-3 rounded-lg text-sm transition-all duration-300 animate-in slide-in-from-bottom-2 ${
                message.type === "user"
                  ? "bg-primary text-primary-foreground ml-12 shadow-sm"
                  : "bg-card border shadow-sm mr-12"
              }`}
            >
              {message.content}
            </div>
          ))}
          {isLoading && (
            <div className="bg-card border shadow-sm mr-12 p-3 rounded-lg text-sm animate-in slide-in-from-bottom-2">
              <div className="flex items-center gap-2">
                <div className="animate-spin h-3 w-3 border border-muted-foreground border-t-primary rounded-full"></div>
                智能体正在思考...
              </div>
            </div>
          )}
        </div>
      )}

      {/* 主面板 */}
      <Card className="shadow-xl border-2 backdrop-blur-sm bg-background/95">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="h-8 w-8 rounded-full bg-gradient-to-r from-purple-500 to-blue-500 flex items-center justify-center">
                <Bot className="h-4 w-4 text-white" />
              </div>
              <div>
                <CardTitle className="text-base">模拟器智能体</CardTitle>
                {experiment && (
                  <Badge variant="outline" className="text-xs mt-1">
                    {experiment.name}
                  </Badge>
                )}
              </div>
            </div>
            <Button variant="ghost" size="sm" onClick={onToggle} className="hover:bg-accent transition-colors p-1">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {/* 工具条和快捷指令 */}
          <div className="flex items-center justify-between">
            {/* 左侧工具条 */}
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="h-7 text-xs" title="选择目标">
                <Target className="h-3 w-3 mr-1" />
                全局
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs bg-gradient-to-r from-purple-50 to-blue-50 border-purple-200 hover:from-purple-100 hover:to-blue-100 transition-colors"
                title="生成报告"
              >
                <div className="w-3 h-3 mr-1 bg-gradient-to-r from-purple-400 to-blue-400 rounded-full animate-pulse"></div>
                生成报告
              </Button>
              <Button variant="outline" size="sm" className="h-7 text-xs" title="帮助">
                <HelpCircle className="h-3 w-3" />
              </Button>
            </div>

            {/* 右侧快捷指令 */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-7 text-xs">
                  <Menu className="h-3 w-3 mr-1" />
                  快捷指令
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 animate-in slide-in-from-top-2 duration-200">
                {quickCommands.map((command, index) => (
                  <DropdownMenuItem
                    key={index}
                    onClick={() => setInput(command)}
                    className="text-xs cursor-pointer hover:bg-accent transition-colors"
                  >
                    {command}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* 输入区域 */}
          <div className="flex gap-3">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="输入指令或问题..."
              className="flex-1 min-h-[70px] text-sm resize-none"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault()
                  handleSend()
                }
              }}
            />
            <Button
              onClick={handleSend}
              disabled={!input.trim() || isLoading}
              className="self-end h-[70px] px-4 shadow-sm hover:shadow-md transition-all"
            >
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
