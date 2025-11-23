"use client"

import { useState, useEffect } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent } from "@/components/ui/tabs"
import { Progress } from "@/components/ui/progress"
import {
  Play,
  Pause,
  Eye,
  Trash2,
  Clock,
  CheckCircle,
  FileText,
  Calendar,
  MoreHorizontal,
  Plus,
  BarChart3,
  Filter,
  Search,
  Activity,
  Loader2,
  AlertCircle,
  Globe,
  Code,
  FolderKanban,
  ChevronLeft,
  ChevronRight,
  Settings,
  Download,
  FolderOutput,
  BookOpen,
} from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { toast } from "@/components/ui/use-toast"
import Link from "next/link"
import { useRouter } from "next/navigation"
import apiClient from "@/app/dashboard/basic/lib/api/client"
import proApiClient from "@/app/dashboard/pro/lib/api-client"
import { createExperimentsAPI, type ExperimentSummary } from "@/app/dashboard/pro/lib/api/experiments"
import { ProjectService } from "@/app/dashboard/pro/lib/project-service"
import { apiPrefix } from "@/app/dashboard/pro/lib/api-client"

// 实验数据类型定义
interface Experiment {
  id: string
  name: string
  description: string
  created_at: string
  last_modified: string
  status: 'draft' | 'running' | 'paused' | 'completed' | 'failed'
  structure_type: string
  expected_tick_count: number
  display_tick: number
  error: string | null
  results: any
  tick_count: number
  scheme: string
  idea: string
  model_for_blueprint: string
  blueprint: any
  actor_gen_plan: any
  actor_count: number
  user_id: string
  _creating_status?: string
}

// Pro版本实验数据结构
interface ProExperimentSummary {
  experiment_id: string
  path: string
  metadata?: Record<string, unknown> | null
  project_id?: string
  project_name?: string
  real_status?: string // 真实的实验状态
}

// 统一的实验数据结构，包含版本信息
interface UnifiedExperiment {
  id: string
  name: string
  description: string
  created_at: string
  status: 'draft' | 'running' | 'paused' | 'completed' | 'failed' | 'unknown'
  version: 'basic' | 'pro'
  last_modified?: string
  structure_type?: string
  expected_tick_count?: number
  display_tick?: number
  error?: string | null
  results?: any
  tick_count?: number
  scheme?: string
  idea?: string
  user_id?: string
  // Pro版本特有字段
  pro_experiment_id?: string
  pro_path?: string
  pro_metadata?: Record<string, unknown> | null
}

// 将Pro实验状态映射为统一状态格式
function mapProStatusToUnifiedStatus(proStatus: string): 'draft' | 'running' | 'paused' | 'completed' | 'failed' | 'unknown' {
  const statusMap: Record<string, 'draft' | 'running' | 'paused' | 'completed' | 'failed' | 'unknown'> = {
    'pending': 'draft',      // Pro的pending对应统一状态draft
    'running': 'running',    // running状态一致
    'paused': 'paused',      // paused状态一致
    'completed': 'completed', // completed状态一致
    'failed': 'failed',      // failed状态一致
    'draft': 'draft',        // draft状态保持
    'unknown': 'unknown'     // 未知状态
  }

  const normalizedStatus = proStatus.toLowerCase()
  const mappedStatus = statusMap[normalizedStatus] || 'unknown'

  console.log(`状态映射调试:`, {
    原始状态: proStatus,
    标准化: normalizedStatus,
    映射后: mappedStatus
  })

  return mappedStatus
}

