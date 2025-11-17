"use client"

import { useState, useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Skeleton } from "@/components/ui/skeleton"
import { useToast } from "@/components/ui/use-toast"
import { Plus, Play, Pause, Trash2, Copy, Calendar, Users, MapPin, Upload, Edit3 } from "lucide-react"

// 新API导入
import { api, FrontendExperiment, FrontendExperimentListItem, transformExperimentList } from "@/app/dashboard/basic/experiment/running/lib/society-zero"
// import { mapListItemToLegacyExperiment } from "@/lib/api/mapping"

interface ExperimentSidebarProps {
  isOpen: boolean
  onCreateExperiment: () => void
  onEditDraft: (draft: any) => void
  currentExperiment: FrontendExperiment | null
  onSelectExperiment: (experiment: FrontendExperimentListItem) => void
  drafts: any[]
  onDeleteDraft: (draftId: string) => void
}

export function ExperimentSidebar({
  isOpen,
  onCreateExperiment,
  onEditDraft,
  currentExperiment,
  onSelectExperiment,
  drafts,
  onDeleteDraft,
}: ExperimentSidebarProps) {
  const { toast } = useToast()
  //
  const [experiments, setExperiments] = useState<FrontendExperimentListItem[]>([])
  const [isLoading, setIsLoading] = useState(true)
  // 创建文件输入引用
  const fileInputRef = useRef<HTMLInputElement>(null)

  // 加载实验列表
  useEffect(() => {
    const fetchExperiments = async () => {
      try {
        setIsLoading(true)
        // 使用新API获取实验列表(列表)
        const data = await api.getAllExperiments()
        console.log("实验列表已经加载: ", data)

        const transformed = transformExperimentList(data)

        console.log("转换后: ", transformed)

        // API返回的已经是列表项，我们只需要确保类型匹配
        setExperiments(transformed);

      } catch (error: any) {
        toast({
          title: "获取实验列表失败",
          description: error.message,
          variant: "destructive",
        })
      } finally {
        setIsLoading(false)
      }
    }

    fetchExperiments()

    // 设置定时刷新
    const intervalId = setInterval(fetchExperiments, 30000) // 每30秒刷新一次

    return () => clearInterval(intervalId)
  }, [toast])

  const handleDeleteExperiment = async (experimentId: string, e: React.MouseEvent) => {
    e.stopPropagation()

    try {
      // 使用新API删除实验
      await api.deleteExperiment(experimentId)
      setExperiments(experiments.filter(exp => exp.id !== experimentId))

      if (currentExperiment?.id === experimentId) {
        onSelectExperiment(null as any) // 清除当前选中的实验
      }

      toast({
        title: "实验已删除",
        description: "实验已成功删除",
      })
    } catch (error: any) {
      toast({
        title: "删除实验失败",
        description: error.message,
        variant: "destructive",
      })
    }
  }

  // 处理导入实验
  const handleImportExperiment = () => {
    // 触发文件选择器点击
    fileInputRef.current?.click();
  }

  // 处理文件选择后的上传
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsLoading(true);
      const result = await api.importExperiment(file);

      // 导入成功后刷新实验列表
      const data = await api.getAllExperiments();
      const transformed = transformExperimentList(data);
      setExperiments(transformed);

      toast({
        title: "导入成功",
        description: `实验"${result.meta_data.name}"已成功导入`,
      });

      // 自动选择导入的实验
      const importedExperiment = transformed.find(exp => exp.id === result.meta_data.id);
      if (importedExperiment) {
        onSelectExperiment(importedExperiment);
      }
    } catch (error: any) {
      toast({
        title: "导入失败",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
      // 重置文件输入，允许重新选择同一文件
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  if (!isOpen) {
    return (
      <div className="w-12 bg-background border-r border-border flex flex-col items-center py-4">
        <Button
          variant="ghost"
          size="sm"
          onClick={onCreateExperiment}
          className="p-2 mb-2 hover:bg-accent transition-colors"
          title="创建实验"
        >
          <Plus className="h-4 w-4" />
        </Button>
      </div>
    )
  }

  return (
    <div className="w-72 bg-background border-r border-border flex flex-col">
      {/* 隐藏的文件输入 */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".json"
        style={{ display: "none" }}
      />

      {/* 头部 */}
      <div className="px-4 py-3 border-b border-border bg-gradient-to-r from-background to-muted/20">
        <div className="flex flex-col items-start justify-between">
          <h2 className="text-lg  font-semibold text-foreground">实验列表</h2>
          <div className="flex items-end gap-2 justify-around w-full">
            <Button
              variant="ghost"
              size="sm"
              className="text-xs px-2 py-1 h-7 hover:bg-accent transition-colors"
              title="导入实验"
              onClick={handleImportExperiment}
            >
              <Upload className="h-3 w-3 mr-1" />
              导入实验
            </Button>
            <Button
              onClick={onCreateExperiment}
              size="sm"
              className="gap-2 h-7 shadow-sm hover:shadow-md transition-all"
            >
              <Plus className="h-4 w-4" />
              创建实验
            </Button>
          </div>
        </div>
      </div>

      <ScrollArea className="flex-1 p-4">
        {isLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <Card key={i} className="p-4">
                <div className="space-y-3">
                  <div className="flex justify-between">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-5 w-16" />
                  </div>
                  <Skeleton className="h-3 w-full" />
                  <div className="flex gap-4">
                    <Skeleton className="h-3 w-12" />
                    <Skeleton className="h-3 w-12" />
                    <Skeleton className="h-3 w-12" />
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {/* 草稿区域 */}
            {drafts.length > 0 && (
              <div>
                <h3 className="text-sm font-medium text-muted-foreground mb-3 flex items-center gap-2">
                  <Edit3 className="h-4 w-4" />
                  草稿 ({drafts.length})
                </h3>
                <div className="space-y-2">
                  {drafts.map((draft) => (
                    <Card
                      key={draft.id}
                      className="cursor-pointer transition-all hover:shadow-md hover:-translate-y-0.5 border-dashed border-orange-200 bg-gradient-to-br from-orange-50/50 to-amber-50/30 animate-in slide-in-from-left-2 duration-300"
                    >
                      <CardHeader className="pb-2">
                        <div className="flex items-start justify-between">
                          <CardTitle className="text-sm font-medium">{draft.formData?.name || "未命名实验"}</CardTitle>
                          <Badge variant="outline" className="text-xs border-orange-300 text-orange-700 bg-orange-50">
                            步骤 {draft.currentStep}/3
                          </Badge>
                        </div>
                      </CardHeader>
                      <CardContent className="pt-0">
                        <p className="text-xs text-muted-foreground mb-3">{draft.formData?.idea || "暂无描述"}</p>

                        <div className="flex items-center justify-between">
                          <span className="text-xs text-muted-foreground">{draft.updatedAt}</span>
                          <div className="flex gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 w-6 p-0 text-orange-600 hover:bg-orange-100 transition-colors"
                              onClick={(e) => {
                                e.stopPropagation()
                                onEditDraft(draft)
                              }}
                            >
                              <Edit3 className="h-3 w-3" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 w-6 p-0 text-red-500 hover:bg-red-100 transition-colors"
                              onClick={(e) => {
                                e.stopPropagation()
                                onDeleteDraft(draft.id)
                              }}
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            )}

            {/* 实验列表 */}
            <div>
              <h3 className="text-sm font-medium text-muted-foreground mb-3 flex items-center gap-2">
                <Calendar className="h-4 w-4" />
                实验 ({experiments.length})
              </h3>
              <div className="space-y-2">
                {experiments.map((experiment) => (
                  <Card
                    key={experiment.id}
                    className={`cursor-pointer transition-all hover:shadow-md hover:-translate-y-0.5 border-solid ${
                      currentExperiment?.id === experiment.id
                        ? "border-blue-500 bg-gradient-to-br from-blue-50/50 to-indigo-50/30"
                        : "border-gray-200"
                    }`}
                    onClick={() => onSelectExperiment(experiment)}
                  >
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between">
                        <CardTitle className="text-sm font-medium">{experiment.name}</CardTitle>
                        <Badge
                          variant={
                            experiment.status === "running"
                              ? "default"
                              : experiment.status === "completed"
                              ? "outline"
                              : "secondary"
                          }
                          className="text-xs"
                        >
                          {experiment.status === "running" ? (
                            <Play className="h-2.5 w-2.5 mr-1" />
                          ) : experiment.status === "paused" ? (
                            <Pause className="h-2.5 w-2.5 mr-1" />
                          ) : null}
                          {experiment.status === "running"
                            ? "运行中"
                            : experiment.status === "completed"
                            ? "已完成"
                            : experiment.status === "draft"
                            ? "草稿"
                            : experiment.status === "error"
                            ? "错误"
                            : experiment.status || "未知"}
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent className="pt-0">
                      <p className="text-xs text-muted-foreground mb-3 line-clamp-2">{experiment.description}</p>

                      <div className="flex items-center justify-between">
                        <div className="flex gap-2 text-xs text-muted-foreground">
                          <div className="flex items-center">
                            <MapPin className="h-3 w-3 mr-1" />
                            {experiment.structureType || "未知框架"}
                          </div>
                          <div className="flex items-center">
                            <Users className="h-3 w-3 mr-1" />
                            {experiment.actorCount || 0}
                          </div>
                        </div>
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 w-6 p-0 text-blue-500 hover:bg-blue-100 transition-colors"
                            onClick={(e) => e.stopPropagation()}
                            title="复制实验"
                          >
                            <Copy className="h-3 w-3" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 w-6 p-0 text-red-500 hover:bg-red-100 transition-colors"
                            onClick={(e) => handleDeleteExperiment(experiment.id, e)}
                            title="删除实验"
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          </div>
        )}
      </ScrollArea>
    </div>
  )
}
