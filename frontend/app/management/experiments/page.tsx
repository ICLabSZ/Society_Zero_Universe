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
import apiClient from "@/app/dashboard/pro/lib/api-client"
import { createExperimentsAPI, type ExperimentSummary } from "@/app/dashboard/pro/lib/api/experiments"
import { ProjectService } from "@/app/dashboard/pro/lib/project-service"
import { apiPrefix } from "@/app/dashboard/pro/lib/api-client"

// Pro版本实验数据结构
interface ProExperimentSummary {
  experiment_id: string
  path: string
  metadata?: Record<string, unknown> | null
  project_id?: string
  project_name?: string
  real_status?: string // 真实的实验状态
}

// 统一的实验数据结构（Pro版本）
interface UnifiedExperiment {
  id: string
  name: string
  description: string
  created_at: string
  status: 'draft' | 'running' | 'paused' | 'completed' | 'failed' | 'unknown'
  last_modified?: string
  pro_experiment_id?: string
  pro_path?: string
  pro_metadata?: Record<string, unknown> | null
  project_id?: string
  project_name?: string
}

// 将Pro实验状态映射为统一状态格式
function mapProStatusToUnifiedStatus(proStatus: string): 'draft' | 'running' | 'paused' | 'completed' | 'failed' | 'unknown' {
  const statusMap: Record<string, 'draft' | 'running' | 'paused' | 'completed' | 'failed' | 'unknown'> = {
    'pending': 'draft',
    'running': 'running',
    'paused': 'paused',
    'completed': 'completed',
    'failed': 'failed',
    'draft': 'draft',
    'unknown': 'unknown'
  }

  const normalizedStatus = proStatus.toLowerCase()
  const mappedStatus = statusMap[normalizedStatus] || 'unknown'

  return mappedStatus
}

