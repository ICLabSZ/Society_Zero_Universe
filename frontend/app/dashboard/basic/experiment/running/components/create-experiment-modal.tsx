"use client"

import { useState, useEffect, useRef } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useToast } from "@/components/ui/use-toast"
import {
  ChevronRight,
  ChevronLeft,
  MapPin,
  Network,
  TrendingUp,
  Sparkles,
  Upload,
  Users,
  Play,
  Eye,
  Save,
  Download,
} from "lucide-react"

// 导入API和hooks

import { useExperimentManager, useActorManager, useSimulationManager } from "@/app/dashboard/basic/experiment/running/lib/society-zero"

interface CreateExperimentModalProps {
  isOpen: boolean
  onClose: () => void
  onExperimentCreated: (experiment: any) => void
  onDraftSaved?: (draft: any) => void
  editingDraft?: any
}

export function CreateExperimentModal({
  isOpen,
  onClose,
  onExperimentCreated,
  onDraftSaved,
  editingDraft,
}: CreateExperimentModalProps) {
  const { toast } = useToast()
  const [currentStep, setCurrentStep] = useState(1)
  // const [isGeneratingBlueprint, setIsGeneratingBlueprint] = useState(false)
  const [showConfetti, setShowConfetti] = useState(false)
  const [selectedActor, setSelectedActor] = useState<any>(null)
  const [experimentId, setExperimentId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // 使用新的hooks
  const {
    createExperiment,
    isStreaming,
    streamingBlueprint,
    generateBlueprintStream,
    loading: experimentLoading,
    error: experimentError,
    currentExperiment,
    confirmExperiment,
  } = useExperimentManager();

  const {
    actors,
    actorsStatus,
    generateActors: startActorGeneration,
    generating: isGeneratingActors,
    exportActors,
    importActors,
    loading: actorsLoading,
    stopPolling
  } = useActorManager({
    onActorsGenerated: (generatedActors) => {
      setFormData(prev => ({
        ...prev,
        actors: generatedActors.map(actor => ({
          id: actor.id,
          role: actor.role,
          type: actor.type,
          attrs: actor.attrs,
          params: actor.params,
          actor_logic: actor.logic
        }))
      }));
      toast({
        title: "角色生成完成",
        description: `成功生成 ${generatedActors.length} 个角色`,
      });
    }
  });

  // 添加模拟管理器hook
  const { startSimulation } = useSimulationManager();

  const [formData, setFormData] = useState({
    name: "",
    structure: "",
    idea: "",
    blueprint: null as any,
    actors: [] as any[],
    maxTicks: 50,
  })

  // 计算Actor生成进度
  const actorGenerationProgress = (() => {
    if (actorsStatus === 'actors_generated') return 100;
    if (actorsStatus === 'actors_processing' && actors.length > 0) {
      // 简单估算进度
      return Math.min(Math.round((actors.length / 10) * 100), 90);
    }
    return isGeneratingActors ? 10 : 0; // 如果正在生成但还没有actors，显示10%进度
  })();

  // 当编辑草稿时，恢复数据
  useEffect(() => {
    if (editingDraft && isOpen) {
      setFormData(editingDraft.formData)
      setCurrentStep(editingDraft.currentStep)
      if (editingDraft.experimentId) {
        setExperimentId(editingDraft.experimentId)
      }
    } else if (isOpen && !editingDraft) {
      // 重置状态，从头开始
      setFormData({
        name: "",
        structure: "",
        idea: "",
        blueprint: null,
        actors: [],
        maxTicks: 500,
      })
      setCurrentStep(1)
      setSelectedActor(null)
      setExperimentId(null)
    }
  }, [editingDraft, isOpen])

//   // 组件卸载时清理
//   useEffect(() => {
//     return () => {
//       stopPolling();
//     }
//   }, [stopPolling])

  const structures = [
    {
      id: "City",
      name: "城市",
      description: "基于地理位置的社会模拟",
      icon: MapPin,
      features: ["地理定位", "交通模拟", "建筑系统", "人口流动"],
    },
    {
      id: "Network",
      name: "网络",
      description: "基于社会关系的连接模拟",
      icon: Network,
      features: ["节点连接", "信息传播", "影响力分析", "社区发现"],
      todo: true,
    },
    {
      id: "Market",
      name: "市场",
      description: "经济市场和交易行为模拟",
      icon: TrendingUp,
      features: ["供需平衡", "价格波动", "交易行为", "市场分析"],
      todo: true,
    },
    {
      id: "Interview",
      name: "访谈",
      description: "基于访谈的模拟",
      icon: Users,
      features: ["虚拟访谈", "情感对话", "角色扮演", "心理分析"],
      todo: true,
    },
    {
      id: "Interface",
      name: "界面",
      description: "基于界面的模拟",
      icon: Users,
      features: ["人机交互", "UI Agent", "用户行为", "用户心理"],
      todo: true,
    }
  ]

  const handleSaveDraft = () => {
    if (!onDraftSaved) return;

    const draft = {
      id: editingDraft?.id || `draft_${Date.now()}`,
      currentStep,
      formData,
      updatedAt: new Date().toISOString().split("T")[0],
      experimentId: experimentId
    }
    onDraftSaved(draft)
  }

  const handleCreateExperiment = async () => {
    try {
      const experiment = await createExperiment({
        name: formData.name,
        description: formData.idea,
        scheme: formData.idea,
        structure_type: formData.structure || 'default'
      });

      setExperimentId(experiment.id);
      toast({
        title: "实验创建成功",
        description: `实验ID: ${experiment.id}`,
      });
      return experiment.id;
    } catch (error: any) {
      toast({
        title: "创建实验失败",
        description: error.message,
        variant: "destructive",
      });
      return null;
    }
  }

  const handleGenerateBlueprint = async () => {
    // setIsGeneratingBlueprint(true);

    try {
      // 如果还没有创建实验，先创建
      let expId = experimentId;
      if (!expId) {
        expId = await handleCreateExperiment();
        if (!expId) {
          // setIsGeneratingBlueprint(false);
          return;
        }
      }

      // 生成蓝图

      // const blueprint = await generateBlueprint(expId, {
      //   scheme: formData.idea,
      //   structure_type: formData.structure || 'default'
      // });


      generateBlueprintStream(expId, {
        scheme: formData.idea,
        structure_type: formData.structure || 'default'
      }, {
        onSuccess: (data) => {
          setFormData((prev) => ({ ...prev, blueprint: data }));
        }
      });

      // setFormData((prev) => ({ ...prev, blueprint }));
      toast({
        title: "蓝图生成成功",
        description: "实验蓝图已成功生成",
      });
    } catch (error: any) {
      toast({
        title: "生成蓝图失败",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      // setIsGeneratingBlueprint(false);

    }
  }

  const handleGenerateActors = async () => {
    if (!experimentId) {
      toast({
        title: "错误",
        description: "请先创建实验并生成蓝图",
        variant: "destructive",
      });
      return;
    }

    try {
      // 启动Actor生成，使用新的hook
      await startActorGeneration(experimentId);
    } catch (error: any) {
      toast({
        title: "启动角色生成失败",
        description: error.message,
        variant: "destructive",
      });
    }
  }

  // 处理Actor导入
  const handleImportActors = () => {
    // 如果还没有创建实验，先创建
    if (!experimentId) {
      toast({
        title: "请先创建实验",
        description: "需要先完成实验创建和蓝图生成，然后才能导入Actor",
        variant: "destructive",
      });
      return;
    }

    // 触发文件选择
    fileInputRef.current?.click();
  }

  // 处理文件选择
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !experimentId) return;

    try {
      const result = await importActors(experimentId, file);

      if (result.success) {
        toast({
          title: "导入成功",
          description: `成功导入 ${result.actors.length} 个Actor`,
        });

        // 更新表单数据
        setFormData(prev => ({
          ...prev,
          actors: result.actors.map((actor: any) => ({
            id: actor.id,
            role: actor.role,
            type: actor.type,
            attrs: actor.attrs,
            params: actor.params,
            actor_logic: actor.logic
          }))
        }));

        // 自动进入下一步
        if (currentStep === 2 && result.actors.length > 0) {
          // 已经在Actor步骤，并且导入成功
          setShowConfetti(true);
          setTimeout(() => setShowConfetti(false), 3000);
        }
      }
    } catch (error: any) {
      toast({
        title: "导入失败",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      // 清空文件输入，允许再次选择同一文件
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  useEffect(() => {
    if (currentStep === 3 && formData.actors.length > 0) {
      setShowConfetti(true)
      setTimeout(() => setShowConfetti(false), 3000)
    }
  }, [currentStep, formData.actors.length])

  const renderStepContent = () => {
    switch (currentStep) {
      case 1:
        return (
          <div className="flex flex-col h-full">
            <div className="space-y-4 mb-4">
              <div>
                <Label htmlFor="name" className="text-base font-medium">
                  项目名称
                </Label>
                <Input
                  id="name"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="为您的实验起一个名字"
                  className="mt-2"
                />
              </div>

              <div>
                <Label className="text-base font-medium">模拟框架</Label>
                <div className="mt-3 p-2 border rounded-lg ">
                  <ScrollArea className="h-full">
                    <div className="flex gap-3 pb-2 px-1">
                      {structures.map((structure) => {
                        const Icon = structure.icon
                        return (
                          <Card
                            key={structure.id}
                            className={`min-w-[180px] max-w-[200px]  cursor-pointer transition-all hover:shadow-md my-1 ${
                              formData.structure === structure.id ? "ring-2 ring-blue-500 bg-blue-50" : ""
                            }`}
                            onClick={() => setFormData({ ...formData, structure: structure.id })}
                          >
                            <CardHeader className="pb-2 px-6 py-2">
                              <CardTitle className="text-sm flex items-center gap-2 ">
                                <div className="p-1.5 bg-gray-100 rounded">
                                  <Icon className="h-4 w-4" />
                                </div>
                                {structure.name}
                                {structure.todo && <Badge variant="outline" className="text-xs px-1 py-0">TODO</Badge>}
                              </CardTitle>
                            </CardHeader>
                            <CardContent className="pt-0 py-2">
                              <p className="text-xs text-gray-600 mb-2">{structure.description}</p>
                              <div className="flex flex-wrap gap-1">
                                {structure.features.map((feature) => (
                                  <Badge key={feature} variant="secondary" className="text-xs px-1 py-0">
                                    {feature}
                                  </Badge>
                                ))}

                              </div>
                            </CardContent>
                          </Card>
                        )
                      })}
                    </div>
                  </ScrollArea>
                </div>
              </div>
            </div>

            {/* 下半部分使用flex-1占据剩余空间 */}
            <div className="flex gap-6 flex-1 min-h-0">
              <div className="flex-1 space-y-4">
                <Label className="text-base font-medium">实验设计描述</Label>
                <Textarea
                  value={formData.idea}
                  onChange={(e) => setFormData({ ...formData, idea: e.target.value })}
                  placeholder="请用自然语言描述您想要创建的实验世界观、角色类型、运行逻辑等..."
                  className="flex-1 resize-y max-h-80"
                />

                <Button
                  onClick={handleGenerateBlueprint}
                  disabled={!formData.idea.trim() || isStreaming}
                  size="sm"
                  className="relative overflow-hidden"
                  style={{
                    background: isStreaming
                      ? "linear-gradient(45deg, #ff6b6b, #4ecdc4, #45b7d1, #96ceb4, #feca57, #ff9ff3, #54a0ff)"
                      : "linear-gradient(45deg, #667eea, #764ba2)",
                    backgroundSize: "400% 400%",
                    animation: isStreaming ? "rainbow 2s ease infinite" : "none",
                  }}
                >
                  <Sparkles className="h-4 w-4 mr-2" />
                  {isStreaming ? "生成中..." : "生成蓝图"}
                </Button>
              </div>



              <div className="flex-1 border-l pl-6 flex flex-col bg-gray-50/50 dark:bg-black/20 rounded-lg">
                <Label className="text-base font-medium p-4 border-b">
                  实验蓝图 {isStreaming && <span className="text-blue-500 animate-pulse">(实时生成中...)</span>}
                </Label>

                {(isStreaming || streamingBlueprint) ? (
                  <ScrollArea className="flex-1 p-4 font-mono text-sm">
                    <div className="space-y-5">
                      {/* 世界逻辑 */}
                      <div>
                        <h4 className="font-semibold text-gray-500 dark:text-gray-400 mb-1">World Logic:</h4>
                        <p className="whitespace-pre-wrap text-gray-800 dark:text-gray-200">
                          {streamingBlueprint?.world_logic || <span className="text-gray-400 italic">等待生成...</span>}
                        </p>
                      </div>

                      {/* 世界参数 */}
                      <div>
                        <h4 className="font-semibold text-gray-500 dark:text-gray-400 mb-1">World Params:</h4>
                        <pre className="text-xs p-3 bg-white dark:bg-gray-900 rounded-md overflow-x-auto">
                          <code>
                            {streamingBlueprint?.world_params
                              ? JSON.stringify(streamingBlueprint.world_params, null, 2)
                              : <span className="text-gray-400 italic font-sans">等待生成...</span>}
                          </code>
                        </pre>
                      </div>

                      {/* 角色指导 */}
                      <div>
                        <h4 className="font-semibold text-gray-500 dark:text-gray-400 mb-1">Actors Guidance:</h4>
                        <p className="whitespace-pre-wrap text-gray-800 dark:text-gray-200">
                          {streamingBlueprint?.actors_guidance || <span className="text-gray-400 italic">等待生成...</span>}
                        </p>
                      </div>

                      {/* MCPs */}
                      <div>
                        <h4 className="font-semibold text-gray-500 dark:text-gray-400 mb-1">MCPs:</h4>
                        <div className="flex flex-wrap gap-2 mt-1">
                          {streamingBlueprint?.mcps?.map(mcp => <Badge key={mcp} variant="secondary">{mcp}</Badge>)
                            || <span className="text-gray-400 italic font-sans">等待生成...</span>}
                        </div>
                      </div>
                    </div>
                  </ScrollArea>
                ) : (
                  <div className="flex-1 flex items-center justify-center">
                    <div className="text-center text-gray-500">
                      <Sparkles className="h-8 w-8 mx-auto mb-2 opacity-50" />
                      <p className="text-sm">点击生成蓝图按钮开始</p>
                    </div>
                  </div>
                )}
              </div>


            </div>
          </div>
        )

      case 2:
        return (
          <div className="flex flex-col h-full">
            {/* 隐藏的文件输入元素 */}
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept=".json"
              style={{ display: 'none' }}
            />

            <div className="flex gap-4 mb-4">
              <Button
                variant="outline"
                className="flex-1"
                onClick={handleImportActors}
                disabled={!experimentId || actorsLoading}
              >
                <Upload className="h-4 w-4 mr-2" />
                导入Actor (JSON)
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => experimentId && exportActors(experimentId)} disabled={!experimentId}>
                <Download className="h-4 w-4 mr-2"/>
                导出Actor (JSON)
              </Button>

              <div className="flex-1 space-y-2">
                <div className="flex gap-2">
                  <Input type="number" placeholder="生成数量" className="flex-1" defaultValue={100} />
                  <Button
                    onClick={() => handleGenerateActors()}
                    disabled={isGeneratingActors}
                    className="relative overflow-hidden"
                    style={{
                      background: "linear-gradient(45deg, #667eea, #764ba2)",
                      backgroundSize: "400% 400%",
                      animation: isGeneratingActors ? "rainbow 2s ease infinite" : "none",
                    }}
                  >
                    <Users className="h-4 w-4 mr-2" />
                    {isGeneratingActors ? "生成中..." : "智能生成"}
                  </Button>
                </div>
                <Textarea placeholder="额外描述（可选）：希望生成什么样的角色..." className="h-16 text-xs" />
              </div>
            </div>

            {actorsStatus === 'actors_processing' && (
              <Card className="mb-4">
                <CardContent className="pt-6">
                  <div className="text-center space-y-3">
                    <div className="text-sm font-medium">正在生成Actor... {actorGenerationProgress.toFixed(0)}%</div>
                    <Progress value={actorGenerationProgress} />
                    <div className="text-xs text-gray-500">已生成 {formData.actors.length} / 100 个Actor</div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Actor列表区域占据剩余空间 */}
            {formData.actors.length > 0 && (
              <div className="flex gap-4 flex-1 min-h-0">
                <Card className="flex-1 flex flex-col">
                  <CardHeader className="flex-shrink-0">
                    <CardTitle className="text-sm flex items-center justify-between">
                      <span>Actor列表 ({formData.actors.length})</span>
                      <Badge variant="secondary">{formData.structure}</Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex-1 min-h-0">
                    <ScrollArea className="h-full">
                      <div className="grid grid-cols-2 gap-2">
                        {formData.actors.map((actor: any) => (
                          <div
                            key={actor.id}
                            className={`p-2 border rounded text-xs cursor-pointer hover:bg-gray-50 transition-colors ${
                              selectedActor?.id === actor.id ? "bg-blue-50 border-blue-300" : ""
                            }`}
                            onClick={() => setSelectedActor(actor)}
                          >
                            <div className="font-medium">{actor.name || actor.role}</div>
                            <div className="text-gray-500">{actor.type}</div>
                          </div>
                        ))}
                      </div>
                    </ScrollArea>
                  </CardContent>
                </Card>

                <Card className="flex-1 flex flex-col">
                  <CardHeader className="flex-shrink-0">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Eye className="h-4 w-4" />
                      Actor详情
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="flex-1 min-h-0">
                    {selectedActor ? (
                      <ScrollArea className="h-full">
                        <div className="space-y-3 text-xs">
                          <div>
                            <span className="font-medium">基本信息</span>
                            <div className="mt-1 space-y-1">
                              <div className="flex justify-between">
                                <span>ID:</span>
                                <span>{selectedActor.id}</span>
                              </div>
                              <div className="flex justify-between">
                                <span>名称:</span>
                                <span>{selectedActor.name || selectedActor.role}</span>
                              </div>
                              <div className="flex justify-between">
                                <span>类型:</span>
                                <Badge variant="outline" className="text-xs">
                                  {selectedActor.type}
                                </Badge>
                              </div>
                            </div>
                          </div>

                          <div>
                            <span className="font-medium">属性</span>
                            <div className="mt-1 space-y-1">
                              {Object.entries(selectedActor.attrs || {}).map(([key, value]) => (
                                <div key={key} className="flex justify-between">
                                  <span>{key}:</span>
                                  <span>{String(value)}</span>
                                </div>
                              ))}
                            </div>
                          </div>

                          <div>
                            <span className="font-medium">位置</span>
                            <div className="mt-1 text-gray-500">
                              {selectedActor.params?.lnglat ?
                                `(${selectedActor.params.lnglat[0]}, ${selectedActor.params.lnglat[1]})` :
                                '未定义'}
                            </div>
                          </div>
                        </div>
                      </ScrollArea>
                    ) : (
                      <div className="h-full flex items-center justify-center text-gray-500">
                        <div className="text-center">
                          <Eye className="h-6 w-6 mx-auto mb-2 opacity-50" />
                          <p className="text-xs">点击左侧Actor查看详情</p>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}
          </div>
        )

      case 3:
        return (
          <div className="h-full flex items-center justify-center">
            <div className="text-center space-y-6 max-w-md">
              {showConfetti && (
                <div className="relative">
                  <div className="text-4xl font-bold text-green-600 mb-2 animate-bounce">🎉 恭喜你！</div>
                  <div className="text-lg text-gray-700">实验可以开始运行！</div>
                </div>
              )}

              <Card>
                <CardContent className="pt-6 space-y-4">
                  <div>
                    <Label htmlFor="maxTicks" className="text-sm">
                      计划运行Tick数
                    </Label>
                    <Input
                      id="maxTicks"
                      type="number"
                      value={formData.maxTicks}
                      onChange={(e) => setFormData({ ...formData, maxTicks: Number.parseInt(e.target.value) })}
                      className="mt-1 text-center"
                    />
                  </div>

                  <div className="flex gap-2">
                    <Button
                      onClick={async () => {
                        // 创建实验对象
                        if (experimentId) {
                          try {
                            // 1. 先确认实验
                            await confirmExperiment(experimentId);

                            // 2. 创建实验完整对象（确保与旧API的格式兼容）
                            const newExperiment = {
                              id: experimentId,
                              name: formData.name,
                              structure: formData.structure,
                              status: "created",
                              actors: formData.actors.length,
                              ticks: 0,
                              maxTicks: formData.maxTicks,
                              createdAt: new Date().toISOString().split("T")[0],
                              description: formData.idea,
                              blueprint: formData.blueprint,
                              scheme: formData.idea,
                              simulation_progress: {
                                status: "created",
                                total_ticks: formData.maxTicks,
                                completed_ticks: 0
                              }
                            };

                            // 3. 通知父组件实验已创建
                            onExperimentCreated(newExperiment);

                            // 4. 启动模拟,
                            await startSimulation(experimentId, formData.maxTicks);

                            // 5. 关闭模态框
                            onClose();

                            // 显示成功提示
                            toast({
                              title: "模拟已启动",
                              description: `实验 ${formData.name} 已开始运行`,
                            });
                          } catch (error: any) {
                            toast({
                              title: "启动模拟失败",
                              description: error.message,
                              variant: "destructive",
                            });
                          }
                        }
                      }}
                      className="flex-1"
                      size="sm"
                      disabled={!experimentId || isGeneratingActors}
                    >
                      <Play className="h-4 w-4 mr-2" />
                      立即开始实验
                    </Button>
                    <Button
                      variant="outline"
                      className="flex-1"
                      size="sm"
                      onClick={async () => {
                        // 稍后运行只需确认实验并关闭模态框
                        if (experimentId) {
                          try {
                            // 1. 确认实验
                            await confirmExperiment(experimentId);

                            // 2. 创建实验完整对象（确保与旧API的格式兼容）
                            const newExperiment = {
                              id: experimentId,
                              name: formData.name,
                              structure: formData.structure,
                              status: "created",
                              actors: formData.actors.length,
                              ticks: 0,
                              maxTicks: formData.maxTicks,
                              createdAt: new Date().toISOString().split("T")[0],
                              description: formData.idea,
                              blueprint: formData.blueprint,
                              scheme: formData.idea,
                              simulation_progress: {
                                status: "created",
                                total_ticks: formData.maxTicks,
                                completed_ticks: 0
                              }
                            };

                            // 3. 通知父组件实验已创建
                            onExperimentCreated(newExperiment);

                            // 4. 关闭模态框
                            onClose();

                            toast({
                              title: "实验已准备就绪",
                              description: "您可以随时从实验列表中启动它",
                            });
                          } catch (error: any) {
                            toast({
                              title: "准备实验失败",
                              description: error.message,
                              variant: "destructive",
                            });
                          }
                        }
                      }}
                      disabled={!experimentId || isGeneratingActors}
                    >
                      稍后运行
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )

      default:
        return null
    }
  }

  return (
    <>
      <style jsx global>{`
        @keyframes rainbow {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
      `}</style>

      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) onClose()
        }}
        modal={true}
      >
        <DialogContent className="max-w-5xl h-[85vh] flex flex-col">
          <DialogHeader className="flex-shrink-0">
            <DialogTitle className="flex items-center gap-2">
              {editingDraft ? "编辑实验草稿" : "创建新实验"}
              <Badge variant="outline">步骤 {currentStep}/3</Badge>
              {experimentId && <Badge variant="secondary" className="ml-2">ID: {experimentId}</Badge>}
            </DialogTitle>
          </DialogHeader>

          {/* 内容区域使用flex-1 */}
          <div className="flex-1 min-h-0 pr-4">{renderStepContent()}</div>

          <div className="flex justify-between pt-4 border-t flex-shrink-0">
            <Button
              variant="outline"
              onClick={() => setCurrentStep(Math.max(1, currentStep - 1))}
              disabled={currentStep === 1}
            >
              <ChevronLeft className="h-4 w-4 mr-2" />
              上一步
            </Button>

            <div className="flex gap-2">
              {onDraftSaved && (
                <Button variant="outline" onClick={handleSaveDraft}>
                  <Save className="h-4 w-4 mr-2" />
                  保存草稿
                </Button>
              )}
              <Button variant="outline" onClick={onClose}>
                取消
              </Button>
              {currentStep < 3 ? (
                <Button
                  onClick={() => setCurrentStep(currentStep + 1)}
                  disabled={
                    isStreaming || // 流式生成时禁用
                    (currentStep === 1 && (!formData.name || !formData.structure || !streamingBlueprint?.world_logic)) ||
                    (currentStep === 2 && formData.actors.length === 0)
                  }
                >
                  下一步
                  <ChevronRight className="h-4 w-4 ml-2" />
                </Button>
              ) : null}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}


// <div className="flex-1 border-l pl-6 flex flex-col">
//                 <Label className="text-base font-medium mb-2">实验蓝图</Label>
//                 {formData.blueprint ? (
//                   <ScrollArea className="flex-1">
//                     <div className="space-y-4">
//                       {/* 这里根据实际API返回的蓝图结构进行调整 */}
//                       <pre className="text-xs overflow-auto p-4 bg-gray-50 rounded-lg">
//                         {JSON.stringify(formData.blueprint, null, 2)}
//                       </pre>
//                     </div>
//                   </ScrollArea>
//                 ) : (
//                   <div className="flex-1 border-2 border-dashed border-gray-200 rounded-lg flex items-center justify-center">
//                     <div className="text-center text-gray-500">
//                       <Sparkles className="h-8 w-8 mx-auto mb-2 opacity-50" />
//                       <p className="text-sm">点击生成蓝图按钮开始</p>
//                     </div>
//                   </div>
//                 )}
//               </div>