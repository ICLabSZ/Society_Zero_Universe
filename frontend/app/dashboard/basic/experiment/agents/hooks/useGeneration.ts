import { useState, useCallback, useRef, useEffect } from "react"
import apiClient from "@/app/dashboard/basic/lib/api/client"
import { toast } from "@/hooks/use-toast"

export type GenerationStatus = {
  status: "idle" | "in_progress" | "completed" | "failed"
  progress: number
  message: string
}

export const useGeneration = (experimentID: string | null, onGenerationComplete: () => void) => {
  const [generationStatus, setGenerationStatus] = useState<GenerationStatus>({
    status: "idle",
    progress: 0,
    message: "",
  })
  const [isPolling, setIsPolling] = useState(false)
  const pollingRef = useRef<NodeJS.Timeout | null>(null)

  const checkStatus = useCallback(async () => {
    if (!experimentID) return
    try {
      const res = await apiClient.get<GenerationStatus>(`/experiments/${experimentID}/actors/generate/status`)
      const newStatus = res
      setGenerationStatus(newStatus)

      if (newStatus?.status === "in_progress") {
        setIsPolling(true)
      } else {
        setIsPolling(false)
        if (newStatus?.status === "completed") {
          toast({ title: "生成完成!", description: newStatus?.message })
        }
        onGenerationComplete() // Callback to refresh data
      }
    } catch (error) {
      console.error("Polling status failed:", error)
      setIsPolling(false)
      toast({ title: "出现错误", description: "获取生成状态失败。", variant: "destructive" })
    }
  }, [experimentID, onGenerationComplete])

  const startGeneration = async () => {
    if (!experimentID) return
    try {
      await apiClient.post(`/experiments/${experimentID}/actors/generate`)
      setGenerationStatus({ status: "in_progress", progress: 0, message: "正在开始生成..." })
      setIsPolling(true)
    } catch (error) {
      console.error("Failed to start generation:", error)
      toast({ title: "生成启动失败", variant: "destructive" })
    }
  }

  const stopGeneration = async () => {
    if (!experimentID) return
    setIsPolling(false)
    try {
      await apiClient.post(`/experiments/${experimentID}/actors/generate/stop`)
      toast({ title: "已发送停止生成请求" })
      setGenerationStatus(prev => ({ ...prev, status: "idle", message: "用户已请求停止。" }))
    } catch (error) {
      console.error("Failed to stop generation:", error)
      toast({ title: "停止请求失败", variant: "destructive" })
    }
  }

  useEffect(() => {
    if (isPolling) {
      const intervalId = setInterval(checkStatus, 2000)
      pollingRef.current = intervalId
    } else {
      if (pollingRef.current) {
        clearInterval(pollingRef.current)
        pollingRef.current = null
      }
    }
    return () => {
      if (pollingRef.current) clearInterval(pollingRef.current)
    }
  }, [isPolling, checkStatus])

  // Initial status check on mount
  useEffect(() => {
    if (experimentID) {
      checkStatus()
    }
  }, [experimentID, checkStatus])

  return {
    generationStatus,
    isGenerating: generationStatus?.status === "in_progress",
    startGeneration,
    stopGeneration,
  }
}
