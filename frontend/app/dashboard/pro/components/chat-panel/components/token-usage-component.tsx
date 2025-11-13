/**
 * TokenUsage信息栏组件 - 支持三层token统计架构
 * 显示在每个agent消息底部的透明横条
 *
 * @format
 */

import React from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip"
import {
	Clock,
	Archive,
	Info,
	ArrowUp,
	ArrowDown,
	DollarSign,
	FileText,
	Gauge,
} from "lucide-react"
import { TokenUsageData } from "@/app/dashboard/pro/lib/chat-service"

interface TokenUsageComponentProps {
	data: TokenUsageData
}

export function TokenUsageComponent({ data }: TokenUsageComponentProps) {
	const {
		// LLM成本统计
		turn_llm_prompt_tokens,
		turn_llm_completion_tokens,
		turn_llm_total_tokens,
		turn_llm_calls,
		// 内容占用统计
		turn_content_user_tokens,
		turn_content_ai_tokens,
		turn_content_total_tokens,
		turn_breakdown,
		// 上下文长度统计
		context_uncompressed_tokens,
		context_summary_tokens,
		context_total_tokens,
		context_compression_ratio,
		// 压缩相关
		compression_threshold,
		tokens_until_compression,
		total_compressions,
		total_tokens_saved,
		// 轮次统计
		total_turns,
		compressed_turns,
		uncompressed_turns,
		timestamp,
	} = data

	// 计算压缩使用率
	const compressionUsageRatio = context_total_tokens / compression_threshold
	const isNearCompression = compressionUsageRatio >= 0.8

	return (
		<TooltipProvider>
			<div
				className='
        flex items-center justify-between
        px-3 py-1.5
        mt-2
        bg-muted/20
        border border-border/30
        rounded-md
        text-xs text-muted-foreground
        backdrop-blur-sm
      '
			>
				{/* 左侧：三层Token统计 */}
				<div className='flex items-center gap-4'>
					{/* 1. LLM成本统计 */}
					<Tooltip>
						<TooltipTrigger asChild>
							<div className='flex items-center gap-1.5'>
								<DollarSign className='w-3 h-3 text-yellow-500' />
								<span className='font-mono text-xs'>
									{turn_llm_total_tokens.toLocaleString()}
								</span>
								<span className='text-[10px] text-muted-foreground/60'>
									({turn_llm_calls}次)
								</span>
							</div>
						</TooltipTrigger>
						<TooltipContent>
							<div className='text-xs space-y-1'>
								<div className='font-semibold text-yellow-600'>
									💰 LLM成本统计
								</div>
								<div>
									提示: {turn_llm_prompt_tokens.toLocaleString()} tokens
								</div>
								<div>
									完成: {turn_llm_completion_tokens.toLocaleString()} tokens
								</div>
								<div>
									调用次数: {turn_llm_calls}次
								</div>
								<div className='font-semibold pt-1'>
									总成本: {turn_llm_total_tokens.toLocaleString()} tokens
								</div>
							</div>
						</TooltipContent>
					</Tooltip>

					{/* 2. 内容占用统计 */}
					<Tooltip>
						<TooltipTrigger asChild>
							<div className='flex items-center gap-1.5'>
								<FileText className='w-3 h-3 text-blue-500' />
								<span className='font-mono text-xs flex items-center gap-1'>
									<ArrowUp className='w-2.5 h-2.5 text-blue-400' />
									{turn_content_user_tokens.toLocaleString()}
									<ArrowDown className='w-2.5 h-2.5 text-green-500' />
									{turn_content_ai_tokens.toLocaleString()}
								</span>
							</div>
						</TooltipTrigger>
						<TooltipContent>
							<div className='text-xs space-y-1'>
								<div className='font-semibold text-blue-600'>
									📝 内容占用统计
								</div>
								<div>
									用户消息: {turn_content_user_tokens.toLocaleString()} tokens
								</div>
								<div>
									AI回复: {turn_content_ai_tokens.toLocaleString()} tokens
								</div>
								<div className='text-[10px] space-y-0.5 mt-1 pt-1 border-t border-border/50'>
									<div>思考: {turn_breakdown.thought} | 动作: {turn_breakdown.action}</div>
									<div>观察: {turn_breakdown.observation} | 回答: {turn_breakdown.final_answer}</div>
								</div>
								<div className='font-semibold pt-1'>
									内容总计: {turn_content_total_tokens.toLocaleString()} tokens
								</div>
							</div>
						</TooltipContent>
					</Tooltip>

					{/* 3. 上下文长度统计 */}
					<Tooltip>
						<TooltipTrigger asChild>
							<div className='flex items-center gap-1.5'>
								<Gauge className={`w-3 h-3 ${
									isNearCompression ? 'text-orange-500' : 'text-green-500'
								}`} />
								<span className='font-mono text-xs'>
									{context_total_tokens.toLocaleString()}
									<span className='text-[10px] text-muted-foreground/60'>
										/{compression_threshold.toLocaleString()}
									</span>
								</span>
							</div>
						</TooltipTrigger>
						<TooltipContent>
							<div className='text-xs space-y-1'>
								<div className='font-semibold text-green-600'>
									📏 上下文长度统计
								</div>
								<div>
									未压缩: {context_uncompressed_tokens.toLocaleString()} tokens
								</div>
								<div>
									摘要: {context_summary_tokens.toLocaleString()} tokens
								</div>
								<div>
									压缩比: {(context_compression_ratio * 100).toFixed(1)}%
								</div>
								<div className={`font-semibold pt-1 ${
									isNearCompression ? 'text-orange-600' : ''
								}`}>
									当前: {context_total_tokens.toLocaleString()}/{compression_threshold.toLocaleString()} tokens
								</div>
								<div className='text-[10px] text-muted-foreground'>
									距离压缩: {tokens_until_compression.toLocaleString()} tokens
								</div>
							</div>
						</TooltipContent>
					</Tooltip>

					{/* 压缩统计信息 */}
					{total_compressions > 0 && (
						<Tooltip>
							<TooltipTrigger asChild>
								<Badge
									variant='secondary'
									className='text-xs px-2 py-0.5 h-5'
								>
									<Archive className='w-3 h-3 mr-1' />
									{total_compressions}次 / {total_tokens_saved.toLocaleString()}
								</Badge>
							</TooltipTrigger>
							<TooltipContent>
								<div className='text-xs space-y-1'>
									<div className='font-semibold text-purple-600'>
										💾 压缩统计
									</div>
									<div>
										压缩次数: {total_compressions}
									</div>
									<div>
										节省tokens: {total_tokens_saved.toLocaleString()}
									</div>
									<div>
										平均节省: {Math.round(total_tokens_saved / total_compressions).toLocaleString()} tokens/次
									</div>
									<div>
										Turn状态: {compressed_turns}/{total_turns} 已压缩
									</div>
								</div>
							</TooltipContent>
						</Tooltip>
					)}
				</div>

				{/* 右侧：时间戳和操作按钮 */}
				<div className='flex items-center gap-2'>
					{/* 轮次信息 */}
					<Tooltip>
						<TooltipTrigger asChild>
							<span className='text-[10px] text-muted-foreground/60 font-mono'>
								#{total_turns}
							</span>
						</TooltipTrigger>
						<TooltipContent>
							<div className='text-xs'>
								轮次 {total_turns}: {compressed_turns}已压缩, {uncompressed_turns}未压缩
							</div>
						</TooltipContent>
					</Tooltip>

					{/* 时间戳 */}
					<Tooltip>
						<TooltipTrigger asChild>
							<div className='flex items-center gap-1'>
								<Clock className='w-3 h-3' />
								<span className='text-xs'>
									{new Date(
										timestamp * 1000
									).toLocaleTimeString()}
								</span>
							</div>
						</TooltipTrigger>
						<TooltipContent>
							<div className='text-xs'>
								响应时间:{" "}
								{new Date(timestamp * 1000).toLocaleString()}
							</div>
						</TooltipContent>
					</Tooltip>

					{/* 详细信息按钮 */}
					<Tooltip>
						<TooltipTrigger asChild>
							<Button
								variant='ghost'
								size='sm'
								className='h-5 w-5 p-0 text-muted-foreground hover:text-foreground'
								onClick={() => {
									console.group("📊 详细Token统计 - 三层架构:")
									console.log("💰 LLM成本:", {
										prompt: turn_llm_prompt_tokens,
										completion: turn_llm_completion_tokens,
										total: turn_llm_total_tokens,
										calls: turn_llm_calls
									})
									console.log("📝 内容占用:", {
										user: turn_content_user_tokens,
										ai: turn_content_ai_tokens,
										total: turn_content_total_tokens,
										breakdown: turn_breakdown
									})
									console.log("📏 上下文长度:", {
										uncompressed: context_uncompressed_tokens,
										summary: context_summary_tokens,
										total: context_total_tokens,
										ratio: context_compression_ratio,
										threshold: compression_threshold,
										until_compression: tokens_until_compression
									})
									console.log("💾 压缩统计:", {
										total_compressions,
										total_tokens_saved,
										turns: `${compressed_turns}/${total_turns}`
									})
									console.groupEnd()
								}}
							>
								<Info className='w-3 h-3' />
							</Button>
						</TooltipTrigger>
						<TooltipContent>
							<div className='text-xs'>查看三层Token统计详情</div>
						</TooltipContent>
					</Tooltip>
				</div>
			</div>
		</TooltipProvider>
	)
}
