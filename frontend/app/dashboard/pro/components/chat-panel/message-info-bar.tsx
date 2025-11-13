/**
 * 消息底部信息栏组件 - 支持三层token统计架构
 * 显示TokenUsage、智能压缩等次要信息
 * 
 * @format
 */

import React from "react"
import { TokenUsageInfo, TokenUsageData } from "@/app/dashboard/pro/lib/chat-service"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { 
  Tooltip, 
  TooltipContent, 
  TooltipProvider, 
  TooltipTrigger 
} from "@/components/ui/tooltip"
import { 
  BarChart3, 
  Zap, 
  Clock, 
  Archive,
  Info,
  DollarSign,
  FileText,
  Gauge,
} from "lucide-react"

interface MessageInfoBarProps {
  tokenUsage?: TokenUsageInfo | TokenUsageData
  className?: string
}

export function MessageInfoBar({ tokenUsage, className = "" }: MessageInfoBarProps) {
  if (!tokenUsage) return null

  // 检查是否为新的三层统计数据
  const isNewFormat = 'turn_llm_total_tokens' in tokenUsage
  
  if (isNewFormat) {
    // 使用新的三层统计格式
    const data = tokenUsage as TokenUsageData
    const {
      turn_llm_total_tokens,
      turn_llm_calls,
      turn_content_user_tokens,
      turn_content_ai_tokens,
      context_total_tokens,
      compression_threshold,
      total_compressions,
      total_tokens_saved,
      timestamp
    } = data

    const isNearCompression = context_total_tokens / compression_threshold >= 0.8

    return (
      <TooltipProvider>
        <div className={`
          flex items-center justify-between 
          px-3 py-1.5 
          bg-muted/30 
          border-t border-border/50
          text-xs text-muted-foreground
          ${className}
        `}>
          {/* 左侧：三层Token统计（简化版） */}
          <div className="flex items-center gap-3">
            {/* LLM成本 */}
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex items-center gap-1">
                  <DollarSign className="w-3 h-3 text-yellow-500" />
                  <span className="font-mono">
                    {turn_llm_total_tokens.toLocaleString()}
                  </span>
                </div>
              </TooltipTrigger>
              <TooltipContent>
                <div className="text-xs">
                  <div>LLM成本: {turn_llm_total_tokens.toLocaleString()} tokens</div>
                  <div>调用次数: {turn_llm_calls}</div>
                </div>
              </TooltipContent>
            </Tooltip>

            {/* 内容占用 */}
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex items-center gap-1">
                  <FileText className="w-3 h-3 text-blue-500" />
                  <span className="font-mono">
                    {turn_content_user_tokens.toLocaleString()}→{turn_content_ai_tokens.toLocaleString()}
                  </span>
                </div>
              </TooltipTrigger>
              <TooltipContent>
                <div className="text-xs">
                  <div>用户消息: {turn_content_user_tokens.toLocaleString()} tokens</div>
                  <div>AI回复: {turn_content_ai_tokens.toLocaleString()} tokens</div>
                </div>
              </TooltipContent>
            </Tooltip>

            {/* 上下文长度 */}
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex items-center gap-1">
                  <Gauge className={`w-3 h-3 ${isNearCompression ? 'text-orange-500' : 'text-green-500'}`} />
                  <span className="font-mono">
                    {context_total_tokens.toLocaleString()}/{compression_threshold.toLocaleString()}
                  </span>
                </div>
              </TooltipTrigger>
              <TooltipContent>
                <div className="text-xs">
                  <div>上下文长度: {context_total_tokens.toLocaleString()} tokens</div>
                  <div>压缩阈值: {compression_threshold.toLocaleString()} tokens</div>
                </div>
              </TooltipContent>
            </Tooltip>

            {/* 压缩统计 */}
            {total_compressions > 0 && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Badge variant="secondary" className="text-xs px-1.5 py-0.5">
                    <Archive className="w-3 h-3 mr-1" />
                    {total_compressions}次 / {total_tokens_saved.toLocaleString()}
                  </Badge>
                </TooltipTrigger>
                <TooltipContent>
                  <div className="text-xs">
                    <div>压缩次数: {total_compressions}</div>
                    <div>节省tokens: {total_tokens_saved.toLocaleString()}</div>
                  </div>
                </TooltipContent>
              </Tooltip>
            )}
          </div>

          {/* 右侧：时间戳和操作按钮 */}
          <div className="flex items-center gap-2">
            {/* 时间戳 */}
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>{new Date(timestamp * 1000).toLocaleTimeString()}</span>
                </div>
              </TooltipTrigger>
              <TooltipContent>
                <div className="text-xs">
                  响应时间: {new Date(timestamp * 1000).toLocaleString()}
                </div>
              </TooltipContent>
            </Tooltip>

            {/* 详细信息按钮 */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button 
                  variant="ghost" 
                  size="sm" 
                  className="h-5 w-5 p-0 text-muted-foreground hover:text-foreground"
                  onClick={() => {
                    console.log("📊 三层Token统计详情:", data)
                  }}
                >
                  <Info className="w-3 h-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <div className="text-xs">查看三层Token统计详情</div>
              </TooltipContent>
            </Tooltip>
          </div>
        </div>
      </TooltipProvider>
    )
  } else {
    // 保持向后兼容的旧格式
    const data = tokenUsage as TokenUsageInfo
    const {
      turn_input_tokens,
      turn_output_tokens,
      cumulative_input_tokens,
      cumulative_output_tokens,
      memory_compression,
      timestamp
    } = data

    const totalTurnTokens = turn_input_tokens + turn_output_tokens
    const totalCumulativeTokens = cumulative_input_tokens + cumulative_output_tokens

    return (
      <TooltipProvider>
        <div className={`
          flex items-center justify-between 
          px-3 py-1.5 
          bg-muted/30 
          border-t border-border/50
          text-xs text-muted-foreground
          ${className}
        `}>
          {/* 左侧：Token使用统计（旧格式） */}
          <div className="flex items-center gap-3">
            {/* 本轮Token */}
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex items-center gap-1">
                  <BarChart3 className="w-3 h-3" />
                  <span className="font-mono">
                    {turn_input_tokens.toLocaleString()}→{turn_output_tokens.toLocaleString()}
                  </span>
                </div>
              </TooltipTrigger>
              <TooltipContent>
                <div className="text-xs">
                  <div>本轮输入: {turn_input_tokens.toLocaleString()} tokens</div>
                  <div>本轮输出: {turn_output_tokens.toLocaleString()} tokens</div>
                  <div>本轮总计: {totalTurnTokens.toLocaleString()} tokens</div>
                </div>
              </TooltipContent>
            </Tooltip>

            {/* 累计Token */}
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex items-center gap-1">
                  <Zap className="w-3 h-3" />
                  <span className="font-mono">
                    ∑{totalCumulativeTokens.toLocaleString()}
                  </span>
                </div>
              </TooltipTrigger>
              <TooltipContent>
                <div className="text-xs">
                  <div>累计输入: {cumulative_input_tokens.toLocaleString()} tokens</div>
                  <div>累计输出: {cumulative_output_tokens.toLocaleString()} tokens</div>
                  <div>累计总计: {totalCumulativeTokens.toLocaleString()} tokens</div>
                </div>
              </TooltipContent>
            </Tooltip>

            {/* 智能压缩信息 */}
            {memory_compression && memory_compression > 0 && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Badge variant="secondary" className="text-xs px-1.5 py-0.5">
                    <Archive className="w-3 h-3 mr-1" />
                    压缩 {memory_compression.toLocaleString()}
                  </Badge>
                </TooltipTrigger>
                <TooltipContent>
                  <div className="text-xs">
                    智能记忆压缩: {memory_compression.toLocaleString()} tokens
                  </div>
                </TooltipContent>
              </Tooltip>
            )}
          </div>

          {/* 右侧：时间戳和操作按钮 */}
          <div className="flex items-center gap-2">
            {/* 时间戳 */}
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  <span>{new Date(timestamp * 1000).toLocaleTimeString()}</span>
                </div>
              </TooltipTrigger>
              <TooltipContent>
                <div className="text-xs">
                  响应时间: {new Date(timestamp * 1000).toLocaleString()}
                </div>
              </TooltipContent>
            </Tooltip>

            {/* 详细信息按钮 */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button 
                  variant="ghost" 
                  size="sm" 
                  className="h-5 w-5 p-0 text-muted-foreground hover:text-foreground"
                  onClick={() => {
                    console.log("📊 详细Token统计:", tokenUsage)
                  }}
                >
                  <Info className="w-3 h-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <div className="text-xs">查看详细统计信息</div>
              </TooltipContent>
            </Tooltip>
          </div>
        </div>
      </TooltipProvider>
    )
  }
}
