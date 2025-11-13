/** @format */
"use client"

import { useState, useEffect, useCallback, useMemo, useRef } from "react"
import type { AxiosError } from "axios"
import type { ObservationData } from "@/app/dashboard/pro/lib/api/experiments"
import { createExperimentsAPI } from "@/app/dashboard/pro/lib/api/experiments"

export interface UseObservationDataOptions {
  initialStep?: number
  onStepChange?: (step: number) => void
  onObservationDataUpdate?: (data: ObservationData | null) => void
}

export interface UseObservationDataReturn {
  observationData: ObservationData | null
  currentStep: number
  totalSteps: number
  loading: boolean
  error: string | null
  navigateToStep: (step: number) => Promise<void>
  nextStep: () => Promise<void>
  previousStep: () => Promise<void>
  refreshCurrentStep: () => Promise<void>
}

/**
 * ObservationView 数据管理Hook
 *
 * 使用新的观察数据API，直接获取结构化的观察数据
 */
export function useObservationData(
  projectId: string,
  experimentId: string,
  options: UseObservationDataOptions = {}
): UseObservationDataReturn {
  const {
    initialStep,
    onStepChange,
    onObservationDataUpdate
  } = options

  // 状态管理
  const [currentStep, setCurrentStep] = useState(initialStep ?? 0)
  const [totalSteps, setTotalSteps] = useState(0)
  const [observationData, setObservationData] = useState<ObservationData | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // API实例
  const api = useMemo(() => createExperimentsAPI(projectId), [projectId])

  // 缓存管理
  const observationCacheRef = useRef<Map<number, ObservationData>>(new Map())

  type LoadObservationResult =
    | { kind: "success"; data: ObservationData }
    | { kind: "not-found" }
    | { kind: "old-format" }

  // 获取最新完成的步骤
  const getLatestCompletedStep = useCallback(async (): Promise<number> => {
    try {
      const status = await api.getMonitoringStatus(experimentId)

      // 优先从 latest_snapshot 获取最新完成的步骤
      if (status.latest_snapshot?.step_number !== undefined) {
        const latest = Number(status.latest_snapshot.step_number)
        return Number.isFinite(latest) ? Math.max(latest, 0) : 0
      }

      // 备选：从 progress.current_step 获取
      if (status.progress?.current_step !== undefined) {
        return Math.max(status.progress.current_step, 0)
      }

      // 最后的备选：返回0（第一步）
      return 0
    } catch (err) {
      console.error("Failed to get latest completed step:", err)
      return 0
    }
  }, [api, experimentId])

  // 加载指定步骤的观察数据
  const loadObservationStep = useCallback(async (step: number): Promise<LoadObservationResult> => {
    // 检查缓存
    if (observationCacheRef.current.has(step)) {
      const cached = observationCacheRef.current.get(step)!
      console.log(`Using cached observation data for step ${step}`)
      return { kind: "success", data: cached }
    }

    console.log(`Loading observation data for step ${step}`)

    try {
      // 直接调用新的观察数据API
      const observationResponse = await api.fetchObservation(experimentId, step)

      // 更新缓存
      observationCacheRef.current.set(step, observationResponse)

      console.log(`Successfully loaded observation data for step ${step}:`, {
        step: observationResponse.step.number,
        nodeCount: observationResponse.step_flow.nodes.length,
        agentCount: Object.keys(observationResponse.agents_data).length
      })

      return { kind: "success", data: observationResponse }
    } catch (err) {
      const axiosError = err as AxiosError
      if (axiosError?.response?.status === 404) {
        console.warn(`Observation data for step ${step} not found`)
        return { kind: "not-found" }
      }

      if (axiosError?.response?.status === 422) {
        // 旧数据格式的特定处理
        console.warn("Experiment uses old data format, please re-run experiment")
        setError("实验使用旧的数据格式，请重新运行实验以生成观察数据")
        return { kind: "old-format" }
      }

      // 其他错误的处理
      const errorMessage = err instanceof Error ? err.message : 'Unknown error'
      console.error(`Failed to load observation data for step ${step}:`, err)
      setError(errorMessage)
      throw err
    }
  }, [api, experimentId])

  // 导航到指定步骤
  const navigateToStep = useCallback(async (step: number) => {
    if (loading) return

    setLoading(true)
    setError(null)

    try {
      const result = await loadObservationStep(step)

      if (result.kind === "success") {
        const observation = result.data
        setCurrentStep(step)
        setObservationData(observation)
        onStepChange?.(step)
        onObservationDataUpdate?.(observation)

        // 更新总步数（基于观察数据中的信息）
        if (observation.step.number > totalSteps) {
          setTotalSteps(observation.step.number + 1)
        }
      } else if (result.kind === "not-found") {
        // 步骤不存在，保持当前状态
        console.warn(`Step ${step} not found, staying at current step`)
      } else if (result.kind === "old-format") {
        console.warn("Cannot navigate to step due to legacy observation format")
      }
    } catch (err) {
      console.error(`Failed to navigate to step ${step}:`, err)
    } finally {
      setLoading(false)
    }
  }, [loading, loadObservationStep, onStepChange, onObservationDataUpdate, totalSteps])

  // 下一步
  const nextStep = useCallback(async () => {
    await navigateToStep(currentStep + 1)
  }, [navigateToStep, currentStep])

  // 上一步
  const previousStep = useCallback(async () => {
    await navigateToStep(Math.max(0, currentStep - 1))
  }, [navigateToStep, currentStep])

  // 刷新当前步骤
  const refreshCurrentStep = useCallback(async () => {
    observationCacheRef.current.delete(currentStep)
    await navigateToStep(currentStep)
  }, [navigateToStep, currentStep])

  // 初始化：加载最新步骤
  useEffect(() => {
    let isMounted = true

    const initialize = async () => {
      try {
        setLoading(true)
        setError(null)

        // 获取最新完成步骤
        const latestStep = await getLatestCompletedStep()
        console.log(`Latest completed step: ${latestStep}`)

        // 加载最新步骤的数据
        const result = await loadObservationStep(latestStep)

        if (isMounted && result.kind === "success") {
          const observation = result.data
          setCurrentStep(latestStep)
          setObservationData(observation)
          onStepChange?.(latestStep)
          onObservationDataUpdate?.(observation)

          // 设置总步数
          setTotalSteps(latestStep + 1)
        } else if (isMounted && result.kind === "not-found") {
          // 没有找到数据，可能实验尚未开始
          console.warn("No observation data found, experiment may not have started")
          setError("实验尚未开始或没有生成观察数据")
        } else if (isMounted && result.kind === "old-format") {
          console.warn("Latest step uses legacy observation format")
        }
      } catch (err) {
        if (isMounted) {
          const errorMessage = err instanceof Error ? err.message : 'Unknown error'
          console.error("Failed to initialize observation data:", err)
          setError(errorMessage)
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    initialize()

    return () => {
      isMounted = false
    }
  }, [getLatestCompletedStep, loadObservationStep, onStepChange, onObservationDataUpdate])

  return {
    observationData,
    currentStep,
    totalSteps,
    loading,
    error,
    navigateToStep,
    nextStep,
    previousStep,
    refreshCurrentStep
  }
}