export default function ExpStatusManage() {
  const [activeTab, setActiveTab] = useState("all")

  // 从localStorage读取状态，如果没有则使用默认值
  const [version, setVersion] = useState<'basic' | 'pro'>(() => {
    if (typeof window !== 'undefined') {
      const savedVersion = localStorage.getItem('experiment-management-version')
      return (savedVersion === 'pro' ? 'pro' : 'basic')
    }
    return 'basic'
  })

  const [searchTerm, setSearchTerm] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('experiment-management-search-term') || ""
    }
    return ""
  })

  const [currentPage, setCurrentPage] = useState(() => {
    if (typeof window !== 'undefined') {
      const savedPage = localStorage.getItem('experiment-management-current-page')
      return savedPage ? parseInt(savedPage, 10) : 1
    }
    return 1
  })

  const [itemsPerPage, setItemsPerPage] = useState(() => {
    if (typeof window !== 'undefined') {
      const savedItemsPerPage = localStorage.getItem('experiment-management-items-per-page')
      return savedItemsPerPage ? parseInt(savedItemsPerPage, 10) : 10
    }
    return 10
  })

  const [isManagementMode, setIsManagementMode] = useState(true) // 管理模式常驻
  const [experiments, setExperiments] = useState<UnifiedExperiment[]>([])
  const [basicExperiments, setBasicExperiments] = useState<Experiment[]>([])
  const [proExperiments, setProExperiments] = useState<ProExperimentSummary[]>([])
  const [emptyProjects, setEmptyProjects] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  // 完全使用项目管理的状态结构
  const [isLoadingDialog, setIsLoadingDialog] = useState(false)
  const [selectedProjects, setSelectedProjects] = useState<string[]>([])
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [searchQuery, setSearchQuery] = useState(searchTerm)

  // 同步搜索状态
  useEffect(() => {
    setSearchQuery(searchTerm)
  }, [searchTerm])
  const [showSingleDeleteConfirm, setShowSingleDeleteConfirm] = useState(false)
  const [projectToDelete, setProjectToDelete] = useState<string | null>(null)
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null)
  const [newProjectName, setNewProjectName] = useState("")
  const [isRenaming, setIsRenaming] = useState(false)
  const [createdProjectId, setCreatedProjectId] = useState<string | null>(null)
  const [showConfigDialog, setShowConfigDialog] = useState(false)

  // 导出和删除状态
  const [isExportingExperiment, setIsExportingExperiment] = useState(false)
  const [isExportingProject, setIsExportingProject] = useState(false)
  const [isExportingNotebook, setIsExportingNotebook] = useState(false)
  const [isDeletingProject, setIsDeletingProject] = useState(false)

  // 加载Basic版本实验数据
  const loadBasicExperiments = async (): Promise<Experiment[]> => {
    try {
      // 打印当前用户ID以便调试
      if (typeof window !== "undefined") {
        const currentUser = sessionStorage.getItem("currentUser")
        console.log('Current user from sessionStorage:', currentUser)
        if (currentUser) {
          const user = JSON.parse(currentUser)
          console.log('User ID:', user.id, 'User role:', user.role)
        }
      }

      const experimentsData = await apiClient.get('/experiments/list')
      // apiClient的响应拦截器已经返回了response.data，所以直接使用
      const experimentsArray = Array.isArray(experimentsData) ? experimentsData : []
      console.log('Loaded basic experiments:', experimentsData)
      console.log('Is experimentsData an array?', Array.isArray(experimentsData))
      console.log('ExperimentsData length:', experimentsData.length)

      // 返回数据而不是设置状态
      return experimentsArray
    } catch (err) {
      console.error('加载Basic实验列表失败:', err)
      console.error('Error details:', err)
      return []
    }
  }

  // 加载Pro版本实验数据和项目数据
  const loadProExperiments = async (): Promise<{ experiments: ProExperimentSummary[], emptyProjects: any[] }> => {
    try {
      // 使用Pro版本的项目服务
      const projectService = new ProjectService()
      const projects = await projectService.getProjects()
    } catch (err) {
      // 处理网络错误和API不可用的情况
      if (err?.code === 'NETWORK_ERROR' || err?.message?.includes('Network Error') || !err?.response) {
        console.warn('Pro API不可用，使用本地存储或空数据')
        return { experiments: [], emptyProjects: [] }
      }
      console.error('加载Pro实验列表失败:', err)
      return { experiments: [], emptyProjects: [] }
    }

    try {
      // 如果上面成功执行，重新获取项目数据
      const projectService = new ProjectService()
      const projects = await projectService.getProjects()

      const allProExperiments: ProExperimentSummary[] = []
      const emptyProjects: any[] = []

      // 遍历每个项目，获取其中的实验
      for (const project of projects) {
        try {
          // 使用Pro版本的实验API，传递项目ID
          const experimentsAPI = createExperimentsAPI(project.id)
          const projectExperiments = await experimentsAPI.listExperiments()

          if (projectExperiments.length === 0) {
            // 如果项目没有实验，添加到空项目列表
            emptyProjects.push({
              id: project.id,
              name: project.name,
              created_at: project.created_at || new Date().toISOString(),
              description: project.description || '暂无描述'
            })
            console.log(`发现空项目: ${project.name} (${project.id})`)
          } else {
            // 为每个实验获取真实状态
            const experimentsWithStatus = await Promise.all(
              projectExperiments.map(async (exp: any) => {
                let realStatus = 'draft' // 默认状态

                try {
                  // 使用与驾驶舱相同的API端点获取监控状态
                  const statusInfo = await experimentsAPI.getMonitoringStatus(exp.experiment_id)
                  realStatus = statusInfo.status || 'draft'
                  console.log(`Pro实验 ${exp.experiment_id} 状态详情 (使用监控API):`, {
                    原始状态: statusInfo.status,
                    转换后状态: realStatus,
                    完整响应: statusInfo
                  })
                } catch (statusErr) {
                  console.warn(`获取实验 ${exp.experiment_id} 监控状态失败:`, statusErr)
                  console.warn(`错误详情:`, statusErr.response?.data || statusErr.message)

                  // 如果监控状态失败，尝试使用基本状态作为后备
                  try {
                    const fallbackStatusInfo = await experimentsAPI.getExperimentStatus(exp.experiment_id)
                    realStatus = fallbackStatusInfo.status || 'draft'
                    console.log(`Pro实验 ${exp.experiment_id} 后备状态 (使用基本API):`, {
                      原始状态: fallbackStatusInfo.status,
                      转换后状态: realStatus
                    })
                  } catch (fallbackErr) {
                    console.warn(`获取实验 ${exp.experiment_id} 后备状态也失败:`, fallbackErr)
                    // 保持默认状态
                  }
                }

                return {
                  ...exp,
                  real_status: realStatus, // 存储真实状态
                  project_id: project.id,
                  project_name: project.name
                }
              })
            )

            allProExperiments.push(...experimentsWithStatus)
          }
        } catch (projectErr) {
          console.warn(`加载项目 ${project.id} 的实验失败:`, projectErr)
          // 即使加载实验失败，也将项目添加到空项目列表，以便管理
          emptyProjects.push({
            id: project.id,
            name: project.name,
            created_at: project.created_at || new Date().toISOString(),
            description: project.description || '暂无描述',
            load_error: true
          })
        }
      }

      console.log('Loaded pro experiments with real status:', allProExperiments)
      console.log('Found empty projects:', emptyProjects)
      return { experiments: allProExperiments, emptyProjects }
    } catch (err) {
      console.error('加载Pro实验列表失败:', err)
      return { experiments: [], emptyProjects: [] }
    }
  }

  // 将两种版本的实验数据合并为统一格式
  const mergeExperiments = (basic: Experiment[], pro: ProExperimentSummary[]) => {
    const unifiedExperiments: UnifiedExperiment[] = []

    // 转换Basic版本实验
    basic.forEach(exp => {
      unifiedExperiments.push({
        id: exp.id,
        name: exp.name,
        description: exp.description,
        created_at: exp.created_at,
        last_modified: exp.last_modified,
        status: exp.status,
        version: 'basic',
        structure_type: exp.structure_type,
        expected_tick_count: exp.expected_tick_count,
        display_tick: exp.display_tick,
        error: exp.error,
        results: exp.results,
        tick_count: exp.tick_count,
        scheme: exp.scheme,
        idea: exp.idea,
        user_id: exp.user_id,
      })
    })

    // 转换Pro版本实验
    pro.forEach(exp => {
      unifiedExperiments.push({
        id: exp.experiment_id,
        name: (exp.metadata?.experiment_name as string) || exp.experiment_id,
        description: (exp.metadata?.experiment_description as string) || `${exp.project_name} 中的Pro版本实验`,
        created_at: (exp.metadata?.created_at as string) || new Date().toISOString(),
        status: mapProStatusToUnifiedStatus((exp.real_status as any) || 'draft'), // 映射状态
        version: 'pro',
        last_modified: (exp.metadata?.created_at as string) || new Date().toISOString(),
        pro_experiment_id: exp.experiment_id,
        pro_path: exp.path,
        pro_metadata: {
          ...exp.metadata,
          project_id: exp.project_id,
          project_name: exp.project_name,
          real_status: exp.real_status,
        },
      })
    })

    return unifiedExperiments
  }

  // 加载实验数据
  const loadExperiments = async () => {
    try {
      setLoading(true)
      setError(null)

      // 串行加载两种版本的实验，确保都完成
      const basicData = await loadBasicExperiments()
      const proResult = await loadProExperiments()

      console.log('Basic experiments loaded:', basicData.length)
      console.log('Pro experiments loaded:', proResult.experiments.length)
      console.log('Empty projects found:', proResult.emptyProjects.length)

      // 同时更新状态和合并数据
      setBasicExperiments(basicData)
      setProExperiments(proResult.experiments)
      setEmptyProjects(proResult.emptyProjects)

      // 合并实验数据 - 直接使用返回的数据，而不是依赖状态
      const merged = mergeExperiments(basicData, proResult.experiments)

      // 根据选择的版本过滤
      const filtered = merged.filter(exp => exp.version === version)

      console.log('Filtered experiments for version', version, ':', filtered.length)
      setExperiments(filtered)
    } catch (err) {
      console.error('加载实验列表失败:', err)
      setError(err instanceof Error ? err.message : '加载实验列表失败')
      setExperiments([]) // 确保设置空数组而不是 undefined
      setEmptyProjects([]) // 确保设置空数组
    } finally {
      setLoading(false)
    }
  }

  // 删除实验
  const handleDeleteExperiment = async (experimentId: string) => {
    if (!window.confirm("您确定要永久删除这个实验吗？此操作无法撤销。")) {
      return
    }

    try {
      // 在所有实验数据中查找（包括Basic和Pro版本）
      const allExperiments = [...basicExperiments, ...proExperiments.map(exp => ({
        ...exp,
        id: exp.experiment_id,
        version: 'pro' as const,
        pro_metadata: {
          project_id: exp.project_id,
          project_name: exp.project_name
        }
      }))]

      const experimentToDelete = allExperiments.find(exp => exp.id === experimentId)

      if (!experimentToDelete) {
        setError('找不到要删除的实验')
        return
      }

      if (experimentToDelete.version === 'pro') {
        // Pro版本实验删除：使用Pro API
        const projectId = experimentToDelete.pro_metadata?.project_id
        if (!projectId) {
          setError('无法确定Pro实验所属的项目')
          return
        }

        const experimentsAPI = createExperimentsAPI(projectId)
        await experimentsAPI.deleteExperiment(experimentId)
        console.log(`成功删除Pro版本实验: ${experimentId}`)
      } else {
        // Basic版本实验删除：使用Basic API客户端
        await apiClient.delete(`/experiments/${experimentId}`)
        console.log(`成功删除Basic版本实验: ${experimentId}`)
      }

      // 从本地状态中移除已删除的实验，以立即更新UI
      setExperiments(prev => Array.isArray(prev) ? prev.filter(exp => exp.id !== experimentId) : [])

      // 重新加载实验数据以确保状态同步
      await loadExperiments()

      // 清除选中状态并退出管理模式
      setSelectedProjects([])
      setIsManagementMode(false)

      // 显示成功提示
      toast({
        title: "删除成功",
        description: "实验已成功删除",
      })
    } catch (err) {
      console.error('删除实验失败:', err)
      const errorMessage = err instanceof Error ? err.message : '删除实验失败'
      setError(errorMessage)
      toast({
        variant: "destructive",
        title: "删除失败",
        description: errorMessage,
      })
    }
  }

  // 使用项目管理的函数结构，但应用到实验数据
  const handleProjectSelect = (experimentId: string, checked: boolean) => {
    setSelectedProjects(prev =>
      checked
        ? [...prev, experimentId]
        : prev.filter(id => id !== experimentId)
    )
  }

  const handleSelectAll = (checked: boolean) => {
    setSelectedProjects(checked ? filteredExperiments.map(exp => exp.id) : [])
  }

  // 移除管理模式切换功能，管理状态常驻
  // const handleManagementModeToggle = () => {
  //   setIsManagementMode(!isManagementMode)
  //   setSelectedProjects([])
  //   setCurrentPage(1)
  // }

  const handleDeleteSelected = async () => {
    try {
      let totalDeleted = 0
      const deletePromises = selectedProjects.map(async (experimentId) => {
        // 在所有实验数据中查找（包括Basic和Pro版本）
        const allExperiments = [...basicExperiments, ...proExperiments.map(exp => ({
          ...exp,
          id: exp.experiment_id,
          version: 'pro' as const,
          pro_metadata: {
            project_id: exp.project_id,
            project_name: exp.project_name
          }
        }))]

        const experiment = allExperiments.find(exp => exp.id === experimentId)

        if (!experiment) {
          console.warn(`未找到实验: ${experimentId}`)
          return Promise.resolve()
        }

        if (experiment.version === 'pro') {
          // Pro版本实验删除
          if (experiment.pro_metadata?.project_id) {
            const experimentsAPI = createExperimentsAPI(experiment.pro_metadata.project_id)
            await experimentsAPI.deleteExperiment(experimentId)
            totalDeleted += 1
            console.log(`成功删除Pro版本实验: ${experimentId}`)
          }
        } else {
          // Basic版本实验删除
          await apiClient.delete(`/experiments/${experimentId}`)
          totalDeleted += 1
          console.log(`成功删除Basic版本实验: ${experimentId}`)
        }

        return Promise.resolve()
      })

      await Promise.all(deletePromises)

      toast({
        title: "批量删除成功",
        description: `已删除 ${totalDeleted} 个实验。`,
      })

      setSelectedProjects([])
      setIsManagementMode(false)
      await loadExperiments()
    } catch (err) {
      console.error('批量删除实验失败:', err)
      toast({
        variant: "destructive",
        title: "批量删除失败",
        description: "删除实验时出错，请稍后重试。",
      })
    }
  }

  const handleRenameStart = (experiment: UnifiedExperiment) => {
    setEditingProjectId(experiment.id)
    setNewProjectName(experiment.name)
  }

  const handleRenameConfirm = async () => {
    if (!editingProjectId || !newProjectName.trim()) return

    try {
      setIsRenaming(true)
      // 这里应该调用更新实验名称的API
      // const experiment = experiments.find(exp => exp.id === editingProjectId)
      // if (experiment && experiment.pro_metadata?.project_id) {
      //   const experimentsAPI = createExperimentsAPI(experiment.pro_metadata.project_id)
      //   await experimentsAPI.updateExperiment(editingProjectId, { name: newProjectName.trim() })
      // }

      toast({
        title: "重命名成功",
        description: `实验已重命名为 "${newProjectName.trim()}"。`,
      })

      setEditingProjectId(null)
      setNewProjectName("")
      // await loadExperiments()
    } catch (err: any) {
      toast({
        title: "重命名失败",
        description: err?.message || "无法重命名实验，请稍后重试。",
        variant: "destructive",
      })
    } finally {
      setIsRenaming(false)
    }
  }

  const handleRenameCancel = () => {
    setEditingProjectId(null)
    setNewProjectName("")
  }

  const handleRenameKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      handleRenameConfirm()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      handleRenameCancel()
    }
  }

  const handleSingleProjectDelete = (experimentId: string) => {
    setProjectToDelete(experimentId)
    setShowSingleDeleteConfirm(true)
  }

  const handleConfirmSingleDelete = async () => {
    if (!projectToDelete) return

    try {
      // 在所有实验数据中查找（包括Basic和Pro版本）
      const allExperiments = [...basicExperiments, ...proExperiments.map(exp => ({
        ...exp,
        id: exp.experiment_id,
        version: 'pro' as const,
        pro_metadata: {
          project_id: exp.project_id,
          project_name: exp.project_name
        }
      }))]

      const experiment = allExperiments.find(exp => exp.id === projectToDelete)

      if (!experiment) {
        throw new Error(`未找到实验: ${projectToDelete}`)
      }

      if (experiment.version === 'pro') {
        // Pro版本实验删除
        if (experiment.pro_metadata?.project_id) {
          const experimentsAPI = createExperimentsAPI(experiment.pro_metadata.project_id)
          await experimentsAPI.deleteExperiment(projectToDelete)
          console.log(`成功删除Pro版本实验: ${projectToDelete}`)
        } else {
          throw new Error('Pro实验缺少项目ID')
        }
      } else {
        // Basic版本实验删除
        await apiClient.delete(`/experiments/${projectToDelete}`)
        console.log(`成功删除Basic版本实验: ${projectToDelete}`)
      }

      toast({
        title: "实验删除成功",
        description: `实验 ${projectToDelete.slice(-8)} 已删除。`,
      })

      await loadExperiments()
    } catch (err) {
      console.error('删除实验失败:', err)
      toast({
        variant: "destructive",
        title: "删除失败",
        description: err instanceof Error ? err.message : "删除实验时出错，请稍后重试。",
      })
    } finally {
      setProjectToDelete(null)
      setShowSingleDeleteConfirm(false)
    }
  }

  // 导出实验功能（对应 experiment-view.tsx 中的导出实验）
  const handleExportExperiment = async (experiment: UnifiedExperiment) => {
    if (experiment.version !== 'pro' || !experiment.pro_metadata?.project_id) return

    setIsExportingExperiment(true)
    try {
      const projectId = experiment.pro_metadata.project_id
      const response = await fetch(
        `${apiPrefix}/projects/${projectId}/experiments/${experiment.id}/download/project`,
        { method: 'GET' }
      )

      if (!response.ok) {
        const errorText = await response.text()
        console.error('导出实验失败:', response.status, errorText)
        throw new Error(`导出实验失败: ${response.status} - ${errorText}`)
      }

      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `experiment_${experiment.id}.zip`
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)

      toast({
        title: "导出成功",
        description: "实验已成功导出",
      })
    } catch (error) {
      console.error('导出实验失败:', error)
      toast({
        variant: "destructive",
        title: "导出失败",
        description: error instanceof Error ? error.message : "导出实验时出错",
      })
    } finally {
      setIsExportingExperiment(false)
    }
  }

  // 导出项目功能（对应 experiment-view.tsx 中的下载实验数据）
  const handleExportProject = async (experiment: UnifiedExperiment) => {
    if (experiment.version !== 'pro' || !experiment.pro_metadata?.project_id) return

    setIsExportingProject(true)
    try {
      const projectId = experiment.pro_metadata.project_id
      const response = await fetch(
        `${apiPrefix}/projects/${projectId}/experiments/${experiment.id}/download/checkpoints`,
        { method: 'GET' }
      )

      if (!response.ok) {
        const errorText = await response.text()
        console.error('导出项目失败:', response.status, errorText)
        throw new Error(`导出项目失败: ${response.status} - ${errorText}`)
      }

      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `project_${projectId}_exp_${experiment.id}.zip`
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)

      toast({
        title: "导出成功",
        description: "项目数据已成功导出",
      })
    } catch (error) {
      console.error('导出项目失败:', error)
      toast({
        variant: "destructive",
        title: "导出失败",
        description: error instanceof Error ? error.message : "导出项目数据时出错",
      })
    } finally {
      setIsExportingProject(false)
    }
  }

  // 导出实验记录本功能
  const handleExportNotebook = async (experiment: UnifiedExperiment) => {
    if (experiment.version !== 'pro' || !experiment.pro_metadata?.project_id) return

    setIsExportingNotebook(true)
    try {
      const projectId = experiment.pro_metadata.project_id
      const experimentsAPI = createExperimentsAPI(projectId)
      const notebook = await experimentsAPI.getNotebookSummary(experiment.id)

      // 生成 Markdown 内容
      const markdown = generateNotebookMarkdown(notebook, experiment)

      // 下载 Markdown 文件
      const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `实验记录本_${experiment.id}_${new Date().toISOString().split('T')[0]}.md`
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)

      toast({
        title: "导出成功",
        description: "实验记录本已成功导出",
      })
    } catch (error) {
      console.error('导出实验记录本失败:', error)
      toast({
        variant: "destructive",
        title: "导出失败",
        description: error instanceof Error ? error.message : "导出实验记录本时出错",
      })
    } finally {
      setIsExportingNotebook(false)
    }
  }

  // 删除项目功能
  const handleDeleteProject = async (experiment: UnifiedExperiment) => {
    if (experiment.version !== 'pro' || !experiment.pro_metadata?.project_id) return

    const confirmMessage = `您确定要删除项目 "${experiment.pro_metadata?.project_name}" 吗？\n\n此操作将永久删除该项目及其所有实验和数据，无法撤销。`

    if (!window.confirm(confirmMessage)) {
      return
    }

    setIsDeletingProject(true)
    try {
      const projectId = experiment.pro_metadata.project_id

      // 使用Pro版本的API客户端删除项目
      const response = await proApiClient.delete(`${apiPrefix}/projects/${projectId}`)

      console.log(`成功删除Pro项目: ${projectId}`, response)

      toast({
        title: "删除成功",
        description: `项目 "${experiment.pro_metadata?.project_name}" 及其所有实验已删除`,
      })

      // 重新加载实验列表
      await loadExperiments()
    } catch (error) {
      console.error('删除项目失败:', error)

      // 更详细的错误处理
      let errorMessage = "删除项目时出错"
      if (error instanceof Error) {
        errorMessage = error.message
      }
      if (error && typeof error === 'object' && 'response' in error) {
        const responseError = error as any
        if (responseError.response?.status === 404) {
          errorMessage = `项目不存在或已被删除`
        } else if (responseError.response?.status === 403) {
          errorMessage = `没有权限删除此项目`
        } else if (responseError.response?.data?.detail) {
          errorMessage = responseError.response.data.detail
        }
      }

      toast({
        variant: "destructive",
        title: "删除失败",
        description: errorMessage,
      })
    } finally {
      setIsDeletingProject(false)
    }
  }

  // 删除空项目功能
  const handleDeleteEmptyProject = async (project: any) => {
    const confirmMessage = `您确定要删除空项目 "${project.name}" 吗？\n\n此操作将永久删除该项目，无法撤销。`

    if (!window.confirm(confirmMessage)) {
      return
    }

    setIsDeletingProject(true)
    try {
      const projectId = project.projectId || project.id

      // 使用Pro版本的API客户端删除项目
      const response = await proApiClient.delete(`${apiPrefix}/projects/${projectId}`)

      console.log(`成功删除空项目: ${projectId}`, response)

      toast({
        title: "删除成功",
        description: `空项目 "${project.name}" 已删除`,
      })

      // 重新加载实验列表
      await loadExperiments()
    } catch (error) {
      console.error('删除空项目失败:', error)

      // 更详细的错误处理
      let errorMessage = "删除空项目时出错"
      if (error instanceof Error) {
        errorMessage = error.message
      }
      if (error && typeof error === 'object' && 'response' in error) {
        const responseError = error as any
        if (responseError.response?.status === 404) {
          errorMessage = `项目不存在或已被删除`
        } else if (responseError.response?.status === 403) {
          errorMessage = `没有权限删除此项目`
        } else if (responseError.response?.data?.detail) {
          errorMessage = responseError.response.data.detail
        }
      }

      toast({
        variant: "destructive",
        title: "删除失败",
        description: errorMessage,
      })
    } finally {
      setIsDeletingProject(false)
    }
  }

  // 生成实验记录本 Markdown 的辅助函数
  const generateNotebookMarkdown = (notebook: any, experiment: UnifiedExperiment): string => {
    const lines: string[] = []

    // 标题
    lines.push(`# ${experiment.name}`)
    lines.push("")

    if (experiment.description) {
      lines.push(experiment.description)
      lines.push("")
    }

    lines.push(`**实验ID**: ${experiment.id}`)
    lines.push("")
    lines.push(`**项目**: ${experiment.pro_metadata?.project_name || '未知项目'}`)
    lines.push("")
    lines.push(`**创建时间**: ${formatDateTime(experiment.created_at)}`)
    lines.push("")

    // 记录本内容
    if (notebook) {
      // 这里可以根据 notebook 的实际结构进行更详细的转换
      if (notebook.summary) {
        lines.push("## 实验概述")
        lines.push("")
        if (notebook.summary.title) {
          lines.push(`**标题**: ${notebook.summary.title}`)
          lines.push("")
        }
        if (notebook.summary.description) {
          lines.push(`**描述**: ${notebook.summary.description}`)
          lines.push("")
        }
      }

      if (notebook.participants) {
        lines.push("## 参与角色")
        lines.push("")
        lines.push(`共 ${notebook.participants.totalCount || 0} 人参与`)
        lines.push("")
      }

      if (notebook.environment) {
        lines.push("## 环境设置")
        lines.push("")
        lines.push(`**环境名称**: ${notebook.environment.name || '未知环境'}`)
        lines.push("")
      }

      if (notebook.workflow) {
        lines.push("## 实验流程")
        lines.push("")
        if (notebook.workflow.steps && Array.isArray(notebook.workflow.steps)) {
          notebook.workflow.steps.forEach((step: any, index: number) => {
            lines.push(`### 第 ${index + 1} 步：${step.title || '无标题'}`)
            lines.push("")
            if (step.participants) {
              lines.push(`- **参与对象**: ${step.participants}`)
              lines.push("")
            }
            if (step.action) {
              lines.push(`- **执行动作**: ${step.action}`)
              lines.push("")
            }
            if (step.detail) {
              lines.push(`- **详情**: ${step.detail}`)
              lines.push("")
            }
          })
        }
      }
    }

    return lines.join("\n")
  }

  // 格式化时间
  const formatDateTime = (input: string | number | undefined | null) => {
    if (input === undefined || input === null) return "N/A";
    let normalizedInput: string | number = input;
    if (typeof input === "number") {
      normalizedInput = input < 1_000_000_000_000 ? input * 1000 : input;
    }
    const date = new Date(normalizedInput);
    if (isNaN(date.getTime())) return "N/A";

    return new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  }

  useEffect(() => {
    loadExperiments()
  }, [version]) // 当版本切换时重新加载

  
  // 保存状态到localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('experiment-management-version', version)
      localStorage.setItem('experiment-management-search-term', searchTerm)
      localStorage.setItem('experiment-management-current-page', currentPage.toString())
      localStorage.setItem('experiment-management-items-per-page', itemsPerPage.toString())
      // 移除管理模式状态的保存，因为现在是常驻的
    }
  }, [version, searchTerm, currentPage, itemsPerPage])

  // 确保组件挂载时立即加载数据
  useEffect(() => {
    if (experiments.length === 0 && !loading && !error) {
      loadExperiments()
    }
  }, []) // 只在组件挂载时执行一次

  // 处理实验点击
  const handleExperimentClick = (experiment: UnifiedExperiment) => {
    console.log('🔗 管理页面：点击实验卡片，设置来源标记')

    // 设置来源标记，表示从实验管理页面进入
    if (typeof window !== 'undefined' && typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem('experimentViewSource', 'management-page')
      console.log('✅ 已设置 sessionStorage 标记: management-page')
    }

    if (experiment.version === 'pro') {
      // Pro版本实验：直接跳转到实验详情页面
      const projectId = experiment.pro_metadata?.project_id
      if (projectId) {
        // 跳转到纯实验详情界面，只包含实验监督、分步数据、执行流、观察、实验记录本
        router.push(`/dashboard/pro/project/${projectId}/experiments/${experiment.id}/detail?from=management`)
      } else {
        setError('无法确定Pro实验所属的项目')
      }
    } else {
      // Basic版本实验：跳转到Basic实验运行页面
      router.push(`/dashboard/basic/experiment/running?experimentID=${experiment.id}`)
    }
  }

  // 处理项目点击（主要用于空项目）
  const handleProjectClick = (project: any) => {
    const projectId = project.projectId || project.id
    if (projectId) {
      // 跳转到Pro项目的主页面，用户可以查看对话记录、实验资产等
      router.push(`/dashboard/pro/project/${projectId}`)
    } else {
      setError('无法确定项目ID')
    }
  }

  // 处理版本切换
  const handleVersionChange = (newVersion: 'basic' | 'pro') => {
    setVersion(newVersion)
    // 清除选择状态，但保持管理模式
    setSelectedProjects([])
    setCurrentPage(1)
  }

  // 按状态过滤实验
  const getFilteredExperiments = (status?: string) => {
    // 确保 experiments 是一个数组，避免 undefined 错误
    let filtered = Array.isArray(experiments) ? experiments : []

    if (status) {
      filtered = filtered.filter((exp: UnifiedExperiment) => exp.status === status)
    }

    if (searchTerm) {
      filtered = filtered.filter((exp: UnifiedExperiment) =>
        (exp.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (exp.description || '').toLowerCase().includes(searchTerm.toLowerCase())
      )
    }

    return filtered
  }

  // 按项目组织实验数据，包含空项目
  const organizeExperimentsByProject = () => {
    const proExperiments = experiments.filter(exp => exp.version === 'pro')
    const projectMap = new Map<string, UnifiedExperiment[]>()

    // 首先处理有实验的项目
    proExperiments.forEach(experiment => {
      const projectName = experiment.pro_metadata?.project_name || '未知项目'
      const projectId = experiment.pro_metadata?.project_id || 'unknown'

      if (!projectMap.has(projectId)) {
        projectMap.set(projectId, [])
      }

      projectMap.get(projectId)!.push(experiment)
    })

    // 添加空项目
    emptyProjects.forEach(emptyProject => {
      if (!projectMap.has(emptyProject.id)) {
        projectMap.set(emptyProject.id, [])
      }
    })

    return Array.from(projectMap.entries()).map(([projectId, projectExperiments]) => {
      // 查找对应的项目信息
      const projectInfo = emptyProjects.find(p => p.id === projectId) ||
                        (projectExperiments.length > 0 ? {
                          name: projectExperiments[0]?.pro_metadata?.project_name || '未知项目',
                          created_at: projectExperiments[0]?.created_at
                        } : {
                          name: '未知项目',
                          created_at: new Date().toISOString()
                        })

      return {
        projectId,
        projectName: projectInfo.name,
        projectDescription: projectInfo.description || '',
        projectCreatedAt: projectInfo.created_at,
        isEmpty: projectExperiments.length === 0,
        experiments: projectExperiments
      }
    })
  }

  const projectsWithExperiments = organizeExperimentsByProject()

  // 扁平化实验数据用于四列显示
  const flattenExperiments = () => {
    return projectsWithExperiments.flatMap(project =>
      project.experiments.map(experiment => ({
        ...experiment,
        projectName: project.projectName
      }))
    )
  }

  const allFlatExperiments = flattenExperiments()

  // 搜索过滤 - 包含空项目
  const filteredProjects = projectsWithExperiments.filter(project => {
    const matchesProjectName = project.projectName.toLowerCase().includes(searchQuery.toLowerCase())
    const matchesProjectDescription = project.projectDescription.toLowerCase().includes(searchQuery.toLowerCase())
    const matchesExperiment = project.experiments.some(exp =>
      exp.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (exp.description && exp.description.toLowerCase().includes(searchQuery.toLowerCase()))
    )

    return matchesProjectName || matchesProjectDescription || matchesExperiment
  })

  // 对扁平化的实验数据进行搜索过滤
  const filteredExperiments = allFlatExperiments.filter(experiment => {
    return experiment.projectName.toLowerCase().includes(searchQuery.toLowerCase()) ||
           experiment.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
           (experiment.description && experiment.description.toLowerCase().includes(searchQuery.toLowerCase()))
  })

  // 生成包含空项目的扁平化显示列表用于表格视图
  const generateDisplayItems = () => {
    const displayItems: any[] = []

    filteredProjects.forEach(project => {
      if (project.isEmpty) {
        // 为空项目创建一个虚拟的显示项
        displayItems.push({
          id: `project-${project.projectId}`,
          projectId: project.projectId,
          projectName: project.projectName,
          projectDescription: project.projectDescription,
          projectCreatedAt: project.projectCreatedAt,
          name: project.projectName,
          description: project.projectDescription || '空项目（可点击进入查看对话记录和资产）',
          created_at: project.projectCreatedAt,
          status: 'empty',
          version: 'pro',
          isEmpty: true,
          experimentCount: 0
        })
      } else {
        // 为项目中的每个实验创建显示项
        project.experiments.forEach(experiment => {
          displayItems.push({
            ...experiment,
            projectName: project.projectName,
            projectId: project.projectId,
            isEmpty: false,
            experimentCount: project.experiments.length
          })
        })
      }
    })

    return displayItems
  }

  const displayItems = generateDisplayItems()

  // 分页逻辑 - Pro版本使用显示项分页，Basic版本使用实验分页
  const totalProItems = version === 'pro' ? displayItems.length : filteredExperiments.length
  const totalPages = Math.ceil(totalProItems / itemsPerPage)
  const startIndex = (currentPage - 1) * itemsPerPage
  const endIndex = startIndex + itemsPerPage
  const paginatedExperiments = filteredExperiments.slice(startIndex, endIndex)

  // Pro版本的显示项分页
  const paginatedDisplayItems = displayItems.slice(startIndex, endIndex)

  // 当搜索或每页数量变化时，重置到第一页
  useEffect(() => {
    setCurrentPage(1)
  }, [searchQuery, itemsPerPage, activeTab, searchTerm])

  // 获取状态徽章
  const getStatusBadge = (status: string, isEmpty?: boolean) => {
    if (isEmpty) {
      return (
        <Badge variant="outline" className="border-blue-200 text-blue-700 bg-blue-50">
          <FolderKanban className="w-3 h-3 mr-1" />
          可进入
        </Badge>
      )
    }

    switch (status) {
      case "draft":
        return (
          <Badge variant="secondary" className="bg-slate-100 text-slate-700 hover:bg-slate-200">
            <FileText className="w-3 h-3 mr-1" />
            草稿
          </Badge>
        )
      case "running":
        return (
          <Badge className="bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700">
            <Activity className="w-3 h-3 mr-1" />
            运行中
          </Badge>
        )
      case "paused":
        return (
          <Badge variant="outline" className="border-yellow-200 text-yellow-700 bg-yellow-50">
            <Pause className="w-3 h-3 mr-1" />
            已暂停
          </Badge>
        )
      case "completed":
        return (
          <Badge variant="outline" className="border-green-200 text-green-700 bg-green-50">
            <CheckCircle className="w-3 h-3 mr-1" />
            已完成
          </Badge>
        )
      case "failed":
        return (
          <Badge variant="destructive">
            <AlertCircle className="w-3 h-3 mr-1" />
            失败
          </Badge>
        )
      default:
        return null
    }
  }

  // 获取结构类型颜色
  const getStructureTypeColor = (structureType: string) => {
    const colors: Record<string, string> = {
      "Network": "bg-blue-100 text-blue-700",
      "City": "bg-purple-100 text-purple-700",
      "Plain": "bg-green-100 text-green-700",
    }
    return colors[structureType] || "bg-gray-100 text-gray-700"
  }

  // 格式化日期
  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  }

  // 通用实验卡片组件
  const ExperimentCard = ({ experiment }: { experiment: UnifiedExperiment }) => {
    // 临时的公共案例ID列表
    const publicCaseIds = [
      "9db92f3b-21d4-46d6-bb55-5db53bd02b30",
      "42372dbc-f71d-47d4-87cc-f740c7a743de",
    ];
    const isPublicCase = experiment.version === 'basic' && (experiment.user_id === 'public' || publicCaseIds.includes(experiment.id));

    const progress = experiment.version === 'basic' && experiment.expected_tick_count && experiment.tick_count
      ? (experiment.tick_count / experiment.expected_tick_count) * 100
      : 0

    return (
      <Card
        className="group hover:shadow-lg transition-all duration-300 border-0 shadow-md bg-gradient-to-br from-white to-gray-50/50 cursor-pointer hover:scale-[1.02] active:scale-[0.98] p-3 sm:p-4"
        onClick={() => handleExperimentClick(experiment)}
      >
        <CardHeader className="pb-2 sm:pb-3 px-0">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1 sm:space-y-2 flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <CardTitle
                  className="text-base sm:text-xl group-hover:text-blue-600 transition-colors leading-5 sm:leading-6 font-semibold overflow-hidden flex-1 min-w-0"
                  style={{
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical'
                  }}>
                  {experiment.name}
                </CardTitle>
                {/* 版本标识 */}
                <Badge
                  variant={experiment.version === 'pro' ? 'default' : 'secondary'}
                  className="text-xs px-2 py-1 flex-shrink-0"
                >
                  {experiment.version === 'pro' ? (
                    <span className="flex items-center gap-1">
                      <Code className="w-3 h-3" />
                      Pro
                    </span>
                  ) : (
                    'Basic'
                  )}
                </Badge>
              </div>
              {getStatusBadge(experiment.status)}
              <CardDescription
                className="text-xs sm:text-sm leading-relaxed overflow-hidden"
                style={{
                  display: '-webkit-box',
                  WebkitLineClamp: 2,
                  WebkitBoxOrient: 'vertical'
                }}>
                {experiment.description}
              </CardDescription>
              <div className="flex items-center gap-2 flex-wrap">
                {isPublicCase && (
                  <Badge className="text-xs w-fit bg-cyan-100 text-cyan-700">
                    <Globe className="w-3 h-3 mr-1" />
                    <span className="hidden sm:inline">公共案例</span>
                    <span className="sm:hidden">公共</span>
                  </Badge>
                )}
                {experiment.version === 'basic' && experiment.structure_type && (
                  <Badge className={`text-xs w-fit ${getStructureTypeColor(experiment.structure_type)}`}>
                    {experiment.structure_type}
                  </Badge>
                )}
                {experiment.version === 'basic' && experiment.actor_count && (
                  <span className="text-xs text-gray-500">
                    {experiment.actor_count} 个 Agent
                  </span>
                )}
              </div>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="opacity-0 group-hover:opacity-100 transition-opacity h-8 w-8 flex-shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <MoreHorizontal className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleExperimentClick(experiment) }}>
                  <Eye className="w-4 h-4 mr-2" />
                  查看详情
                </DropdownMenuItem>
                {!isPublicCase && (
                  <DropdownMenuItem
                    className="text-red-600 focus:text-red-700 focus:bg-red-50"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleDeleteExperiment(experiment.id)
                    }}
                  >
                    <Trash2 className="w-4 h-4 mr-2" />
                    删除实验
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </CardHeader>
        <CardContent className="pt-0 px-0">
          <div className="space-y-2 sm:space-y-3">
            {/* 进度条 - 仅对Basic版本运行中的实验显示 */}
            {experiment.version === 'basic' && experiment.status === 'running' && experiment.expected_tick_count && (
              <div className="space-y-2 sm:space-y-3">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-600">进度</span>
                  <span className="font-medium">{progress.toFixed(1)}%</span>
                </div>
                <Progress value={progress} className="h-2" />
                <div className="text-xs text-gray-500">
                  {experiment.tick_count} / {experiment.expected_tick_count} Ticks
                </div>
              </div>
            )}

            {/* 时间信息 */}
            <div className="flex items-center text-xs sm:text-sm text-gray-600">
              <Calendar className="w-3 h-3 sm:w-4 sm:h-4 mr-1 text-gray-400" />
              <span>创建于 {formatDate(experiment.created_at)}</span>
            </div>

            {/* 最后修改时间 */}
            <div className="flex items-center text-xs sm:text-sm text-gray-500">
              <Clock className="w-3 h-3 sm:w-4 sm:h-4 mr-1 text-gray-400" />
              <span>更新于 {formatDate(experiment.last_modified)}</span>
            </div>

            {/* 错误信息 */}
            {experiment.error && (
              <div className="bg-red-50 border border-red-200 rounded-md p-2">
                <div className="flex items-center text-red-700 text-sm">
                  <AlertCircle className="w-4 h-4 mr-1" />
                  <span className="font-medium">错误:</span>
                </div>
                <p
                  className="text-red-600 text-xs mt-1 overflow-hidden"
                  style={{
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical'
                  }}>
                  {experiment.error}
                </p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    )
  }

  // 如果正在加载
  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center space-y-3 sm:space-y-4 p-4">
          <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-600" />
          <p className="text-gray-600 text-sm sm:text-base">正在加载实验列表...</p>
        </div>
      </div>
    )
  }

  // 如果加载失败
  if (error) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center space-y-3 sm:space-y-4 max-w-md p-4">
          <AlertCircle className="w-12 h-12 sm:w-16 sm:h-16 mx-auto text-red-500" />
          <h3 className="text-base sm:text-lg font-semibold text-gray-900">加载失败</h3>
          <p className="text-gray-600 text-sm sm:text-base">{error}</p>
          <Button onClick={loadExperiments} className="mt-4 text-sm sm:text-base">
            <Loader2 className="w-4 h-4 mr-2" />
            重试
          </Button>
        </div>
      </div>
    )
  }

  const allExperiments = getFilteredExperiments()
  const draftExperiments = getFilteredExperiments('draft')
  const runningExperiments = getFilteredExperiments('running')
  const pausedExperiments = getFilteredExperiments('paused')
  const completedExperiments = getFilteredExperiments('completed')

  return (
    <div className="min-h-screen bg-white">
      <div className="max-w-none mx-auto p-3 sm:p-4 md:p-6 space-y-4 sm:space-y-6 md:space-y-8">
        {/* 统一的页面头部 */}
        <div className="space-y-4 sm:space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-2 sm:space-y-3">
              <h1 className="text-2xl sm:text-3xl font-bold bg-black bg-clip-text text-transparent">
                实验管理
              </h1>
              <p className="text-muted-foreground text-base sm:text-lg">
                管理和监控您的{version === 'pro' ? 'Pro' : 'Basic'}版本实验项目
              </p>
            </div>
            <div className="flex items-center gap-3">
              {/* 版本切换按钮 */}
              <div className="inline-flex h-9 sm:h-10 items-center justify-center rounded-full bg-muted p-1 text-muted-foreground">
                <button
                  onClick={() => handleVersionChange('basic')}
                  disabled={version === 'basic'}
                  className={`inline-flex items-center justify-center whitespace-nowrap rounded-full px-3 sm:px-5 py-1.5 text-xs sm:text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-100
                    ${
                      version === 'basic'
                        ? 'bg-background text-foreground shadow-sm'
                        : 'hover:text-foreground'
                    }`}
                >
                  Basic版
                </button>
                <button
                  onClick={() => handleVersionChange('pro')}
                  disabled={version === 'pro'}
                  className={`inline-flex items-center justify-center whitespace-nowrap rounded-full px-3 sm:px-5 py-1.5 text-xs sm:text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-100
                    ${
                      version === 'pro'
                        ? 'bg-background text-foreground shadow-sm'
                        : 'hover:text-foreground'
                    }`}
                >
                  Pro版
                </button>
              </div>
            </div>
          </div>

          {/* 统一的搜索和操作栏 */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4">
            <div className="relative w-full sm:flex-1 sm:max-w-md">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
              <Input
                placeholder={version === 'pro' ? "搜索实验或项目名称..." : "搜索实验..."}
                value={version === 'pro' ? searchQuery : searchTerm}
                onChange={(e) => version === 'pro' ? setSearchQuery(e.target.value) : setSearchTerm(e.target.value)}
                className="pl-10 bg-white/50 backdrop-blur-sm border-gray-200 text-sm sm:text-base"
              />
            </div>

              </div>
        </div>

        {/* 统计面板 */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {/* 1. 柱状图 - 状态统计 */}
          <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-xl p-4 sm:p-6 border border-blue-100">
            <h3 className="text-base sm:text-lg font-semibold text-gray-800 mb-3 sm:mb-4 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 sm:w-5 sm:h-5 text-blue-600" />
              实验状态统计
            </h3>
            <div className="space-y-3">
              {(() => {
                const total = version === 'basic'
                  ? (Array.isArray(experiments) ? experiments.length : 0)
                  : displayItems.filter(item => !item.isEmpty).length;
                const stats = [
                  { label: '草稿', count: version === 'basic' ? draftExperiments.length : displayItems.filter(item => item.status === 'draft').length, color: 'bg-gray-500' },
                  { label: '运行中', count: version === 'basic' ? runningExperiments.length : displayItems.filter(item => item.status === 'running').length, color: 'bg-purple-500' },
                  { label: '已暂停', count: version === 'basic' ? pausedExperiments.length : displayItems.filter(item => item.status === 'paused').length, color: 'bg-yellow-500' },
                  { label: '已完成', count: version === 'basic' ? completedExperiments.length : displayItems.filter(item => item.status === 'completed').length, color: 'bg-green-500' }
                ];

                return stats.map(stat => (
                  <div key={stat.label} className="space-y-1">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-700">{stat.label}</span>
                      <span className="font-semibold text-gray-900">{stat.count}</span>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-2">
                      <div
                        className={`h-2 rounded-full ${stat.color} transition-all duration-500`}
                        style={{ width: total > 0 ? `${Math.max((stat.count / total) * 100, 2)}%` : '2%' }}
                      ></div>
                    </div>
                  </div>
                ));
              })()}
            </div>
            <div className="mt-4 sm:mt-6 pt-3 sm:pt-4 border-t border-blue-200">
              <div className="flex justify-between text-sm">
                <span className="text-xs sm:text-sm font-medium text-blue-700">总实验数</span>
                <span className="text-base sm:text-lg font-bold text-blue-600">
                  {version === 'basic'
                    ? (Array.isArray(experiments) ? experiments.length : 0)
                    : displayItems.filter(item => !item.isEmpty).length}
                </span>
              </div>
            </div>
          </div>

          {/* 2. 径向仪表盘 - 完成率 */}
          <div className="bg-gradient-to-br from-green-50 to-emerald-50 rounded-xl p-4 sm:p-6 border border-green-100">
            <h3 className="text-base sm:text-lg font-semibold text-gray-800 mb-3 sm:mb-4 flex items-center gap-2">
              <CheckCircle className="w-4 h-4 sm:w-5 sm:h-5 text-green-600" />
              实验完成度
            </h3>
            <div className="flex flex-col items-center mt-2">
              {/* 半圆形仪表盘 */}
              <div className="relative w-36 sm:w-44 h-18 sm:h-22 mb-3 sm:mb-4">
                <svg className="w-full h-full" viewBox="0 0 180 100">
                  <path
                    d="M 20 90 A 70 70 0 0 1 160 90"
                    fill="none"
                    stroke="#e5e7eb"
                    strokeWidth="14"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 20 90 A 70 70 0 0 1 160 90"
                    fill="none"
                    stroke="url(#gradient)"
                    strokeWidth="14"
                    strokeLinecap="round"
                    strokeDasharray={`${(() => {
                      const total = version === 'basic'
                        ? (Array.isArray(experiments) ? experiments.length : 0)
                        : displayItems.filter(item => !item.isEmpty).length;
                      const completed = version === 'basic'
                        ? completedExperiments.length
                        : displayItems.filter(item => item.status === 'completed').length;
                      const percentage = total > 0 ? (completed / total) * 100 : 0;
                      // 半圆周长约220，按百分比计算
                      return (percentage / 100) * 220;
                    })()} 220`}
                  />
                  <defs>
                    <linearGradient id="gradient" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#fbbf24" />
                      <stop offset="50%" stopColor="#a855f7" />
                      <stop offset="100%" stopColor="#22c55e" />
                    </linearGradient>
                  </defs>
                </svg>
                <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 mt-2">
                  <div className="text-center">
                    <div className="text-2xl sm:text-3xl font-bold text-gray-900">
                      {(() => {
                        const total = version === 'basic'
                          ? (Array.isArray(experiments) ? experiments.length : 0)
                          : displayItems.filter(item => !item.isEmpty).length;
                        const completed = version === 'basic'
                          ? completedExperiments.length
                          : displayItems.filter(item => item.status === 'completed').length;
                        return total > 0 ? `${Math.round((completed / total) * 100)}%` : '0%';
                      })()}
                    </div>
                    <div className="text-xs sm:text-sm text-gray-500">完成率</div>
                  </div>
                </div>
              </div>

              {/* 状态指标 */}
              <div className="grid grid-cols-2 gap-2 sm:gap-3 w-full mt-4 sm:mt-6">
                <div className="text-center p-2 sm:p-3 bg-white rounded-lg border border-green-200">
                  <div className="text-base sm:text-lg font-bold text-green-600">
                    {version === 'basic'
                      ? runningExperiments.length
                      : displayItems.filter(item => item.status === 'running').length}
                  </div>
                  <div className="text-xs text-gray-600">运行中</div>
                </div>
                <div className="text-center p-2 sm:p-3 bg-white rounded-lg border border-green-200">
                  <div className="text-base sm:text-lg font-bold text-blue-600">
                    {version === 'basic'
                      ? 0
                      : displayItems.filter(item => item.isEmpty).length}
                  </div>
                  <div className="text-xs text-gray-600">空项目</div>
                </div>
              </div>
            </div>
          </div>

          {/* 3. 热力图 - 时间活动 */}
          <div className="bg-gradient-to-br from-purple-50 to-pink-50 rounded-xl p-4 sm:p-6 border border-purple-100">
            <h3 className="text-base sm:text-lg font-semibold text-gray-800 mb-3 sm:mb-4 flex items-center gap-2">
              <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-purple-600" />
              近期活动热力
            </h3>
            <div className="space-y-2 sm:space-y-3">
              {(() => {
                const activities = [
                  {
                    label: '今日',
                    count: (() => {
                      const today = new Date().toISOString().split('T')[0];
                      return version === 'basic'
                        ? basicExperiments.filter(exp => exp.created_at.startsWith(today)).length
                        : displayItems.filter(item =>
                            !item.isEmpty &&
                            item.created_at &&
                            item.created_at.startsWith(today)
                          ).length;
                    })(),
                    intensity: 'high'
                  },
                  {
                    label: '昨日',
                    count: (() => {
                      const yesterday = new Date();
                      yesterday.setDate(yesterday.getDate() - 1);
                      const yesterdayStr = yesterday.toISOString().split('T')[0];
                      return version === 'basic'
                        ? basicExperiments.filter(exp => exp.created_at.startsWith(yesterdayStr)).length
                        : displayItems.filter(item =>
                            !item.isEmpty &&
                            item.created_at &&
                            item.created_at.startsWith(yesterdayStr)
                          ).length;
                    })(),
                    intensity: 'medium'
                  },
                  {
                    label: '本周',
                    count: (() => {
                      const weekAgo = new Date();
                      weekAgo.setDate(weekAgo.getDate() - 7);
                      return version === 'basic'
                        ? basicExperiments.filter(exp => {
                            const expDate = new Date(exp.created_at);
                            return expDate >= weekAgo;
                          }).length
                        : displayItems.filter(item => {
                            if (item.isEmpty) return false;
                            const itemDate = new Date(item.created_at);
                            return itemDate >= weekAgo;
                          }).length;
                    })(),
                    intensity: 'high'
                  },
                  {
                    label: '本月',
                    count: (() => {
                      const monthAgo = new Date();
                      monthAgo.setMonth(monthAgo.getMonth() - 1);
                      return version === 'basic'
                        ? basicExperiments.filter(exp => {
                            const expDate = new Date(exp.created_at);
                            return expDate >= monthAgo;
                          }).length
                        : displayItems.filter(item => {
                            if (item.isEmpty) return false;
                            const itemDate = new Date(item.created_at);
                            return itemDate >= monthAgo;
                          }).length;
                    })(),
                    intensity: 'low'
                  }
                ];

                const getIntensityColor = (intensity: string, count: number) => {
                  if (count === 0) return 'bg-gray-300';
                  switch (intensity) {
                    case 'high': return 'bg-gradient-to-r from-purple-500 to-pink-500';
                    case 'medium': return 'bg-gradient-to-r from-purple-400 to-pink-400';
                    case 'low': return 'bg-gradient-to-r from-purple-300 to-pink-300';
                    default: return 'bg-gray-200';
                  }
                };

                return activities.map(activity => (
                  <div key={activity.label} className="flex items-center gap-3">
                    <span className="text-sm text-gray-700 w-12">{activity.label}</span>
                    <div className="flex-1 h-6 rounded-full overflow-hidden bg-gray-200">
                      <div
                        className={`h-full ${getIntensityColor(activity.intensity, activity.count)} transition-all duration-500`}
                        style={{ width: `${Math.max(Math.min(activity.count * 20, 100), 8)}%` }}
                      ></div>
                    </div>
                    <span className="text-sm font-semibold text-gray-900 w-8 text-right">{activity.count}</span>
                  </div>
                ));
              })()}
            </div>

            {/* 健康状态指示器 */}
          <div className="mt-4 sm:mt-6 pt-3 sm:pt-4 border-t border-purple-200">
              <div className="flex items-center justify-between">
                <span className="text-xs sm:text-sm font-medium text-purple-700 font-medium">项目健康度</span>
                <div className="flex items-center gap-2">
                  <div className={`w-2 h-2 rounded-full ${
                    (() => {
                      const total = version === 'basic'
                        ? (Array.isArray(experiments) ? experiments.length : 0)
                        : displayItems.filter(item => !item.isEmpty).length;
                      const completed = version === 'basic'
                        ? completedExperiments.length
                        : displayItems.filter(item => item.status === 'completed').length;
                      const running = version === 'basic'
                        ? runningExperiments.length
                        : displayItems.filter(item => item.status === 'running').length;

                      if (total === 0) return 'bg-gray-400';
                      const activeRate = ((completed + running) / total) * 100;
                      if (activeRate > 70) return 'bg-green-500 animate-pulse';
                      if (activeRate > 40) return 'bg-yellow-500';
                      return 'bg-red-500';
                    })()
                  }`}></div>
                  <span className="text-xs sm:text-sm font-medium text-purple-700">
                    {(() => {
                      const total = version === 'basic'
                        ? (Array.isArray(experiments) ? experiments.length : 0)
                        : displayItems.filter(item => !item.isEmpty).length;
                      const completed = version === 'basic'
                        ? completedExperiments.length
                        : displayItems.filter(item => item.status === 'completed').length;
                      const running = version === 'basic'
                        ? runningExperiments.length
                        : displayItems.filter(item => item.status === 'running').length;

                      if (total === 0) return '无数据';
                      const activeRate = ((completed + running) / total) * 100;
                      if (activeRate > 70) return '健康';
                      if (activeRate > 40) return '正常';
                      return '需关注';
                    })()}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 版本特定的内容区域 */}
        {version === 'pro' ? (
          // Pro版本：桌面端表格视图，手机端卡片视图
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border">
            {/* 表格头部 - 仅桌面端显示 */}
            <div className="hidden sm:block border-b">
              <div className="flex items-center h-16 px-4">
                <div className="w-10 flex items-center justify-center">
                  <Checkbox
                    checked={selectedProjects.length === displayItems.filter(item => !item.isEmpty).length && displayItems.filter(item => !item.isEmpty).length > 0}
                    onCheckedChange={() => handleSelectAll(selectedProjects.length === displayItems.filter(item => !item.isEmpty).length && displayItems.filter(item => !item.isEmpty).length > 0 ? false : true)}
                    aria-label="选择全部"
                    className="data-[state=checked]:bg-gray-800 data-[state=checked]:border-gray-800 data-[state=unchecked]:border-gray-800"
                  />
                </div>
                <div className="flex-1 grid grid-cols-12 gap-4 items-center">
                  <div className="col-span-3 text-sm font-medium text-muted-foreground uppercase tracking-wider text-left">{displayItems.some(item => item.isEmpty) ? '项目/实验名称' : '实验名称'}</div>
                  <div className="col-span-2 text-sm font-medium text-muted-foreground uppercase tracking-wider text-left">{displayItems.some(item => item.isEmpty) ? '类型' : '所属项目'}</div>
                  <div className="col-span-2 text-sm font-medium text-muted-foreground uppercase tracking-wider text-center">状态</div>
                  <div className="col-span-2 text-sm font-medium text-muted-foreground uppercase tracking-wider text-center">最后更新</div>
                  <div className="col-span-3 text-sm font-medium text-muted-foreground uppercase tracking-wider text-center">操作</div>
                </div>
              </div>
            </div>

            {/* 手机端选择全部 */}
            <div className="sm:hidden border-b px-4 py-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Checkbox
                    checked={selectedProjects.length === displayItems.filter(item => !item.isEmpty).length && displayItems.filter(item => !item.isEmpty).length > 0}
                    onCheckedChange={() => handleSelectAll(selectedProjects.length === displayItems.filter(item => !item.isEmpty).length && displayItems.filter(item => !item.isEmpty).length > 0 ? false : true)}
                    aria-label="选择全部"
                    className="data-[state=checked]:bg-gray-800 data-[state=checked]:border-gray-800 data-[state=unchecked]:border-gray-800"
                  />
                  <span className="text-sm font-medium text-gray-700">选择全部</span>
                </div>
                <span className="text-sm text-gray-500">
                  已选 {selectedProjects.length} / {displayItems.filter(item => !item.isEmpty).length}
                </span>
              </div>
            </div>

            {/* 空项目提示条 */}
            {displayItems.some(item => item.isEmpty) && (
              <div className="bg-blue-50 border-b border-blue-200 px-3 sm:px-4 py-2">
                <div className="flex items-center text-sm text-blue-700">
                  <FolderKanban className="w-4 h-4 mr-2 flex-shrink-0" />
                  <span className="text-xs sm:text-sm">💡 空项目虽然没有实验，但可能包含对话记录和实验资产，点击项目名称或蓝色按钮即可进入查看</span>
                </div>
              </div>
            )}

            {/* 表格内容或空状态 */}
            {displayItems.length === 0 ? (
              <div className="text-center py-12 sm:py-16">
                <div className="mx-auto w-20 h-20 sm:w-24 sm:h-24 bg-muted rounded-full flex items-center justify-center mb-4 sm:mb-6">
                  <FolderKanban className="w-10 h-10 sm:w-12 sm:h-12 text-muted-foreground" />
                </div>
                <h3 className="text-lg sm:text-xl font-semibold mb-2">
                  {searchQuery ? `未找到包含 "${searchQuery}" 的实验或项目` : '还没有任何Pro实验或项目'}
                </h3>
                <p className="text-muted-foreground text-sm sm:text-base mb-6">
                  {searchQuery ? '请尝试其他搜索关键词' : '在Pro项目的聊天中让AI创建实验吧！'}
                </p>
              </div>
            ) : (
              <>
                {/* 桌面端表格视图 */}
                <div className="hidden sm:block divide-y">
                  {paginatedDisplayItems.map((item) => (
                    <div
                      key={item.id}
                      className={`transition-colors ${!item.isEmpty && !selectedProjects.includes(item.id) ? 'hover:bg-muted/50' : ''}`}
                    >
                      <div className="flex items-center h-16 px-4">
                        <div className="w-10 flex items-center justify-center">
                          {!item.isEmpty ? (
                            <Checkbox
                              checked={selectedProjects.includes(item.id)}
                              onCheckedChange={(checked) => handleProjectSelect(item.id, checked as boolean)}
                              aria-label={`选择实验 ${item.name}`}
                              className="data-[state=checked]:bg-gray-800 data-[state=checked]:border-gray-800 data-[state=unchecked]:border-gray-800"
                            />
                          ) : (
                            <div className="w-4 h-4" />
                          )}
                        </div>

                        <div className="flex-1 grid grid-cols-12 gap-4 items-center">
                          {/* 项目/实验名称 */}
                          <div className="col-span-3">
                            {item.isEmpty ? (
                              <button
                                onClick={() => handleProjectClick(item)}
                                className="text-left text-base font-semibold text-foreground transition-colors hover:text-primary hover:underline truncate flex-1 cursor-pointer w-full"
                                title={`点击进入项目 "${item.name}"`}
                              >
                                <div className="flex items-center gap-2">
                                  <FolderKanban className="w-4 h-4 text-muted-foreground" />
                                  {item.name}
                                  <div className="w-3 h-3 rounded-full bg-blue-500 flex items-center justify-center">
                                    <svg className="w-2 h-2 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M9 5l7 7-7 7" />
                                    </svg>
                                  </div>
                                </div>
                              </button>
                            ) : (
                              <button
                                onClick={() => handleExperimentClick(item)}
                                className="text-left text-base font-semibold text-foreground transition-colors hover:text-primary hover:underline truncate flex-1 cursor-pointer w-full"
                                title={item.name}
                              >
                                <div className="flex items-center gap-2">
                                  <Code className="w-4 h-4 text-muted-foreground" />
                                  {item.name}
                                </div>
                              </button>
                            )}
                          </div>

                          {/* 类型/所属项目 */}
                          <div className="col-span-2 text-sm text-muted-foreground text-left">
                            <div className="flex items-center gap-2">
                              {item.isEmpty ? (
                                <>
                                  <FolderKanban className="w-4 h-4 flex-shrink-0" />
                                  <span>空项目</span>
                                </>
                              ) : (
                                <>
                                  <FolderKanban className="w-4 h-4 flex-shrink-0" />
                                  <span className="truncate" title={item.projectName}>
                                    {item.projectName}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          {/* 状态 */}
                          <div className="col-span-2 flex justify-center">
                            {getStatusBadge(item.status, item.isEmpty)}
                          </div>

                          {/* 最后更新时间 */}
                          <div className="col-span-2 text-sm text-muted-foreground flex items-center justify-center gap-2">
                            <Clock className="w-4 h-4 flex-shrink-0" />
                            <span className="truncate text-center">
                              {formatDateTime(item.created_at)}
                            </span>
                          </div>

                          {/* 操作按钮 */}
                          <div className="col-span-3 flex justify-center gap-1">
                            {item.isEmpty ? (
                              // 空项目有进入项目和删除项目两个按钮
                              <>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 w-8 hover:bg-blue-50"
                                  onClick={() => handleProjectClick(item)}
                                  title="进入项目查看对话记录和资产"
                                >
                                  <FolderKanban className="w-4 h-4 text-blue-600" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 w-8 hover:bg-orange-50"
                                  onClick={() => handleDeleteEmptyProject(item)}
                                  disabled={isDeletingProject}
                                  title="删除空项目"
                                >
                                  {isDeletingProject ? (
                                    <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
                                  ) : (
                                    <Trash2 className="w-4 h-4 text-orange-600" />
                                  )}
                                </Button>
                              </>
                            ) : (
                              // 有实验的项目显示完整操作按钮
                              <>
                                {/* 导出实验按钮 */}
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 w-8 hover:bg-gray-100"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleExportExperiment(item)
                                  }}
                                  disabled={isExportingExperiment}
                                  title="导出当前实验"
                                >
                                  {isExportingExperiment ? (
                                    <Loader2 className="w-4 h-4 animate-spin text-gray-600" />
                                  ) : (
                                    <Download className="w-4 h-4 text-gray-600" />
                                  )}
                                </Button>

                                {/* 导出项目按钮 */}
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 w-8 hover:bg-gray-100"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleExportProject(item)
                                  }}
                                  disabled={isExportingProject}
                                  title="导出项目数据"
                                >
                                  {isExportingProject ? (
                                    <Loader2 className="w-4 h-4 animate-spin text-gray-600" />
                                  ) : (
                                    <FolderOutput className="w-4 h-4 text-gray-600" />
                                  )}
                                </Button>

                                {/* 导出实验记录本按钮 */}
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 w-8 hover:bg-gray-100"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleExportNotebook(item)
                                  }}
                                  disabled={isExportingNotebook}
                                  title="导出实验记录本"
                                >
                                  {isExportingNotebook ? (
                                    <Loader2 className="w-4 h-4 animate-spin text-gray-600" />
                                  ) : (
                                    <BookOpen className="w-4 h-4 text-gray-600" />
                                  )}
                                </Button>

                                {/* 删除实验按钮 */}
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 w-8 hover:bg-red-50"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    setShowSingleDeleteConfirm(true)
                                    setProjectToDelete(item.id)
                                  }}
                                  title="删除当前实验"
                                >
                                  <Trash2 className="w-4 h-4 text-red-600" />
                                </Button>

                                {/* 删除项目按钮 */}
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 w-8 hover:bg-orange-50"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleDeleteProject(item)
                                  }}
                                  disabled={isDeletingProject}
                                  title="删除整个项目及其所有实验"
                                >
                                  {isDeletingProject ? (
                                    <Loader2 className="w-4 h-4 animate-spin text-orange-600" />
                                  ) : (
                                    <FolderKanban className="w-4 h-4 text-orange-600" />
                                  )}
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* 手机端卡片视图 */}
                <div className="sm:hidden divide-y">
                  {paginatedDisplayItems.map((item) => (
                    <div key={item.id} className="p-4 bg-white border-gray-200">
                      <div className="space-y-3">
                        {/* 头部：选择框 + 名称 + 状态 */}
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 flex-1">
                            {!item.isEmpty && (
                              <Checkbox
                                checked={selectedProjects.includes(item.id)}
                                onCheckedChange={(checked) => handleProjectSelect(item.id, checked as boolean)}
                                aria-label={`选择实验 ${item.name}`}
                                className="data-[state=checked]:bg-gray-800 data-[state=checked]:border-gray-800 data-[state=unchecked]:border-gray-800"
                              />
                            )}
                            <div className="flex-1 min-w-0">
                              {item.isEmpty ? (
                                <button
                                  onClick={() => handleProjectClick(item)}
                                  className="text-left font-semibold text-base sm:text-lg text-foreground transition-colors hover:text-primary hover:underline"
                                  title={`点击进入项目 "${item.name}"`}
                                >
                                  <div className="flex items-center gap-2">
                                    <FolderKanban className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                                    <span className="truncate">{item.name}</span>
                                    <div className="w-3 h-3 rounded-full bg-blue-500 flex items-center justify-center flex-shrink-0">
                                      <svg className="w-2 h-2 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M9 5l7 7-7 7" />
                                      </svg>
                                    </div>
                                  </div>
                                </button>
                              ) : (
                                <button
                                  onClick={() => handleExperimentClick(item)}
                                  className="text-left font-semibold text-base sm:text-lg text-foreground transition-colors hover:text-primary hover:underline"
                                  title={item.name}
                                >
                                  <div className="flex items-center gap-2">
                                    <Code className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                                    <span className="truncate">{item.name}</span>
                                  </div>
                                </button>
                              )}
                              <div className="flex items-center gap-2 mt-1">
                                {getStatusBadge(item.status, item.isEmpty)}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* 详细信息 */}
                        <div className="space-y-2 text-sm">
                          {!item.isEmpty && (
                            <div className="flex items-center gap-2 text-muted-foreground">
                              <FolderKanban className="w-4 h-4 flex-shrink-0" />
                              <span className="truncate">项目：{item.projectName}</span>
                            </div>
                          )}
                          <div className="flex items-center gap-2 text-muted-foreground">
                            <Clock className="w-4 h-4 flex-shrink-0" />
                            <span>{formatDateTime(item.created_at)}</span>
                          </div>
                        </div>

                        {/* 操作按钮 */}
                        <div className="flex flex-wrap gap-2 pt-2 border-t border-gray-100">
                          {item.isEmpty ? (
                            // 空项目按钮
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 px-3 hover:bg-blue-50 text-blue-600 flex items-center gap-1"
                                onClick={() => handleProjectClick(item)}
                              >
                                <FolderKanban className="w-4 h-4" />
                                <span className="text-xs">进入项目</span>
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 px-3 hover:bg-orange-50 text-orange-600 flex items-center gap-1"
                                onClick={() => handleDeleteEmptyProject(item)}
                                disabled={isDeletingProject}
                              >
                                {isDeletingProject ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <Trash2 className="w-4 h-4" />
                                )}
                                <span className="text-xs">删除</span>
                              </Button>
                            </>
                          ) : (
                            // 实验操作按钮
                            <>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 px-2 hover:bg-gray-100 text-gray-600 flex items-center gap-1"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleExportExperiment(item)
                                }}
                                disabled={isExportingExperiment}
                              >
                                {isExportingExperiment ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <Download className="w-4 h-4" />
                                )}
                                <span className="text-xs">导出</span>
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 px-2 hover:bg-gray-100 text-gray-600 flex items-center gap-1"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleExportProject(item)
                                }}
                                disabled={isExportingProject}
                              >
                                {isExportingProject ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <FolderOutput className="w-4 h-4" />
                                )}
                                <span className="text-xs">项目</span>
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 px-2 hover:bg-gray-100 text-gray-600 flex items-center gap-1"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleExportNotebook(item)
                                }}
                                disabled={isExportingNotebook}
                              >
                                {isExportingNotebook ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <BookOpen className="w-4 h-4" />
                                )}
                                <span className="text-xs">记录</span>
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 px-2 hover:bg-red-50 text-red-600 flex items-center gap-1"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setShowSingleDeleteConfirm(true)
                                  setProjectToDelete(item.id)
                                }}
                              >
                                <Trash2 className="w-4 h-4" />
                                <span className="text-xs">删除实验</span>
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 px-2 hover:bg-orange-50 text-orange-600 flex items-center gap-1"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleDeleteProject(item)
                                }}
                                disabled={isDeletingProject}
                              >
                                {isDeletingProject ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <FolderKanban className="w-4 h-4" />
                                )}
                                <span className="text-xs">删除项目</span>
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* 底部操作栏 - 选择实验时显示 */}
            {selectedProjects.length > 0 && displayItems.filter(item => !item.isEmpty).length > 0 && (
              <div className="border-t p-3 sm:p-4 bg-muted/30">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <span className="text-sm text-muted-foreground">
                    已选择 {selectedProjects.length} 个实验
                  </span>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={handleDeleteSelected}
                    className="flex items-center gap-2 text-sm sm:text-base w-full sm:w-auto"
                  >
                    <Trash2 className="w-4 h-4" />
                    删除选中的实验
                  </Button>
                </div>
              </div>
            )}

              {/* 分页导航 */}
              {displayItems.length > 0 && (
                <div className="border-t p-3 sm:p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
                      <span className="text-sm text-muted-foreground">
                        显示 {startIndex + 1}-{Math.min(endIndex, displayItems.length)} 共 {displayItems.length} 个项目/实验
                      </span>

                      {/* 每页显示数量选择器 */}
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-muted-foreground hidden sm:inline">每页显示:</span>
                        <Select value={itemsPerPage.toString()} onValueChange={(value) => setItemsPerPage(Number(value))}>
                          <SelectTrigger className="w-16 sm:w-20 h-8 text-sm">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="10">10</SelectItem>
                            <SelectItem value="20">20</SelectItem>
                            <SelectItem value="30">30</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* 页码导航 */}
                    <div className="flex flex-col items-center gap-3">
                      {totalPages > 1 && (
                        <div className="flex items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setCurrentPage(currentPage - 1)}
                            disabled={currentPage === 1}
                            className="flex items-center gap-1 px-2 sm:px-3 text-xs sm:text-sm"
                          >
                            <ChevronLeft className="w-3 h-3 sm:w-4 sm:h-4" />
                            <span className="hidden sm:inline">上一页</span>
                          </Button>

                          <div className="flex items-center gap-1 text-xs sm:text-sm text-gray-600">
                            {(() => {
                              // 手机端简化页码显示
                              if (totalPages > 5) {
                                return (
                                  <>
                                    <button
                                      onClick={() => setCurrentPage(1)}
                                      className={`px-1 sm:mx-1 ${
                                        currentPage === 1
                                          ? 'text-blue-600 font-semibold'
                                          : 'text-gray-600 hover:text-blue-600 underline'
                                      }`}
                                    >
                                      1
                                    </button>
                                    {currentPage > 3 && <span className="px-1 text-gray-400">...</span>}
                                    {currentPage > 2 && currentPage < totalPages - 1 && (
                                      <button
                                        onClick={() => setCurrentPage(currentPage)}
                                        className="px-1 sm:mx-1 text-blue-600 font-semibold"
                                      >
                                        {currentPage}
                                      </button>
                                    )}
                                    {currentPage < totalPages - 2 && <span className="px-1 text-gray-400">...</span>}
                                    <button
                                      onClick={() => setCurrentPage(totalPages)}
                                      className={`px-1 sm:mx-1 ${
                                        currentPage === totalPages
                                          ? 'text-blue-600 font-semibold'
                                          : 'text-gray-600 hover:text-blue-600 underline'
                                      }`}
                                    >
                                      {totalPages}
                                    </button>
                                  </>
                                )
                              } else {
                                // 桌面端完整页码显示
                                return Array.from({ length: totalPages }, (_, i) => i + 1).map((page, index) => (
                                  <span key={page}>
                                    <button
                                      onClick={() => setCurrentPage(page)}
                                      className={`mx-1 ${
                                        currentPage === page
                                          ? 'text-blue-600 font-semibold'
                                          : 'text-gray-600 hover:text-blue-600 underline'
                                      }`}
                                    >
                                      {page}
                                    </button>
                                    {index < totalPages - 1 && <span className="mx-1">,</span>}
                                  </span>
                                ))
                              }
                            })()}
                          </div>

                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setCurrentPage(currentPage + 1)}
                            disabled={currentPage === totalPages}
                            className="flex items-center gap-1 px-2 sm:px-3 text-xs sm:text-sm"
                          >
                            <span className="hidden sm:inline">下一页</span>
                            <ChevronRight className="w-3 h-3 sm:w-4 sm:h-4" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
          </div>
        ) : (
          // Basic版本：标签页视图
          <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4 sm:space-y-6">
            <TabsContent value="all" className="space-y-4 sm:space-y-6">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                <h2 className="text-lg sm:text-xl font-semibold">所有实验 ({allExperiments.length})</h2>
              </div>
              <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 w-full">
                {allExperiments.map((experiment) => (
                  <ExperimentCard key={experiment.id} experiment={experiment} />
                ))}
              </div>
              {allExperiments.length === 0 && (
                <div className="text-center py-12 sm:py-16">
                  <FileText className="w-12 h-12 sm:w-16 sm:h-16 mx-auto text-gray-300 mb-3 sm:mb-4" />
                  <h3 className="text-base sm:text-lg font-semibold text-gray-900 mb-2">
                    暂无Basic版本实验
                  </h3>
                  <p className="text-sm sm:text-base text-gray-600">开始创建您的第一个Basic版本实验吧</p>
                </div>
              )}
            </TabsContent>

            <TabsContent value="draft" className="space-y-4 sm:space-y-6">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                <h2 className="text-lg sm:text-xl font-semibold">草稿实验 ({draftExperiments.length})</h2>
                <Link href="/dashboard">
                  <Button className="bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700 text-sm sm:text-base">
                    <Plus className="w-4 h-4 mr-2" />
                    新建实验
                  </Button>
                </Link>
              </div>
              <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {draftExperiments.map((experiment) => (
                  <ExperimentCard key={experiment.id} experiment={experiment} />
                ))}
              </div>
              {draftExperiments.length === 0 && (
                <div className="text-center py-12 sm:py-16">
                  <FileText className="w-12 h-12 sm:w-16 sm:h-16 mx-auto text-gray-300 mb-3 sm:mb-4" />
                  <h3 className="text-base sm:text-lg font-semibold text-gray-900 mb-2">暂无草稿实验</h3>
                  <p className="text-sm sm:text-base text-gray-600">所有实验都已启动或完成</p>
                </div>
              )}
            </TabsContent>

            <TabsContent value="running" className="space-y-4 sm:space-y-6">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                <h2 className="text-lg sm:text-xl font-semibold">正在运行的实验 ({runningExperiments.length})</h2>
                <Button variant="outline" className="bg-white/50 backdrop-blur-sm text-sm sm:text-base">
                  <Activity className="w-4 h-4 mr-2" />
                  监控面板
                </Button>
              </div>
              <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {runningExperiments.map((experiment) => (
                  <ExperimentCard key={experiment.id} experiment={experiment} />
                ))}
              </div>
              {runningExperiments.length === 0 && (
                <div className="text-center py-12 sm:py-16">
                  <Activity className="w-12 h-12 sm:w-16 sm:h-16 mx-auto text-gray-300 mb-3 sm:mb-4" />
                  <h3 className="text-base sm:text-lg font-semibold text-gray-900 mb-2">暂无运行中的实验</h3>
                  <p className="text-sm sm:text-base text-gray-600">启动一个实验来查看运行状态</p>
                </div>
              )}
            </TabsContent>

            <TabsContent value="paused" className="space-y-4 sm:space-y-6">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                <h2 className="text-lg sm:text-xl font-semibold">已暂停的实验 ({pausedExperiments.length})</h2>
                <Button variant="outline" className="bg-white/50 backdrop-blur-sm text-sm sm:text-base">
                  <Play className="w-4 h-4 mr-2" />
                  批量恢复
                </Button>
              </div>
              <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {pausedExperiments.map((experiment) => (
                  <ExperimentCard key={experiment.id} experiment={experiment} />
                ))}
              </div>
              {pausedExperiments.length === 0 && (
                <div className="text-center py-12 sm:py-16">
                  <Pause className="w-12 h-12 sm:w-16 sm:h-16 mx-auto text-gray-300 mb-3 sm:mb-4" />
                  <h3 className="text-base sm:text-lg font-semibold text-gray-900 mb-2">暂无暂停的实验</h3>
                  <p className="text-sm sm:text-base text-gray-600">暂停的实验将在这里显示</p>
                </div>
              )}
            </TabsContent>

            <TabsContent value="completed" className="space-y-4 sm:space-y-6">
              <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                <h2 className="text-lg sm:text-xl font-semibold">已完成的实验 ({completedExperiments.length})</h2>
                <Button variant="outline" className="bg-white/50 backdrop-blur-sm text-sm sm:text-base">
                  <BarChart3 className="w-4 h-4 mr-2" />
                  查看报告
                </Button>
              </div>
              <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {completedExperiments.map((experiment) => (
                  <ExperimentCard key={experiment.id} experiment={experiment} />
                ))}
              </div>
              {completedExperiments.length === 0 && (
                <div className="text-center py-12 sm:py-16">
                  <CheckCircle className="w-12 h-12 sm:w-16 sm:h-16 mx-auto text-gray-300 mb-3 sm:mb-4" />
                  <h3 className="text-base sm:text-lg font-semibold text-gray-900 mb-2">暂无已完成的实验</h3>
                  <p className="text-sm sm:text-base text-gray-600">完成的实验将在这里显示</p>
                </div>
              )}
            </TabsContent>
          </Tabs>
        )}

        {/* Pro版本批量删除确认对话框 */}
        <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>确定要删除选中的实验吗？</AlertDialogTitle>
              <AlertDialogDescription>
                此操作无法撤销。将永久删除所选 {selectedProjects.length} 个实验及其相关数据。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction onClick={handleDeleteSelected} className="bg-destructive hover:bg-destructive/90">
                删除
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* 单个实验删除确认对话框 */}
        <AlertDialog open={showSingleDeleteConfirm} onOpenChange={setShowSingleDeleteConfirm}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>确定要删除此实验吗？</AlertDialogTitle>
              <AlertDialogDescription>
                此操作无法撤销。将永久删除实验及其所有相关数据。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction onClick={handleConfirmSingleDelete} className="bg-destructive hover:bg-destructive/90">
                删除
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  )
}