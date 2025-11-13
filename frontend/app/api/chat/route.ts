import { type NextRequest, NextResponse } from "next/server"

export async function POST(request: NextRequest) {
  try {
    const { messages, config } = await request.json()
    
    // 构建请求体，使用基本的OpenAI兼容参数
    const requestBody: any = {
      model: config.model,
      messages,
      stream: true,
      max_tokens: config.maxTokens,
      temperature: config.temperature,
      top_p: config.topP,
      frequency_penalty: config.frequencyPenalty || 0.5,
    }

    // 如果有stop参数，添加到请求体
    if (config.stop !== undefined && config.stop !== null) {
      requestBody.stop = config.stop
    }

    // 只为支持的模型添加特殊参数
    if (config.model.includes("QwQ") && config.enableThinking) {
      // 支持多种thinking参数格式
      requestBody.enable_thinking = config.enableThinking
      requestBody.thinking_budget = config.thinkingBudget || 4096
      // 也支持其他可能的参数名
      requestBody.enable_reasoning = config.enableThinking
      requestBody.reasoning_budget = config.thinkingBudget || 4096
    }

    const apiUrl = `${config.baseUrl}/chat/completions`

    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify(requestBody),
    })

    if (!response.ok) {
      // 尝试读取错误响应体
      let errorText = ""
      try {
        errorText = await response.text()
        console.log("错误响应体:", errorText)
      } catch (e) {
        console.log("无法读取错误响应体")
      }
      throw new Error(`API request failed: ${response.status} - ${errorText}`)
    }

    // 创建一个可读流来转发响应
    const stream = new ReadableStream({
      start(controller) {
        const reader = response.body?.getReader()

        function pump(): Promise<void> {
          return reader!.read().then(({ done, value }) => {
            if (done) {
              controller.close()
              return
            }

            controller.enqueue(value)
            return pump()
          })
        }

        return pump()
      },
    })

    return new NextResponse(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    })
  } catch (error) {
    console.error("Chat API error:", error)
    return NextResponse.json({ 
      error: "Internal server error", 
      details: error instanceof Error ? error.message : String(error)
    }, { status: 500 })
  }
}
