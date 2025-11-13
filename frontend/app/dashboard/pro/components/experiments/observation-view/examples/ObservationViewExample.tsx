/** @format */
"use client"

import { useState } from "react"
import { ObservationView } from "../index"
import type { JmespathRoot } from "../types"

/**
 * ObservationView使用示例
 *
 * 这个组件展示了如何在你的应用中使用ObservationView
 */

// 模拟的JMESPath数据 - 用于演示
const mockJmespathRoot: JmespathRoot = {
  step: { number: 1 },
  nodes: {
    "node_select_agents": {
      id: "node_select_agents",
      inputs: {},
      selector: {
        params: { "type": "all" },
        match_count: 3,
        matched_ids: ["agent_1", "agent_2", "agent_3"],
        diagnostics: {}
      },
      operators: {
        "instruct_1": {
          id: "instruct_1",
          node_id: "node_select_agents",
          type: "instruct",
          description: "Give initial instruction",
          executions: [
            {
              agent_id: "agent_1",
              status: "success",
              output: {
                performative_output: "I understand the task and will proceed with the analysis.",
                structured_output: {
                  action: "analyze",
                  confidence: 0.9,
                  next_steps: ["gather_data", "process_information"]
                },
                phases: {
                  "understanding": "I need to analyze the current situation",
                  "planning": "I will gather relevant data first",
                  "response": "Based on my analysis..."
                },
                total_turns: 3,
                fovs_used: ["get_market_status", "get_team_dynamics"],
                actions_taken: [],
                finish_instruction_called: true
              },
              result: {
                performative_output: "I understand the task and will proceed with the analysis.",
                structured_output: {
                  action: "analyze",
                  confidence: 0.9,
                  next_steps: ["gather_data", "process_information"]
                },
                phases: {
                  "understanding": "I need to analyze the current situation",
                  "planning": "I will gather relevant data first",
                  "response": "Based on my analysis..."
                },
                total_turns: 3,
                fovs_used: ["get_market_status", "get_team_dynamics"],
                actions_taken: [],
                finish_instruction_called: true
              },
              execution_time: 1.234,
              inputs: {
                instruction: "Analyze the current market situation",
                context: { "priority": "high" }
              }
            },
            {
              agent_id: "agent_2",
              status: "success",
              output: {
                performative_output: "I'll examine the market trends and provide insights.",
                structured_output: {
                  market_trend: "bullish",
                  confidence: 0.85,
                  factors: ["economic_growth", "investor_sentiment"]
                },
                phases: {
                  "understanding": "Market analysis task",
                  "research": "Gathering market data",
                  "analysis": "Evaluating trends",
                  "response": "Market appears bullish"
                },
                total_turns: 2,
                fovs_used: ["get_market_status"],
                actions_taken: [],
                finish_instruction_called: true
              },
              execution_time: 0.987,
              inputs: {
                instruction: "Analyze the current market situation"
              }
            }
          ]
        }
      },
      converter: {
        output: {
          analysis_complete: true,
          summary: "Market analysis completed successfully"
        }
      }
    },
    "node_interview": {
      id: "node_interview",
      inputs: {},
      selector: {
        params: { "type": "random", "count": 1 },
        match_count: 1,
        matched_ids: ["agent_3"],
        diagnostics: {}
      },
      operators: {
        "interview_1": {
          id: "interview_1",
          node_id: "node_interview",
          type: "interview",
          description: "Conduct interview with selected agent",
          executions: [
            {
              agent_id: "agent_3",
              status: "success",
              output: {
                performative_output: "Based on my experience, I believe the current strategy needs adjustment. The market conditions have changed significantly from what we initially anticipated.",
                structured_output: {
                  recommendation: "adjust_strategy",
                  reasoning: "market_conditions_changed",
                  confidence: 0.8
                },
                phases: {
                  "understanding": "Understanding the interview question",
                  "reflection": "Analyzing past experiences",
                  "response": "Providing recommendation"
                },
                total_turns: 1
              },
              execution_time: 0.654,
              inputs: {
                question: "What do you think about our current strategy?"
              }
            }
          ]
        }
      }
    }
  },
  operators: {
    "instruct_1": {
      id: "instruct_1",
      node_id: "node_select_agents",
      type: "instruct",
      description: "Give initial instruction",
      executions: [
        {
          agent_id: "agent_1",
          status: "success",
          output: {
            performative_output: "I understand the task and will proceed with the analysis.",
            structured_output: {
              action: "analyze",
              confidence: 0.9,
              next_steps: ["gather_data", "process_information"]
            },
            phases: {
              "understanding": "I need to analyze the current situation",
              "planning": "I will gather relevant data first",
              "response": "Based on my analysis..."
            },
            total_turns: 3,
            fovs_used: ["get_market_status", "get_team_dynamics"],
            actions_taken: [],
            finish_instruction_called: true
          },
          result: {
            performative_output: "I understand the task and will proceed with the analysis.",
            structured_output: {
              action: "analyze",
              confidence: 0.9,
              next_steps: ["gather_data", "process_information"]
            },
            phases: {
              "understanding": "I need to analyze the current situation",
              "planning": "I will gather relevant data first",
              "response": "Based on my analysis..."
            },
            total_turns: 3,
            fovs_used: ["get_market_status", "get_team_dynamics"],
            actions_taken: [],
            finish_instruction_called: true
          },
          execution_time: 1.234,
          inputs: {
            instruction: "Analyze the current market situation",
            context: { "priority": "high" }
          }
        },
        {
          agent_id: "agent_2",
          status: "success",
          output: {
            performative_output: "I'll examine the market trends and provide insights.",
            structured_output: {
              market_trend: "bullish",
              confidence: 0.85,
              factors: ["economic_growth", "investor_sentiment"]
            },
            phases: {
              "understanding": "Market analysis task",
              "research": "Gathering market data",
              "analysis": "Evaluating trends",
              "response": "Market appears bullish"
            },
            total_turns: 2,
            fovs_used: ["get_market_status"],
            actions_taken: [],
            finish_instruction_called: true
          },
          execution_time: 0.987,
          inputs: {
            instruction: "Analyze the current market situation"
          }
        }
      ]
    }
  },
  world: {
    step: 1,
    agents_data: {
      "agent_1": {
        id: "agent_1",
        type: "analyst",
        archetype: "llm",
        state: {
          mood: 0.8,
          energy: 0.9,
          current_task: "market_analysis",
          expertise: ["finance", "economics", "market_research"],
          confidence_level: 0.85
        },
        properties: {
          location: "office",
          department: "research",
          years_experience: 5
        },
        reminders: [],
        persona: "You are an experienced financial analyst with expertise in market research and economic analysis. Provide detailed insights based on data and trends."
      },
      "agent_2": {
        id: "agent_2",
        type: "analyst",
        archetype: "llm",
        state: {
          mood: 0.7,
          energy: 0.8,
          current_task: "market_analysis",
          specialization: "technology_stocks",
          risk_tolerance: "medium"
        },
        properties: {
          location: "remote",
          department: "tech_analysis",
          focus_area: "nasdaq"
        },
        reminders: [],
        persona: "You are a technology-focused analyst specializing in stock market trends and tech company performance."
      },
      "agent_3": {
        id: "agent_3",
        type: "strategist",
        archetype: "llm",
        state: {
          mood: 0.6,
          energy: 0.7,
          current_task: "strategy_review",
          strategic_thinking_level: 0.9,
          risk_assessment: "conservative"
        },
        properties: {
          location: "executive_office",
          department: "strategy",
          decision_level: "senior"
        },
        reminders: [],
        persona: "You are a senior strategist with extensive experience in business planning and risk assessment. Focus on long-term strategic implications."
      }
    },
    environment_data: {
      type: "market_simulation",
      state: {
        market_condition: "volatile",
        economic_indicator: "positive",
        investor_sentiment: "optimistic",
        market_volatility_index: 0.15,
        trading_volume: "high"
      }
    }
  },
  step_context: {
    experiment_id: "market_analysis_001",
    start_time: "2025-01-01T00:00:00Z",
    configuration: {
      analysis_depth: "comprehensive",
      time_horizon: "short_term",
      risk_considerations: true
    }
  },
  debug: {
    selectors: [
      {
        node_id: "node_select_agents",
        params: { "type": "all" },
        match_count: 3,
        matched_ids: ["agent_1", "agent_2", "agent_3"],
        diagnostics: {}
      },
      {
        node_id: "node_interview",
        params: { "type": "random", "count": 1 },
        match_count: 1,
        matched_ids: ["agent_3"],
        diagnostics: {}
      }
    ]
  }
}

