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

      <div className="flex items-center justify-center min-h-[calc(100vh-80px)] p-4">
        <div className="w-full max-w-4xl mx-auto">
          <div className="bg-white/80 dark:bg-gray-800/80 backdrop-blur-lg rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 overflow-hidden">
            <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700 bg-gradient-to-r from-blue-100/50 to-purple-100/50 dark:from-blue-900/50 dark:to-purple-900/50">
              <div>
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white">启动您的下一个Pro项目或继续您的工作</h2>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => router.push('/dashboard/version_select')}
                className="text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
              >
              </Button>
            </div>

            <div className="p-8 grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
              {/* Create New Project */}
              <div className="space-y-4">
                <h3 className="text-xl font-semibold text-gray-800 dark:text-gray-100 flex items-center gap-2">
                  <Rocket className="w-6 h-6 text-blue-500" />
                  <span>创建新项目</span>
                </h3>
                <div
                  onClick={handleCreateProject}
                  className="group relative w-full bg-[#61CBF4] text-white p-8 rounded-xl border-2 hover:border-blue-900 transition-all duration-300 cursor-pointer transform hover:scale-105"
                >
                  <div className="flex flex-col items-center justify-center text-center">
                    <PlusCircle className="w-12 h-12 mb-4 transition-transform duration-300 group-hover:rotate-90" />
                    <div className="text-xl font-bold">创建新项目</div>
                    <div className="text-sm opacity-90 mt-1">开始一个全新的Pro项目</div>
                  </div>
                  <div className="absolute inset-0 bg-black/10 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                </div>
              </div>

              {/* Enter Existing Project */}
              <div className="space-y-4">
                <h3 className="text-xl font-semibold text-gray-800 dark:text-gray-100 flex items-center gap-2">
                  <FolderArchive className="w-6 h-6 text-green-500" />
                  <span>进入现有项目</span>
                </h3>
                {projects.length > 0 ? (
                  <div className="space-y-4 p-6 bg-gray-50 dark:bg-gray-700/50 rounded-xl border dark:border-gray-600">
                    <Select value={selectedProjectForEntry} onValueChange={setSelectedProjectForEntry}>
                      <SelectTrigger className="w-full h-14 text-base bg-white dark:bg-gray-800">
                        <SelectValue placeholder="选择要进入的项目" />
                      </SelectTrigger>
                      <SelectContent>
                        {projects.map((project) => (
                          <SelectItem key={project.id} value={project.id}>
                            {project.name || `项目 ${project.id.slice(-8)}`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      onClick={handleEnterProject}
                      disabled={!selectedProjectForEntry}
                      className="w-full bg-green-600 hover:bg-green-700 text-white py-3 px-6 rounded-lg transition-all duration-200 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed text-base font-medium"
                    >
                      <span>进入项目</span>
                      <ArrowRight className="w-5 h-5" />
                    </Button>
                  </div>
                ) : (
                  <div className="text-center py-10 px-6 bg-gray-50 dark:bg-gray-700/50 rounded-xl border dark:border-gray-600">
                    <p className="text-gray-500 dark:text-gray-400">没有找到现有项目。</p>
                    <p className="text-sm text-gray-400 dark:text-gray-500 mt-1">您可以创建一个新项目来开始。</p>
                  </div>
                )}
              </div>
            </div>

            <div className="px-8 pb-6 pt-2 text-center">
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Pro版本提供对话即生成、定制化实验设计等高级功能
              </p>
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
