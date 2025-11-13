/** @format */
"use client"

import { useState, useCallback, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  Clock,
  TrendingUp
} from "lucide-react"
import { cn } from "@/lib/utils"

interface StepTimelineNavigatorProps {
  currentStep: number
  totalSteps: number
  onStepChange: (step: number) => void
  onNextStep: () => void
  onPreviousStep: () => void
  loading?: boolean
  className?: string
}

/**
 * 步骤时间轴导航器
 *
 * 提供步骤导航、播放控制和进度显示功能
 */
export function StepTimelineNavigator({
  currentStep,
  totalSteps,
  onStepChange,
  onNextStep,
  onPreviousStep,
  loading = false,
  className
}: StepTimelineNavigatorProps) {
  const [isPlaying, setIsPlaying] = useState(false)
  const [playSpeed, setPlaySpeed] = useState(1000) // 播放间隔（毫秒）

  // 处理滑块变化
  const handleSliderChange = useCallback(([value]: [number]) => {
    onStepChange(value)
  }, [onStepChange])

  // 播放/暂停控制
  const togglePlay = useCallback(() => {
    setIsPlaying(prev => !prev)
  }, [])

  // 播放逻辑
  useEffect(() => {
    if (!isPlaying) return

    const interval = setInterval(() => {
      if (currentStep < totalSteps) {
        onNextStep()
      } else {
        setIsPlaying(false) // 到达最后一步时停止播放
      }
    }, playSpeed)

    return () => clearInterval(interval)
  }, [isPlaying, currentStep, totalSteps, onNextStep, playSpeed])

  // 跳转到开始
  const goToStart = useCallback(() => {
    onStepChange(0)
    setIsPlaying(false)
  }, [onStepChange])

  // 跳转到结束
  const goToEnd = useCallback(() => {
    onStepChange(totalSteps)
    setIsPlaying(false)
  }, [onStepChange, totalSteps])

  // 进度百分比
  const progressPercentage = totalSteps > 0
    ? (currentStep / totalSteps) * 100
    : currentStep > 0
      ? 100
      : 0

  return (
    <div className={cn("p-4 space-y-3", className)}>
      {/* 顶部控制栏 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="font-mono">
            Step {currentStep} / {totalSteps}
          </Badge>

          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            <TrendingUp className="h-3 w-3" />
            <span>{progressPercentage.toFixed(1)}%</span>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="sm"
            onClick={goToStart}
            disabled={loading || currentStep === 0}
          >
            <SkipBack className="h-4 w-4" />
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={onPreviousStep}
            disabled={loading || currentStep === 0}
          >
            <SkipBack className="h-4 w-4 rotate-180" />
          </Button>

          <Button
            variant={isPlaying ? "default" : "outline"}
            size="sm"
            onClick={togglePlay}
            disabled={loading}
          >
            {isPlaying ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4" />
            )}
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={onNextStep}
            disabled={loading}
          >
            <SkipForward className="h-4 w-4" />
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={goToEnd}
            disabled={loading || currentStep === totalSteps}
          >
            <SkipForward className="h-4 w-4 rotate-180" />
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => onStepChange(currentStep)}
            disabled={loading}
          >
            <RotateCcw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* 进度滑块 */}
      <div className="space-y-2">
        <div className="flex items-center gap-3">
          <Slider
            value={[currentStep]}
            onValueChange={handleSliderChange}
            max={Math.max(totalSteps, currentStep + 1)}
            min={0}
            step={1}
            disabled={loading}
            className="flex-1"
          />

          {/* 步骤输入框 */}
          <div className="flex items-center gap-1">
            <input
              type="number"
              min={0}
              value={currentStep}
              onChange={(e) => {
                const value = parseInt(e.target.value)
                if (!isNaN(value) && value >= 0) {
                  onStepChange(value)
                }
              }}
              className="w-16 px-2 py-1 text-sm border rounded focus:outline-none focus:ring-2 focus:ring-primary"
              disabled={loading}
            />
            <span className="text-sm text-muted-foreground">/ {totalSteps}</span>
          </div>
        </div>

        {/* 播放速度控制 */}
        {isPlaying && (
          <div className="flex items-center gap-2">
            <Clock className="h-3 w-3 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">播放速度:</span>
            <select
              value={playSpeed}
              onChange={(e) => setPlaySpeed(parseInt(e.target.value))}
              className="text-xs border rounded px-1 py-0.5 focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value={500}>0.5x</option>
              <option value={1000}>1x</option>
              <option value={2000}>2x</option>
              <option value={5000}>5x</option>
            </select>
          </div>
        )}
      </div>

      {/* 加载状态 */}
      {loading && (
        <Card className="bg-muted/30">
          <CardContent className="py-2">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <div className="animate-spin rounded-full h-3 w-3 border border-current border-t-transparent"></div>
              <span>加载步骤数据中...</span>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
