"use client"

import type { ChatMessage } from "@/app/tools/model_lib/page"
import { Card } from "@/components/ui/card"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { User, Bot } from "lucide-react"
import ReactMarkdown from "react-markdown"

interface MessageRendererProps {
  message: ChatMessage
}

export default function MessageRenderer({ message }: MessageRendererProps) {
  const isUser = message.role === "user"

  return (
    <div className={`flex gap-2 sm:gap-3 ${isUser ? "flex-row-reverse" : "flex-row"}`}>
      <Avatar className="w-6 h-6 sm:w-8 sm:h-8 flex-shrink-0">
        <AvatarFallback>{isUser ? <User className="w-3 h-3 sm:w-4 sm:h-4" /> : <Bot className="w-3 h-3 sm:w-4 sm:h-4" />}</AvatarFallback>
      </Avatar>

      <Card className={`max-w-[85%] sm:max-w-[80%] p-2 sm:p-3 ${isUser ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
        {isUser ? (
          <p className="whitespace-pre-wrap text-xs sm:text-sm">{message.content}</p>
        ) : message.content === "thinking" ? (
          <div className="space-y-2 sm:space-y-3">
            {/* 显示思考状态 */}
            <div className="flex items-center gap-1 sm:gap-2 text-muted-foreground">
              <div className="flex gap-1">
                <div className="w-1.5 h-1.5 sm:w-2 sm:h-2 bg-current rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                <div className="w-1.5 h-1.5 sm:w-2 sm:h-2 bg-current rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                <div className="w-1.5 h-1.5 sm:w-2 sm:h-2 bg-current rounded-full animate-bounce"></div>
              </div>
              <span className="text-xs sm:text-sm">正在思考...</span>
              {message.thinking && (
                <span className="text-xs opacity-50 hidden sm:inline">
                  (思考中: {message.thinking.length}字符)
                </span>
              )}
            </div>

            {/* 实时显示thinking内容 */}
            {message.thinking && (
              <div className="border-l-2 sm:border-l-4 border-blue-300 pl-2 sm:pl-3 bg-blue-50 dark:bg-blue-950/20 rounded-r p-1 sm:p-2">
                <div className="text-xs text-blue-600 dark:text-blue-400 font-medium mb-1 flex items-center gap-1">
                  <span className="w-1 h-1 sm:w-1.5 sm:h-1.5 bg-blue-500 rounded-full animate-pulse"></span>
                  <span className="hidden xs:inline">实时思考流</span>
                  <span className="xs:hidden">思考中</span>
                  <span className="hidden sm:inline">({message.thinking.length} 字符)</span>
                  <span className="ml-auto text-orange-600 dark:text-orange-400 text-xs">生成中...</span>
                </div>
                <div className="text-xs sm:text-sm text-blue-800 dark:text-blue-200 whitespace-pre-wrap opacity-80 relative">
                  {message.thinking}
                  <span className="inline-block w-1.5 h-3 sm:w-2 sm:h-4 bg-blue-500 animate-pulse ml-1"></span>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2 sm:space-y-3">
            {/* 显示思考内容 */}
            {message.thinking && (
              <div className="border-l-2 sm:border-l-4 border-blue-300 pl-2 sm:pl-3 bg-blue-50 dark:bg-blue-950/20 rounded-r p-1 sm:p-2">
                <div className="text-xs text-blue-600 dark:text-blue-400 font-medium mb-1 flex items-center gap-1">
                  <span className="w-1 h-1 sm:w-1.5 sm:h-1.5 bg-blue-500 rounded-full animate-pulse"></span>
                  <span className="hidden xs:inline">思考过程</span>
                  <span className="xs:hidden">思考</span>
                  <span className="hidden sm:inline">({message.thinking.length} 字符)</span>
                  <span className="ml-auto text-green-600 dark:text-green-400 text-xs">实时流式</span>
                </div>
                <div className="text-xs sm:text-sm text-blue-800 dark:text-blue-200 whitespace-pre-wrap opacity-80 relative">
                  <span className="inline-block">{message.thinking}</span>
                  {message.content === "thinking" && (
                    <span className="inline-block w-0.5 h-3 sm:h-4 bg-blue-500 animate-pulse ml-1 align-text-bottom"></span>
                  )}
                </div>
              </div>
            )}

            {/* 显示正式回答 - 使用react-markdown */}
            {message.content && (
              <div className="text-xs sm:text-sm">
                <ReactMarkdown
                  components={{
                    code({ inline, className, children, ...props }: any) {
                      const match = /language-(\w+)/.exec(className || "")

                      if (!inline && match) {
                        return (
                          <pre className="rounded-md bg-gray-900 text-gray-100 p-2 sm:p-3 text-xs sm:text-sm overflow-x-auto">
                            <code className={`language-${match[1]}`}>
                              {String(children).replace(/\n$/, "")}
                            </code>
                          </pre>
                        )
                      }

                      return (
                        <code className="bg-muted px-1 py-0.5 rounded text-xs sm:text-sm font-mono" {...props}>
                          {children}
                        </code>
                      )
                    },
                    p({ children }) {
                      return <p className="mb-1.5 sm:mb-2 last:mb-0">{children}</p>
                    },
                    ul({ children }) {
                      return <ul className="list-disc list-inside mb-1.5 sm:mb-2 space-y-0.5 sm:space-y-1">{children}</ul>
                    },
                    ol({ children }) {
                      return <ol className="list-decimal list-inside mb-1.5 sm:mb-2 space-y-0.5 sm:space-y-1">{children}</ol>
                    },
                    blockquote({ children }) {
                      return (
                        <blockquote className="border-l-4 border-muted-foreground pl-2 sm:pl-4 italic mb-1.5 sm:mb-2 text-xs sm:text-sm">
                          {children}
                        </blockquote>
                      )
                    },
                  }}
                >
                  {message.content}
                </ReactMarkdown>
              </div>
            )}
          </div>
        )}

        <div className="text-[10px] sm:text-xs opacity-70 mt-1 sm:mt-2">{message.timestamp.toLocaleTimeString()}</div>
      </Card>
    </div>
  )
}
