"use client"

import type React from "react"

import { useState, useReducer, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Undo, Redo, ArrowRight, Edit, Globe, Users, Clock, Network, HelpCircle, Building2, Waves, Wind, Car, Users2, Zap, Gauge, AlertTriangle, Heart } from "lucide-react"
import { ListManager } from "@/app/dashboard/basic/different_function/city/taifeng/compontents/list-manager"
import { ActorCategory } from "@/app/dashboard/basic/different_function/city/taifeng/compontents/actor-category"
import { NavigationSidebar } from "@/app/dashboard/basic/different_function/city/taifeng/compontents/navigation-sidebar"
import { StructureConfig } from "@/app/dashboard/basic/different_function/city/taifeng/compontents/structure-config"
import { McpSelector } from "@/app/dashboard/basic/different_function/city/taifeng/compontents/mcp-selector"

// 应用状态类型定义
interface WorldParam {
  id: string
  name: string
  value: string
  description: string
  [key: string]: any
}

interface ActorParam {
  id: string
  name: string
  value: string
  description: string
  [key: string]: any
}

interface ActorAttr {
  id: string
  name: string
  value: string
  description: string
  [key: string]: any
}

interface ActorCategoryData {
  id: string
  name: string
  logic: string
  params: ActorParam[]
  attrs: ActorAttr[]
  count: number
  mcps: string[]
}

interface AppState {
  experimentIdea: string
  engineModel: string
  actorModel: string
  worldLogic: string
  worldParams: WorldParam[]
  mcps: string[]
  actorCategories: ActorCategoryData[]
  timeRules: string
  totalTicks: number
  structureType: string
  structureConfig: Record<string, any>
}

// 状态管理 Reducer
type AppAction =
  | { type: "SET_EXPERIMENT_IDEA"; payload: string }
  | { type: "SET_ENGINE_MODEL"; payload: string }
  | { type: "SET_ACTOR_MODEL"; payload: string }
  | { type: "SET_WORLD_LOGIC"; payload: string }
  | { type: "SET_WORLD_PARAMS"; payload: WorldParam[] }
  | { type: "SET_MCPS"; payload: string[] }
  | { type: "SET_ACTOR_CATEGORIES"; payload: ActorCategoryData[] }
  | { type: "SET_TIME_RULES"; payload: string }
  | { type: "SET_TOTAL_TICKS"; payload: number }
  | { type: "SET_STRUCTURE_TYPE"; payload: string }
  | { type: "SET_STRUCTURE_CONFIG"; payload: Record<string, any> }
  | { type: "RESTORE_STATE"; payload: AppState }

const initialState: AppState = {
  experimentIdea:
    "探索在虚拟城市环境中，不同类型的AI Agent如何通过社交网络进行信息传播和决策制定。研究群体智能在复杂城市场景下的涌现行为，以及个体Agent的学习能力如何影响整体系统的演化。",
  engineModel: "",
  actorModel: "",
  worldLogic: "",
  worldParams: [],
  mcps: [],
  actorCategories: [],
  timeRules: "",
  totalTicks: 100,
  structureType: "",
  structureConfig: {},
}

function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case "SET_EXPERIMENT_IDEA":
      return { ...state, experimentIdea: action.payload }
    case "SET_ENGINE_MODEL":
      return { ...state, engineModel: action.payload }
    case "SET_ACTOR_MODEL":
      return { ...state, actorModel: action.payload }
    case "SET_WORLD_LOGIC":
      return { ...state, worldLogic: action.payload }
    case "SET_WORLD_PARAMS":
      return { ...state, worldParams: action.payload }
    case "SET_MCPS":
      return { ...state, mcps: action.payload }
    case "SET_ACTOR_CATEGORIES":
      return { ...state, actorCategories: action.payload }
    case "SET_TIME_RULES":
      return { ...state, timeRules: action.payload }
    case "SET_TOTAL_TICKS":
      return { ...state, totalTicks: action.payload }
    case "SET_STRUCTURE_TYPE":
      return { ...state, structureType: action.payload }
    case "SET_STRUCTURE_CONFIG":
      return { ...state, structureConfig: action.payload }
    case "RESTORE_STATE":
      return action.payload
    default:
      return state
  }
}

