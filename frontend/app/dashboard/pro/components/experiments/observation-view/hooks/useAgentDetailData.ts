/** @format */
"use client"

import { useMemo } from "react"
import type {
  JmespathRoot,
  AgentDetailData,
  InstructResult,
  InterviewResult,
  OperatorResult,
  SelectorResult
} from "../types"

/**
 * Agent详情数据提取Hook
 *
 * 从JMESPath Root中提取指定Agent的详细数据
 */
export function useAgentDetailData(
  agentId: string | null,
  step: number,
  jmespathRoot: JmespathRoot | null
): AgentDetailData | null {
  return useMemo(() => {
    if (!agentId || !jmespathRoot) {
      return null
    }

    try {
      // 从world中提取agent基本信息和状态
      const agentData = jmespathRoot.world.agents_data[agentId]
      if (!agentData) {
        console.warn(`Agent ${agentId} not found in world data`)
        return null
      }

      const basicInfo = {
        id: agentId,
        type: agentData.type || 'unknown',
        archetype: agentData.archetype || 'unknown',
        step: jmespathRoot.step.number
      }

      const state = agentData.state || {}

      // 从所有operators中提取该agent的执行结果
      const instructResults: InstructResult[] = []
      const interviewResults: InterviewResult[] = []
      const otherOperatorResults: OperatorResult[] = []

      Object.values(jmespathRoot.operators).forEach(operator => {
        operator.executions.forEach(execution => {
          if (execution.agent_id === agentId) {
            const resultData = {
              operatorId: operator.id,
              nodeId: operator.node_id,
              agent_id: execution.agent_id,
              status: execution.status,
              execution_time: execution.execution_time,
              inputs: execution.inputs
            }

            if (operator.type === 'instruct') {
              instructResults.push({
                ...resultData,
                output: {
                  performative_output: execution.output?.performative_output || '',
                  structured_output: execution.structured_output,
                  phases: execution.output?.phases || {},
                  total_turns: execution.output?.total_turns || 0,
                  fovs_used: execution.output?.fovs_used || [],
                  actions_taken: execution.output?.actions_taken || [],
                  finish_instruction_called: execution.output?.finish_instruction_called || false
                }
              })
            } else if (operator.type === 'interview') {
              interviewResults.push({
                ...resultData,
                output: {
                  performative_output: execution.output?.performative_output || '',
                  structured_output: execution.structured_output,
                  phases: execution.output?.phases || {},
                  total_turns: execution.output?.total_turns || 0
                }
              })
            } else {
              otherOperatorResults.push({
                operatorId: operator.id,
                operatorType: operator.type,
                nodeId: operator.node_id,
                agent_id: execution.agent_id,
                status: execution.status,
                result: execution.result || {},
                structured_output: execution.structured_output,
                execution_time: execution.execution_time,
                inputs: execution.inputs
              })
            }
          }
        })
      })

      // 从selectors中提取该agent的选择历史
      const selectorHistory: SelectorResult[] = []
      Object.values(jmespathRoot.nodes).forEach(node => {
        if (node.selector?.matched_ids?.includes(agentId)) {
          selectorHistory.push({
            nodeId: node.id,
            selectorParams: node.selector.params || {},
            inputs: node.inputs || {}
          })
        }
      })

      // 按时间顺序排序结果（如果有时间戳信息）
      const sortByExecutionOrder = <T extends { execution_time?: number }>(results: T[]): T[] => {
        return results.sort((a, b) => {
          // 如果有执行时间，按执行时间排序
          if (a.execution_time !== undefined && b.execution_time !== undefined) {
            return a.execution_time - b.execution_time
          }
          // 否则按operator ID排序（假设ID包含执行顺序）
          return a.operatorId.localeCompare(b.operatorId)
        })
      }

      return {
        basicInfo,
        state,
        instructResults: sortByExecutionOrder(instructResults),
        interviewResults: sortByExecutionOrder(interviewResults),
        operatorResults: sortByExecutionOrder(otherOperatorResults),
        selectorHistory: selectorHistory.sort((a, b) => a.nodeId.localeCompare(b.nodeId))
      }
    } catch (error) {
      console.error(`Failed to extract agent detail data for ${agentId}:`, error)
      return null
    }
  }, [agentId, step, jmespathRoot])
}