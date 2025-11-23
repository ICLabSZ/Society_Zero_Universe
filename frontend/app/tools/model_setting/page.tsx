"use client"

import { useState, useEffect, Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Eye, EyeOff, Save, ExternalLink, Plus, Edit, Settings, Trash2 } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import axios from "axios"
import {
	listModels,
	createModel,
	updateModel,
	deleteModel,
	type ModelSummary,
	type ModelUpsertPayload,
} from "@/app/dashboard/pro/lib/api/models"

// 创建模型设置页面的专用API客户端
const createModelSettingClient = () => {
	const baseURL = "http://172.31.198.123:8000"
	const apiPrefix = "/api/pro"

	const client = axios.create({
		baseURL: baseURL + apiPrefix,
		timeout: 900000, // 与dashboard保持一致
		headers: {
			'Content-Type': 'application/json',
		},
		withCredentials: true, // 添加credentials支持
	})

	// 添加用户认证拦截器（与dashboard保持一致）
	client.interceptors.request.use((config) => {
		// 添加用户ID头用于身份验证
		if (typeof window !== "undefined") {
			const currentUser = sessionStorage.getItem("currentUser")
			if (currentUser) {
				try {
					const user = JSON.parse(currentUser)
					if (user.id) {
						config.headers["X-User-ID"] = user.id
					}
				} catch (error) {
					console.warn("Failed to parse user from sessionStorage:", error)
				}
			}
		}
		return config
	})

	return client
}

// 模型设置页面的专用API函数
const modelSettingClient = createModelSettingClient()

// Extend the imported ModelSummary type to include the API key
interface ModelSummaryWithKey extends ModelSummary {
  apiKey?: string | null;
}

// Transform backend response to frontend interface
function transformSummary(raw: any): ModelSummaryWithKey {
  const config = raw.config || {}
  return {
    modelId: raw.model_id,
    name: raw.name,
    type: raw.type,
    baseUrl: config.base_url || raw.base_url,
    model: config.model || raw.model,
    concurrency: config.concurrency ?? raw.concurrency ?? null,
    timeout: config.timeout ?? raw.timeout ?? null,
    metadata: config.metadata ?? raw.metadata ?? {},
    hasApiKey: Boolean(raw.has_api_key),
    apiKey: raw.api_key, // Pass the API key from the backend response
  }
}

// Transform frontend payload to backend format
function toApiPayload(payload: ModelUpsertPayload) {
  const apiPayload: any = {
    model_id: payload.modelId,
    name: payload.name,
    base_url: payload.baseUrl,
    model: payload.model,
    api_key: payload.apiKey === null ? null : payload.apiKey,
    concurrency: payload.concurrency,
    timeout: payload.timeout,
  }

  if (payload.providerType) {
    apiPayload.provider_type = payload.providerType
  }
  if (payload.apiVersion) {
    apiPayload.api_version = payload.apiVersion
  }
  if (payload.deploymentName) {
    apiPayload.deployment_name = payload.deploymentName
  }

  return apiPayload
}

// API functions for the model settings page
const modelSettingAPI = {
  listModels: async (): Promise<ModelSummaryWithKey[]> => {
    const resp = await modelSettingClient.get('/models')
    const data = Array.isArray(resp.data) ? resp.data : []
    return data.map(transformSummary)
  },

  createModel: async (payload: ModelUpsertPayload): Promise<ModelSummaryWithKey> => {
    const apiPayload = toApiPayload(payload)
    const resp = await modelSettingClient.post('/models', apiPayload)
    return transformSummary(resp.data)
  },

  updateModel: async (modelId: string, payload: ModelUpsertPayload): Promise<ModelSummaryWithKey> => {
    const apiPayload = toApiPayload(payload)
    const resp = await modelSettingClient.put(`/models/${encodeURIComponent(modelId)}`, apiPayload)
    return transformSummary(resp.data)
  },

  deleteModel: async (modelId: string): Promise<void> => {
    await modelSettingClient.delete(`/models/${encodeURIComponent(modelId)}`)
  }
}

// Model interface updated with image
interface Model {
  id: string
  name: string
  modelId?: string
  image?: string
  provider?: string
  model?: string
  apiKey?: string
  baseUrl?: string
  purchaseUrl?: string
}