export default function ExpStatusManage() {
  const [activeTab, setActiveTab] = useState("all")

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

  const [isManagementMode, setIsManagementMode] = useState(true)
  const [experiments, setExperiments] = useState<UnifiedExperiment[]>([])
  const [proExperiments, setProExperiments] = useState<ProExperimentSummary[]>([])
  const [emptyProjects, setEmptyProjects] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  // 状态管理
  const [isLoadingDialog, setIsLoadingDialog] = useState(false)
  const [selectedProjects, setSelectedProjects] = useState<string[]>([])
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [searchQuery, setSearchQuery] = useState(searchTerm)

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

  // 加载Pro版本实验数据
  const loadProExperiments = async (): Promise<ProExperimentSummary[]> => {
    try {
      const experimentsAPI = createExperimentsAPI(apiClient)
      const result = await experimentsAPI.listExperiments()
      return result.experiments || []
    } catch (err: any) {
      console.error('加载Pro实验列表失败:', err)
      return []
    }
  }

  // 转换Pro实验为统一格式
  const convertProExperiments = (proExperiments: ProExperimentSummary[]): UnifiedExperiment[] => {
    return proExperiments.map(exp => ({
      id: exp.experiment_id,
      name: exp.metadata?.name as string || exp.experiment_id,
      description: exp.metadata?.description as string || '',
      created_at: exp.metadata?.created_at as string || new Date().toISOString(),
      status: exp.real_status ? mapProStatusToUnifiedStatus(exp.real_status) : 'unknown',
      last_modified: exp.metadata?.last_modified as string,
      pro_experiment_id: exp.experiment_id,
      pro_path: exp.path,
      pro_metadata: exp.metadata,
      project_id: exp.project_id,
      project_name: exp.project_name
    }))
  }

  // 加载所有实验数据
  const loadExperiments = async () => {
    setLoading(true)
    setError(null)

    try {
      // 加载Pro版本实验
      const proResult = await loadProExperiments()
      setProExperiments(proResult)

      // 转换为统一格式
      const convertedExperiments = convertProExperiments(proResult)
      setExperiments(convertedExperiments)

      console.log('Pro experiments loaded:', proResult.length)
    } catch (err: any) {
      console.error('加载实验列表失败:', err)
      setError('无法加载实验列表，请稍后重试')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadExperiments()
  }, [])

  // 保存搜索状态
  useEffect(() => {
    localStorage.setItem('experiment-management-search-term', searchTerm)
  }, [searchTerm])

  useEffect(() => {
    localStorage.setItem('experiment-management-current-page', currentPage.toString())
  }, [currentPage])

  useEffect(() => {
    localStorage.setItem('experiment-management-items-per-page', itemsPerPage.toString())
  }, [itemsPerPage])

  // 过滤实验
  const filteredExperiments = experiments.filter(exp => {
    const matchesSearch = exp.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         exp.description.toLowerCase().includes(searchQuery.toLowerCase())

    let matchesTab = true
    if (activeTab === 'running') {
      matchesTab = exp.status === 'running'
    } else if (activeTab === 'completed') {
      matchesTab = exp.status === 'completed'
    } else if (activeTab === 'paused') {
      matchesTab = exp.status === 'paused'
    } else if (activeTab === 'failed') {
      matchesTab = exp.status === 'failed'
    }

    return matchesSearch && matchesTab
  })

  // 分页
  const totalPages = Math.ceil(filteredExperiments.length / itemsPerPage)
  const paginatedExperiments = filteredExperiments.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  )

  // 状态标签
  const getStatusBadge = (status: string) => {
    const statusConfig = {
      running: { color: 'bg-blue-100 text-blue-800', label: '运行中', icon: Activity },
      completed: { color: 'bg-green-100 text-green-800', label: '已完成', icon: CheckCircle },
      paused: { color: 'bg-yellow-100 text-yellow-800', label: '已暂停', icon: Pause },
      failed: { color: 'bg-red-100 text-red-800', label: '失败', icon: AlertCircle },
      draft: { color: 'bg-gray-100 text-gray-800', label: '草稿', icon: FileText },
      unknown: { color: 'bg-gray-100 text-gray-800', label: '未知', icon: FileText }
    }

    const config = statusConfig[status as keyof typeof statusConfig] || statusConfig.unknown
    const Icon = config.icon

    return (
      <Badge className={config.color}>
        <Icon className="w-3 h-3 mr-1" />
        {config.label}
      </Badge>
    )
  }

  // 删除实验
  const handleDeleteExperiment = async (experimentId: string) => {
    setIsLoadingDialog(true)
    try {
      const experimentsAPI = createExperimentsAPI(apiClient)
      await experimentsAPI.deleteExperiment(experimentId)

      toast({
        title: "删除成功",
        description: "实验已成功删除",
      })

      await loadExperiments()
    } catch (error: any) {
      console.error('删除实验失败:', error)
      toast({
        title: "删除失败",
        description: error.message || "无法删除实验",
        variant: "destructive",
      })
    } finally {
      setIsLoadingDialog(false)
      setShowSingleDeleteConfirm(false)
      setProjectToDelete(null)
    }
  }

  // 进入实验运行页面
  const handleEnterExperiment = (experiment: UnifiedExperiment) => {
    router.push(`/dashboard/pro/experiment/running?experimentID=${experiment.id}`)
  }

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">实验管理</h1>
            <p className="text-gray-600 mt-1">管理和监控您的实验项目</p>
          </div>

          <div className="flex items-center space-x-4">
            <Link href="/dashboard">
              <Button variant="outline">
                <Plus className="w-4 h-4 mr-2" />
                创建新实验
              </Button>
            </Link>
          </div>
        </div>

        {/* Search and Filter */}
        <div className="flex flex-col sm:flex-row gap-4 mb-6">
          <div className="flex-1">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
              <Input
                placeholder="搜索实验名称或描述..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
          </div>

          <Select value={activeTab} onValueChange={setActiveTab}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="状态筛选" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部状态</SelectItem>
              <SelectItem value="running">运行中</SelectItem>
              <SelectItem value="completed">已完成</SelectItem>
              <SelectItem value="paused">已暂停</SelectItem>
              <SelectItem value="failed">失败</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Experiments List */}
        {loading ? (
          <div className="flex justify-center items-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
            <span className="ml-2 text-gray-600">加载中...</span>
          </div>
        ) : error ? (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <div className="flex items-center">
              <AlertCircle className="w-5 h-5 text-red-600 mr-2" />
              <span className="text-red-800">{error}</span>
            </div>
          </div>
        ) : (
          <>
            {paginatedExperiments.length === 0 ? (
              <div className="text-center py-12">
                <div className="text-gray-500">
                  <FileText className="w-12 h-12 mx-auto mb-4 opacity-50" />
                  <p className="text-lg">暂无实验</p>
                  <p className="text-sm mt-2">创建您的第一个实验开始探索</p>
                </div>
              </div>
            ) : (
              <div className="grid gap-6">
                {paginatedExperiments.map((experiment) => (
                  <Card key={experiment.id} className="hover:shadow-lg transition-shadow">
                    <CardHeader>
                      <div className="flex justify-between items-start">
                        <div className="flex-1">
                          <CardTitle className="text-xl">{experiment.name}</CardTitle>
                          <CardDescription className="mt-2">
                            {experiment.description || '暂无描述'}
                          </CardDescription>
                        </div>
                        <div className="flex items-center space-x-2 ml-4">
                          {getStatusBadge(experiment.status)}

                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm">
                                <MoreHorizontal className="w-4 h-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onClick={() => handleEnterExperiment(experiment)}
                              >
                                <Eye className="w-4 h-4 mr-2" />
                                查看详情
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => {
                                  setProjectToDelete(experiment.id)
                                  setShowSingleDeleteConfirm(true)
                                }}
                                className="text-red-600"
                              >
                                <Trash2 className="w-4 h-4 mr-2" />
                                删除实验
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent>
                      <div className="flex justify-between items-center">
                        <div className="text-sm text-gray-600">
                          <div className="flex items-center">
                            <Calendar className="w-4 h-4 mr-1" />
                            创建时间: {new Date(experiment.created_at).toLocaleDateString('zh-CN')}
                          </div>
                          {experiment.project_name && (
                            <div className="mt-1">
                              项目: {experiment.project_name}
                            </div>
                          )}
                        </div>

                        <Button
                          onClick={() => handleEnterExperiment(experiment)}
                          className="bg-blue-600 hover:bg-blue-700"
                        >
                          <Play className="w-4 h-4 mr-2" />
                          {experiment.status === 'running' ? '进入实验' : '开始实验'}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex justify-between items-center mt-6">
                <div className="text-sm text-gray-600">
                  显示 {((currentPage - 1) * itemsPerPage) + 1} - {Math.min(currentPage * itemsPerPage, filteredExperiments.length)}
                  共 {filteredExperiments.length} 个实验
                </div>

                <div className="flex items-center space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                    disabled={currentPage === 1}
                  >
                    <ChevronLeft className="w-4 h-4" />
                    上一页
                  </Button>

                  <span className="text-sm text-gray-600">
                    第 {currentPage} 页，共 {totalPages} 页
                  </span>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                    disabled={currentPage === totalPages}
                  >
                    下一页
                    <ChevronRight className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}

        {/* Delete Confirmation Dialog */}
        <AlertDialog open={showSingleDeleteConfirm} onOpenChange={setShowSingleDeleteConfirm}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>确认删除实验</AlertDialogTitle>
              <AlertDialogDescription>
                此操作不可恢复。实验数据将被永久删除。
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>取消</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => projectToDelete && handleDeleteExperiment(projectToDelete)}
                className="bg-red-600 hover:bg-red-700"
              >
                确认删除
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Loading Dialog */}
        {isLoadingDialog && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg p-6 flex flex-col items-center">
              <Loader2 className="w-8 h-8 animate-spin text-blue-600 mb-4" />
              <p className="text-gray-600">处理中...</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}