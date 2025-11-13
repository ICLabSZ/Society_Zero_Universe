/** @format */
"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Eye, EyeOff } from "lucide-react"

interface MarkdownRendererProps {
  content: string
  className?: string
}

/**
 * 简单的Markdown渲染器
 *
 * 由于这是一个实验性组件，我们先实现基础的markdown渲染
 * 在生产环境中，建议使用成熟的markdown库如react-markdown
 */
export function MarkdownRenderer({ content, className }: MarkdownRendererProps) {
  const [isRawView, setIsRawView] = useState(false)

  // 简单的markdown解析（基础功能）
  const parseMarkdown = (text: string): JSX.Element => {
    if (isRawView) {
      return <pre className="whitespace-pre-wrap text-sm">{text}</pre>
    }

    const lines = text.split('\n')
    const elements: JSX.Element[] = []
    let currentParagraph: string[] = []

    const flushParagraph = () => {
      if (currentParagraph.length > 0) {
        const paragraphText = currentParagraph.join(' ')
        elements.push(<p key={elements.length} className="mb-2 text-sm">{parseInlineMarkdown(paragraphText)}</p>)
        currentParagraph = []
      }
    }

    lines.forEach((line, index) => {
      const trimmedLine = line.trim()

      // 标题
      if (trimmedLine.startsWith('#')) {
        flushParagraph()
        const level = trimmedLine.match(/^#+/)?.[0].length || 1
        const text = trimmedLine.replace(/^#+\s*/, '')
        const HeadingTag = `h${Math.min(level, 6)}` as keyof JSX.IntrinsicElements
        elements.push(
          <HeadingTag key={elements.length} className={`font-semibold mb-2 ${level === 1 ? 'text-lg' : level === 2 ? 'text-base' : 'text-sm'}`}>
            {text}
          </HeadingTag>
        )
      }
      // 列表项
      else if (trimmedLine.startsWith('-') || trimmedLine.startsWith('*') || /^\d+\./.test(trimmedLine)) {
        flushParagraph()
        const text = trimmedLine.replace(/^[-*]\s*|^\d+\.\s*/, '')
        elements.push(
          <li key={elements.length} className="ml-4 list-disc text-sm mb-1">
            {parseInlineMarkdown(text)}
          </li>
        )
      }
      // 空行
      else if (trimmedLine === '') {
        flushParagraph()
      }
      // 普通文本
      else {
        currentParagraph.push(trimmedLine)
      }
    })

    flushParagraph()

    return <>{elements}</>
  }

  // 内联markdown解析
  const parseInlineMarkdown = (text: string): JSX.Element => {
    // 粗体
    let result = text.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    // 斜体
    result = result.replace(/\*(.*?)\*/g, '<em>$1</em>')
    // 代码
    result = result.replace(/`(.*?)`/g, '<code class="bg-muted px-1 py-0.5 rounded text-xs">$1</code>')

    return <span dangerouslySetInnerHTML={{ __html: result }} />
  }

  return (
    <div className={className}>
      <div className="flex justify-end mb-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIsRawView(!isRawView)}
          className="text-xs h-6 px-2"
        >
          {isRawView ? <Eye className="h-3 w-3 mr-1" /> : <EyeOff className="h-3 w-3 mr-1" />}
          {isRawView ? "渲染视图" : "原始文本"}
        </Button>
      </div>
      {parseMarkdown(content)}
    </div>
  )
}