// --- Static Data with Images and Corrected IDs ---
const initialProvidedModels: Model[] = [
  {
    id: "provided-1",
    name: "DeepSeek-V2",
    provider: "DeepSeek",
    modelId: "deepseek-v2",
    model: "deepseek-chat",
    baseUrl: "https://api.siliconflow.cn/v1",
    apiKey: "sk-hmcloyqlruxzstojwexnhzvjvxwuqmevkokdhvtryxmsuvow",
    image: "https://brandlogos.net/wp-content/uploads/2025/02/deepseek_logo_icon-logo_brandlogos.net_s5bgc-512x389.png",
  },
  {
    id: "provided-2",
    name: "Qwen3 30B MoE",
    provider: "Alibaba Cloud",
    modelId: "qwen3-30b-moe",
    model: "Qwen/Qwen3-30B",
    baseUrl: "https://api.siliconflow.cn/v1",
    apiKey: "sk-hmcloyqlruxzstojwexnhzvjvxwuqmevkokdhvtryxmsuvow",
    image: "https://img.alicdn.com/imgextra/i2/O1CN01Qta2HJ20Hu4u7BbWM_!!6000000006825-2-tps-1024-1024.png",
  },
  {
    id: "provided-3",
    name: "Llama3-70B-Instruct",
    provider: "Meta AI",
    modelId: "llama3-70b-instruct",
    model: "meta-llama/Llama-3.1-70B-Instruct",
    baseUrl: "https://api.siliconflow.cn/v1",
    apiKey: "sk-hmcloyqlruxzstojwexnhzvjvxwuqmevkokdhvtryxmsuvow",
    image: "https://i.pinimg.com/736x/95/d9/53/95d9534fab30d2a09cab60a9b2d65ec3.jpg",
  },
]