/**
 * ObservationView示例组件
 *
 * 使用模拟数据展示ObservationView的功能
 */
export function ObservationViewExample() {
  const [mockMode, setMockMode] = useState(true)
  const [projectId] = useState("demo-project-001")
  const [experimentId] = useState("demo-experiment-001")
  const [environmentType] = useState("social_network")

  // 在真实环境中，你会使用真实的API调用
  const handleRealDataLoad = async () => {
    // 这里可以调用真实的API来获取数据
    console.log("Loading real data for experiment:", experimentId)
    setMockMode(false)
  }

  return (
    <div className="w-full h-screen bg-background">
      {/* 顶部工具栏 */}
      <div className="p-4 border-b">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">ObservationView 示例</h1>
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground">
              当前模式: {mockMode ? "模拟数据" : "真实数据"}
            </span>
            <button
              onClick={handleRealDataLoad}
              className="px-4 py-2 bg-primary text-primary-foreground rounded hover:bg-primary/90"
            >
              切换到真实数据
            </button>
          </div>
        </div>
      </div>

      {/* ObservationView 组件 */}
      <div className="h-[calc(100vh-80px)]">
        {mockMode ? (
          // 模拟数据模式 - 用于演示和测试
          <MockObservationView
            experimentId={experimentId}
            environmentType={environmentType}
            mockData={mockJmespathRoot}
          />
        ) : (
          // 真实数据模式 - 连接到真实的API
          <ObservationView
            projectId={projectId}
            experimentId={experimentId}
            environmentType={environmentType}
          />
        )}
      </div>
    </div>
  )
}

