/**
 * Logics 视图的全局处理遮罩
 * 显示当前 resource_process_status 的执行进度
 * @format
 */

"use client"

import { Loader2, Zap } from "lucide-react"
import { useResourceProcess } from "@/app/dashboard/pro/components/contexts/resource-process-context"
import { useEventBus } from "@/app/dashboard/pro/components/core/event-bus"

export function LogicsProcessingOverlay() {
    const { isProcessing, activeOperations, currentOperationSource } = useResourceProcess("logics")
    const eventBus = useEventBus()

    // 手动编辑操作不显示任何UI
    if (!isProcessing || currentOperationSource === "user") {
        return null
    }

    // 根据操作来源确定显示文本
    const isAIOperation = currentOperationSource === "ai"
    const title = isAIOperation ? "AI 正在生成控制逻辑" : "加载数据中"
    const subtitle = isAIOperation ? "请稍候，AI正在生成逻辑代码..." : "请稍候 ..."

    const latestOperation = activeOperations[activeOperations.length - 1]?.event
    const currentOperationName = latestOperation?.operation

    return (
        <div className='absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-background/90 backdrop-blur-md'>
            <div className='relative flex flex-col items-center gap-6 rounded-2xl border bg-card/95 px-12 py-10 shadow-2xl backdrop-blur-sm'>
                {/* 装饰性渐变背景 */}
                <div className='absolute inset-0 -z-10 rounded-2xl bg-gradient-to-br from-amber-500/5 via-transparent to-orange-500/5' />

                {/* 图标和加载动画 */}
                <div className='relative flex items-center justify-center'>
                    <div className='absolute h-16 w-16 animate-ping rounded-full bg-amber-500/20' />
                    <div className='relative flex h-16 w-16 items-center justify-center rounded-full bg-amber-500/10'>
                        <Zap className='h-8 w-8 text-amber-600 dark:text-amber-400 animate-pulse' />
                    </div>
                </div>

                {/* 主标题 */}
                <div className='flex flex-col items-center gap-3'>
                    <h3 className='text-xl font-semibold tracking-tight'>{title}</h3>
                    <div className='flex items-center gap-2 text-sm text-muted-foreground'>
                        <Loader2 className='h-4 w-4 animate-spin' />
                        <span>{subtitle}</span>
                    </div>
                </div>

                {/* 进度指示器 */}
                <div className='h-1 w-48 overflow-hidden rounded-full bg-muted'>
                    <div className='h-full w-1/2 animate-[shimmer_2s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-amber-500 to-transparent' />
                </div>
            </div>
            {/* {currentOperationName ? (
                <div className='text-xs text-muted-foreground'>
                    当前操作：{currentOperationName}
                </div>
            ) : null}
            <Button
                variant='outline'
                size='sm'
                onClick={() => eventBus.emit("chat:stop-generation")}
            >
                中断生成
            </Button> */}
        </div>
    )
}

