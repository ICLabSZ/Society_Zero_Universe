"use client"

import type React from "react"

import { useState, useRef, useEffect, useCallback } from "react"
import { Send, Settings, X, Minimize2, Maximize2, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Textarea } from "@/components/ui/textarea"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Badge } from "@/components/ui/badge"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import type { ModelConfig, ChatMessage } from "@/app/tools/model_lib/page"
import MessageRenderer from "@/app/tools/model_lib/components/message-renderer"
import ModelSettings from "@/app/tools/model_lib/components/model-settings"
import { streamChat } from "@/app/tools/model_lib/lib/chat-api"

interface ModelChatProps {
  config: ModelConfig
  messages: ChatMessage[]
  onUpdateConfig: (updates: Partial<ModelConfig>) => void
  onUpdateMessages: (messages: ChatMessage[]) => void
  onClearMessages: () => void
  onRemove: () => void
  isDialog?: boolean
}

export default function ModelChat({ config, messages, onUpdateConfig, onUpdateMessages, onClearMessages, onRemove, isDialog = false }: ModelChatProps) {
  const [input, setInput] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const [isMinimized, setIsMinimized] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [backgroundRequests, setBackgroundRequests] = useState<string[]>([])
  const [shouldAutoScroll, setShouldAutoScroll] = useState(true)
  const scrollAreaRef = useRef<HTMLDivElement>(null)
  const abortControllerRef = useRef<AbortController | null>(null)
  const messagesRef = useRef<ChatMessage[]>(messages)

  const scrollToBottom = useCallback(() => {
    if (!scrollAreaRef.current) return
    scrollAreaRef.current.scrollTop = scrollAreaRef.current.scrollHeight
  }, [])

  // 同步 messagesRef
  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  useEffect(() => {
    if (!shouldAutoScroll) return
    scrollToBottom()
  }, [messages, shouldAutoScroll, scrollToBottom])

  // 额外的useEffect确保在内容更新时滚动到底部
  useEffect(() => {
    if (!shouldAutoScroll) return
    const timer = setTimeout(() => {
      scrollToBottom()
    }, 50) // 小延迟确保DOM更新完成

    return () => clearTimeout(timer)
  }, [messages.length, isLoading, shouldAutoScroll, scrollToBottom])

  // 监听thinking内容变化，自动滚动
  useEffect(() => {
    if (isLoading && shouldAutoScroll) {
      const timer = setTimeout(() => {
        scrollToBottom()
      }, 100) // thinking更新时也滚动到底部

      return () => clearTimeout(timer)
    }
  }, [messages.map(m => m.thinking?.length).join(','), isLoading, shouldAutoScroll, scrollToBottom])

  useEffect(() => {
    const viewport = scrollAreaRef.current
    if (!viewport) return

    const handleScroll = () => {
      const distanceFromBottom = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight
      const isNearBottom = distanceFromBottom <= 40
      setShouldAutoScroll((prev) => (prev === isNearBottom ? prev : isNearBottom))
    }

    handleScroll()
    viewport.addEventListener("scroll", handleScroll)

    return () => {
      viewport.removeEventListener("scroll", handleScroll)
    }
  }, [isMinimized])

  const sendMessage = async () => {
    if (!input.trim() || isLoading) return

    const userMessage: ChatMessage = {
      id: `msg-${Date.now()}`,
      role: "user",
      content: input.trim(),
      timestamp: new Date(),
    }

    const messageId = `msg-${Date.now()}-assistant`
    const assistantMessage: ChatMessage = {
      id: messageId,
      role: "assistant",
      content: "thinking", // 特殊标记表示正在思考状态
      timestamp: new Date(),
    }

    const newMessages = [...messages, userMessage, assistantMessage]
    onUpdateMessages(newMessages)
    setInput("")
    setIsLoading(true)
    setShouldAutoScroll(true)

    // 强制滚动到底部显示新消息
    setTimeout(() => {
      scrollToBottom()
    }, 10)

    // 如果窗口被最小化，添加到后台请求列表
    if (isMinimized) {
      setBackgroundRequests((prev) => [...prev, messageId])
    }

    try {
      abortControllerRef.current = new AbortController()

      await streamChat({
        messages: [...messages, userMessage],
        config,
        onChunk: (chunk, type) => {
          console.log(`=== 收到${type}数据 ===`, {
            messageId,
            type,
            chunkLength: chunk.length,
            chunk: chunk.substring(0, 50) + (chunk.length > 50 ? '...' : '')
          })
          
          const updatedMessages = messagesRef.current.map((msg) => {
            if (msg.id === messageId) {
              if (type === 'thinking') {
                // 处理thinking内容
                const newThinking = (msg.thinking || '') + chunk
                return { ...msg, thinking: newThinking }
              } else {
                // 处理正常内容，首次清除thinking状态
                const newContent = msg.content === "thinking" ? chunk : msg.content + chunk
                return { ...msg, content: newContent }
              }
            }
            return msg
          })
          messagesRef.current = updatedMessages
          onUpdateMessages(updatedMessages)
        },
        signal: abortControllerRef.current.signal,
      })
    } catch (error) {
      if (error instanceof Error && error.name !== "AbortError") {
        const errorMessages = messagesRef.current.map((msg) => 
          msg.id === messageId ? { ...msg, content: `错误: ${error.message}` } : msg
        )
        messagesRef.current = errorMessages
        onUpdateMessages(errorMessages)
      } else {
        // 如果是中止操作，清除thinking状态
        const abortMessages = messagesRef.current.map((msg) => 
          msg.id === messageId && msg.content === "thinking" ? { ...msg, content: "" } : msg
        )
        messagesRef.current = abortMessages
        onUpdateMessages(abortMessages)
      }
    } finally {
      setIsLoading(false)
      setBackgroundRequests((prev) => prev.filter((id) => id !== messageId))
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  const toggleMinimize = () => {
    setIsMinimized(!isMinimized)
  }

  const stopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort()
      setIsLoading(false)
    }
  }

  return (
    <Card className={`flex flex-col ${isMinimized ? "h-12 sm:h-14" : isDialog ? "h-[70vh] sm:h-[70vh]" : "h-[500px] sm:h-[600px]"} transition-all duration-300 bg-white dark:bg-gray-800/60`}>
      <CardHeader className="flex-shrink-0 flex flex-row items-center justify-between space-y-0 pb-1 sm:pb-2 px-3 sm:px-6">
        <div className="flex items-center gap-1 sm:gap-2">
          <CardTitle className="text-sm sm:text-lg truncate">{config.name}</CardTitle>
          {backgroundRequests.length > 0 && (
            <Badge variant="secondary" className="text-xs hidden sm:inline-flex">
              {backgroundRequests.length} 后台请求
            </Badge>
          )}
          {messages.length > 0 && (
            <Badge variant="outline" className="text-xs hidden sm:inline-flex">
              {messages.length} 条消息
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          {messages.length > 0 && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="hover:bg-destructive/10 hover:text-destructive hover:border-destructive text-xs px-1 sm:px-2 h-7 sm:h-8"
                >
                  <Trash2 className="w-3 h-3 sm:mr-1" />
                  <span className="hidden sm:inline">清空对话</span>
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent className="bg-white dark:bg-gray-800 max-w-[90vw] sm:max-w-md">
                <AlertDialogHeader>
                  <AlertDialogTitle className="text-sm sm:text-base">确认清空聊天记录？</AlertDialogTitle>
                  <AlertDialogDescription className="text-xs sm:text-sm">
                    此操作将删除当前模型的所有对话记录，且无法恢复。
                    {isDialog ? (
                      <>
                        <br /><br />
                        关闭对话框请点击右上角的 ✕ 按钮。
                      </>
                    ) : null}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="text-xs sm:text-sm">取消</AlertDialogCancel>
                  <AlertDialogAction onClick={onClearMessages} className="bg-destructive text-destructive-foreground text-xs sm:text-sm">
                    确认清空
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
          <Button variant="ghost" size="sm" onClick={() => setShowSettings(!showSettings)} className="p-1 sm:p-2">
            <Settings className="w-3 h-3 sm:w-4 sm:h-4" />
          </Button>
          {!isDialog && (
            <Button variant="ghost" size="sm" onClick={toggleMinimize} className="p-1 sm:p-2">
              {isMinimized ? <Maximize2 className="w-3 h-3 sm:w-4 sm:h-4" /> : <Minimize2 className="w-3 h-3 sm:w-4 sm:h-4" />}
            </Button>
          )}
          {!isDialog && (
            <Button variant="ghost" size="sm" onClick={onRemove} className="p-1 sm:p-2">
              <X className="w-3 h-3 sm:w-4 sm:h-4" />
            </Button>
          )}
        </div>
      </CardHeader>

      {!isMinimized && (
        <>
          {showSettings && (
            <CardContent className="flex-shrink-0 border-b px-3 py-2 sm:px-6 sm:py-4">
              <ModelSettings config={config} onUpdate={onUpdateConfig} />
            </CardContent>
          )}

          <div className="flex-1 flex flex-col min-h-0">
            <ScrollArea className="flex-1 p-2 sm:p-4" ref={scrollAreaRef}>
              <div className="space-y-2 sm:space-y-4">
                {messages.map((message) => (
                  <MessageRenderer key={message.id} message={message} />
                ))}
              </div>
            </ScrollArea>

            <div className="flex-shrink-0 p-2 sm:p-4 border-t bg-background">
              <div className="flex gap-1 sm:gap-2">
                <Textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyPress={handleKeyPress}
                  placeholder="输入您的问题..."
                  className="min-h-[36px] sm:min-h-[40px] max-h-[100px] sm:max-h-[120px] resize-none text-xs sm:text-sm"
                  disabled={isLoading}
                />
                <div className="flex flex-col gap-1">
                  <Button onClick={sendMessage} disabled={isLoading || !input.trim()} size="sm" className="p-1 sm:p-2">
                    <Send className="w-3 h-3 sm:w-4 sm:h-4" />
                  </Button>
                  {isLoading && (
                    <Button onClick={stopGeneration} variant="outline" size="sm" className="p-1 sm:p-2 text-xs sm:text-sm">
                      <span className="hidden sm:inline">停止</span>
                      <span className="sm:hidden">■</span>
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </Card>
  )
}
