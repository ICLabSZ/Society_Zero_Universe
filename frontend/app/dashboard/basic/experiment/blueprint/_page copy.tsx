"use client"

import type React from "react"
import { Badge } from "@/components/ui/badge"
import { useState, useRef, useEffect, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { Slider } from "@/components/ui/slider"
import { Undo, Redo, ArrowRight, Edit, Globe, Users, Clock, Network, HelpCircle, FileCode, RefreshCw } from "lucide-react"
import { ListManager } from "@/app/dashboard/basic/experiment/blueprint/compontents/list-manager"
import { ActorCategory } from "@/app/dashboard/basic/experiment/blueprint/compontents/actor-category"
import { NavigationSidebar } from "@/app/dashboard/basic/experiment/blueprint/compontents/navigation-sidebar"
import { StructureConfig } from "@/app/dashboard/basic/experiment/blueprint/compontents/structure-config"
import { McpSelector } from "@/app/dashboard/basic/experiment/blueprint/compontents/mcp-selector"
import { useRouter, useSearchParams } from "next/navigation"
import { sseStreamRequest, sseStreamRequestRaw } from "@/app/dashboard/basic/lib/api/sse"
import apiClient from "@/app/dashboard/basic/lib/api/client"
import { applyPatch, Operation } from "fast-json-patch"
import { v4 as uuidv4 } from "uuid"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"

// import { } from 'react-syntax-highlighter'


// 定义蓝图状态的 TypeScript 接口
interface BaseParam {
  id: string
  name: string
  value: string
  description: string
}

interface WorldParam extends BaseParam {}
interface ActorParam extends BaseParam {}
interface ActorAttr extends BaseParam {}

interface ActorCategoryData {
  id: string
  type: string
  logic: string
  count: number
  params: ActorParam[]
  attrs: ActorAttr[]
  mcps: string[]
}

interface Blueprint {
  world_logic: string
  time_rules: string
  tick: number
  world_params: WorldParam[]
  world_mcps: string[]
  actor_categories: ActorCategoryData[]
  structure_config: Record<string, any>
}

const initialBlueprint: Blueprint = {
  world_logic: "",
  time_rules: "",
  tick: 20,
  world_params: [],
  world_mcps: [],
  actor_categories: [],
  structure_config: {},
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

// 简单的Python语法高亮函数
const highlightPython = (code: string) => {
  if (!code) return '';
  return code
  // // 确保换行符被正确处理
  // let highlighted = code
  //   .replace(/&/g, '&amp;')
  //   .replace(/</g, '&lt;')
  //   .replace(/>/g, '&gt;')
  //   .replace(/\n/g, '<br />');

  // // 替换注释
  // highlighted = highlighted.replace(/(#.*)(<br \/>|$)/g, '<span class="comment">$1</span>$2');

  // // 替换关键字
  // const keywords = ['def', 'class', 'if', 'else', 'elif', 'for', 'while', 'try', 'except', 'finally', 'import', 'from', 'as', 'return', 'yield', 'break', 'continue', 'pass', 'and', 'or', 'not', 'is', 'in', 'None', 'True', 'False'];
  // keywords.forEach(keyword => {
  //   const regex = new RegExp(`\\b(${keyword})\\b`, 'g');
  //   highlighted = highlighted.replace(regex, '<span class="keyword">$1</span>');
  // });

  // // 替换字符串
  // highlighted = highlighted.replace(/(".*?"|'.*?')/g, '<span class="string">$1</span>');

  // // 替换数字
  // highlighted = highlighted.replace(/\b(\d+)\b/g, '<span class="number">$1</span>');

  // // 替换函数定义和调用
  // highlighted = highlighted.replace(/\b([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/g, '<span class="function">$1</span>(');

  // return highlighted;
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
  const [codeRules, setCodeRules] = useState<string>("")
  const [isCodeDialogOpen, setIsCodeDialogOpen] = useState(false)
  const [tempCodeRules, setTempCodeRules] = useState("")
  const [rulesInstruction, setRulesInstruction] = useState<string>("")
  const [isExplaining, setIsExplaining] = useState(false)
  const blueprintBuffer = useRef<Blueprint | null>(null)
  const throttleTimer = useRef<NodeJS.Timeout | null>(null)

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
          setCodeRules(res.code_rules);
        } else {
          // 如果状态中没有代码规则，单独获取
          apiClient.get(`/experiments/${experimentID}/code_rules`).then((codeRes) => {
            if (codeRes) {
              setCodeRules(codeRes);
            }
          }).catch(err => {
            console.error("获取代码规则失败:", err);
          });
        }
      })
      // 获取当前的蓝图，（如果有），并设置到blueprint中
      apiClient.get(`/experiments/${experimentID}/blueprint`).then((res) => {
        if (res) {
          // 确保tick字段存在，如果不存在则使用默认值
          const loadedBlueprint = {
            ...res,
            tick: res.tick || initialBlueprint.tick
          };
          setBlueprint(loadedBlueprint);
        }
      })
    }
  }, [experimentID])

  useEffect(() => {
    // 从OnePrompt开始运行，需要立刻生成蓝图
    if (isGenerate === "true" && experimentID && experimentIdea) {
      console.log("生成蓝图", experimentID, experimentIdea, engineModel)

      // 初始化缓冲区
      blueprintBuffer.current = JSON.parse(JSON.stringify(blueprint))

      const flushBlueprintUpdate = () => {
        if (blueprintBuffer.current) {
          console.log("更新蓝图", blueprintBuffer.current)
          setBlueprint(JSON.parse(JSON.stringify(blueprintBuffer.current)))
        }
        if (throttleTimer.current) {
          clearTimeout(throttleTimer.current)
          throttleTimer.current = null
        }
      }

      sseStreamRequest(
        `/experiments/${experimentID}/blueprint/stream`,
        {
          id: experimentID,
          idea: experimentIdea,
          // model: engineModel,
        },
        {
          onMessage: (data) => {
            try {
              const patch = JSON.parse(data as string) as Operation[]
              if (blueprintBuffer.current) {
                const updatedBlueprint = applyPatch(blueprintBuffer.current, patch).newDocument

                // 确保tick字段存在
                if (updatedBlueprint.tick === undefined) {
                  updatedBlueprint.tick = initialBlueprint.tick;
                }

                // 在缓冲区内直接处理ID，而不是在React state更新时
                if (Array.isArray(updatedBlueprint.world_params)) {
                  updatedBlueprint.world_params.forEach((p: WorldParam) => {
                    if (!p.id) p.id = uuidv4()
                  })
                }
                if (Array.isArray(updatedBlueprint.actor_categories)) {
                  updatedBlueprint.actor_categories.forEach((ac: ActorCategoryData) => {
                    if (!ac.id) ac.id = uuidv4()
                    if (Array.isArray(ac.params)) {
                      ac.params.forEach((p: ActorParam) => {
                        if (!p.id) p.id = uuidv4()
                      })
                    }
                    if (Array.isArray(ac.attrs)) {
                      ac.attrs.forEach((a: ActorAttr) => {
                        if (!a.id) a.id = uuidv4()
                      })
                    }
                  })
                }

                blueprintBuffer.current = updatedBlueprint
              }

              if (!throttleTimer.current) {
                throttleTimer.current = setTimeout(() => {
                  flushBlueprintUpdate()
                }, 500)
              }
            } catch (error) {
              console.error("Error parsing or applying patch:", error)
            }
          },
          onClose: () => {
            flushBlueprintUpdate();
            console.log("onClose, 刷新最终的blueprint", blueprintBuffer.current);
            // 蓝图生成完成后，生成代码规则
            setTimeout(() => {
              generateCodeRules();
            }, 1000);
          },
          onError: (error) => {
            console.error("Error:", error)
          },
        }
      )
      generateCodeRules();
    }

    // 清理函数
    return () => {
      if (throttleTimer.current) {
        clearTimeout(throttleTimer.current)
      }
    }
  }, [experimentID, experimentIdea])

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
    setBlueprint(newBlueprint)
    addToHistory(newBlueprint)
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
  const handleNext = () => {

    // console.log("进入下一步:", { experimentIdea, engineModel, actorModel, blueprint })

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

  // 生成代码规则
  const generateCodeRules = async () => {
    if (!experimentID) return;

    try {
      setIsGenerating(true);
      setCodeRules(""); // 清空之前的代码规则

      sseStreamRequest<{ chunk: string }>(
        `/experiments/${experimentID}/code_rules/stream`,
        { id: experimentID },
        {
          onMessage: (data) => {
            try {
              // 解析JSON数据
              if (data && data.chunk) {
                setCodeRules(prev => prev + data.chunk);
              }
            } catch (error) {
              console.error("Error parsing JSON:", error);
              // 如果不是JSON格式，则按原样添加
              setCodeRules(prev => prev + data);
            }
          },
          onClose: () => {
            setIsGenerating(false);
            console.log("代码规则生成完成");
          },
          onError: (error) => {
            console.error("Error generating code rules:", error);
            setIsGenerating(false);
            setError(`生成代码规则失败: ${error}`);
          }
        }
      );
    } catch (error) {
      console.error("Error generating code rules:", error);
      setIsGenerating(false);
      setError(`生成代码规则失败: ${error}`);
    }
  };

  // 保存代码规则
  const saveCodeRules = async () => {
    if (!experimentID) return;

    try {
      await apiClient.post(`/experiments/${experimentID}/code_rules/edit`, {
        code_rules: codeRules
      });
      console.log("代码规则保存成功");
    } catch (error) {
      console.error("保存代码规则失败:", error);
      setError(`保存代码规则失败: ${error}`);
    }
  };

  // 解释代码规则
  const explainCodeRules = async () => {
    if (!experimentID || !codeRules) return;

    try {
      setIsExplaining(true);
      setRulesInstruction(""); // 清空之前的解释结果

      sseStreamRequest<{ chunk: string }>(
        `/experiments/${experimentID}/code_rules/explain`,
        {
          code_rules: codeRules
        },
        {
          onMessage: (data) => {
            try {
              // 解析JSON数据
              if (data && data.chunk) {
                console.log({"render":data.chunk});
                setRulesInstruction(prev => prev + data.chunk);
              }
            } catch (error) {
              console.error("Error parsing JSON:", error);
              // 如果不是JSON格式，则按原样添加
              setRulesInstruction(prev => prev + data);
            }
          },
          onClose: () => {
            setIsExplaining(false);
            console.log("代码规则解释完成");
          },
          onError: (error) => {
            console.error("Error explaining code rules:", error);
            setIsExplaining(false);
            setError(`解释代码规则失败: ${error}`);
          }
        }
      );
    } catch (error) {
      console.error("Error explaining code rules:", error);
      setIsExplaining(false);
      setError(`解释代码规则失败: ${error}`);
    }
  };

  return (
    <TooltipProvider>
      <div className="h-full overflow-y-auto bg-gray-50">
        {/* 顶部操作栏 - Sticky */}
        <div className="sticky top-0 z-50 bg-white border-b shadow-sm">
          <div className="max-w-7xl mx-auto px-6 py-4">
            <div className="flex items-start justify-between gap-8">
              {/* 左侧：实验想法展示区域 */}
              <div className="flex-1">
                <label className="text-sm font-medium text-gray-600 mb-2 block">实验idea</label>
                <div className="flex items-start gap-4">
                  <div className="flex-1 p-4 bg-gray-50 rounded-lg border">
                    <p className="text-sm text-gray-700 leading-relaxed">{experimentIdea}</p>
                  </div>
                  <Button size="sm" variant="outline" onClick={openIdeaDialog} className="h-10 w-10 p-0 flex-shrink-0">
                    <Edit className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              {/* 右侧：控制区域 */}
              <div className="flex flex-col gap-2 items-end">
                {/* 操作按钮区域 */}
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={handleUndo} disabled={historyIndex <= 0} className="h-9">
                    <Undo className="w-4 h-4 mr-1" />
                    {/* 撤销 */}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleRedo}
                    disabled={historyIndex >= stateHistory.length - 1}
                    className="h-9"
                  >
                    <Redo className="w-4 h-4 mr-1" />
                    {/* 还原 */}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (experimentID && experimentIdea) {
                        // 初始化缓冲区
                        blueprintBuffer.current = JSON.parse(JSON.stringify(blueprint));
                        // 重新生成蓝图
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

                                  // 在缓冲区内直接处理ID
                                  if (Array.isArray(updatedBlueprint.world_params)) {
                                    updatedBlueprint.world_params.forEach((p: WorldParam) => {
                                      if (!p.id) p.id = uuidv4();
                                    });
                                  }
                                  if (Array.isArray(updatedBlueprint.actor_categories)) {
                                    updatedBlueprint.actor_categories.forEach((ac: ActorCategoryData) => {
                                      if (!ac.id) ac.id = uuidv4();
                                      if (Array.isArray(ac.params)) {
                                        ac.params.forEach((p: ActorParam) => {
                                          if (!p.id) p.id = uuidv4();
                                        });
                                      }
                                      if (Array.isArray(ac.attrs)) {
                                        ac.attrs.forEach((a: ActorAttr) => {
                                          if (!a.id) a.id = uuidv4();
                                        });
                                      }
                                    });
                                  }

                                  blueprintBuffer.current = updatedBlueprint;
                                }

                                if (!throttleTimer.current) {
                                  throttleTimer.current = setTimeout(() => {
                                    if (blueprintBuffer.current) {
                                      console.log("更新蓝图", blueprintBuffer.current);
                                      setBlueprint(JSON.parse(JSON.stringify(blueprintBuffer.current)));
                                    }
                                    if (throttleTimer.current) {
                                      clearTimeout(throttleTimer.current);
                                      throttleTimer.current = null;
                                    }
                                  }, 500);
                                }
                              } catch (error) {
                                console.error("Error parsing or applying patch:", error);
                              }
                            },
                            onClose: () => {
                              if (blueprintBuffer.current) {
                                console.log("更新蓝图", blueprintBuffer.current);
                                setBlueprint(JSON.parse(JSON.stringify(blueprintBuffer.current)));
                              }
                              if (throttleTimer.current) {
                                clearTimeout(throttleTimer.current);
                                throttleTimer.current = null;
                              }
                              // 蓝图生成完成后，生成代码规则
                              setTimeout(() => {
                                generateCodeRules();
                              }, 1000);
                            },
                            onError: (error) => {
                              console.error("Error:", error);
                            },
                          }
                        );
                      }
                    }}
                    className="h-9"
                    title="重新生成蓝图"
                  >
                    <RefreshCw className="w-4 h-4 mr-1" />
                    重新生成
                  </Button>
                </div>
                <Button size="sm" onClick={handleNext} className="h-9 w-24">
                  下一步
                  <ArrowRight className="w-4 h-4 ml-1" />
                </Button>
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

        {/* 编辑代码规则对话框 */}
        <Dialog open={isCodeDialogOpen} onOpenChange={setIsCodeDialogOpen}>
          <DialogContent className="max-w-4xl max-h-[90vh]">
            <DialogHeader>
              <DialogTitle>编辑代码规则</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 max-h-[70vh] overflow-y-auto">
              <Textarea
                value={tempCodeRules}
                onChange={(e) => setTempCodeRules(e.target.value)}
                placeholder="输入Python代码规则..."
                rows={15}
                className="font-mono text-sm resize-none"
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
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setIsCodeDialogOpen(false)}>
                  取消
                </Button>
                <Button onClick={() => {
                  setCodeRules(tempCodeRules);
                  setIsCodeDialogOpen(false);
                  // 保存代码规则到后端
                  saveCodeRules();
                }}>
                  保存
                </Button>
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
                            value={blueprint.world_logic || ""}
                            onChange={(e) => updateBlueprint(prev => ({ ...prev, world_logic: e.target.value }))}
                            rows={4}
                            className="text-sm"
                          />
                        </div>

                        <div>
                          <div className="flex items-center gap-1 mb-3">
                            <label className="text-sm font-medium">世界参数</label>
                            <HelpTooltip content="定义世界的可配置参数，如重力系数、经济通胀率、信息传播速度等。这些参数可以在实验过程中被引用和修改。" />
                          </div>
                          <Collapsible defaultOpen={false} className="w-full">
                            <CollapsibleTrigger asChild>
                              <Button variant="ghost" size="sm" className="flex items-center justify-between w-full border rounded-md px-3 py-1 mb-2">
                                <span className="text-xs font-medium">
                                  {blueprint.world_params?.length || 0} 个世界参数
                                </span>
                                <span className="text-xs text-gray-500">点击展开/折叠</span>
                              </Button>
                            </CollapsibleTrigger>
                            <CollapsibleContent>
                              <ListManager
                                items={blueprint.world_params || []}
                                onItemsChange={(items) => updateBlueprint(prev => ({ ...prev, world_params: items as WorldParam[] }))}
                                itemType="参数"
                                fields={[
                                  { key: "name", label: "参数名称", type: "text" },
                                  { key: "value", label: "参数值", type: "text" },
                                  { key: "description", label: "描述", type: "textarea" },
                                ]}
                              />
                            </CollapsibleContent>
                          </Collapsible>
                        </div>
                      </div>

                      <div className="space-y-6">
                        <div>
                          <div className="flex items-center gap-1 mb-3">
                            <label className="text-sm font-medium">MCPs 工具集</label>
                            <HelpTooltip content="Model Context Protocol工具集，为世界提供外部能力。如文件系统访问、数据库操作、网络请求等。选择的MCP将决定世界和Agent可以执行的操作类型。" />
                          </div>
                          <McpSelector
                            selectedMcps={blueprint.world_mcps || []}
                            onMcpsChange={(mcps) => updateBlueprint(prev => ({ ...prev, world_mcps: mcps }))}
                            placeholder="搜索并选择MCP工具..."
                          />
                        </div>

                        {/* 模型选择区域 */}
                        {/* <div className="space-y-6 pt-6 border-t">
                          <div>
                            <div className="flex items-center gap-1 mb-2">
                              <label className="text-sm font-medium">大模型</label>
                            </div>
                            <p className="text-xs text-gray-500 mb-3">驱动模拟环境运作的模型</p>
                            <Select value={engineModel} onValueChange={(value) => setEngineModel(value)}>
                              <SelectTrigger className="w-full text-sm">
                                <SelectValue placeholder="选择大模型" />
                              </SelectTrigger>
                              <SelectContent>
                              <SelectItem value="qwen3-32b">Qwen3-32B</SelectItem>
                                <SelectItem value="deepseek-r1">DeepSeek-R1</SelectItem>
                                <SelectItem value="chatgpt-4o">ChatGPT-4o</SelectItem>
                                <SelectItem value="doubao1.5-pro">豆包1.5-Pro</SelectItem>
                                <SelectItem value="qwen2.5-72b">Qwen2.5-72B</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>

                          <div>
                            <div className="flex items-center gap-1 mb-2">
                              <label className="text-sm font-medium">Agent模型</label>
                            </div>
                            <p className="text-xs text-gray-500 mb-3">驱动Agent运作的模型</p>
                            <Select value={actorModel} onValueChange={(value) => setActorModel(value)}>
                              <SelectTrigger className="w-full text-sm">
                                <SelectValue placeholder="选择Agent模型" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="qwen3-32b">Qwen3-32B</SelectItem>
                                <SelectItem value="deepseek-r1">DeepSeek-R1</SelectItem>
                                <SelectItem value="chatgpt-4o">ChatGPT-4o</SelectItem>
                                <SelectItem value="doubao1.5-pro">豆包1.5-Pro</SelectItem>
                                <SelectItem value="qwen2.5-72b">Qwen2.5-72B</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </div> */}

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
                    <div className="space-y-6">
                      <div>
                        <div className="flex items-center gap-1 mb-3">
                          <label className="text-sm font-medium">时间流逝规则</label>
                          <HelpTooltip content="定义时间在实验中的流逝方式。例如：实时同步、加速模拟、事件驱动、或自定义时间步长。不同的时间规则适用于不同类型的实验场景。" />
                        </div>
                        <Textarea
                          placeholder="描述时间在实验中的流逝规则..."
                          value={blueprint.time_rules || ""}
                          onChange={(e) => updateBlueprint(prev => ({ ...prev, time_rules: e.target.value }))}
                          rows={4}
                          className="text-sm"
                        />
                      </div>

                      <div>
                        <div className="flex items-center gap-1 mb-3">
                          <label className="text-sm font-medium">模拟时间步数</label>
                          <HelpTooltip content="设置实验将运行的总时间步数。时间步数越多，模拟越长，但也会消耗更多资源。" />
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="flex-1">
                            <div className="flex justify-between mb-1">
                              <span className="text-xs text-gray-500">较短模拟</span>
                              <span className="text-xs font-medium">{blueprint.tick} 步</span>
                              <span className="text-xs text-gray-500">较长模拟</span>
                            </div>
                            <Slider
                              value={[blueprint.tick]}
                              min={1}
                              max={100}
                              step={1}
                              onValueChange={(value) => updateBlueprint(prev => ({ ...prev, tick: value[0] }))}
                            />
                          </div>
                          <div className="w-20">
                            <Input
                              type="number"
                              min={1}
                              value={blueprint.tick}
                              onChange={(e) => {
                                const value = parseInt(e.target.value);
                                if (!isNaN(value) && value > 0) {
                                  updateBlueprint(prev => ({ ...prev, tick: value }));
                                }
                              }}
                              className="text-right"
                            />
                          </div>
                        </div>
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
                      categories={blueprint.actor_categories || []}
                      onCategoriesChange={(categories) => updateBlueprint(prev => ({ ...prev, actor_categories: categories }))}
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
                      key={structureType}
                      structureType={structureType || ""}
                      onTypeChange={setStructureType}
                      config={blueprint.structure_config || {}}
                      onConfigChange={(config) => updateBlueprint(prev => ({ ...prev, structure_config: config }))}
                    />
                  </div>

                  {/* 规则配置 */}
                  <div ref={(el) => registerSectionRef("code-rules", el)} id="code-rules">
                    <SectionTitle
                      icon={<FileCode className="w-5 h-5 text-yellow-500" />}
                      title="规则"
                      helpText="定义实验的代码规则，这些规则将被用于控制实验的行为和逻辑。使用Python代码来表达复杂的规则和约束。"
                    />
                    <Badge variant="outline" className="mt-2 bg-yellow-50 text-yellow-700 hover:bg-yellow-50">
                          即将推出
                    </Badge>

                    <div className="space-y-4">
                      {/* 自然语言指令输入框 */}
                      <div className="flex-1">
                        <div className="flex items-center gap-1 mb-3">
                          <label className="text-sm font-medium">规则指令与解释</label>
                          <HelpTooltip content="输入自然语言指令来描述你想要的规则，或查看代码规则的解释。" />
                        </div>
                        <Textarea
                          placeholder="输入自然语言指令来描述你想要的规则，或点击'解释'按钮查看当前代码规则的解释..."
                          value={rulesInstruction}
                          onChange={(e) => setRulesInstruction(e.target.value)}
                          rows={4}
                          className="text-sm resize-none"
                        />
                      </div>

                      {/* 按钮行 */}
                      <div className="flex justify-center gap-4">
                        <Button
                          variant="outline"
                          onClick={explainCodeRules}
                          disabled={isExplaining || !codeRules}
                          className="w-32"
                        >
                          {isExplaining ? (
                            <>
                              <RefreshCw className="h-4 w-4 mr-1 animate-spin" />
                              解释中...
                            </>
                          ) : (
                            <>
                              <HelpCircle className="w-4 h-4 mr-1" />
                              解释规则
                            </>
                          )}
                        </Button>
                        <Button
                          variant="outline"
                          onClick={generateCodeRules}
                          disabled={isGenerating}
                          className="w-32"
                        >
                          {isGenerating ? (
                            <>
                              <RefreshCw className="h-4 w-4 mr-1 animate-spin" />
                              生成中...
                            </>
                          ) : (
                            <>
                              <RefreshCw className="w-4 h-4 mr-1" />
                              生成规则
                            </>
                          )}
                        </Button>
                      </div>

                      {/* 代码显示区域 */}
                      <div className="flex items-start gap-4">
                        <div className="flex-1">
                          <div className="flex items-center gap-1 mb-3">
                            <label className="text-sm font-medium">代码规则</label>
                            <HelpTooltip content="Python代码形式的规则，用于控制实验的行为和逻辑。" />
                          </div>
                          <div className="border rounded-md bg-gray-50 p-4 relative overflow-hidden">
                            <pre
                              className="font-mono text-sm whitespace-pre-wrap max-h-[300px] overflow-auto code-highlight"
                              dangerouslySetInnerHTML={{
                                __html: highlightPython(codeRules || '# 代码规则将在蓝图生成后自动生成，或者点击编辑按钮手动输入')
                              }}
                            ></pre>
                            {codeRules && codeRules.length > 500 && (
                              <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-gray-50 to-transparent pointer-events-none"></div>
                            )}
                          </div>
                        </div>
                        <div className="flex flex-col gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setTempCodeRules(codeRules);
                              setIsCodeDialogOpen(true);
                            }}
                            className="flex-shrink-0"
                          >
                            <Edit className="w-4 h-4 mr-1" />
                            编辑
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={generateCodeRules}
                            className="flex-shrink-0"
                            disabled={isGenerating}
                          >
                            {isGenerating ? (
                              <>
                                <RefreshCw className="h-4 w-4 mr-1 animate-spin" />
                                生成中...
                              </>
                            ) : (
                              <>
                                <RefreshCw className="w-4 h-4 mr-1" />
                                重新生成
                              </>
                            )}
                          </Button>
                        </div>
                      </div>
                    </div>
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
                { id: "code-rules", title: "规则" },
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
