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
  Square,
  Eye,
  Edit,
  Trash2,
  Clock,
  CheckCircle,
  FileText,
  Calendar,
  User,
  MoreHorizontal,
  Plus,
  BarChart3,
  Filter,
  Search,
  Zap,
  Activity,
  Loader2,
  AlertCircle,
  Globe,
  PlusCircle,
  RefreshCw,
  Copy,
  Code,
} from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import Link from "next/link"
import { useRouter } from "next/navigation"
import apiClient from "@/app/dashboard/basic/lib/api/client"
import { TableBody, TableCell, TableRow } from "@/components/ui/table"
import { createExperimentsAPI, type ExperimentSummary } from "@/app/dashboard/pro/lib/api/experiments"
import { ProjectService } from "@/app/dashboard/pro/lib/project-service"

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
  const [searchTerm, setSearchTerm] = useState("")
  const [version, setVersion] = useState<'basic' | 'pro'>('basic')
  const [experiments, setExperiments] = useState<UnifiedExperiment[]>([])
  const [basicExperiments, setBasicExperiments] = useState<Experiment[]>([])
  const [proExperiments, setProExperiments] = useState<ProExperimentSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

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

  // 加载Pro版本实验数据
  const loadProExperiments = async (): Promise<ProExperimentSummary[]> => {
    try {
      // 使用Pro版本的项目服务
      const projectService = new ProjectService()
      const projects = await projectService.getProjects()

      const allProExperiments: ProExperimentSummary[] = []

      // 遍历每个项目，获取其中的实验
      for (const project of projects) {
        try {
          // 使用Pro版本的实验API，传递项目ID
          const experimentsAPI = createExperimentsAPI(project.id)
          const projectExperiments = await experimentsAPI.listExperiments()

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
        } catch (projectErr) {
          console.warn(`加载项目 ${project.id} 的实验失败:`, projectErr)
          // 继续处理其他项目
        }
      }

      console.log('Loaded pro experiments with real status:', allProExperiments)
      return allProExperiments
    } catch (err) {
      console.error('加载Pro实验列表失败:', err)
      return []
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
      const proData = await loadProExperiments()

      console.log('Basic experiments loaded:', basicData.length)
      console.log('Pro experiments loaded:', proData.length)

      // 同时更新状态和合并数据
      setBasicExperiments(basicData)
      setProExperiments(proData)

      // 合并实验数据 - 直接使用返回的数据，而不是依赖状态
      const merged = mergeExperiments(basicData, proData)

      // 根据选择的版本过滤
      const filtered = merged.filter(exp => exp.version === version)

      console.log('Filtered experiments for version', version, ':', filtered.length)
      setExperiments(filtered)
    } catch (err) {
      console.error('加载实验列表失败:', err)
      setError(err instanceof Error ? err.message : '加载实验列表失败')
      setExperiments([]) // 确保设置空数组而不是 undefined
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
      // 从当前实验列表中找到要删除的实验
      const experimentToDelete = experiments.find(exp => exp.id === experimentId)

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
    } catch (err) {
      console.error('删除实验失败:', err)
      // 在这里可以设置一个错误状态，并在UI中显示提示
      setError(err instanceof Error ? `删除失败: ${err.message}` : '删除实验失败')
    }
  }

  useEffect(() => {
    loadExperiments()
  }, [version]) // 当版本切换时重新加载

  // 确保组件挂载时立即加载数据
  useEffect(() => {
    if (experiments.length === 0 && !loading && !error) {
      loadExperiments()
    }
  }, []) // 只在组件挂载时执行一次

  // 处理实验点击
  const handleExperimentClick = (experiment: UnifiedExperiment) => {
    if (experiment.version === 'pro') {
      // Pro版本实验：跳转到Pro项目主界面（包含对话和驾驶舱）
      const projectId = experiment.pro_metadata?.project_id
      if (projectId) {
        // 跳转到项目主界面，携带实验ID参数和标识避免初始化对话框
        router.push(`/dashboard/pro/project/${projectId}?experimentId=${experiment.id}&existingProject=true`)
      } else {
        setError('无法确定Pro实验所属的项目')
      }
    } else {
      // Basic版本实验：跳转到Basic实验运行页面
      router.push(`/dashboard/basic/experiment/running?experimentID=${experiment.id}`)
    }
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

  // 获取状态徽章
  const getStatusBadge = (status: string) => {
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
        className="group hover:shadow-lg transition-all duration-300 border-0 shadow-md bg-gradient-to-br from-white to-gray-50/50 cursor-pointer hover:scale-[1.02] active:scale-[0.98]"
        onClick={() => handleExperimentClick(experiment)}
      >
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between">
            <div className="space-y-2 flex-1">
              <div className="flex items-center gap-2">
                <CardTitle
                  className="text-lg group-hover:text-blue-600 transition-colors leading-6 overflow-hidden"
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
                  className="text-xs px-2 py-1"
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
                className="text-sm leading-relaxed overflow-hidden"
                style={{
                  display: '-webkit-box',
                  WebkitLineClamp: 3,
                  WebkitBoxOrient: 'vertical'
                }}>
                {experiment.description}
              </CardDescription>
              <div className="flex items-center gap-2 flex-wrap">
                {isPublicCase && (
                  <Badge className="text-xs w-fit bg-cyan-100 text-cyan-700">
                    <Globe className="w-3 h-3 mr-1" />
                    公共案例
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
                  className="opacity-0 group-hover:opacity-100 transition-opacity"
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
                    删除
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="space-y-3">
            {/* 进度条 - 仅对Basic版本运行中的实验显示 */}
            {experiment.version === 'basic' && experiment.status === 'running' && experiment.expected_tick_count && (
              <div className="space-y-1">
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
            <div className="flex items-center text-sm text-gray-600">
              <Calendar className="w-4 h-4 mr-1 text-gray-400" />
              <span>创建于 {formatDate(experiment.created_at)}</span>
            </div>

            {/* 最后修改时间 */}
            <div className="flex items-center text-sm text-gray-500">
              <Clock className="w-4 h-4 mr-1 text-gray-400" />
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
        <div className="text-center space-y-4">
          <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-600" />
          <p className="text-gray-600">正在加载实验列表...</p>
        </div>
      </div>
    )
  }

  // 如果加载失败
  if (error) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-center space-y-4 max-w-md">
          <AlertCircle className="w-16 h-16 mx-auto text-red-500" />
          <h3 className="text-lg font-semibold text-gray-900">加载失败</h3>
          <p className="text-gray-600">{error}</p>
          <Button onClick={loadExperiments} className="mt-4">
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
      <div className="max-w-none mx-auto p-6 space-y-8">
        {/* Header */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-2">
              <h1 className="text-3xl font-bold bg-black bg-clip-text text-transparent">
                实验管理
              </h1>
              <p className="text-muted-foreground text-lg">
                管理和监控您的{version === 'pro' ? 'Pro' : 'Basic'}版本实验项目
              </p>
            </div>
            <div className="flex items-center gap-3">
              {/* 版本切换按钮 */}
              <div className="flex items-center gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-800">
                <Button
                  variant={version === 'basic' ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-8 text-sm"
                  onClick={() => setVersion('basic')}
                >
                  Basic
                </Button>
                <Button
                  variant={version === 'pro' ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-8 text-sm"
                  onClick={() => setVersion('pro')}
                >
                  Pro
                </Button>
              </div>
              <Button
                variant="outline"
                onClick={loadExperiments}
                disabled={loading}
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : (
                  <Activity className="w-4 h-4 mr-2" />
                )}
                刷新
              </Button>
              <Link href="/dashboard">
                <Button className="bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700 shadow-lg">
                  <Plus className="w-4 h-4 mr-2" />
                  新建实验
                </Button>
              </Link>
            </div>
          </div>

          {/* Search Bar */}
          <div className="flex items-center gap-4 max-w-md">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
              <Input
                placeholder="搜索实验..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 bg-white/50 backdrop-blur-sm border-gray-200"
              />
            </div>
            <Button variant="outline" size="icon" className="bg-white/50 backdrop-blur-sm">
              <Filter className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* 当前版本信息 */}
        <div className="flex items-center justify-between">
          <div className="text-sm text-muted-foreground">
            当前显示: <span className="font-medium text-foreground">{version === 'pro' ? 'Pro' : 'Basic'}版本</span>
            {' '}
            <span className="text-gray-400">|</span>
            {' '}
            共 <span className="font-medium text-foreground">{Array.isArray(experiments) ? experiments.length : 0}</span> 个实验
          </div>
          {version === 'pro' && (
            <div className="text-xs text-muted-foreground bg-blue-50 dark:bg-blue-900/20 px-3 py-1 rounded-full">
              Pro版本实验需要通过项目聊天创建
            </div>
          )}
        </div>

        {/* Stats Cards - 改为导航卡片 */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          <Card
            className="bg-gradient-to-r from-blue-500 to-blue-600 text-white border-0 cursor-pointer hover:from-blue-600 hover:to-blue-700 transition-all duration-300 hover:scale-105 hover:shadow-xl"
            onClick={() => setActiveTab("all")}
          >
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-blue-100 text-sm">全部实验</p>
                  <p className="text-2xl font-bold">{Array.isArray(experiments) ? experiments.length : 0}</p>
                </div>
                <Activity className="w-8 h-8 text-blue-200" />
              </div>
            </CardContent>
          </Card>
          <Card
            className="bg-gradient-to-r from-slate-500 to-slate-600 text-white border-0 cursor-pointer hover:from-slate-600 hover:to-slate-700 transition-all duration-300 hover:scale-105 hover:shadow-xl"
            onClick={() => setActiveTab("draft")}
          >
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-slate-100 text-sm">草稿</p>
                  <p className="text-2xl font-bold">{draftExperiments.length}</p>
                </div>
                <FileText className="w-8 h-8 text-slate-200" />
              </div>
            </CardContent>
          </Card>
          <Card
            className="bg-gradient-to-r from-purple-500 to-purple-600 text-white border-0 cursor-pointer hover:from-purple-600 hover:to-purple-700 transition-all duration-300 hover:scale-105 hover:shadow-xl"
            onClick={() => setActiveTab("running")}
          >
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-purple-100 text-sm">运行中</p>
                  <p className="text-2xl font-bold">{runningExperiments.length}</p>
                </div>
                <Play className="w-8 h-8 text-purple-200" />
              </div>
            </CardContent>
          </Card>
          <Card
            className="bg-gradient-to-r from-yellow-500 to-yellow-600 text-white border-0 cursor-pointer hover:from-yellow-600 hover:to-yellow-700 transition-all duration-300 hover:scale-105 hover:shadow-xl"
            onClick={() => setActiveTab("paused")}
          >
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-yellow-100 text-sm">已暂停</p>
                  <p className="text-2xl font-bold">{pausedExperiments.length}</p>
                </div>
                <Pause className="w-8 h-8 text-yellow-200" />
              </div>
            </CardContent>
          </Card>
          <Card
            className="bg-gradient-to-r from-green-500 to-green-600 text-white border-0 cursor-pointer hover:from-green-600 hover:to-green-700 transition-all duration-300 hover:scale-105 hover:shadow-xl"
            onClick={() => setActiveTab("completed")}
          >
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-green-100 text-sm">已完成</p>
                  <p className="text-2xl font-bold">{completedExperiments.length}</p>
                </div>
                <CheckCircle className="w-8 h-8 text-green-200" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsContent value="all" className="space-y-6">
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-semibold">所有实验 ({allExperiments.length})</h2>
              {/* <Button variant="outline" className="bg-white/50 backdrop-blur-sm">
                <BarChart3 className="w-4 h-4 mr-2" />
                总览报告
              </Button> */}
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 w-full">
              {allExperiments.map((experiment) => (
                <ExperimentCard key={experiment.id} experiment={experiment} />
              ))}
            </div>
            {allExperiments.length === 0 && (
              <div className="text-center py-16">
                <FileText className="w-16 h-16 mx-auto text-gray-300 mb-4" />
                <h3 className="text-lg font-semibold text-gray-900 mb-2">
                  暂无{version === 'pro' ? 'Pro' : 'Basic'}版本实验
                </h3>
                <p className="text-gray-600">
                  {version === 'pro'
                    ? '在Pro项目的聊天中让AI创建实验'
                    : '开始创建您的第一个Basic版本实验吧'
                  }
                </p>
              </div>
            )}
          </TabsContent>

          <TabsContent value="draft" className="space-y-6">
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-semibold">草稿实验 ({draftExperiments.length})</h2>
              <Link href="/dashboard">
                <Button className="bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700">
                  <Plus className="w-4 h-4 mr-2" />
                  新建实验
                </Button>
              </Link>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {draftExperiments.map((experiment) => (
                <ExperimentCard key={experiment.id} experiment={experiment} />
              ))}
            </div>
            {draftExperiments.length === 0 && (
              <div className="text-center py-16">
                <FileText className="w-16 h-16 mx-auto text-gray-300 mb-4" />
                <h3 className="text-lg font-semibold text-gray-900 mb-2">暂无草稿实验</h3>
                <p className="text-gray-600">所有实验都已启动或完成</p>
              </div>
            )}
          </TabsContent>

          <TabsContent value="running" className="space-y-6">
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-semibold">正在运行的实验 ({runningExperiments.length})</h2>
              <Button variant="outline" className="bg-white/50 backdrop-blur-sm">
                <Activity className="w-4 h-4 mr-2" />
                监控面板
              </Button>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {runningExperiments.map((experiment) => (
                <ExperimentCard key={experiment.id} experiment={experiment} />
              ))}
            </div>
            {runningExperiments.length === 0 && (
              <div className="text-center py-16">
                <Activity className="w-16 h-16 mx-auto text-gray-300 mb-4" />
                <h3 className="text-lg font-semibold text-gray-900 mb-2">暂无运行中的实验</h3>
                <p className="text-gray-600">启动一个实验来查看运行状态</p>
              </div>
            )}
          </TabsContent>

          <TabsContent value="paused" className="space-y-6">
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-semibold">已暂停的实验 ({pausedExperiments.length})</h2>
              <Button variant="outline" className="bg-white/50 backdrop-blur-sm">
                <Play className="w-4 h-4 mr-2" />
                批量恢复
              </Button>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {pausedExperiments.map((experiment) => (
                <ExperimentCard key={experiment.id} experiment={experiment} />
              ))}
            </div>
            {pausedExperiments.length === 0 && (
              <div className="text-center py-16">
                <Pause className="w-16 h-16 mx-auto text-gray-300 mb-4" />
                <h3 className="text-lg font-semibold text-gray-900 mb-2">暂无暂停的实验</h3>
                <p className="text-gray-600">暂停的实验将在这里显示</p>
              </div>
            )}
          </TabsContent>

          <TabsContent value="completed" className="space-y-6">
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-semibold">已完成的实验 ({completedExperiments.length})</h2>
              <Button variant="outline" className="bg-white/50 backdrop-blur-sm">
                <BarChart3 className="w-4 h-4 mr-2" />
                查看报告
              </Button>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {completedExperiments.map((experiment) => (
                <ExperimentCard key={experiment.id} experiment={experiment} />
              ))}
            </div>
            {completedExperiments.length === 0 && (
              <div className="text-center py-16">
                <CheckCircle className="w-16 h-16 mx-auto text-gray-300 mb-4" />
                <h3 className="text-lg font-semibold text-gray-900 mb-2">暂无已完成的实验</h3>
                <p className="text-gray-600">完成的实验将在这里显示</p>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