// 帮助提示组件
function HelpTooltip({ content }: { content: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <HelpCircle className="w-3 h-3 text-gray-400 hover:text-gray-600 cursor-help" />
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        <p className="text-xs">{content}</p>
      </TooltipContent>
    </Tooltip>
  )
}

// 城市智能体导航栏组件
function CityNavigationBar() {
  const navigationItems = [
    {
      id: "taifeng",
      name: "台风过境",
      icon: <Wind className="w-4 h-4" />,
      description: "台风过境时市民的反应",
      active: true,
      href: "/dashboard/basic/different_function/city/taifeng"
    },
    {
      id: "traffic",
      name: "交通管理",
      icon: <Car className="w-4 h-4" />,
      description: "智能交通系统与流量优化",
      active: false,
      href: "/dashboard/basic/different_function/city/traffic"
    },
    {
      id: "energy",
      name: "能源管理",
      icon: <Zap className="w-4 h-4" />,
      description: "城市能源分配与使用优化",
      active: false,
      href: "/dashboard/basic/different_function/city/energy"
    },
    {
      id: "environment",
      name: "环境监测",
      icon: <Gauge className="w-4 h-4" />,
      description: "城市环境质量实时监控",
      active: false,
      href: "/dashboard/basic/different_function/city/environment"
    },
    {
        id: "emergency",
        name: "应急响应",
        icon: <AlertTriangle className="w-4 h-4" />,
        description: "城市突发事件应急处理",
        active: false,
        href: "/dashboard/basic/different_function/city/emergency"
      },
      {
        id: "public-health",
        name: "公共卫生事件",
        icon: <Heart className="w-4 h-4" />,
        description: "城市公共卫生事件处理",
        active: false,
        href: "/dashboard/basic/different_function/city/public-health"
      }
  ]

  return (
     <div className="bg-white border-b border-gray-200">
      <div className="max-w-7xl mx-auto px-6 py-4">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-blue-600" />
            <h2 className="text-lg font-semibold text-gray-900">城市智能体仿真平台</h2>
          </div>
          <div className="text-sm text-gray-500">
            选择仿真类型开始您的城市模拟实验
          </div>
        </div>
        
        <div className="flex flex-wrap gap-3">
          {navigationItems.map((item) => (
            <div
              key={item.id}
              className={`
                relative flex items-center gap-2 px-4 py-3 rounded-lg border transition-all duration-200 cursor-pointer
                ${item.active 
                  ? 'bg-yellow-50 border-yellow-200 text-yellow-800 shadow-sm' 
                  : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100 hover:border-gray-300'
                }
              `}
            >
              {item.active && (
                <div className="absolute -top-1 -right-1 w-3 h-3 bg-yellow-400 rounded-full border-2 border-white" />
              )}
              
              <div className={`
                flex items-center justify-center w-8 h-8 rounded-md
                ${item.active ? 'bg-yellow-100' : 'bg-white border border-gray-200'}
              `}>
                {item.icon}
              </div>
              
              <div>
                <div className={`font-medium text-sm ${item.active ? 'text-yellow-900' : 'text-gray-700'}`}>
                  {item.name}
                </div>
                <div className={`text-xs ${item.active ? 'text-yellow-600' : 'text-gray-500'}`}>
                  {item.description}
                </div>
              </div>
              
              {item.active && (
                <div className="ml-2 px-2 py-1 bg-yellow-200 text-yellow-800 text-xs rounded-full font-medium">
                  当前
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// 分节标题组件
function SectionTitle({ icon, title, helpText }: { icon: React.ReactNode; title: string; helpText: string }) {
  return (
    <div className="flex items-center gap-2 mb-6 pb-3 border-b border-gray-100">
      {icon}
      <h3 className="text-lg font-semibold text-gray-800">{title}</h3>
      <HelpTooltip content={helpText} />
    </div>
  )
}

export default function ExperimentBlueprint() {
  const [state, dispatch] = useReducer(appReducer, initialState)
  const [activeSection, setActiveSection] = useState("")
  const [stateHistory, setStateHistory] = useState<AppState[]>([initialState])
  const [historyIndex, setHistoryIndex] = useState(0)
  const [isIdeaDialogOpen, setIsIdeaDialogOpen] = useState(false)
  const [tempIdea, setTempIdea] = useState("")

  // 用于滚动到指定section的refs
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({})

  // 注册section ref
  const registerSectionRef = (id: string, element: HTMLElement | null) => {
    sectionRefs.current[id] = element
  }

  // 滚动到指定section
  const scrollToSection = (sectionId: string) => {
    const element = sectionRefs.current[sectionId]
    if (element) {
      element.scrollIntoView({ behavior: "smooth", block: "start" })
      setActiveSection(sectionId)
    }
  }

  // 添加状态到历史记录
  const addToHistory = (newState: AppState) => {
    const newHistory = stateHistory.slice(0, historyIndex + 1)
    newHistory.push(newState)
    setStateHistory(newHistory)
    setHistoryIndex(newHistory.length - 1)
  }

  // 撤销操作
  const handleUndo = () => {
    if (historyIndex > 0) {
      const prevIndex = historyIndex - 1
      setHistoryIndex(prevIndex)
      dispatch({ type: "RESTORE_STATE", payload: stateHistory[prevIndex] })
    }
  }

  // 还原操作
  const handleRedo = () => {
    if (historyIndex < stateHistory.length - 1) {
      const nextIndex = historyIndex + 1
      setHistoryIndex(nextIndex)
      dispatch({ type: "RESTORE_STATE", payload: stateHistory[nextIndex] })
    }
  }

  // 下一步操作
  const handleNext = () => {
    console.log("进入下一步:", state)
  }

  // 打开编辑想法对话框
  const openIdeaDialog = () => {
    setTempIdea(state.experimentIdea)
    setIsIdeaDialogOpen(true)
  }

  // 保存想法修改
  const saveIdeaChange = () => {
    dispatch({ type: "SET_EXPERIMENT_IDEA", payload: tempIdea })
    addToHistory({ ...state, experimentIdea: tempIdea })
    setIsIdeaDialogOpen(false)
  }

  return (
    <TooltipProvider>
      <div className="h-full overflow-y-auto bg-gray-50">
        {/* 城市智能体导航栏 */}
        {/* <CityNavigationBar /> */}
        
        {/* 顶部操作栏 - Sticky */}
        <div className="sticky top-0 z-50 bg-white border-b shadow-sm">
          <div className="max-w-7xl mx-auto px-6 py-6">
            <div className="flex items-start justify-between gap-8">
              {/* 左侧：实验想法展示区域 */}
              <div className="flex-1 max-w-3xl">
                <div className="flex items-start gap-4">
                  <div className="flex-1 p-4 bg-gray-50 rounded-lg border">
                    <p className="text-sm text-gray-700 leading-relaxed">{state.experimentIdea}</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={openIdeaDialog} className="h-10 w-10 p-0 flex-shrink-0">
                    <Edit className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              {/* 右侧：控制区域 */}
              <div className="flex items-start gap-6">
                {/* 模型选择区域 */}
                <div className="flex gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-1">
                      <label className="text-sm font-medium text-gray-600">大模型</label>
                      <HelpTooltip content="选择用于驱动实验环境和世界逻辑的AI模型。不同模型在推理能力、响应速度和成本上有所差异。" />
                    </div>
                    <Select
                      value={state.engineModel}
                      onValueChange={(value) => {
                        dispatch({ type: "SET_ENGINE_MODEL", payload: value })
                        addToHistory({ ...state, engineModel: value })
                      }}
                    >
                      <SelectTrigger className="w-32 h-9 text-sm border-0 bg-gray-50">
                        <SelectValue placeholder="选择" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="gpt-4">GPT-4</SelectItem>
                        <SelectItem value="gpt-3.5">GPT-3.5</SelectItem>
                        <SelectItem value="claude">Claude</SelectItem>
                        <SelectItem value="gemini">Gemini</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-1">
                      <label className="text-sm font-medium text-gray-600">Agent模型</label>
                      <HelpTooltip content="选择用于驱动各个Agent智能体行为的AI模型。建议选择与引擎模型相同或兼容的模型以确保一致性。" />
                    </div>
                    <Select
                      value={state.actorModel}
                      onValueChange={(value) => {
                        dispatch({ type: "SET_ACTOR_MODEL", payload: value })
                        addToHistory({ ...state, actorModel: value })
                      }}
                    >
                      <SelectTrigger className="w-32 h-9 text-sm border-0 bg-gray-50">
                        <SelectValue placeholder="选择" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="gpt-4">GPT-4</SelectItem>
                        <SelectItem value="gpt-3.5">GPT-3.5</SelectItem>
                        <SelectItem value="claude">Claude</SelectItem>
                        <SelectItem value="gemini">Gemini</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* 操作按钮区域 */}
                <div className="flex items-center gap-3">
                  <Button variant="outline" size="sm" onClick={handleUndo} disabled={historyIndex <= 0} className="h-9">
                    <Undo className="w-4 h-4 mr-1" />
                    撤销
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleRedo}
                    disabled={historyIndex >= stateHistory.length - 1}
                    className="h-9"
                  >
                    <Redo className="w-4 h-4 mr-1" />
                    还原
                  </Button>
                  <Button size="sm" onClick={handleNext} className="h-9">
                    下一步
                    <ArrowRight className="w-4 h-4 ml-1" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 编辑想法对话框 */}
        <Dialog open={isIdeaDialogOpen} onOpenChange={setIsIdeaDialogOpen}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>编辑实验想法</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <Textarea
                value={tempIdea}
                onChange={(e) => setTempIdea(e.target.value)}
                placeholder="描述您的实验想法和目标..."
                rows={6}
                className="resize-none"
              />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setIsIdeaDialogOpen(false)}>
                  取消
                </Button>
                <Button onClick={saveIdeaChange}>保存修改</Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <div className="max-w-7xl mx-auto px-6 py-8">
          <div className="flex gap-8">
            {/* 主内容区 - 统一的长卡片 */}
            <div className="flex-1">
              <Card className="shadow-sm">
                <CardContent className="p-8 space-y-12">
                  {/* 世界配置 */}
                  <div ref={(el) => registerSectionRef("world-config", el)} id="world-config">
                    <SectionTitle
                      icon={<Globe className="w-5 h-5 text-blue-500" />}
                      title="世界配置"
                      helpText="定义实验世界的基础设置，包括运行逻辑、参数配置和可用的MCP工具。这些设置将影响整个实验环境的行为模式。"
                    />

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                      <div className="space-y-6">
                        <div>
                          <div className="flex items-center gap-1 mb-3">
                            <label className="text-sm font-medium">世界运行逻辑</label>
                            <HelpTooltip content="描述世界的基本运行规则和物理法则。例如：时间流逝方式、空间结构、资源分配机制、事件触发条件等。这将作为所有Agent行为的基础约束。" />
                          </div>
                          <Textarea
                            placeholder="描述世界的运行逻辑和规则..."
                            value={state.worldLogic}
                            onChange={(e) => {
                              dispatch({ type: "SET_WORLD_LOGIC", payload: e.target.value })
                              addToHistory({ ...state, worldLogic: e.target.value })
                            }}
                            rows={4}
                            className="text-sm"
                          />
                        </div>

                        <div>
                          <div className="flex items-center gap-1 mb-3">
                            <label className="text-sm font-medium">世界参数</label>
                            <HelpTooltip content="定义世界的可配置参数，如重力系数、经济通胀率、信息传播速度等。这些参数可以在实验过程中被引用和修改。" />
                          </div>
                          <ListManager
                            items={state.worldParams}
                            onItemsChange={(items) => {
                              dispatch({ type: "SET_WORLD_PARAMS", payload: items as WorldParam[] })
                              addToHistory({ ...state, worldParams: items as WorldParam[] })
                            }}
                            itemType="参数"
                            fields={[
                              { key: "name", label: "参数名称", type: "text" },
                              { key: "value", label: "参数值", type: "text" },
                              { key: "description", label: "描述", type: "textarea" },
                            ]}
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center gap-1 mb-3">
                          <label className="text-sm font-medium">MCPs 工具集</label>
                          <HelpTooltip content="Model Context Protocol工具集，为世界提供外部能力。如文件系统访问、数据库操作、网络请求等。选择的MCP将决定世界和Agent可以执行的操作类型。" />
                        </div>
                        <McpSelector
                          selectedMcps={state.mcps}
                          onMcpsChange={(mcps) => {
                            dispatch({ type: "SET_MCPS", payload: mcps })
                            addToHistory({ ...state, mcps })
                          }}
                          placeholder="搜索并选择MCP工具..."
                        />
                      </div>
                    </div>
                  </div>

                  {/* 时间配置 */}
                  <div ref={(el) => registerSectionRef("time-config", el)} id="time-config">
                    <SectionTitle
                      icon={<Clock className="w-5 h-5 text-green-500" />}
                      title="时间配置"
                      helpText="设定实验的时间维度，包括时间流逝规则和总运行时长。时间配置直接影响实验的复杂度和所需的计算资源。"
                    />

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                      <div>
                        <div className="flex items-center gap-1 mb-3">
                          <label className="text-sm font-medium">时间流逝规则</label>
                          <HelpTooltip content="定义时间在实验中的流逝方式。例如：实时同步、加速模拟、事件驱动、或自定义时间步长。不同的时间规则适用于不同类型的实验场景。" />
                        </div>
                        <Textarea
                          placeholder="描述时间在实验中的流逝规则..."
                          value={state.timeRules}
                          onChange={(e) => {
                            dispatch({ type: "SET_TIME_RULES", payload: e.target.value })
                            addToHistory({ ...state, timeRules: e.target.value })
                          }}
                          rows={4}
                          className="text-sm"
                        />
                      </div>

                      <div>
                        <div className="flex items-center gap-1 mb-3">
                          <label className="text-sm font-medium">总运行步数</label>
                          <HelpTooltip content="实验的总时间步数。每个Tick代表一个时间单位，所有Agent在每个Tick中执行一次行动。数值越大实验越复杂，但也需要更多计算资源。" />
                        </div>
                        <Input
                          type="number"
                          value={state.totalTicks}
                          onChange={(e) => {
                            const value = Number.parseInt(e.target.value) || 0
                            dispatch({ type: "SET_TOTAL_TICKS", payload: value })
                            addToHistory({ ...state, totalTicks: value })
                          }}
                          className="max-w-xs text-sm"
                          min="1"
                          placeholder="如：100"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Agent 配置 */}
                  <div ref={(el) => registerSectionRef("actor-config", el)} id="actor-config">
                    <SectionTitle
                      icon={<Users className="w-5 h-5 text-purple-500" />}
                      title="Agent 配置"
                      helpText="定义参与实验的智能体类型和数量。每个Agent分类可以有不同的行为逻辑、参数设置和工具权限。合理的Agent设计是实验成功的关键。"
                    />

                    <ActorCategory
                      categories={state.actorCategories}
                      onCategoriesChange={(categories) => {
                        dispatch({ type: "SET_ACTOR_CATEGORIES", payload: categories })
                        addToHistory({ ...state, actorCategories: categories })
                      }}
                    />
                  </div>

                  {/* Structure 配置 */}
                  <div ref={(el) => registerSectionRef("structure-config", el)} id="structure-config">
                    <SectionTitle
                      icon={<Network className="w-5 h-5 text-orange-500" />}
                      title="场景设置"
                      helpText="选择实验的空间结构类型。不同的结构类型提供不同的空间约束和交互模式，如城市地图支持地理位置交互，网络结构支持节点间的连接关系。"
                    />

                    <StructureConfig
                      structureType={state.structureType}
                      config={state.structureConfig}
                      onTypeChange={(type) => {
                        dispatch({ type: "SET_STRUCTURE_TYPE", payload: type })
                        addToHistory({ ...state, structureType: type })
                      }}
                      onConfigChange={(config) => {
                        dispatch({ type: "SET_STRUCTURE_CONFIG", payload: config })
                        addToHistory({ ...state, structureConfig: config })
                      }}
                    />
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* 导航目录 */}
            <NavigationSidebar
              sections={[
                { id: "world-config", title: "世界配置" },
                { id: "time-config", title: "时间配置" },
                { id: "actor-config", title: "Agent 配置" },
                { id: "structure-config", title: "场景设置" },
              ]}
              activeSection={activeSection}
              onSectionClick={scrollToSection}
            />
          </div>
        </div>
      </div>
    </TooltipProvider>
  )
}
