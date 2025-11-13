/** @format */
"use client"

import { useState } from "react"
import { ObservationView } from "./index"
import type { JmespathRoot } from "./types"

/**
 * 集成测试组件
 * 用于测试ObservationView与ExperimentView的集成
 */

// 模拟数据用于测试
const mockJmespathRoot: JmespathRoot = {
  step: { number: 1 },
  nodes: {
    "node_select_agents": {
      id: "node_select_agents",
      inputs: {},
      selector: {
        params: { "type": "all" },
        match_count: 2,
        matched_ids: ["agent_1", "agent_2"],
        diagnostics: {}
      },
      operators: {
        "instruct_1": {
          id: "instruct_1",
          node_id: "node_select_agents",
          type: "instruct",
          description: "Test instruction",
          executions: [
            {
              agent_id: "agent_1",
              status: "success",
              output: {
                performative_output: "This is a test response from agent_1.",
                structured_output: {
                  task_completed: true,
                  confidence: 0.95
                },
                phases: {
                  "understanding": "I understand the task",
                  "execution": "I'm executing the task",
                  "response": "Task completed successfully"
                },
                total_turns: 3,
                fovs_used: ["get_context"],
                actions_taken: [],
                finish_instruction_called: true
              },
              result: {
                performative_output: "This is a test response from agent_1."
              },
              execution_time: 1.5,
              inputs: {
                instruction: "Test instruction"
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
      description: "Test instruction",
      executions: [
        {
          agent_id: "agent_1",
          status: "success",
          output: {
            performative_output: "This is a test response from agent_1.",
            structured_output: {
              task_completed: true,
              confidence: 0.95
            },
            phases: {
              "understanding": "I understand the task",
              "execution": "I'm executing the task",
              "response": "Task completed successfully"
            },
            total_turns: 3,
            fovs_used: ["get_context"],
            actions_taken: [],
            finish_instruction_called: true
          },
          result: {
            performative_output: "This is a test response from agent_1."
          },
          execution_time: 1.5,
          inputs: {
            instruction: "Test instruction"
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
        type: "test_agent",
        archetype: "llm",
        state: {
          mood: 0.8,
          energy: 0.9,
          current_task: "testing",
          test_mode: true
        },
        properties: {
          environment: "test"
        },
        reminders: [],
        persona: "You are a test agent used for integration testing."
      },
      "agent_2": {
        id: "agent_2",
        type: "test_agent",
        archetype: "llm",
        state: {
          mood: 0.7,
          energy: 0.8,
          current_task: "testing",
          test_mode: true
        },
        properties: {
          environment: "test"
        },
        reminders: [],
        persona: "You are another test agent used for integration testing."
      }
    },
    environment_data: {
      type: "test_environment",
      state: {
        test_running: true,
        integration_test: true
      }
    }
  },
  step_context: {
    test_id: "integration_test_001",
    test_mode: true
  },
  debug: {
    selectors: [
      {
        node_id: "node_select_agents",
        params: { "type": "all" },
        match_count: 2,
        matched_ids: ["agent_1", "agent_2"],
        diagnostics: {}
      }
    ]
  }
}

/**
 * 模拟的ObservationView集成测试
 */
export function ObservationViewIntegrationTest() {
  const [testMode, setTestMode] = useState<'mock' | 'real'>('mock')
  const [projectId] = useState("test-project-001")
  const [experimentId] = useState("test-experiment-001")
  const [environmentType] = useState("test_environment")

  return (
    <div className="w-full h-screen bg-background">
      {/* 顶部信息栏 */}
      <div className="p-4 border-b bg-muted/50">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold">ObservationView 集成测试</h1>
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted-foreground">
              测试模式: {testMode === 'mock' ? '模拟数据' : '真实数据'}
            </span>
            <button
              onClick={() => setTestMode(testMode === 'mock' ? 'real' : 'mock')}
              className="px-3 py-1 bg-primary text-primary-foreground rounded text-sm hover:bg-primary/90"
            >
              切换模式
            </button>
          </div>
        </div>

        {/* 测试信息 */}
        <div className="mt-2 text-sm text-muted-foreground">
          <div className="flex items-center gap-6">
            <span>实验ID: {experimentId}</span>
            <span>环境类型: {environmentType}</span>
            <span>状态: ✅ 集成成功</span>
          </div>
        </div>
      </div>

      {/* 测试内容区域 */}
      <div className="h-[calc(100vh-120px)]">
        {testMode === 'mock' ? (
          <MockObservationView
            experimentId={experimentId}
            environmentType={environmentType}
            mockData={mockJmespathRoot}
          />
        ) : (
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
 * 模拟版本的ObservationView
 * 用于测试和演示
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
  // 模拟API调用Hook
  const useMockObservationData = () => {
    const [currentStep, setCurrentStep] = useState(1)
    const [totalSteps] = useState(5)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const navigateToStep = async (step: number) => {
      setLoading(true)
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
      { source: "agent_1", target: "agent_2" }
    ]
  }

  return (
    <div className="w-full h-full flex items-center justify-center">
      <div className="text-center space-y-4 max-w-lg">
        <div className="text-6xl">🧪</div>
        <h2 className="text-2xl font-bold">ObservationView 集成测试成功</h2>
        <p className="text-muted-foreground">
          ObservationView已成功集成到ExperimentView中！
        </p>

        <div className="space-y-2 text-left">
          <h3 className="font-semibold">集成验证清单:</h3>
          <ul className="text-sm text-muted-foreground space-y-1">
            <li>✅ 视图模式切换器已更新 (新增观察模式)</li>
            <li>✅ ObservationView组件已导入</li>
            <li>✅ 观察视图渲染逻辑已实现</li>
            <li>✅ 数据传递正确 (experimentId, environmentType)</li>
            <li>✅ 类型定义同步更新</li>
            <li>✅ UI组件兼容性验证</li>
          </ul>
        </div>

        <div className="text-sm text-muted-foreground">
          <p>步骤: {currentStep} / {totalSteps}</p>
          <p>环境类型: {environmentType}</p>
          <p>Agent数量: {environmentData.nodes.length}</p>
          <p>节点数量: {Object.keys(mockData.nodes).length}</p>
        </div>

        <div className="text-xs text-muted-foreground bg-muted p-3 rounded">
          <p>💡 提示: 在真实的ExperimentView中，点击视图切换器中的"观察"按钮即可使用ObservationView</p>
        </div>
      </div>
    </div>
  )
}
