/**
 * Environments 视图的全局处理遮罩
 * 显示当前 resource_process_status 的执行进度
 * @format
 */

"use client"

import { useEffect, useRef, useState } from "react"
import { Loader2, Globe2 } from "lucide-react"
import { useResourceProcess } from "@/app/dashboard/pro/components/contexts/resource-process-context"

const SHOW_DELAY_MS = 120
const HIDE_DELAY_MS = 180

export function EnvironmentsProcessingOverlay() {
    const { isProcessing, currentOperationSource } = useResourceProcess("environments")
    const [isVisible, setIsVisible] = useState(false)
    const showTimerRef = useRef<number | null>(null)
    const hideTimerRef = useRef<number | null>(null)

    useEffect(() => {
        // 手动编辑操作不显示动画
        if (currentOperationSource === "user") {
            return
        }

        if (isProcessing) {
            if (hideTimerRef.current) {
                window.clearTimeout(hideTimerRef.current)
                hideTimerRef.current = null
            }
            if (!isVisible && showTimerRef.current === null) {
                showTimerRef.current = window.setTimeout(() => {
                    setIsVisible(true)
                    showTimerRef.current = null
                }, SHOW_DELAY_MS)
            }
        } else {
            if (showTimerRef.current) {
                window.clearTimeout(showTimerRef.current)
                showTimerRef.current = null
            }
            if (isVisible && hideTimerRef.current === null) {
                hideTimerRef.current = window.setTimeout(() => {
                    setIsVisible(false)
                    hideTimerRef.current = null
                }, HIDE_DELAY_MS)
            }
        }

        return () => {
            if (showTimerRef.current) {
                window.clearTimeout(showTimerRef.current)
                showTimerRef.current = null
            }
            if (hideTimerRef.current) {
                window.clearTimeout(hideTimerRef.current)
                hideTimerRef.current = null
            }
        }
    }, [isProcessing, isVisible, currentOperationSource])

    // 手动编辑操作不显示任何UI
    if (currentOperationSource === "user" || !isVisible) {
        return null
    }

    // 根据操作来源确定显示文本
    const isAIOperation = currentOperationSource === "ai"
    const title = isAIOperation ? "AI 正在构建模拟空间" : "加载数据中"
    const subtitle = isAIOperation ? "请稍候，AI正在生成环境配置..." : "请稍候 ..."

    return (
        <div className='absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-background/90 backdrop-blur-md'>
            <div className='relative flex flex-col items-center gap-6 rounded-2xl border bg-card/95 px-12 py-10 shadow-2xl backdrop-blur-sm'>
                {/* 装饰性渐变背景 */}
                <div className='absolute inset-0 -z-10 rounded-2xl bg-gradient-to-br from-blue-500/5 via-transparent to-cyan-500/5' />

                {/* 图标和加载动画 */}
                <div className='relative flex items-center justify-center'>
                    <div className='absolute h-16 w-16 animate-ping rounded-full bg-blue-500/20' />
                    <div className='relative flex h-16 w-16 items-center justify-center rounded-full bg-blue-500/10'>
                        <Globe2 className='h-8 w-8 text-blue-600 dark:text-blue-400 animate-pulse' />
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
                    <div className='h-full w-1/2 animate-[shimmer_2s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-blue-500 to-transparent' />
                </div>
            </div>
        </div>
    )
}
