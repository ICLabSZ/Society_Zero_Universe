"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { ProjectCard } from "@/app/dashboard/pro/components/project-management/project-card"
import { Button } from "@/components/ui/button"
import { PlusCircle, LayoutGrid, List } from "lucide-react"
import { toast } from "@/components/ui/use-toast"
import { useAppStateContext } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { cn } from "@/lib/utils"
import { LoadingDialog } from "@/components/ui/loading-dialog"
import { ExperimentHeader } from "@/app/dashboard/components/experiment-header"

export default function ProjectsPage() {
  const { state, actions } = useAppStateContext()
  const router = useRouter()
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list')
  const [isLoadingDialog, setIsLoadingDialog] = useState(false)

  // 页面卸载时关闭对话框
  useEffect(() => {
    return () => {
      setIsLoadingDialog(false)
    }
  }, [])

  const { projects, isLoading, error } = state
  const { loadProjects, createProject, setCurrentProject, deleteProject } = actions

  useEffect(() => {
    loadProjects()
  }, [loadProjects])

  // Handle view mode persistence
  useEffect(() => {
    const savedView = localStorage.getItem('project-view-mode') as 'grid' | 'list';
    if (savedView) {
      setViewMode(savedView);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('project-view-mode', viewMode);
  }, [viewMode]);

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
      console.log("handleCreateProject: Calling createProject...");
      setIsLoadingDialog(true); // 显示加载对话框

      const newProjectId = await createProject();
      console.log(`handleCreateProject: Project created with ID: ${newProjectId}, navigating...`);

      // 给用户一些时间看到加载对话框，然后导航
      setTimeout(() => {
        router.push(`/dashboard/pro/project/${newProjectId}`);
      }, 300);
    } catch (err) {
      setIsLoadingDialog(false); // 出错时关闭对话框
      // 错误已在 useAppState 中处理并设置，这里不再重复 toast
    }
  }

  const handleSelectProject = (projectId: string) => {
    setCurrentProject(projectId)
    router.push(`/dashboard/pro/project/${projectId}`) // 导航到项目详情页面
  }

  const handleDeleteProject = async (projectId: string) => {
    try {
      await deleteProject(projectId)
      toast({
        title: "项目删除成功",
        description: `项目 ${projectId.slice(-8)} 已删除。`,
      })
    } catch (err) {
      // 错误已在 useAppState 中处理并设置，这里不再重复 toast
    }
  }

  if (isLoading && projects.length === 0) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p>加载项目...</p>
      </div>
    )
  }

  return (
    <div className="container mx-auto p-8">
      <ExperimentHeader version="pro" />
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-3xl font-bold">项目管理</h1>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1 p-1 bg-muted rounded-lg">
            <Button
              variant={viewMode === 'list' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('list')}
              className="p-2 h-auto"
            >
              <List className="w-4 h-4" />
            </Button>
            <Button
              variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('grid')}
              className="p-2 h-auto"
            >
              <LayoutGrid className="w-4 h-4" />
            </Button>
          </div>
          <Button onClick={handleCreateProject}>
            <PlusCircle className="mr-2 h-4 w-4" /> 创建新项目
          </Button>
        </div>
      </div>

      {projects.length === 0 && !isLoading ? (
        <div className="text-center text-gray-500">
          <p className="mb-4">还没有任何项目。点击上方按钮创建一个吧！</p>
          <Button onClick={handleCreateProject}>
            <PlusCircle className="mr-2 h-4 w-4" /> 创建第一个项目
          </Button>
        </div>
      ) : (
        <div
          className={cn(
            "transition-all duration-300",
            viewMode === 'grid'
              ? "grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-6"
              : "flex flex-col gap-4"
          )}
        >
          {projects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              onSelect={handleSelectProject}
              onDelete={handleDeleteProject}
              viewMode={viewMode}
            />
          ))}
        </div>
      )}

      {/* 加载对话框 */}
      <LoadingDialog
        open={isLoadingDialog}
        title="正在创建新项目"
        description="请稍候，系统正在为您准备中..."
      />
    </div>
  )
}