const initialPaidModels: Model[] = [
  { id: "paid-1", name: "GPT 5", provider: "OpenAI", image:"https://uxwing.com/wp-content/themes/uxwing/download/brands-and-social-media/openai-icon.png", model: "gpt-5", apiKey: "", baseUrl: "https://hk.uniapi.io/v1", purchaseUrl: "https://uniapi.ai/login?returnTo=%2Fdashboard" },
  { id: "paid-2", name: "GPT 5 Mini", provider: "OpenAI", image:"https://uxwing.com/wp-content/themes/uxwing/download/brands-and-social-media/openai-icon.png",model: "gpt-5-mini", apiKey: "", baseUrl: "https://hk.uniapi.io/v1", purchaseUrl: "https://uniapi.ai/login?returnTo=%2Fdashboard" },
  { id: "paid-3", name: "GPT-4o", provider: "OpenAI", image:"https://uxwing.com/wp-content/themes/uxwing/download/brands-and-social-media/openai-icon.png", model: "gpt-4o", apiKey: "", baseUrl: "https://hk.uniapi.io/v1", purchaseUrl: "https://uniapi.ai/login?returnTo=%2Fdashboard" },
  { id: "paid-4", name: "Gemini 2.5 Pro", provider: "Google", image:"https://upload.wikimedia.org/wikipedia/commons/thumb/1/1d/Google_Gemini_icon_2025.svg/1024px-Google_Gemini_icon_2025.svg.png", model: "gemini-2.5-pro", apiKey: "", baseUrl: "https://hk.uniapi.io/v1", purchaseUrl: "https://uniapi.ai/login?returnTo=%2Fdashboard" },
  { id: "paid-5", name: "DeepSeek-V3.2-Exp", provider: "DeepSeek", image:"https://brandlogos.net/wp-content/uploads/2025/02/deepseek_logo_icon-logo_brandlogos.net_s5bgc-512x389.png", model: "deepseek-v3.2-exp", apiKey: "", baseUrl: "https://api.deepseek.com/v1", purchaseUrl: "https://platform.deepseek.com/sign_in" },
  { id: "paid-6", name: "Qwen3-MAX", provider: "Alibaba", image:"https://img.alicdn.com/imgextra/i2/O1CN01Qta2HJ20Hu4u7BbWM_!!6000000006825-2-tps-1024-1024.png", model: "qwen3-max", apiKey: "", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", purchaseUrl: "https://account.aliyun.com/register/qr_register.htm?spm=a2c4g.11186623.0.0.25102562KQm021&oauth_callback=https%3A%2F%2Fbailian.console.aliyun.com%2F%3FapiKey%3D1" },
]

// --- Reusable ModelCard Component (Original Layout) ---
function ModelCard({
  model,
  isPaid,
  userModels,
  onSaveApiKey,
  cachedApiKey,
  onEditBaseUrl
}: {
  model: Model,
  isPaid: boolean,
  userModels: ModelSummaryWithKey[],
  onSaveApiKey?: (modelId: string, apiKey: string, modelData: Model) => void,
  cachedApiKey?: string | null,
  onEditBaseUrl?: (modelData: Model, currentBaseUrl: string) => void,
}) {
  const [apiKey, setApiKey] = useState("")
  const [isKeyVisible, setIsKeyVisible] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setIsKeyVisible(false)
    setApiKey("") // 默认不显示真实的API Key
  }, [model.id, cachedApiKey])

  const normalize = (val?: string) => (val || "").replace(/\s+/g, "").toLowerCase()
  const existingUserModel = userModels.find(um =>
    um.modelId !== "system_llm" && (
      normalize(um.model) === normalize(model.model) ||
      normalize(um.name) === normalize(model.name)
    )
  )

  const hasApiKey = existingUserModel?.hasApiKey || false
  const currentBaseUrl = existingUserModel?.baseUrl || model.baseUrl || ""
  const [isEditingBaseUrl, setIsEditingBaseUrl] = useState(false)
  const [tempBaseUrl, setTempBaseUrl] = useState(currentBaseUrl)

  // 修正maskedPlaceholder的逻辑
  const maskedPlaceholder = hasApiKey && !apiKey && !isKeyVisible

  const handleSave = async () => {
    if (saving) return
    setSaving(true)
    try {
      await onSaveApiKey?.(model.id, apiKey, model)
    } finally {
      setSaving(false)
    }
  }

  const handleEditBaseUrl = () => {
    setTempBaseUrl(currentBaseUrl)
    setIsEditingBaseUrl(true)
  }

  const handleSaveBaseUrl = async () => {
    if (onEditBaseUrl) {
      await onEditBaseUrl(model, tempBaseUrl)
    }
    setIsEditingBaseUrl(false)
  }

  const handleCancelBaseUrl = () => {
    setTempBaseUrl(currentBaseUrl)
    setIsEditingBaseUrl(false)
  }

  const handleRemove = async () => {
    // 调用父组件的保存函数，传入空字符串来移除API Key
    if (onSaveApiKey) {
      await onSaveApiKey(model.id, "", model)
    }
  }

  const cardClasses = `
    h-full flex flex-col justify-between rounded-xl
    bg-white/60 backdrop-blur-lg
    shadow-lg shadow-gray-500/10
    border border-gray-200/80
    transition-all duration-300
    hover:shadow-xl hover:shadow-gray-500/20 hover:border-gray-300 hover:-translate-y-1
  `;

  return (
    <Card className={cardClasses}>
      <div>
        <CardHeader className="flex flex-col items-center justify-center pt-3 sm:pt-6 pb-2 sm:pb-4 px-2 sm:px-0">
          {model.image ? (
            <img src={model.image} alt={model.provider} className="w-8 h-8 sm:w-12 sm:h-12 rounded-full mb-2 sm:mb-3 object-contain" />
          ) : (
            <div className="w-8 h-8 sm:w-12 sm:h-12 rounded-full mb-2 sm:mb-3 bg-gray-200" />
          )}
          <p className="text-xs sm:text-sm font-medium text-gray-600">{model.provider}</p>
        </CardHeader>
        
        <CardContent className="text-center py-1 sm:py-2 px-2 sm:px-0">
          <p className="text-sm sm:text-base font-bold text-gray-800 h-10 sm:h-12 sm:h-14 flex items-center justify-center">{model.name}</p>
        </CardContent>

          <CardContent className="pt-2 sm:pt-4 px-3 sm:px-0">
          <div className="space-y-2 sm:space-y-3">
            <div className="space-y-2">
              <Label htmlFor={`api-key-${model.id}`} className="text-xs font-medium text-gray-500 ml-2 sm:mx-4">API Key</Label>
              {isPaid ? (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-2 ml-2 sm:mx-4">
                    <div className="relative flex-1 sm:flex-auto">
                      <Input
                        id={`api-key-${model.id}`}
                        type="text"
                        value={isKeyVisible ? (apiKey || cachedApiKey || "") : (hasApiKey ? "••••••••" : (apiKey || ""))}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder={hasApiKey ? "已保存，点击眼睛查看" : "Enter your API Key"}
                        className="h-7 sm:h-8 text-xs pr-10 sm:w-full"
                        onFocus={() => {
                          if (hasApiKey && !apiKey && !isKeyVisible) {
                            setApiKey(cachedApiKey || "")
                          }
                        }}
                      />
                      <div className="absolute right-2 top-1/2 transform -translate-y-1/2">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 sm:h-7 sm:w-7 hover:bg-transparent p-0"
                          onClick={() => setIsKeyVisible(!isKeyVisible)}
                        >
                          {isKeyVisible ? <EyeOff className="h-2 w-2 sm:h-3 sm:w-3" /> : <Eye className="h-2 w-2 sm:h-3 sm:w-3" />}
                        </Button>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 sm:h-8 sm:h-9 w-7 sm:w-8 sm:w-9 flex-shrink-0"
                      onClick={handleRemove}
                      disabled={!hasApiKey}
                    >
                      <Trash2 className="h-3 w-3 sm:h-4 sm:h-4 sm:w-4 text-red-500" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 sm:h-8 sm:h-9 w-7 sm:w-8 sm:w-9 flex-shrink-0 border"
                      onClick={handleSave}
                      disabled={saving}
                    >
                      <Save className="h-3 w-3 sm:h-4 sm:h-4 sm:w-4 text-blue-600" />
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center text-xs text-gray-400 bg-gray-50 h-8 sm:h-9 rounded-md">
                  无需配置
                </div>
              )}
            </div>

            {isPaid && (
              <div className="space-y-1 sm:space-y-2">
                <Label className="text-xs font-medium text-gray-500 ml-2 sm:mx-4">Base URL</Label>
                <div className="flex items-center gap-2 ml-2 sm:mx-4">
                  <Input
                    value={isEditingBaseUrl ? tempBaseUrl : currentBaseUrl}
                    readOnly={!isEditingBaseUrl}
                    onChange={(e) => setTempBaseUrl(e.target.value)}
                    className={`h-6 sm:h-7 sm:h-8 text-xs sm:w-full ${!isEditingBaseUrl ? 'bg-gray-50' : ''}`}
                    placeholder="未设置"
                  />
                  {!isEditingBaseUrl ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 sm:h-7 sm:h-8 w-7 sm:w-7 sm:w-8 flex-shrink-0"
                      onClick={handleEditBaseUrl}
                    >
                      <Edit className="h-3 w-3 sm:h-3 w-3" />
                    </Button>
                  ) : (
                    <div className="flex gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 sm:h-7 sm:h-8 w-8 sm:w-10 sm:w-12 text-xs px-1"
                        onClick={handleCancelBaseUrl}
                        disabled={saving}
                      >
                        取消
                      </Button>
                      <Button
                        size="sm"
                        className="h-7 sm:h-7 sm:h-8 w-8 sm:w-10 sm:w-12 text-xs px-1"
                        onClick={handleSaveBaseUrl}
                        disabled={saving}
                      >
                        {saving ? "保存中" : "保存"}
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </div>

      <div>
        {isPaid && model.purchaseUrl && (
          <CardContent className="pt-1 sm:pt-2 px-3 sm:px-0 flex justify-center">
            <a href={model.purchaseUrl} target="_blank" rel="noopener noreferrer">
                <Button variant="secondary" className="w-32 sm:w-40 h-6 sm:h-8 sm:h-9 text-xs sm:text-sm">
                    <ExternalLink className="w-2 h-2 sm:w-3 sm:w-4 sm:h-3 sm:h-4 mr-1" />
                    <span className="hidden sm:inline">前往获取API Key</span>
                    <span className="sm:hidden">获取</span>
                </Button>
            </a>
          </CardContent>
        )}
      </div>
    </Card>
  )
}

// --- Add Model Card Component ---
function AddModelCard({
  onOpenDialog
}: {
  onOpenDialog: () => void
}) {
  const cardClasses = `
    h-full flex flex-col justify-between rounded-xl
    bg-white/60 backdrop-blur-lg
    shadow-lg shadow-gray-500/10
    border border-gray-200/80
    transition-all duration-300
    hover:shadow-xl hover:shadow-gray-500/20 hover:border-gray-300 hover:-translate-y-1
    cursor-pointer
    group
  `;

  return (
    <Card className={cardClasses} onClick={onOpenDialog}>
      <div className="flex flex-col items-center justify-center h-full min-h-[280px] sm:min-h-[320px] py-4 sm:py-6">
        {/* Plus Icon Circle */}
        <div className="w-12 h-12 sm:w-16 sm:h-16 rounded-full bg-gradient-to-br from-blue-50 to-blue-100 group-hover:from-blue-100 group-hover:to-blue-200 flex items-center justify-center mb-3 sm:mb-4 transition-all duration-300 group-hover:scale-110">
          <svg className="w-6 h-6 sm:w-8 sm:h-8 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
          </svg>
        </div>

        {/* Text Content */}
        <CardContent className="text-center py-0">
          <p className="text-base sm:text-lg font-bold text-gray-800 mb-2">新增自定义模型</p>
          <p className="text-xs sm:text-sm text-gray-600">添加任何兼容OpenAI API格式的模型</p>
        </CardContent>

        {/* Hover Hint */}
        <div className="mt-auto pt-3 sm:pt-4">
          <div className="text-xs text-gray-400 group-hover:text-blue-600 transition-colors duration-300">
            点击添加模型配置
          </div>
        </div>
      </div>
    </Card>
  )
}

// --- Add Model Dialog Component ---
function AddModelDialog({
  isOpen,
  onClose,
  onAddModel,
  userModels
}: {
  isOpen: boolean,
  onClose: () => void,
  onAddModel: (modelData: {
    modelId: string,
    name: string,
    baseUrl: string,
    apiKey: string,
  }) => Promise<void>,
  userModels: ModelSummaryWithKey[]
}) {
  const { toast } = useToast()
  const [formData, setFormData] = useState({
    modelId: '',
    name: '',
    baseUrl: '',
    apiKey: '',
  })
  const [isKeyVisible, setIsKeyVisible] = useState(false)
  const [saving, setSaving] = useState(false)

  const resetForm = () => {
    setFormData({
      modelId: '',
      name: '',
      baseUrl: '',
      apiKey: '',
    })
    setIsKeyVisible(false)
  }

  const handleClose = () => {
    resetForm()
    onClose()
  }

  const validateModelId = (modelId: string) => {
    const normalize = (val?: string) => (val || "").replace(/\s+/g, "").toLowerCase()
    const isDuplicate = userModels.some(um =>
      normalize(um.modelId) === normalize(modelId)
    )

    if (isDuplicate) {
      return '该模型ID已存在，请使用不同的ID'
    }
    if (!modelId.trim()) {
      return '模型ID不能为空'
    }
    return null
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    const validationError = validateModelId(formData.modelId)
    if (validationError) {
      toast({
        title: "验证失败",
        description: validationError,
        variant: "destructive",
      })
      return
    }

    if (!formData.baseUrl.trim()) {
      toast({
        title: "验证失败",
        description: "Base URL不能为空",
        variant: "destructive",
      })
      return
    }

    if (!formData.apiKey.trim()) {
      toast({
        title: "验证失败",
        description: "API Key不能为空",
        variant: "destructive",
      })
      return
    }

    setSaving(true)
    try {
      await onAddModel({
        modelId: formData.modelId.trim(),
        name: formData.name.trim() || formData.modelId.trim(),
        baseUrl: formData.baseUrl.trim(),
        apiKey: formData.apiKey.trim(),
      })
      handleClose()
    } catch (error) {
      console.error("添加模型失败:", error)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>新增自定义模型</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="model-id" className="flex items-center gap-1">
              模型ID <span className="text-red-500">*</span>
            </Label>
            <Input
              id="model-id"
              value={formData.modelId}
              onChange={(e) => setFormData(prev => ({ ...prev, modelId: e.target.value }))}
              placeholder="例如: gpt-4-custom"
              required
            />
            <p className="text-xs text-gray-500">
              模型的唯一标识符，不能与现有模型重复
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="model-name">显示名称</Label>
            <Input
              id="model-name"
              value={formData.name}
              onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
              placeholder="留空则使用模型ID作为显示名称"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="base-url" className="flex items-center gap-1">
              Base URL <span className="text-red-500">*</span>
            </Label>
            <Input
              id="base-url"
              value={formData.baseUrl}
              onChange={(e) => setFormData(prev => ({ ...prev, baseUrl: e.target.value }))}
              placeholder="例如: https://api.openai.com/v1"
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="api-key" className="flex items-center gap-1">
              API Key <span className="text-red-500">*</span>
            </Label>
            <div className="flex items-center gap-2">
              <Input
                id="api-key"
                type={isKeyVisible ? "text" : "password"}
                value={formData.apiKey}
                onChange={(e) => setFormData(prev => ({ ...prev, apiKey: e.target.value }))}
                placeholder="输入API密钥"
                className="flex-1"
                required
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setIsKeyVisible(!isKeyVisible)}
              >
                {isKeyVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-4">
            <Button type="button" variant="outline" onClick={handleClose}>
              取消
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "添加中..." : "添加模型"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}


// --- Main Page Content ---
function ModelSettingsContent() {
  const { toast } = useToast()

  const [userModels, setUserModels] = useState<ModelSummaryWithKey[]>([])
  const [loading, setLoading] = useState(true)
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false)

  useEffect(() => {
    void loadUserModels()
  }, [])

  const loadUserModels = async () => {
    setLoading(true)
    try {
      const models = await modelSettingAPI.listModels()
      setUserModels(models)
    } catch (error) {
      console.error("加载用户模型失败:", error)
      toast({
        title: "加载失败",
        description: "无法加载用户模型列表",
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }

  const handleSaveApiKey = async (modelId: string, apiKey: string, modelData: Model) => {
    try {
      const normalize = (val?: string) => (val || "").replace(/\s+/g, "").toLowerCase()
      const existingModel = userModels.find(um =>
        um.modelId !== "system_llm" && (
          normalize(um.model) === normalize(modelData.model) ||
          normalize(um.name) === normalize(modelData.name)
        )
      )

      if (!existingModel && !apiKey) {
        toast({
          title: "请输入API Key",
          description: "需要提供API Key来保存模型配置",
          variant: "destructive",
        })
        return
      }

      const payload: ModelUpsertPayload = {
        name: modelData.name,
        baseUrl: modelData.baseUrl || "",
        model: modelData.model,
        apiKey: apiKey || undefined,
        modelId: existingModel?.modelId || undefined,
        concurrency: undefined,
        timeout: undefined,
      }

      if (existingModel && apiKey === "") {
        await modelSettingAPI.deleteModel(existingModel.modelId)
        toast({
          title: "已删除模型配置",
          description: `${modelData.name}的API Key已移除，模型配置已删除`,
        })
      } else if (existingModel) {
        await modelSettingAPI.updateModel(existingModel.modelId, payload)
        toast({
          title: "API Key已更新",
          description: `${modelData.name}的API Key已成功更新`,
        })
      } else {
        await modelSettingAPI.createModel(payload)
        toast({
          title: "模型已添加",
          description: `${modelData.name}已成功添加到可用模型`,
        })
      }

      void loadUserModels()
    } catch (error) {
      console.error("保存API Key失败:", error)
      toast({
        title: "保存失败",
        description: `无法保存${modelData.name}的API Key`,
        variant: "destructive",
      })
    }
  }

  const handleAddModel = async (modelData: {
    modelId: string,
    name: string,
    baseUrl: string,
    apiKey: string,
  }) => {
    try {
      const payload: ModelUpsertPayload = {
        modelId: modelData.modelId,
        name: modelData.name,
        baseUrl: modelData.baseUrl,
        model: modelData.modelId, // 使用modelId作为model字段
        apiKey: modelData.apiKey || undefined,
        concurrency: undefined,
        timeout: undefined,
      }

      await modelSettingAPI.createModel(payload)
      toast({
        title: "模型已添加",
        description: `${modelData.name}已成功添加到可用模型`,
      })

      void loadUserModels()
    } catch (error) {
      console.error("添加模型失败:", error)
      toast({
        title: "添加失败",
        description: `无法添加模型${modelData.name}`,
        variant: "destructive",
      })
      throw error
    }
  }

  const handleEditBaseUrl = async (modelData: Model, newBaseUrl: string) => {
    try {
      const normalize = (val?: string) => (val || "").replace(/\s+/g, "").toLowerCase()
      let existingModel = userModels.find(um =>
        um.modelId !== "system_llm" && (
          normalize(um.model) === normalize(modelData.model) ||
          normalize(um.name) === normalize(modelData.name)
        )
      )

      // 如果模型不存在，需要先创建
      if (!existingModel) {
        const payload: ModelUpsertPayload = {
          modelId: modelData.model, // 使用model作为modelId
          name: modelData.name,
          baseUrl: newBaseUrl,
          model: modelData.model,
          apiKey: undefined,
          concurrency: undefined,
          timeout: undefined,
        }

        await modelSettingAPI.createModel(payload)
        toast({
          title: "Base URL已设置",
          description: `${modelData.name}的Base URL已成功设置`,
        })
      } else {
        // 如果模型已存在，则更新
        const payload: ModelUpsertPayload = {
          modelId: existingModel.modelId,
          name: existingModel.name,
          baseUrl: newBaseUrl,
          model: existingModel.model,
          apiKey: existingModel.apiKey || undefined,
          concurrency: existingModel.concurrency || undefined,
          timeout: existingModel.timeout || undefined,
        }

        await modelSettingAPI.updateModel(existingModel.modelId, payload)
        toast({
          title: "Base URL已更新",
          description: `${existingModel.name}的Base URL已成功更新`,
        })
      }

      void loadUserModels()
    } catch (error) {
      console.error("更新Base URL失败:", error)
      toast({
        title: "更新失败",
        description: "无法更新Base URL",
        variant: "destructive",
      })
      throw error
    }
  }

  
  // 获取用户头像
  const getUserAvatar = () => {
    if (typeof window !== "undefined") {
      const currentUser = sessionStorage.getItem("currentUser")
      if (currentUser) {
        try {
          const user = JSON.parse(currentUser)
          return user.avatar || "/default-avatar.png"
        } catch (error) {
          console.warn("Failed to parse user from sessionStorage:", error)
        }
      }
    }
    return "/default-avatar.png"
  }

  return (
    <>
      <main className="flex flex-col flex-grow px-[3%] overflow-y-auto">
        <div className="flex-1 py-6 pt-[3%]">
        <div className="flex items-center justify-between mb-6 sm:mb-8">
          <div className="flex items-center gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold">模型市场</h1>
              <p className="text-sm sm:text-base text-muted-foreground">探索并配置适合您研究的模型</p>
              </div>
            </div>
          </div>

          <div className="relative mb-12">
            <div className="absolute left-0 top-1 h-7 w-1 bg-green-500 rounded-full"></div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-800 mb-2 pl-4">提供的模型</h2>
            <p className="text-xs sm:text-sm text-gray-500 mb-4 sm:mb-6 pl-4">我们提供了一系列高性能的开源模型供您免费使用。</p>
            <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {initialProvidedModels.map(model => (
                <ModelCard
                  key={model.id}
                  model={model}
                  isPaid={false}
                  userModels={userModels}
                />
              ))}
            </div>
          </div>

          <div className="relative mt-8 sm:mt-12">
            <div className="absolute left-0 top-1 h-7 w-1 bg-blue-500 rounded-full"></div>
            <div className="mb-4 sm:mb-6">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-800 pl-4">付费模型</h2>
              <p className="text-xs sm:text-sm text-gray-500 pl-4">集成行业领先的商业模型，需要您提供自己的API密钥以使用。</p>
            </div>
            <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {initialPaidModels.map(model => {
                const normalize = (val?: string) => (val || "").replace(/\s+/g, "").toLowerCase()
                const userModel = userModels.find(um =>
                  normalize(um.model) === normalize(model.model) ||
                  normalize(um.name) === normalize(model.name)
                )
                return (
                  <ModelCard
                    key={model.id}
                    model={model}
                    isPaid={true}
                    userModels={userModels}
                    onSaveApiKey={handleSaveApiKey}
                    onEditBaseUrl={handleEditBaseUrl}
                    cachedApiKey={userModel?.apiKey}
                  />
                )
              })}
              {/* Add Model Card */}
              <AddModelCard onOpenDialog={() => setIsAddDialogOpen(true)} />
            </div>
          </div>

          {/* Custom Models Section */}
          {userModels.filter(um => um.modelId !== "system_llm" && !initialPaidModels.some(ipm => {
            const normalize = (val?: string) => (val || "").replace(/\s+/g, "").toLowerCase()
            return normalize(um.model) === normalize(ipm.model) || normalize(um.name) === normalize(ipm.name)
          })).length > 0 && (
            <div className="relative mt-8 sm:mt-12">
              <div className="absolute left-0 top-1 h-7 w-1 bg-purple-500 rounded-full"></div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-gray-800 mb-2 pl-4">自定义模型</h2>
              <p className="text-xs sm:text-sm text-gray-500 mb-4 sm:mb-6 pl-4">您添加的自定义模型</p>
              <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {userModels.filter(um => um.modelId !== "system_llm" && !initialPaidModels.some(ipm => {
                  const normalize = (val?: string) => (val || "").replace(/\s+/g, "").toLowerCase()
                  return normalize(um.model) === normalize(ipm.model) || normalize(um.name) === normalize(ipm.name)
                })).map(userModel => {
                  const customModel: Model = {
                    id: `custom-${userModel.modelId}`,
                    name: userModel.name,
                    model: userModel.model,
                    baseUrl: userModel.baseUrl,
                    apiKey: userModel.apiKey || "",
                    image: getUserAvatar(), // 使用用户头像
                  }
                  return (
                    <ModelCard
                      key={userModel.modelId}
                      model={customModel}
                      isPaid={true}
                      userModels={userModels}
                      onSaveApiKey={handleSaveApiKey}
                      onEditBaseUrl={handleEditBaseUrl}
                      cachedApiKey={userModel.apiKey}
                    />
                  )
                })}
              </div>
            </div>
          )}

        </div>

        {/* 免责声明 */}
        <div className="mt-12 sm:mt-16 mb-6 sm:mb-8 p-4 sm:p-6 bg-gray-50 rounded-lg border border-gray-200">
          <div className="flex items-start gap-3">
            <div className="flex-shrink-0 mt-1">
              <svg className="w-4 h-4 sm:w-5 sm:h-5 text-gray-500" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
              </svg>
            </div>
            <div className="flex-1">
              <h3 className="text-base sm:text-lg font-medium text-gray-900 mb-2 sm:mb-3">服务说明与免责声明</h3>

              <div className="space-y-2 sm:space-y-3 text-xs sm:text-sm text-gray-600">
                <div>
                  <h4 className="font-medium text-gray-900 mb-1">API服务获取方式</h4>
                  <ul className="list-disc list-inside space-y-1 text-gray-600">
                    <li>您可以通过页面提供的链接前往购买API服务，如需开具发票请直接向供应商申请</li>
                    <li>也可以使用您自己已有渠道购买的API密钥</li>
                    <li>如需使用不同的服务商或自定义API端点，可以修改Base URL</li>
                  </ul>
                </div>

                <div>
                  <h4 className="font-medium text-gray-900 mb-1">自定义模型配置</h4>
                  <ul className="list-disc list-inside space-y-1 text-gray-600">
                    <li>点击"新增自定义模型"可以添加任何兼容OpenAI API格式的模型</li>
                    <li>需要填写Model ID、Base URL和API Key等信息</li>
                    <li>如果Model ID不同，系统会将其识别为独立模型</li>
                    <li>支持各种第三方API服务和自部署模型</li>
                  </ul>
                </div>

                <div>
                  <h4 className="font-medium text-gray-900 mb-1">注意事项</h4>
                  <ul className="list-disc list-inside space-y-1 text-gray-600">
                    <li>API密钥将安全存储，仅用于调用相应的AI服务</li>
                    <li>不同服务商的API费用标准和使用条款请参考其官方文档</li>
                    <li>请确保您使用的API服务符合相关法律法规要求</li>
                    <li>我们不对第三方API服务的可用性、质量或费用承担责任</li>
                  </ul>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-gray-200">
                <p className="text-xs text-gray-500">
                  <strong>重要提示：</strong>请妥善保管您的API密钥，不要与他人分享。如遇到API服务问题，请联系相应的服务商客服。
                </p>
              </div>
            </div>
          </div>
        </div>

      </main>

      {/* Add Model Dialog */}
      <AddModelDialog
        isOpen={isAddDialogOpen}
        onClose={() => setIsAddDialogOpen(false)}
        onAddModel={handleAddModel}
        userModels={userModels}
      />
    </>
  )
}

export default function ModelSettingsPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <ModelSettingsContent />
    </Suspense>
  )
}
