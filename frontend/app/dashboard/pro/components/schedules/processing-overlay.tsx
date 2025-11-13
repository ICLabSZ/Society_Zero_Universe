/**
 * Schedules 视图的全局处理遮罩
 * 显示当前 resource_process_status 的执行进度
 * @format
 */

"use client"

import { Loader2, Calendar } from "lucide-react"
import { useResourceProcess } from "@/app/dashboard/pro/components/contexts/resource-process-context"
import { useEventBus } from "@/app/dashboard/pro/components/core/event-bus"

export function SchedulesProcessingOverlay() {
    const { isProcessing, activeOperations, currentOperationSource } = useResourceProcess("schedules")
    const eventBus = useEventBus()

    // 手动编辑操作不显示任何UI
    if (!isProcessing || currentOperationSource === "user") {
        return null
    }

    const latestOperation = activeOperations[activeOperations.length - 1]?.event

    // 综合判断是否为AI操作：优先使用新的operation_source字段，然后回退到turn字段检测
    const isAIGenerated = (() => {
        // 优先使用新的operation_source字段
        if (currentOperationSource === "ai") {
            return true
        }

        // 回退到现有的turn字段检测逻辑
        if (typeof latestOperation?.turn === "number") {
            return true
        }
        if (
            latestOperation?.metadata &&
            typeof latestOperation.metadata === "object" &&
            latestOperation.metadata !== null &&
            "turn" in latestOperation.metadata
        ) {
            const metadataTurn = (latestOperation.metadata as Record<string, unknown>).turn
            if (typeof metadataTurn === "number") {
                return true
            }
            if (
                typeof metadataTurn === "string" &&
                metadataTurn.trim().length > 0 &&
                !Number.isNaN(Number.parseInt(metadataTurn, 10))
            ) {
                return true
            }
        }
        return false
    })()

    return (
        <div className='absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-background/90 backdrop-blur-md'>
            <div className='relative flex flex-col items-center gap-6 rounded-2xl border bg-card/95 px-12 py-10 shadow-2xl backdrop-blur-sm'>
                {/* 装饰性渐变背景 */}
                <div className='absolute inset-0 -z-10 rounded-2xl bg-gradient-to-br from-emerald-500/5 via-transparent to-teal-500/5' />

                {/* 图标和加载动画 */}
                <div className='relative flex items-center justify-center'>
                    <div className='absolute h-16 w-16 animate-ping rounded-full bg-emerald-500/20' />
                    <div className='relative flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/10'>
                        <Calendar className='h-8 w-8 text-emerald-600 dark:text-emerald-400 animate-pulse' />
                    </div>
                </div>

                {/* 主标题 */}
                <div className='flex flex-col items-center gap-3'>
                    <h3 className='text-xl font-semibold tracking-tight'>
                        {isAIGenerated ? "AI 正在规划实验流程" : "加载数据中"}
                    </h3>
                    <div className='flex items-center gap-2 text-sm text-muted-foreground'>
                        <Loader2 className='h-4 w-4 animate-spin' />
                        <span>
                            {isAIGenerated
                                ? "请耐心等待，该阶段时间可能比较长..."
                                : "请稍候 ..."
                            }
                        </span>
                    </div>
                </div>

                {/* 进度指示器 */}
                <div className='h-1 w-48 overflow-hidden rounded-full bg-muted'>
                    <div className='h-full w-1/2 animate-[shimmer_2s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-emerald-500 to-transparent' />
                </div>

                {/* AI 生成时的额外提示 */}
                {isAIGenerated && (
                    <div className='mt-2 rounded-lg bg-muted/50 px-4 py-2 text-xs text-muted-foreground'>
                        AI 正在分析项目需求并生成最优方案
                    </div>
                )}
            </div>
        </div>
    )
}