/**
 * 模拟数据版本的ObservationView
 * 用于演示和测试目的
 */
function MockObservationView({
  experimentId,
  environmentType,
  mockData
}: {
  experimentId: string
  environmentType: string
  mockData: JmespathRoot
}) {
  // 模拟API调用的Hook
  const useMockObservationData = () => {
    const [currentStep, setCurrentStep] = useState(1)
    const [totalSteps] = useState(10)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const navigateToStep = async (step: number) => {
      setLoading(true)
      // 模拟API调用延迟
      await new Promise(resolve => setTimeout(resolve, 300))
      setCurrentStep(step)
      setLoading(false)
    }

    const nextStep = async () => {
      if (currentStep < totalSteps) {
        await navigateToStep(currentStep + 1)
      }
    }

    const previousStep = async () => {
      if (currentStep > 1) {
        await navigateToStep(currentStep - 1)
      }
    }

    return {
      jmespathRoot: mockData,
      currentStep,
      totalSteps,
      loading,
      error,
      navigateToStep,
      nextStep,
      previousStep,
      refreshCurrentStep: () => navigateToStep(currentStep)
    }
  }

  // 使用模拟Hook
  const {
    jmespathRoot,
    currentStep,
    totalSteps,
    loading,
    error,
    navigateToStep,
    nextStep,
    previousStep
  } = useMockObservationData()

  // 从模拟数据中提取环境可视化数据
  const environmentData = {
    nodes: Object.values(mockData.world.agents_data).map(agent => ({
      id: agent.id,
      name: agent.id,
      type: agent.type,
      ...agent.state
    })),
    links: [
      // 模拟一些连接关系
      { source: "agent_1", target: "agent_2" },
      { source: "agent_2", target: "agent_3" }
    ]
  }

  // 这里复用真实的ObservationView组件，但使用模拟数据
  // 为了简化，我们创建一个简化版本
  return (
    <div className="w-full h-full flex items-center justify-center">
      <div className="text-center space-y-4 max-w-md">
        <div className="text-6xl">🔬</div>
        <h2 className="text-2xl font-bold">ObservationView 模拟模式</h2>
        <p className="text-muted-foreground">
          这是一个模拟数据演示。在实际使用中，ObservationView会连接到真实的实验数据API。
        </p>
        <div className="space-y-2 text-left">
          <h3 className="font-semibold">当前模拟数据包含:</h3>
          <ul className="text-sm text-muted-foreground space-y-1">
            <li>• 3个Agent (analyst, analyst, strategist)</li>
            <li>• 2个执行节点 (select_agents, interview)</li>
            <li>• Instruct和Interview操作</li>
            <li>• 完整的状态和执行结果</li>
            <li>• 环境状态信息</li>
          </ul>
        </div>
        <div className="text-sm text-muted-foreground">
          <p>步骤: {currentStep} / {totalSteps}</p>
          <p>环境类型: {environmentType}</p>
          <p>Agent数量: {environmentData.nodes.length}</p>
        </div>
      </div>
    </div>
  )
}
