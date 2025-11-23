"use client"

import type React from "react"

import { useState, useRef, useEffect, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Undo, Redo, ArrowRight, Edit, RefreshCw, Loader2 } from "lucide-react"
import { NavigationSidebar } from "@/app/dashboard/basic/experiment/blueprint/compontents/navigation-sidebar"
import { useRouter, useSearchParams } from "next/navigation"
import { sseStreamRequest } from "@/app/dashboard/basic/lib/api/sse"
import apiClient from "@/app/dashboard/basic/lib/api/client"
import { applyPatch, Operation, compare } from "fast-json-patch"
import { v4 as uuidv4 } from "uuid"
import {
  type ActorAttr,
  type ActorCategoryData,
  type ActorParam,
  type Blueprint,
  type WorldParam,
} from "./types"
import { useCodeRules } from "./hooks/useCodeRules"
import { WorldConfigSection } from "./compontents/WorldConfigSection"
import { TimeConfigSection } from "./compontents/TimeConfigSection"
import { ActorConfigSection } from "./compontents/ActorConfigSection"
import { StructureConfigSection } from "./compontents/StructureConfigSection"
import { CodeRulesSection } from "./compontents/CodeRulesSection"
import { toast } from "@/components/ui/use-toast"


const initialBlueprint: Blueprint = {
  world_logic: "",
  time_rules: "",
  tick: 20,
  world_params: [],
  world_mcps: [],
  actor_categories: [],
  structure_config: {},
}

// 简单的Python语法高亮函数
const highlightPython = (code: string) => {
  if (!code) return '';
  return code
}
const enableCodeRules = true;

// 创建一个辅助函数来确保ID存在
const ensureBlueprintIds = (blueprint: Blueprint): Blueprint => {
  const newBlueprint = JSON.parse(JSON.stringify(blueprint)) // 深拷贝以避免直接修改状态

  if (Array.isArray(newBlueprint.world_params)) {
    newBlueprint.world_params.forEach((p: WorldParam | null) => {
      if (p && !p.id) p.id = uuidv4()
    })
  }
  if (Array.isArray(newBlueprint.actor_categories)) {
    newBlueprint.actor_categories.forEach((ac: ActorCategoryData | null) => {
      if (ac) {
        if (!ac.id) ac.id = uuidv4()
        if (Array.isArray(ac.params)) {
          ac.params.forEach((p: ActorParam | null) => {
            if (p && !p.id) p.id = uuidv4()
          })
        }
        if (Array.isArray(ac.attrs)) {
          ac.attrs.forEach((a: ActorAttr | null) => {
            if (a && !a.id) a.id = uuidv4()
          })
        }
      }
    })
  }
  return newBlueprint
}

// 定义一个包含所有纯前端使用的属性键的列表
const FRONTEND_ONLY_PROPS = ['id', 'isModified', 'isSelected', 'isExpanded'];

// 创建一个通用的辅助函数来递归地剥离所有纯前端属性
const stripFrontendOnlyProps = (obj: any): any => {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.map(stripFrontendOnlyProps);
  }

  const newObj: { [key: string]: any } = {};
  for (const key in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      if (!FRONTEND_ONLY_PROPS.includes(key)) {
        newObj[key] = stripFrontendOnlyProps(obj[key]);
      }
    }
  }

  return newObj;
};

