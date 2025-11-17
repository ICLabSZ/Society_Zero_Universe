"use client"

import { useState } from "react"
import apiClient from "@/app/dashboard/basic/lib/api/client"
import { sseStreamRequest } from "@/app/dashboard/basic/lib/api/sse"

export function useCodeRules(experimentID: string | null, enableFunction: boolean) {
  const [codeRules, setCodeRules] = useState<string>("")
  const [rulesInstruction, setRulesInstruction] = useState<string>("")
  const [isGenerating, setIsGenerating] = useState(false)
  const [isExplaining, setIsExplaining] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const generateCodeRules = async () => {
    if (!experimentID || !enableFunction) return

    // 如果已经在生成中，不要重复触发
    if (isGenerating) return

    try {
      setIsGenerating(true)
      setCodeRules("")

      sseStreamRequest<{ chunk: string }>(
        `/experiments/${experimentID}/code_rules/stream`,
        { id: experimentID },
        {
          onMessage: (data) => {
            try {
              if (data && data.chunk) {
                setCodeRules((prev) => prev + data.chunk)
              }
            } catch (error) {
              console.error("Error parsing JSON:", error)
              setCodeRules((prev) => prev + data)
            }
          },
          onClose: () => {
            setIsGenerating(false)
          },
          onError: (error) => {
            console.error("Error generating code rules:", error)
            setIsGenerating(false)
            setError(`生成代码规则失败: ${error}`)
          },
        }
      )
    } catch (error) {
      console.error("Error generating code rules:", error)
      setIsGenerating(false)
      setError(`生成代码规则失败: ${error}`)
    }
  }

  const saveCodeRules = async (rules: string) => {
    if (!experimentID || !enableFunction) return

    try {
      await apiClient.post(`/experiments/${experimentID}/code_rules/edit`, {
        code_rules: rules,
      })
      setCodeRules(rules)
    } catch (error) {
      console.error("保存代码规则失败:", error)
      setError(`保存代码规则失败: ${error}`)
    }
  }

  const explainCodeRules = async () => {
    if (!experimentID || !codeRules || !enableFunction) return

    try {
      setIsExplaining(true)
      setRulesInstruction("")

      sseStreamRequest<{ chunk: string }>(
        `/experiments/${experimentID}/code_rules/explain`,
        {
          code_rules: codeRules,
        },
        {
          onMessage: (data) => {
            try {
              if (data && data.chunk) {
                setRulesInstruction((prev) => prev + data.chunk)
              }
            } catch (error) {
              console.error("Error parsing JSON:", error)
              setRulesInstruction((prev) => prev + data)
            }
          },
          onClose: () => {
            setIsExplaining(false)
          },
          onError: (error) => {
            console.error("Error explaining code rules:", error)
            setIsExplaining(false)
            setError(`解释代码规则失败: ${error}`)
          },
        }
      )
    } catch (error) {
      console.error("Error explaining code rules:", error)
      setIsExplaining(false)
      setError(`解释代码规则失败: ${error}`)
    }
  }

  return {
    codeRules,
    setCodeRules,
    rulesInstruction,
    setRulesInstruction,
    isGenerating,
    isExplaining,
    error,
    generateCodeRules,
    saveCodeRules,
    explainCodeRules,
  }
}
