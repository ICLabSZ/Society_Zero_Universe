"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Activity,
  BarChart3,
  Globe,
  User,
  FileText,
  ChevronRight,
  PanelRightOpen,
  ChevronDown,
  ChevronUp,
  Rss,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { useState, useMemo, useEffect } from "react"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { FrontendExperiment, FrontendTick, FrontendActorState, FrontendActor } from "@/app/dashboard/basic/experiment/running/lib/adapters/types"
import { MetricsPanel } from "./panels/Metrics"
import { ParamsPanel } from "./panels/params-panel"
import { DetailPanelTab } from "./structures/types"

interface TabDefinition {
  id: string;
  label: string;
  icon: React.ElementType;
  title?: string;
}

interface DetailPanelProps {
  isOpen: boolean
  experiment: FrontendExperiment | undefined | null
  currentTick: number
  selectedActor: FrontendActor | null
  onActorSelect: (actor: FrontendActor | null) => void
  maxTicks: number
  onTogglePanel?: () => void
  extraTabs?: DetailPanelTab[]
}

export function DetailPanel({
  isOpen,
  experiment,
  currentTick,
  selectedActor,
  maxTicks,
  onTogglePanel,
  onActorSelect,
  extraTabs = [],
}: DetailPanelProps) {
  const [activeTab, setActiveTab] = useState("world")
  const [toolCallsOpen, setToolCallsOpen] = useState(false)
  const [worldFeedbackOpen, setWorldFeedbackOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  // 状态控制 action_reasoning 的折叠展开，移到顶层
  const [actionReasoningExpanded, setActionReasoningExpanded] = useState(false)
  const [actorInfo, setActorInfo] = useState<FrontendActor | null>(null)

  // 获取当前tick的数据
  // console.log("[DetailPanel] experiment", experiment)
  const currentTickData = experiment?.ticks?.find?.(t => t.number === currentTick) || null;
  // console.log("[DetailPanel] currentTickData", currentTickData)



  // console.log("[DetailPanel] currentTickData", currentTickData)   // engine tick_number actors

  // 获取选中Actor在当前tick的状态
  const selectedActorState = selectedActor && currentTickData?.actorStates?.[selectedActor.id];

  useEffect(() => {
    if (selectedActor && experiment?.actors) {
      const actor = experiment.actors.find(a => a.id === selectedActor.id)
      // console.log("[DetailPanel] actor", actor)

      if (actor) {
        setActorInfo(actor)
      }
    }
  }, [selectedActor, experiment])

  // 动态生成Tab项
  const tabItems = useMemo(() => {
    const baseTabs: TabDefinition[] = [
      { id: "world", label: "世界", icon: Globe, title: "世界引擎" },
      { id: "actor", label: "角色", icon: User, title: "选中单位" },
      { id: "params", label: "参数", icon: BarChart3, title: "参数分析" },
      { id: "metrics", label: "指标", icon: Activity, title: "指标分析" },
      { id: "experiment", label: "实验", icon: FileText, title: "实验信息" },
    ];

    // 将外部注入的tabs插入到'角色'后面
    if (extraTabs.length > 0) {
      const actorIndex = baseTabs.findIndex(tab => tab.id === 'actor');
      const tabsToInsert: TabDefinition[] = extraTabs.map(tab => ({
        id: tab.id,
        label: tab.label,
        icon: tab.icon,
        title: tab.title,
      }));
      baseTabs.splice(actorIndex + 1, 0, ...tabsToInsert);
    }

    return baseTabs;
  }, [extraTabs]);


  // 如果当前激活的tab在新的tabItems中不存在了（例如从Network切换到City），则重置回world
  useEffect(() => {
    if (tabItems.findIndex(tab => tab.id === activeTab) === -1) {
      setActiveTab('world');
    }
  }, [tabItems, activeTab]);

  const handleTabClick = (tabId: string) => {
    setActiveTab(tabId)
    if (onTogglePanel && !isOpen) {
      onTogglePanel()
    }
  }



  // 渲染世界引擎状态
  const renderWorldEngineStatus = () => {
    const WorldFixedCard = (
      <Card className="shadow-sm hover:shadow-md transition-shadow">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <Globe className="h-4 w-4" />
            世界信息
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-muted-foreground py-4">
            <div className="text-sm font-medium">世界逻辑</div>
            <div className="text-xs">
              {experiment?.blueprint?.worldLogic}
            </div>
          </div>
        </CardContent>
      </Card>
    );

    const TickCard = (() => {

      if (!currentTickData) return (
        <Card className="shadow-sm hover:shadow-md transition-shadow">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Globe className="h-4 w-4" />
              模拟引擎状态
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-center text-muted-foreground py-4">
              当前Tick没有数据
            </div>

          </CardContent>
        </Card>
      );

      return (
        <Card className="shadow-sm hover:shadow-md transition-shadow">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Globe className="h-4 w-4" />
              模拟引擎状态
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3 text-sm">
              <div>
                <span className="font-medium">当前Step:</span>
                <Badge variant="outline" className="ml-2 animate-pulse">
                  {currentTickData.number}
                </Badge>
              </div>
              <div>
                <span className="font-medium">引擎状态:</span>
                <Badge
                  variant="default"
                  className={`ml-2 ${experiment?.status === "running" ? "bg-green-500" : "bg-amber-500"}`}
                >
                  {experiment?.status === "running" ? "运行中" : experiment?.status}
                </Badge>
              </div>
              {currentTickData.worldAction && (
                <div>
                  <span className="font-medium">世界行动:</span>
                  <p className="mt-1 text-xs bg-gray-50 p-2 rounded">
                    {currentTickData.worldAction}
                  </p>
                </div>
              )}
              {currentTickData.worldParams && Object.keys(currentTickData.worldParams).length > 0 && (
                <div>
                  <span className="font-medium">全局参数:</span>
                  <div className="mt-2 space-y-1 text-xs">
                    {Object.entries(currentTickData.worldParams).map(([key, value]) => (
                      typeof value === 'object' ? (
                        <div key={key} className="hidden">
                        </div>
                      ) : (
                      <div key={key} className="flex flex-col text-xs break-words">
                        <span className="font-medium">{key}:</span>
                        <span className="text-gray-600 break-all">{String(value)}</span>
                      </div>)
                    ))}
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      );
    })();

    return (
      <>
        {WorldFixedCard}
        {TickCard}
      </>
    );


  };

  // 渲染选中Actor的详情
  const renderActorDetails = () => {
    if (!selectedActor) {
      return (
        <div className="flex-1 flex items-center justify-center text-muted-foreground">
          <div>请选择一个Actor查看详情</div>
        </div>
      );
    }

    // 获取Actor在当前tick的状态
    // console.log("selectedActorState", selectedActorState)
    const actorState = selectedActorState;

    const finalSay = actorState?.say || selectedActor.say || "无状态信息";
    const finalThought = actorState?.thought;
    const finalAction = actorState?.action;
    const finalActionReasoning = selectedActor.action_reasoning || actorState?.action_reasoning;
    const finalAttrs = { ...selectedActor.attrs, ...actorState?.attrs };
    const finalParams = { ...selectedActor.params, ...actorState?.params };

    // if(finalActionReasoning) {
    //   console.log("finalActionReasoning", finalActionReasoning)
    // }

    return (
      <Card className="shadow-sm hover:shadow-md transition-shadow">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <User className="h-4 w-4" />
            {actorInfo?.name || finalAttrs.name || finalAttrs.姓名 || `Agent #${selectedActor.id}`}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Actor基本信息 */}
          <div className="space-y-2">
            <div className="font-medium text-sm">基本信息</div>
            <div className="grid grid-cols-1 gap-2 text-xs">
              <div className="flex flex-col sm:flex-row sm:justify-between text-xs break-words gap-1">
                <span className="font-medium">ID:</span>
                <span className="text-gray-600 break-all sm:text-right">{selectedActor.id}</span>
              </div>
              <div className="flex flex-col sm:flex-row sm:justify-between text-xs break-words gap-1">
                <span className="font-medium">类型:</span>
                <span className="text-gray-600 break-all sm:text-right">{selectedActor.type}</span>
              </div>
              <div className="flex flex-col text-xs break-words gap-1">
                <span className="font-medium">角色:</span>
                <span className="text-gray-600 break-all">{selectedActor.role}</span>
              </div>
            </div>
          </div>

          {/* Actor在当前tick的状态 */}
          <div className="space-y-2">
            {/* <div className="font-medium text-sm">当前状态 (Tick {currentTick})</div> */}
            <div className="bg-gray-50 p-2 rounded text-xs">
              {finalSay}
            </div>

            {finalThought && (
              <div>
                <span className="text-xs font-medium">思考:</span>
                <div className="bg-blue-50 p-2 rounded text-xs mt-1">
                  {finalThought}
                </div>
              </div>
            )}



            {finalAction && (
              <div>
                <span className="text-xs font-medium">行动:</span>

                {finalActionReasoning && Array.isArray(finalActionReasoning) && finalActionReasoning.length > 0 && (
              <div className="mt-2">
                <Collapsible
                  open={actionReasoningExpanded}
                  onOpenChange={setActionReasoningExpanded}
                  className="rounded-md"
                >
                  <CollapsibleTrigger className="flex w-full items-center justify-between p-2 text-xs font-medium hover:bg-muted/50">
                    <span>行动推理链</span>
                    <div>{actionReasoningExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}</div>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="px-2 pb-2">
                    <div className="text-xs space-y-2 max-h-[300px] overflow-y-auto">
                      {finalActionReasoning.map((step: any, index: number) => (
                        <div key={index} className="border-l-2 border-blue-500 pl-2 py-1">
                          <div className="flex justify-between mb-1">
                            <span className="font-medium text-blue-700">步骤 {step.loop}</span>
                            {step.action && (
                              <Badge variant="outline" className="text-[9px]">
                                {step.action}
                              </Badge>
                            )}
                          </div>
                          {step.thought && (
                            <div className="mb-1">
                              <div className="bg-blue-50 p-1 rounded">{step.thought}</div>
                            </div>
                          )}
                          {step.action_input && Object.keys(step.action_input).length > 0 && (
                            <div className="mb-1">
                              <div className="text-[10px] text-muted-foreground">输入参数:</div>
                              <div className="bg-gray-50 p-1 rounded font-mono text-[10px] break-words">
                                {JSON.stringify(step.action_input, null, 1)}
                              </div>
                            </div>
                          )}
                          {step.tool_result && (
                            <div className="mb-1">
                              <div className="text-[10px] text-muted-foreground">工具结果:</div>
                              <div className="bg-green-50 p-1 rounded text-[10px] break-words">
                                {typeof step.tool_result === 'object'
                                  ? JSON.stringify(step.tool_result, null, 1)
                                  : step.tool_result}
                              </div>
                            </div>
                          )}
                          {step.final_answer && (
                            <div className="bg-amber-50 p-1 rounded text-[10px]">
                              最终结论: {step.final_answer.description || JSON.stringify(step.final_answer)}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              </div>
                )}

                <div className="bg-amber-50 p-2 rounded text-xs mt-1">
                  {finalAction.taken}
                </div>
                <div className="bg-green-50 p-2 rounded text-xs mt-1">
                  结果: {finalAction.result}
                </div>
              </div>
            )}
          </div>

          {/* Actor属性 */}
          <div className="space-y-2">
            <div className="font-medium text-sm">属性</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {Object.entries(finalAttrs).map(([key, value]) => (
                    <div key={key} className="flex flex-col text-xs break-words">
                    <span className="font-medium">{key}:</span>
                    <span className="text-gray-600 break-all">{String(value)}</span>
                  </div>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <div className="font-medium text-sm">参数<span className="text-xs text-gray-500 pl-1  ">Agent的隐式参数</span></div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {Object.entries(finalParams).map(([key, value]) => (
                    <div key={key} className="flex flex-col text-xs break-words">
                    <span className="font-medium">{key}:</span>
                    <span className="text-gray-600 break-all">{String(value)}</span>
                  </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    );
  };

  // 渲染实验信息
  const renderExperimentInfo = () => {
    if (!experiment) return null;

    // 递归渲染嵌套的JSON数据
    const renderConfigValue = (value: any, indent: number = 0) => {
      if (value === null || value === undefined) {
        return <span className="text-gray-500">null</span>;
      }

      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        return <span className="text-gray-600 break-all">{String(value)}</span>;
      }

      if (Array.isArray(value)) {
        return (
          <div className="pl-2 border-l-2 border-gray-200">
            {value.map((item, index) => (
              <div key={index} className="my-1">
                <span className="text-gray-500">[{index}]</span>: {renderConfigValue(item, indent + 1)}
              </div>
            ))}
          </div>
        );
      }

      if (typeof value === 'object') {
        return (
          <div className={indent > 0 ? "pl-2 border-l-2 border-gray-200" : ""}>
            {Object.entries(value).map(([key, val]) => (
              <div key={key} className="my-1">
                <span className="font-medium">{key}:</span> {renderConfigValue(val, indent + 1)}
              </div>
            ))}
          </div>
        );
      }

      return <span>{String(value)}</span>;
    };

    // 获取结构配置（structure_config）
    // @ts-ignore - 处理可能存在的blueprint扩展属性
    const structureConfig = experiment.blueprint?.structure_config || {};

    return (
      <>
        <Card className="shadow-sm hover:shadow-md transition-shadow">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <FileText className="h-4 w-4" />
              实验信息
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <span className="font-medium">名称:</span>
              <span className="ml-2">{experiment.name}</span>
            </div>
            <div>
              <span className="font-medium">描述:</span>
              <p className="mt-1 text-xs bg-gray-50 p-2 rounded">
                {experiment.description || experiment.idea || experiment.scheme || "无描述"}
              </p>
            </div>
            <div>
              <span className="font-medium">结构类型:</span>
              <Badge variant="outline" className="ml-2">
                {experiment.structureType}
              </Badge>
            </div>
            <div>
              <span className="font-medium">Agent数量:</span>
              <span className="ml-2">{experiment.actors?.length || 0}</span>
            </div>
            <div>
              <span className="font-medium">Tick进度:</span>
              <div className="flex items-center gap-2 mt-1">
                <Progress value={(experiment.completedTicks / Math.max(experiment.expectedTicks, 1)) * 100} className="h-2" />
                <span className="text-xs whitespace-nowrap">
                  {experiment.completedTicks} / {experiment.expectedTicks}
                </span>
              </div>
            </div>
            <div>
              <span className="font-medium">创建时间:</span>
              <span className="ml-2">{experiment.createdAt.toLocaleString()}</span>
            </div>
          </CardContent>
        </Card>

        {/* 新增环境配置卡片 */}
        <Card className="shadow-sm hover:shadow-md transition-shadow mt-4">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Globe className="h-4 w-4" />
              环境配置
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <span className="font-medium">框架类型:</span>
              <Badge variant="outline" className="ml-2">
                {/* @ts-ignore - 处理可能存在的structure_type属性 */}
                {experiment.structure_type || experiment.structureType}
              </Badge>
            </div>
            {Object.keys(structureConfig).length > 0 && (
              <div>
                <span className="font-medium">结构配置:</span>
                <div className="mt-2 text-xs bg-gray-50 p-2 rounded">
                  {renderConfigValue(structureConfig)}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </>
    );
  };

  if (!isOpen) {
    return (
      <div className="w-14 h-full bg-background border-l border-border flex flex-col shadow-sm">
        {/* 展开按钮 */}
        <div className="p-2 border-b border-border">
          <Button
            variant="ghost"
            size="sm"
            className="w-10 h-10 p-0 hover:bg-accent transition-colors"
            onClick={onTogglePanel}
            title="展开详情面板"
          >
            <PanelRightOpen className="h-4 w-4" />
          </Button>
        </div>

        {/* 纵向标签 - 只显示图标 */}
        <div className="flex flex-col gap-1 py-4 px-1">
          {tabItems.map((tab) => {
            const Icon = tab.icon
            return (
              <Button
                key={tab.id}
                variant="ghost"
                size="sm"
                className={`p-2 h-12 w-12 flex flex-col items-center justify-center hover:bg-accent transition-all mx-0 ${
                  activeTab === tab.id
                    ? "bg-gradient-to-r from-primary/10 to-primary/5 text-primary shadow-[2px_0_0_0_hsl(var(--primary))] rounded-r-none"
                    : ""
                }`}
                title={tab.title}
                onClick={() => handleTabClick(tab.id)}
              >
                <Icon className="h-4 w-4" />
              </Button>
            )
          })}
        </div>
      </div>
    )
  }

  if (!experiment) {
    return (
      <div className="w-full max-w-[480px] h-full bg-background border-l border-border flex flex-col shadow-sm">
        {/* 头部 */}
        <div className="p-3 border-b border-border flex items-center justify-between bg-gradient-to-r from-background to-muted/20">
          <span className="text-sm font-medium text-muted-foreground">详情面板</span>
          <Button
            variant="ghost"
            size="sm"
            className="p-2 hover:bg-accent transition-colors"
            onClick={onTogglePanel}
            title="折叠详情面板"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex-1 flex items-center justify-center text-center text-muted-foreground p-4">
          <div className="animate-in fade-in-50 duration-500">
            <Activity className="h-8 w-8 mx-auto mb-2 opacity-50" />
            <p>选择实验查看详情</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="w-full max-w-[480px] h-full bg-background border-l border-border flex flex-col shadow-sm">
      <ScrollArea className="flex-1 h-full">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="p-3 sm:p-4 h-full flex flex-col">
          {/* 选项卡 */}
          <div className="mb-4">
            <TabsList className="grid w-full bg-muted/50" style={{ gridTemplateColumns: `repeat(${tabItems.length}, minmax(0, 1fr))` }}>
              {tabItems.map((tab) => (
                <TabsTrigger
                  key={tab.id}
                  value={tab.id}
                  className={`text-xs transition-all data-[state=active]:bg-gradient-to-r data-[state=active]:from-primary data-[state=active]:to-primary/80 data-[state=active]:text-primary-foreground data-[state=active]:shadow-sm truncate`}
                >
                  {tab.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <div className="flex-1 overflow-hidden">
            {isLoading ? (
              <div className="space-y-4">
                <Card>
                  <CardHeader>
                    <Skeleton className="h-4 w-24" />
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-3/4" />
                    <Skeleton className="h-3 w-1/2" />
                  </CardContent>
                </Card>
              </div>
            ) : (
              <div className="h-full overflow-y-auto">
                <TabsContent value="world" className="space-y-4 mt-4 animate-in fade-in-50 duration-300">
                  {renderWorldEngineStatus()}
                </TabsContent>

                <TabsContent value="actor" className="space-y-4 mt-4 animate-in fade-in-50 duration-300">
                  {renderActorDetails()}
                </TabsContent>

                <TabsContent value="params" className="space-y-4 mt-4 animate-in fade-in-50 duration-300">
                  <ParamsPanel
                    experiment={experiment}
                    selectedActor={selectedActor}
                    currentTick={currentTick}
                  />
                </TabsContent>

                <TabsContent value="metrics" className="space-y-4 mt-4 animate-in fade-in-50 duration-300">
                  <MetricsPanel experiment={experiment} />
                </TabsContent>

                <TabsContent value="experiment" className="space-y-4 mt-4 animate-in fade-in-50 duration-300">
                  {renderExperimentInfo()}
                </TabsContent>

                {extraTabs.map(tab => (
                  <TabsContent key={tab.id} value={tab.id} className="mt-0 animate-in fade-in-50 duration-300">
                    <tab.content
                      experiment={experiment!}
                      currentTick={currentTick}
                      selectedActor={selectedActor}
                      onActorSelect={onActorSelect}
                    />
                  </TabsContent>
                ))}
              </div>
            )}
          </div>
        </Tabs>
      </ScrollArea>
    </div>
  )
}
