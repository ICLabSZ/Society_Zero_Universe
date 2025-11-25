"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { PlusCircle, X, ArrowRight, Rocket, FolderArchive } from "lucide-react"
import { toast } from "@/components/ui/use-toast"
import { useAppStateContext } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { LoadingDialog } from "@/components/ui/loading-dialog"
import { ProjectOnboarding } from "@/app/dashboard/pro/components/onboarding/project-onboarding"
import { ExperimentHeader } from "@/app/dashboard/components/experiment-header"

export default function ProjectsPage() {
  const { state, actions } = useAppStateContext()
  const router = useRouter()
  const [isLoadingDialog, setIsLoadingDialog] = useState(false)
  const [showConfigDialog, setShowConfigDialog] = useState(false)
  const [selectedProjectForEntry, setSelectedProjectForEntry] = useState<string>("")

  const { projects, isLoading, error } = state
  const { loadProjects, createProject, setCurrentProject, updateProject } = actions

  useEffect(() => {
    loadProjects()
  }, [loadProjects])

  useEffect(() => {
    if (error) {
      toast({
        title: "错误",
        description: error,
        variant: "destructive",
      })
    }
  }, [error])

  const handleCreateProject = async () => {
    try {
      setIsLoadingDialog(true)
      setTimeout(() => {
        setIsLoadingDialog(false)
        setShowConfigDialog(true)
      }, 1500)
    } catch (err) {
      setIsLoadingDialog(false)
    }
  }

  const handleConfigComplete = async ({ projectName, modelId }: { projectName: string; modelId: string }) => {
    await loadProjects()
    const isNameDuplicate = projects.some(project => project.name === projectName.trim())

    if (isNameDuplicate) {
      toast({
        title: "项目名称重复",
        description: "已存在同名项目，请使用不同的名称。",
        variant: "destructive",
      })
      return
    }

    try {
      setIsLoadingDialog(true)
      setShowConfigDialog(false)

      const newProjectId = await createProject()
      await updateProject(newProjectId, { name: projectName.trim() })

      toast({
        title: "项目创建成功",
        description: `项目 "${projectName.trim()}" 已成功创建`,
      })

      setIsLoadingDialog(false)
      await loadProjects()
      router.push(`/dashboard/pro/project/${newProjectId}?existingProject=true`)
    } catch (error: any) {
      setIsLoadingDialog(false)
      setShowConfigDialog(true)
      toast({
        variant: "destructive",
        title: "项目创建失败",
        description: error?.message || "创建项目时出错",
      })
    }
  }

  const handleConfigCancel = () => {
    setShowConfigDialog(false)
  }

  const handleCloseLoadingDialog = () => {
    setIsLoadingDialog(false)
  }

  const handleEnterProject = () => {
    if (selectedProjectForEntry) {
      setCurrentProject(selectedProjectForEntry)
      router.push(`/dashboard/pro/project/${selectedProjectForEntry}?existingProject=true`)
    }
  }

  return (
    <div className="relative min-h-screen w-full bg-background">
      <ExperimentHeader version="pro" />

      <div className="flex items-center justify-center min-h-[calc(100vh-80px)] p-4 sm:p-6 md:p-8">
        <div className="w-full max-w-6xl mx-auto">
          <div className="text-center mb-8 sm:mb-10 md:mb-12">
            <div className="inline-flex items-center justify-center mb-4 sm:mb-6">
              <img src="/logo/ologo.png" alt="Logo" className="w-20 h-20 sm:w-24 sm:h-24 md:w-28 md:h-28" />
            </div>
            <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold mb-3 sm:mb-4">
              <span className="bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 bg-clip-text text-transparent">
                欢迎使用 Society Zero Universe
              </span>
            </h1>
            <p className="text-base sm:text-lg md:text-xl text-gray-600 dark:text-gray-300 max-w-2xl mx-auto px-4">
              Pro版本提供对话即生成、高级数据分析、定制化实验设计等强大功能
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
            {/* Create New Project */}
            <div className="bg-white/70 dark:bg-gray-800/70 backdrop-blur-xl rounded-2xl sm:rounded-3xl p-6 sm:p-8 md:p-10 border border-gray-200/50 dark:border-gray-700/50 hover:shadow-2xl transition-all duration-500">
              <div className="text-center">
                <div className="inline-flex items-center justify-center p-3 sm:p-4 bg-gradient-to-br from-blue-500 to-purple-600 rounded-2xl mb-4 sm:mb-6">
                  <PlusCircle className="w-8 h-8 sm:w-10 sm:h-10 text-white" />
                </div>

                <h3 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white mb-3 sm:mb-5">
                  开始探索
                </h3>

                <p className="text-gray-600 dark:text-gray-300 mb-6 sm:mb-8 text-sm sm:text-lg leading-relaxed px-2">
                  开启您的创新之旅，通过自然语言对话构建复杂的社会科学实验。让AI成为您的研究伙伴。
                </p>

                <div className="flex flex-wrap justify-center gap-2 sm:gap-3 mb-6 sm:mb-8">
                  <div className="px-2 py-1 sm:px-3 sm:py-1.5 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded-full text-xs sm:text-sm font-medium">
                    自然语言交互
                  </div>
                  <div className="px-2 py-1 sm:px-3 sm:py-1.5 bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 rounded-full text-xs sm:text-sm font-medium">
                    智能场景生成
                  </div>
                  <div className="px-2 py-1 sm:px-3 sm:py-1.5 bg-pink-100 dark:bg-pink-900/30 text-pink-700 dark:text-pink-300 rounded-full text-xs sm:text-sm font-medium">
                    全息数据追溯
                  </div>
                </div>

                <button
                  onClick={handleCreateProject}
                  className="w-full bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white py-3 sm:py-4 px-4 sm:px-8 rounded-xl sm:rounded-2xl font-semibold text-base sm:text-lg transition-all duration-300 transform hover:scale-105 hover:shadow-xl flex items-center justify-center gap-2 sm:gap-3"
                >
                  <span>开始实验</span>
                  <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5" />
                </button>
              </div>
            </div>

            {/* Enter Existing Project */}
            <div className="bg-white/70 dark:bg-gray-800/70 backdrop-blur-xl rounded-2xl sm:rounded-3xl p-6 sm:p-8 md:p-10 border border-gray-200/50 dark:border-gray-700/50">
              <div className="text-center">
                <div className="inline-flex items-center justify-center p-3 sm:p-4 bg-gradient-to-br from-green-500 to-emerald-600 rounded-2xl mb-4 sm:mb-6">
                  <FolderArchive className="w-8 h-8 sm:w-10 sm:h-10 text-white" />
                </div>

                <h3 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white mb-3 sm:mb-5">
                  继续研究
                </h3>

                <p className="text-gray-600 dark:text-gray-300 mb-6 sm:mb-8 text-sm sm:text-lg leading-relaxed px-2">
                  回到您的研究现场，继续深入探索。您的每一个实验都已被妥善保存，随时可以继续。
                </p>

                {projects.length > 0 ? (
                  <div className="space-y-4 sm:space-y-6">
                    <div>
                      <Select value={selectedProjectForEntry} onValueChange={setSelectedProjectForEntry}>
                        <SelectTrigger className="w-full h-12 sm:h-14 text-sm sm:text-base bg-white dark:bg-gray-700 border-2 border-gray-200 dark:border-gray-600 rounded-xl focus:border-green-500 focus:ring-green-500/20">
                          <SelectValue placeholder="选择要继续的研究项目" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border-2 border-gray-200 dark:border-gray-600">
                          {projects.map((project) => (
                            <SelectItem key={project.id} value={project.id} className="rounded-lg">
                              {project.name || `项目 ${project.id.slice(-8)}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <Button
                      onClick={handleEnterProject}
                      disabled={!selectedProjectForEntry}
                      className="w-full bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-700 hover:to-emerald-700 text-white py-3 sm:py-4 px-4 sm:px-8 rounded-xl sm:rounded-2xl font-semibold text-base sm:text-lg transition-all duration-300 flex items-center justify-center gap-2 sm:gap-3 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <span>继续探索</span>
                      <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5" />
                    </Button>
                  </div>
                ) : (
                  <div className="text-center py-6 sm:py-8 md:py-10 bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-700/50 dark:to-gray-800/50 rounded-2xl border border-gray-200 dark:border-gray-600 px-4">
                    <FolderArchive className="w-10 h-10 sm:w-12 sm:h-12 text-gray-400 mx-auto mb-3 sm:mb-4" />
                    <p className="text-gray-600 dark:text-gray-400 text-base sm:text-lg font-medium mb-1 sm:mb-2">暂无研究项目</p>
                    <p className="text-gray-500 dark:text-gray-500 text-xs sm:text-sm">创建您的第一个研究项目，开启发现之旅</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="mt-8 sm:mt-12 md:mt-16 text-center">
            <div className="inline-flex items-center gap-2 px-4 py-2 sm:px-6 sm:py-3 bg-white/50 dark:bg-gray-800/50 backdrop-blur-sm rounded-full border border-gray-200 dark:border-gray-700">
              <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
              <span className="text-xs sm:text-sm text-gray-600 dark:text-gray-300">
                Pro版本正在运行 · 提供高级AI驱动功能
              </span>
            </div>
          </div>
        </div>
      </div>

      <LoadingDialog
        open={isLoadingDialog}
        title="正在创建新项目"
        description="请稍候，系统正在为您准备中..."
        onClose={handleCloseLoadingDialog}
      />

      {showConfigDialog && (
        <ProjectOnboarding
          initialProjectName=""
          initialModelId={null}
          onSubmit={handleConfigComplete}
          onCancel={handleConfigCancel}
          existingProjects={projects}
        />
      )}
    </div>
  )
}
