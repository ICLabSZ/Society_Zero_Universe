"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { PlusCircle, LayoutGrid, List } from "lucide-react"
import { toast } from "@/components/ui/use-toast"
import { cn } from "@/lib/utils"
import { LoadingDialog } from "@/components/ui/loading-dialog"
import { ExperimentHeader } from "@/app/dashboard/components/experiment-header"

export default function BasicProjectsPage() {
  const router = useRouter()
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('list')
  const [isLoadingDialog, setIsLoadingDialog] = useState(false)
  const [projects, setProjects] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // 页面卸载时关闭对话框
  useEffect(() => {
    return () => {
      setIsLoadingDialog(false)
    }
  }, [])

  // 加载项目列表
  useEffect(() => {
    loadProjects()
  }, [])

  // Handle view mode persistence
  useEffect(() => {
    const savedView = localStorage.getItem('basic-project-view-mode') as 'grid' | 'list';
    if (savedView) {
      setViewMode(savedView);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('basic-project-view-mode', viewMode);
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

  const loadProjects = async () => {
    try {
      setIsLoading(true)
      setError(null)
      // TODO: 实现项目加载逻辑，使用Basic版本的API
      console.log("Loading basic projects...")
      // 临时模拟数据
      setProjects([])
    } catch (err) {
      setError("加载项目失败")
    } finally {
      setIsLoading(false)
    }
  }

  const handleCreateProject = async () => {
    try {
      console.log("handleCreateProject: Creating basic project...");
      setIsLoadingDialog(true);

      // TODO: 实现项目创建逻辑
      console.log("Basic project creation not yet implemented");

      setTimeout(() => {
        setIsLoadingDialog(false);
        toast({
          title: "功能开发中",
          description: "Basic版本项目创建功能正在开发中",
        });
      }, 1000);
    } catch (err) {
      setIsLoadingDialog(false);
      setError("创建项目失败");
    }
  }

  const handleSelectProject = (projectId: string) => {
    // TODO: 实现项目选择逻辑
    router.push(`/dashboard/basic/project/${projectId}`)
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
      <ExperimentHeader version="basic" />
      <div className="flex justify-between items-center mb-8">
        <h1 className="text-3xl font-bold">基础版项目管理</h1>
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
            <div
              key={project.id}
              className="p-4 border rounded-lg cursor-pointer hover:bg-gray-50"
              onClick={() => handleSelectProject(project.id)}
            >
              <h3 className="font-semibold">{project.name}</h3>
              <p className="text-sm text-gray-500">{project.description}</p>
            </div>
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