export default function ExperimentBlueprint() {
  const searchParams = useSearchParams()
  const experimentID = searchParams.get("experimentID")
  const isGenerate = searchParams.get("isGenerate")

  // 添加全局样式
  useEffect(() => {
    // 添加基本的代码高亮样式
    const style = document.createElement('style');
    style.innerHTML = `
      .code-highlight {
        color: #24292e;
        line-height: 1.5;
      }
      .code-highlight .comment, .code-highlight .python-comment {
        color: #6a737d;
      }
      .code-highlight .keyword, .code-highlight .python-keyword {
        color: #d73a49;
        font-weight: bold;
      }
      .code-highlight .string, .code-highlight .python-string {
        color: #032f62;
      }
      .code-highlight .number, .code-highlight .python-number {
        color: #005cc5;
      }
      .code-highlight .function, .code-highlight .python-function {
        color: #6f42c1;
      }
    `;
    document.head.appendChild(style);

    // 清理函数
    return () => {
      document.head.removeChild(style);
    };
  }, []);

  const router = useRouter()

  // 使用 useState 管理状态
  const [blueprint, setBlueprint] = useState<Blueprint>(initialBlueprint)
  const [lastSavedBlueprint, setLastSavedBlueprint] = useState<Blueprint>(initialBlueprint)
  const [isSaving, setIsSaving] = useState(false)
  const [experimentIdea, setExperimentIdea] = useState<string | undefined>(undefined)
  const [structureType, setStructureType] = useState<string | undefined>(undefined)
  const [engineModel, setEngineModel] = useState("qwen3-32b")
  const [actorModel, setActorModel] = useState("qwen3-32b")

  const [activeSection, setActiveSection] = useState("")
  const [stateHistory, setStateHistory] = useState<Blueprint[]>([initialBlueprint])
  const [historyIndex, setHistoryIndex] = useState(0)
  const [isIdeaDialogOpen, setIsIdeaDialogOpen] = useState(false)
  const [tempIdea, setTempIdea] = useState(experimentIdea)
  const [isGenerating, setIsGenerating] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isCodeDialogOpen, setIsCodeDialogOpen] = useState(false)
  const [tempCodeRules, setTempCodeRules] = useState("")
  const {
    codeRules,
    setCodeRules,
    rulesInstruction,
    setRulesInstruction,
    isGenerating: isGeneratingCode,
    isExplaining,
    generateCodeRules,
    saveCodeRules,
    explainCodeRules,
  } = useCodeRules(experimentID, enableCodeRules)
  const blueprintBuffer = useRef<Blueprint | null>(null)
  const throttleTimer = useRef<NodeJS.Timeout | null>(null)

  // 添加保存蓝图的引用，用于防抖
  const debounceSaveTimeout = useRef<NodeJS.Timeout | null>(null);

  // 使用ref存储generateCodeRules函数，避免依赖变化导致的重新渲染
  const generateCodeRulesRef = useRef(generateCodeRules);

  // 当generateCodeRules变化时更新ref
  useEffect(() => {
    generateCodeRulesRef.current = generateCodeRules;
  }, [generateCodeRules]);

  // 添加蓝图生成计时器
  const [generatingTime, setGeneratingTime] = useState(0)
  const timerRef = useRef<NodeJS.Timeout | null>(null)

  // 更新计时器逻辑
  useEffect(() => {
    if (isGenerating) {
      // 开始计时
      setGeneratingTime(0)
      timerRef.current = setInterval(() => {
        setGeneratingTime(prev => prev + 1)
      }, 1000)
    } else {
      // 停止计时
      if (timerRef.current) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
    }

    // 清理函数
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current)
        timerRef.current = null
      }
    }
  }, [isGenerating])

  // 生成加载状态提示文本
  const getGeneratingStatusText = () => {
    if (!isGenerating) return null

    const estimatedTime = 60 // 预计时间（秒）

    if (generatingTime <= estimatedTime) {
      return `正在生成蓝图，预计需要${estimatedTime}秒...（${generatingTime}秒）`
    } else {
      return `即将完成，请再等待片刻...（已用时${generatingTime}秒）`
    }
  }

  // 提取公共函数，处理蓝图生成逻辑
  const handleGenerateBlueprint = useCallback(() => {
    if (!experimentID || !experimentIdea) return;

    console.log("生成蓝图", experimentID, experimentIdea, engineModel);

    // 立即清空当前蓝图数据，给用户即时反馈
    setBlueprint(initialBlueprint);

    // 初始化缓冲区 - 使用初始空白蓝图而不是当前蓝图
    blueprintBuffer.current = JSON.parse(JSON.stringify(initialBlueprint));

    const flushBlueprintUpdate = () => {
      if (blueprintBuffer.current) {
        console.log("更新蓝图", blueprintBuffer.current);
        const blueprintWithIds = ensureBlueprintIds(blueprintBuffer.current);
        setBlueprint(blueprintWithIds);
      }
      if (throttleTimer.current) {
        clearTimeout(throttleTimer.current);
        throttleTimer.current = null;
      }
    };

    setIsGenerating(true);
    sseStreamRequest(
      `/experiments/${experimentID}/blueprint/stream`,
      {
        id: experimentID,
        idea: experimentIdea,
        model: engineModel,
      },
      {
        onMessage: (data) => {
          try {
            const patch = JSON.parse(data as string) as Operation[];
            if (blueprintBuffer.current) {
              const updatedBlueprint = applyPatch(blueprintBuffer.current, patch).newDocument;

              // 确保tick字段存在
              if (updatedBlueprint.tick === undefined) {
                updatedBlueprint.tick = initialBlueprint.tick;
              }

              // 在缓冲区内直接处理ID，而不是在React state更新时
              if (Array.isArray(updatedBlueprint.world_params)) {
                updatedBlueprint.world_params.forEach((p: WorldParam | null) => {
                  if (p && !p.id) p.id = uuidv4();
                });
              }
              if (Array.isArray(updatedBlueprint.actor_categories)) {
                updatedBlueprint.actor_categories.forEach((ac: ActorCategoryData | null) => {
                  if (ac) {
                    if (!ac.id) ac.id = uuidv4();
                    if (Array.isArray(ac.params)) {
                      ac.params.forEach((p: ActorParam | null) => {
                        if (p && !p.id) p.id = uuidv4();
                      });
                    }
                    if (Array.isArray(ac.attrs)) {
                      ac.attrs.forEach((a: ActorAttr | null) => {
                        if (a && !a.id) a.id = uuidv4();
                      });
                    }
                  }
                });
              }

              const blueprintWithIds = ensureBlueprintIds(updatedBlueprint);
              blueprintBuffer.current = blueprintWithIds;
            }

            if (!throttleTimer.current) {
              throttleTimer.current = setTimeout(() => {
                flushBlueprintUpdate();
              }, 500);
            }
          } catch (error) {
            console.error("Error parsing or applying patch:", error);
          }
        },
        onClose: () => {
          setIsGenerating(false);
          flushBlueprintUpdate();
          console.log("onClose, 刷新最终的blueprint", blueprintBuffer.current);
          // 蓝图生成完成后，生成代码规则 - 使用ref获取最新的函数
          setTimeout(() => {
            generateCodeRulesRef.current();
          }, 1000);
        },
        onError: (error) => {
          setIsGenerating(false);
          console.error("Error:", error);
        },
      }
    );
  }, [experimentID, experimentIdea, engineModel]); // 移除generateCodeRules依赖

  useEffect(() => {
    // 获取实验的一些基本情况
    console.log("获取实验的基本情况", experimentID)
    if (experimentID) {
      apiClient.get(`/experiments/${experimentID}/status`).then((res) => {
        console.log("实验的基本情况", res)
        setStructureType(res?.structure_type)
        setExperimentIdea(res?.idea)

        // 加载代码规则
        if (res?.code_rules) {
          setCodeRules(res.code_rules)
        } else {
          // 如果状态中没有代码规则，单独获取
          apiClient
            .get(`/experiments/${experimentID}/code_rules`)
            .then((codeRes) => {
              if (codeRes) {
                setCodeRules(codeRes)
              }
            })
            .catch((err) => {
              console.error("获取代码规则失败:", err)
            })
        }
      })
      // 获取当前的蓝图，（如果有），并设置到blueprint中
      apiClient.get(`/experiments/${experimentID}/blueprint`).then((res) => {
        if (res && Object.keys(res).length > 0) {
          // 确保tick字段存在，如果不存在则使用默认值
          const loadedBlueprint = {
            ...res,
            tick: res.tick || initialBlueprint.tick
          };
          const blueprintWithIds = ensureBlueprintIds(loadedBlueprint);
          setBlueprint(blueprintWithIds);
          setLastSavedBlueprint(blueprintWithIds); // 记录最后保存的蓝图状态
        }
      })
    }
  }, [experimentID])

  useEffect(() => {
    // 从OnePrompt开始运行，需要立刻生成蓝图
    if (isGenerate === "true" && experimentID && experimentIdea) {
      handleGenerateBlueprint();
      // 移除这里的generateCodeRules调用，让handleGenerateBlueprint的onClose回调处理
      // generateCodeRules();
    }

    // 清理函数
    return () => {
      if (throttleTimer.current) {
        clearTimeout(throttleTimer.current)
      }
    }
  }, [experimentID, experimentIdea, isGenerate, handleGenerateBlueprint]) // 移除generateCodeRules依赖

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
  const addToHistory = (newState: Blueprint) => {
    const newHistory = stateHistory.slice(0, historyIndex + 1)
    newHistory.push(newState)
    setStateHistory(newHistory)
    setHistoryIndex(newHistory.length - 1)
  }

  // 封装状态更新和历史记录逻辑
  const updateBlueprint = (updater: (prev: Blueprint) => Blueprint) => {
    const newBlueprint = updater(blueprint)

    // 确保所有必要的项目都有唯一的ID
    const blueprintWithIds = ensureBlueprintIds(newBlueprint);

    setBlueprint(blueprintWithIds)
    addToHistory(blueprintWithIds)

    // 添加自动保存逻辑，使用防抖
    if (debounceSaveTimeout.current) {
      clearTimeout(debounceSaveTimeout.current)
    }
    debounceSaveTimeout.current = setTimeout(() => {
      saveBlueprint(blueprintWithIds)
    }, 2000) // 2秒后自动保存
  }

  // 撤销操作
  const handleUndo = () => {
    if (historyIndex > 0) {
      const prevIndex = historyIndex - 1
      setHistoryIndex(prevIndex)
      setBlueprint(stateHistory[prevIndex])
    }
  }

  // 还原操作
  const handleRedo = () => {
    if (historyIndex < stateHistory.length - 1) {
      const nextIndex = historyIndex + 1
      setHistoryIndex(nextIndex)
      setBlueprint(stateHistory[nextIndex])
    }
  }

  // 下一步操作
  const handleNext = async () => {
    // 保存当前蓝图
    await saveBlueprint();
    router.push(`/dashboard/basic/experiment/agents?experimentID=${experimentID}`)
  }

  // 打开编辑想法对话框
  const openIdeaDialog = () => {
    setTempIdea(experimentIdea)
    setIsIdeaDialogOpen(true)
  }

  // 保存想法修改
  const saveIdeaChange = () => {
    setExperimentIdea(tempIdea)
    setIsIdeaDialogOpen(false)
  }

  const handleUpdate = () => {
    console.log("更新蓝图", blueprint)
  }

  // 保存蓝图到后端
  const saveBlueprint = async (blueprintToSave: Blueprint = blueprint) => {
    if (!experimentID) return;

    try {
      setIsSaving(true);

      // 比较前，先剥离仅用于前端的属性
      const cleanLastSaved = stripFrontendOnlyProps(lastSavedBlueprint);
      const cleanCurrent = stripFrontendOnlyProps(blueprintToSave);
      const patches = compare(cleanLastSaved, cleanCurrent);

      // 如果没有变化，不需要保存
      if (patches.length === 0) {
        setIsSaving(false);
        return;
      }

      // 调用后端API
      await apiClient.patch(`/experiments/${experimentID}/blueprint`, patches);

      // 更新最后保存的状态
      setLastSavedBlueprint(JSON.parse(JSON.stringify(blueprintToSave)));
      toast({ title: "蓝图已保存", description: "所有修改已成功保存" });
    } catch (error) {
      console.error("保存蓝图失败:", error);
      toast({
        title: "保存失败",
        description: error instanceof Error ? error.message : "保存蓝图时发生错误",
        variant: "destructive"
      });
    } finally {
      setIsSaving(false);
    }
  };

  // 手动保存蓝图
  const handleSaveBlueprint = () => {
    saveBlueprint();
  };

  // 清理防抖计时器
  useEffect(() => {
    return () => {
      if (debounceSaveTimeout.current) {
        clearTimeout(debounceSaveTimeout.current);
      }
    };
  }, []);

  return (
    <TooltipProvider>
      <div className="h-full overflow-y-auto bg-gray-50 relative z-0">
        {/* 顶部操作栏 - Sticky */}
        <div className="sticky top-0 z-50 bg-white border-b shadow-sm">
          <div className="max-w-7xl mx-auto px-3 sm:px-4 lg:px-6 py-2 sm:py-4">
            {/* Desktop Layout: Vertical stacking */}
            <div className="hidden lg:flex lg:flex-row lg:items-end justify-between gap-8">
              {/* 左侧：实验想法展示区域 - Desktop */}
              <div className="flex-1">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-medium text-gray-600 block">实验idea</label>

                  {/* 添加状态提示 */}
                  {isGenerating && (
                    <div className="flex items-center text-sm text-blue-600 font-medium">
                      <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                      {getGeneratingStatusText()}
                    </div>
                  )}
                </div>

                <div className="flex items-end gap-4">
                  <div className="flex-1 p-4 bg-gray-50 rounded-lg border">
                    <p className="text-sm text-gray-700 leading-relaxed">
                      {experimentIdea && experimentIdea.length > 200
                        ? experimentIdea.slice(0, 200) + "..."
                        : experimentIdea}
                    </p>
                  </div>

                  {/* 操作按钮区域 - 现在包含编辑和重新生成按钮 */}
                  <div className="flex flex-col gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={openIdeaDialog}
                      className="h-10 w-10 p-0 flex-shrink-0"
                      disabled={isGenerating}
                      title="编辑实验想法"
                    >
                      <Edit className="w-4 h-4" />
                    </Button>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleGenerateBlueprint}
                      disabled={isGenerating}
                      className="h-10 w-10 p-0 flex-shrink-0"
                      title={isGenerating ? "正在生成中，请等待完成" : "重新生成蓝图"}
                    >
                      {isGenerating ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <RefreshCw className="w-4 h-4" />
                      )}
                    </Button>
                  </div>
                </div>
              </div>

              {/* 右侧：控制区域 - Desktop */}
              <div className="flex flex-col gap-2 items-end">
                {/* 操作按钮区域 - 现在只包含撤销和还原按钮 */}
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleUndo}
                    disabled={historyIndex <= 0 || isGenerating}
                    className="h-9"
                    title={isGenerating ? "生成蓝图过程中无法使用" : "撤销"}
                  >
                    <Undo className="w-4 h-4 mr-1" />
                    撤销
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleRedo}
                    disabled={historyIndex >= stateHistory.length - 1 || isGenerating}
                    className="h-9"
                    title={isGenerating ? "生成蓝图过程中无法使用" : "还原"}
                  >
                    <Redo className="w-4 h-4 mr-1" />
                    还原
                  </Button>
                </div>
                <Button
                  size="sm"
                  onClick={handleNext}
                  className="h-9 w-24"
                  disabled={isGenerating}
                  title={isGenerating ? "请等待蓝图生成完成" : "进入下一步"}
                >
                  下一步
                  <ArrowRight className="w-4 h-4 ml-1" />
                </Button>
              </div>
            </div>

            {/* Mobile Layout: Compact single row */}
            <div className="lg:hidden">
              {/* 状态提示 */}
              {isGenerating && (
                <div className="flex items-center justify-center text-xs text-blue-600 font-medium mb-2 px-2 py-1 bg-blue-50 rounded">
                  <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                  生成中...({generatingTime}秒)
                </div>
              )}

              {/* 实验idea框 - Mobile */}
              <div className="mb-3">
                <label className="text-xs font-medium text-gray-600 block mb-1">实验idea</label>
                <div className="p-2 bg-gray-50 rounded-lg border">
                  <p className="text-xs text-gray-700 leading-relaxed">
                    {experimentIdea && experimentIdea.length > 80
                      ? experimentIdea.slice(0, 80) + "..."
                      : experimentIdea}
                  </p>
                </div>
              </div>

              {/* 操作按钮行 - Mobile */}
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={openIdeaDialog}
                  className="h-8 px-2 flex-shrink-0"
                  disabled={isGenerating}
                  title="编辑实验想法"
                >
                  <Edit className="w-3 h-3" />
                </Button>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleGenerateBlueprint}
                  disabled={isGenerating}
                  className="h-8 px-2 flex-shrink-0"
                  title={isGenerating ? "正在生成中，请等待完成" : "重新生成蓝图"}
                >
                  {isGenerating ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3 h-3" />
                  )}
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleUndo}
                  disabled={historyIndex <= 0 || isGenerating}
                  className="h-8 px-2 flex-shrink-0"
                  title={isGenerating ? "生成蓝图过程中无法使用" : "撤销"}
                >
                  <Undo className="w-3 h-3" />
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleRedo}
                  disabled={historyIndex >= stateHistory.length - 1 || isGenerating}
                  className="h-8 px-2 flex-shrink-0"
                  title={isGenerating ? "生成蓝图过程中无法使用" : "还原"}
                >
                  <Redo className="w-3 h-3" />
                </Button>

                {/* 下一步按钮 - 最大宽度 */}
                <Button
                  size="sm"
                  onClick={handleNext}
                  className="h-8 flex-1"
                  disabled={isGenerating}
                  title={isGenerating ? "请等待蓝图生成完成" : "进入下一步"}
                >
                  下一步
                  <ArrowRight className="w-3 h-3 ml-1" />
                </Button>
              </div>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-3 sm:px-4 lg:px-6 py-4 sm:py-8">
          <div className="flex flex-col lg:flex-row gap-4 lg:gap-8">
            {/* 主内容区 - 统一的长卡片 */}
            <div className="flex-1 order-1 lg:order-1">
              <Card className="shadow-sm">
                <CardContent className="p-3 sm:p-4 lg:p-8 space-y-6 sm:space-y-8 lg:space-y-12">
                  {/* 世界配置 */}
                  <div ref={(el) => registerSectionRef("world-config", el)}>
                    <WorldConfigSection
                      blueprint={blueprint}
                      updateBlueprint={updateBlueprint}
                      engineModel={engineModel}
                      setEngineModel={setEngineModel}
                      actorModel={actorModel}
                      setActorModel={setActorModel}
                    />
                  </div>

                  {/* 时间配置 */}
                  <div ref={(el) => registerSectionRef("time-config", el)}>
                    <TimeConfigSection blueprint={blueprint} updateBlueprint={updateBlueprint} />
                  </div>

                  {/* Agent 配置 */}
                  <div ref={(el) => registerSectionRef("actor-config", el)}>
                    <ActorConfigSection blueprint={blueprint} updateBlueprint={updateBlueprint} />
                  </div>

                  {/* Structure 配置 */}
                  <div ref={(el) => registerSectionRef("structure-config", el)}>
                    <StructureConfigSection
                      blueprint={blueprint}
                      updateBlueprint={updateBlueprint}
                      structureType={structureType}
                      setStructureType={setStructureType}
                    />
                  </div>

                  {/* 规则配置 */}
                  <div ref={(el) => registerSectionRef("code-rules", el)}>
                    <CodeRulesSection
                      codeRules={codeRules}
                      rulesInstruction={rulesInstruction}
                      setRulesInstruction={setRulesInstruction}
                      explainCodeRules={explainCodeRules}
                      isExplaining={isExplaining}
                      generateCodeRules={generateCodeRules}
                      isGenerating={isGeneratingCode}
                      enable={enableCodeRules}
                      setTempCodeRules={setTempCodeRules}
                      setIsCodeDialogOpen={setIsCodeDialogOpen}
                      highlightPython={highlightPython}
                    />
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* 导航目录 - 仅在桌面端显示，手机端隐藏 */}
            <div className="order-2 hidden lg:block">
              <NavigationSidebar
                sections={[
                  { id: "world-config", title: "世界配置" },
                  { id: "time-config", title: "时间配置" },
                  { id: "actor-config", title: "Agent 配置" },
                  { id: "structure-config", title: "场景设置" },
                  { id: "code-rules", title: "规则" },
                ]}
                activeSection={activeSection}
                onSectionClick={scrollToSection}
                isMobile={false}
              />
            </div>
          </div>
        </div>

        {/* 对话框移到这里，确保它们在最外层 */}
        {/* 编辑想法对话框 */}
        <Dialog open={isIdeaDialogOpen} onOpenChange={setIsIdeaDialogOpen}>
          <DialogContent className="max-w-lg sm:max-w-2xl w-[90vw] sm:w-[95vw] h-[60vh] sm:h-[70vh] max-h-[80vh] z-[100] overflow-hidden flex flex-col data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]">
            <DialogHeader className="flex-shrink-0 pb-4">
              <DialogTitle className="text-lg">编辑实验想法</DialogTitle>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto pr-2 space-y-4">
              <Textarea
                value={tempIdea}
                onChange={(e) => setTempIdea(e.target.value)}
                placeholder="描述您的实验想法和目标..."
                className="resize-none text-sm min-h-[200px] flex-1"
              />
            </div>
            <div className="flex flex-col sm:flex-row justify-end gap-2 pt-4 border-t flex-shrink-0">
              <Button variant="outline" onClick={() => setIsIdeaDialogOpen(false)} className="w-full sm:w-auto">
                取消
              </Button>
              <Button onClick={saveIdeaChange} className="w-full sm:w-auto">保存修改</Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* 编辑代码规则对话框 */}
        <Dialog open={isCodeDialogOpen} onOpenChange={setIsCodeDialogOpen}>
          <DialogContent className="max-w-3xl sm:max-w-4xl w-[90vw] sm:w-[95vw] h-[70vh] sm:h-[80vh] max-h-[90vh] z-[100] overflow-hidden flex flex-col data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]">
            <DialogHeader className="flex-shrink-0 pb-4">
              <DialogTitle className="text-lg">编辑代码规则</DialogTitle>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto pr-2 space-y-4">
              <Textarea
                value={tempCodeRules}
                onChange={(e) => setTempCodeRules(e.target.value)}
                placeholder="输入Python代码规则..."
                className="font-mono text-sm resize-none min-h-[300px] flex-1"
              />
              {/* <div className="border-t pt-4">
                <h4 className="text-sm font-medium mb-2">预览</h4>
                <div className="border rounded-md overflow-hidden bg-gray-50 p-4">
                  <pre
                    className="font-mono text-sm whitespace-pre-wrap max-h-[200px] overflow-auto code-highlight"
                    dangerouslySetInnerHTML={{
                      __html: highlightPython(tempCodeRules || '# 预览区域')
                    }}
                  ></pre>
                </div>
              </div> */}
            </div>
            <div className="flex flex-col sm:flex-row justify-end gap-2 pt-4 border-t flex-shrink-0">
              <Button variant="outline" onClick={() => setIsCodeDialogOpen(false)} className="w-full sm:w-auto">
                取消
              </Button>
              <Button onClick={() => {
                saveCodeRules(tempCodeRules)
                setIsCodeDialogOpen(false)
              }} className="w-full sm:w-auto">
                保存
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  )
}
