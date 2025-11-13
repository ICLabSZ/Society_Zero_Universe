import type { ChatMessage, ModelConfig } from "@/app/tools/model_lib/page"

interface StreamChatOptions {
  messages: ChatMessage[]
  config: ModelConfig
  onChunk: (chunk: string, type: 'content' | 'thinking') => void
  signal?: AbortSignal
}

export async function streamChat({ messages, config, onChunk, signal }: StreamChatOptions) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messages: messages.map((msg) => ({
        role: msg.role,
        content: msg.content,
      })),
      config,
    }),
    signal,
  })

  if (!response.ok) {
    throw new Error(`HTTP error! status: ${response.status}`)
  }

  const reader = response.body?.getReader()
  if (!reader) {
    throw new Error("No response body")
  }

  const decoder = new TextDecoder()

  try {
    while (true) {
      const { done, value } = await reader.read()

      if (done) break

      const chunk = decoder.decode(value, { stream: true })
      const lines = chunk.split("\n")

      for (const line of lines) {
        if (line.startsWith("data: ")) {
          const data = line.slice(6)
          if (data === "[DONE]") {
            return
          }

          try {
            const parsed = JSON.parse(data)
            const delta = parsed.choices?.[0]?.delta
            const message = parsed.choices?.[0]?.message
            
            // 流式响应的delta格式
            if (delta) {
              // 添加调试日志
              const hasThinking = !!(delta?.reasoning_content || delta?.thinking)
              if (hasThinking || delta?.content) {
                console.log("=== 流数据解析(delta) ===", {
                  hasThinking,
                  hasContent: !!delta?.content,
                  thinkingLength: (delta?.reasoning_content || delta?.thinking)?.length,
                  contentLength: delta?.content?.length
                })
              }
              
              // 处理thinking内容（支持多种字段名）
              const thinkingContent = delta?.reasoning_content || delta?.thinking
              if (thinkingContent) {
                console.log("收到thinking数据:", thinkingContent.substring(0, 100))
                onChunk(thinkingContent, 'thinking')
              }
              
              // 处理正常内容
              if (delta?.content) {
                onChunk(delta.content, 'content')
              }
            }
            
            // 非流式响应的message格式（兼容处理）
            else if (message) {
              console.log("=== 非流式响应格式 ===", {
                hasThinking: !!(message?.reasoning_content || message?.thinking),
                hasContent: !!message?.content
              })
              
              // 一次性处理thinking和content（支持多种字段名）
              const messageThinking = message?.reasoning_content || message?.thinking
              if (messageThinking) {
                onChunk(messageThinking, 'thinking')
              }
              if (message?.content) {
                onChunk(message.content, 'content')
              }
            }
          } catch (e) {
            // 忽略解析错误，但打印原始数据以便调试
            console.log("解析失败的数据:", data.substring(0, 200))
          }
        }
      }
    }
  } finally {
    reader.releaseLock()
  }
}
