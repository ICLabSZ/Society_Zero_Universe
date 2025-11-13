/** @format */
"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Copy, CheckCircle, ChevronDown, ChevronRight } from "lucide-react"

interface JsonViewerProps {
  data: any
  className?: string
  expandDepth?: number
}

/**
 * JSON查看器组件
 *
 * 提供可展开/折叠的JSON数据查看功能
 */
export function JsonViewer({ data, className, expandDepth = 1 }: JsonViewerProps) {
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(new Set())
  const [copied, setCopied] = useState(false)

  // 复制到剪贴板
  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (error) {
      console.error("Failed to copy JSON:", error)
    }
  }

  // 切换展开状态
  const toggleExpand = (path: string) => {
    setExpandedPaths(prev => {
      const newSet = new Set(prev)
      if (newSet.has(path)) {
        newSet.delete(path)
      } else {
        newSet.add(path)
      }
      return newSet
    })
  }

  // 渲染JSON值
  const renderValue = (value: any, path: string, depth: number): JSX.Element => {
    // 基本类型
    if (value === null) {
      return <span className="text-muted-foreground italic">null</span>
    }

    if (value === undefined) {
      return <span className="text-muted-foreground italic">undefined</span>
    }

    if (typeof value === "boolean") {
      return <span className={value ? "text-green-600" : "text-red-600"}>{String(value)}</span>
    }

    if (typeof value === "number") {
      return <span className="text-blue-600">{value}</span>
    }

    if (typeof value === "string") {
      return <span className="text-green-700">"{value}"</span>
    }

    // 数组
    if (Array.isArray(value)) {
      const isExpanded = expandedPaths.has(path) || depth < expandDepth
      const isArrayEmpty = value.length === 0

      return (
        <div className="select-none">
          <span
            className="cursor-pointer hover:text-muted-foreground"
            onClick={() => toggleExpand(path)}
          >
            {isArrayEmpty ? (
              <span className="text-gray-500">[]</span>
            ) : (
              <>
                {isExpanded ? <ChevronDown className="inline h-3 w-3" /> : <ChevronRight className="inline h-3 w-3" />}
                <span className="text-gray-500">[</span>
                <span className="text-gray-600 ml-1">{value.length}</span>
                <span className="text-gray-500">]</span>
              </>
            )}
          </span>

          {isExpanded && !isArrayEmpty && (
            <div className="ml-4 border-l border-muted pl-4">
              {value.map((item, index) => (
                <div key={index} className="py-1">
                  <span className="text-gray-600 mr-2">{index}:</span>
                  {renderValue(item, `${path}[${index}]`, depth + 1)}
                </div>
              ))}
            </div>
          )}
        </div>
      )
    }

    // 对象
    if (typeof value === "object") {
      const keys = Object.keys(value)
      const isExpanded = expandedPaths.has(path) || depth < expandDepth
      const isEmpty = keys.length === 0

      return (
        <div className="select-none">
          <span
            className="cursor-pointer hover:text-muted-foreground"
            onClick={() => toggleExpand(path)}
          >
            {isEmpty ? (
              <span className="text-gray-500">{'{}'}</span>
            ) : (
              <>
                {isExpanded ? <ChevronDown className="inline h-3 w-3" /> : <ChevronRight className="inline h-3 w-3" />}
                <span className="text-gray-500">{'{'}</span>
                <span className="text-gray-600 ml-1">{keys.length}</span>
                <span className="text-gray-500">{'}'}</span>
              </>
            )}
          </span>

          {isExpanded && !isEmpty && (
            <div className="ml-4 border-l border-muted pl-4">
              {keys.map(key => (
                <div key={key} className="py-1">
                  <span className="text-gray-800 mr-2 font-medium">"{key}":</span>
                  {renderValue(value[key], `${path}.${key}`, depth + 1)}
                </div>
              ))}
            </div>
          )}
        </div>
      )
    }

    return <span>{String(value)}</span>
  }

  return (
    <div className={className}>
      <div className="flex justify-end mb-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={copyToClipboard}
          className="text-xs h-6 px-2"
        >
          {copied ? (
            <>
              <CheckCircle className="h-3 w-3 mr-1 text-green-600" />
              已复制
            </>
          ) : (
            <>
              <Copy className="h-3 w-3 mr-1" />
              复制
            </>
          )}
        </Button>
      </div>
      <div className="font-mono text-xs">
        {renderValue(data, "root", 0)}
      </div>
    </div>
  )
}