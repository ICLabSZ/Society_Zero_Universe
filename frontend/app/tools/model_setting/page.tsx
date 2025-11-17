"use client"

import { useState, useEffect, Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Eye, EyeOff, Save, ExternalLink, Plus, Edit, Trash2 } from "lucide-react"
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
    model: "deepseek-chat",
    image: "https://brandlogos.net/wp-content/uploads/2025/02/deepseek_logo_icon-logo_brandlogos.net_s5bgc-512x389.png",
  },
  {
    id: "provided-2",
    name: "Qwen3 30B MoE",
    provider: "Alibaba Cloud",
    model: "qwen3-30b",
    image: "https://img.alicdn.com/imgextra/i2/O1CN01Qta2HJ20Hu4u7BbWM_!!6000000006825-2-tps-1024-1024.png",
  },
  {
    id: "provided-3",
    name: "Llama3-70B-Instruct",
    provider: "Meta AI",
    model: "llama3-70b-instruct",
    image: "https://i.pinimg.com/736x/95/d9/53/95d9534fab30d2a09cab60a9b2d65ec3.jpg",
  },
]

const initialPaidModels: Model[] = [
  { id: "paid-1", name: "GPT 5", provider: "OpenAI", image:"https://uxwing.com/wp-content/themes/uxwing/download/brands-and-social-media/openai-icon.png", model: "gpt-5", apiKey: "", baseUrl: "https://api.openai.com/v1", purchaseUrl: "https://uniapi.ai/login?returnTo=%2Fdashboard" },
  { id: "paid-2", name: "GPT 5 Mini", provider: "OpenAI", image:"https://uxwing.com/wp-content/themes/uxwing/download/brands-and-social-media/openai-icon.png",model: "gpt-5-mini", apiKey: "", baseUrl: "https://api.openai.com/v1", purchaseUrl: "https://uniapi.ai/login?returnTo=%2Fdashboard" },
  { id: "paid-3", name: "GPT-4o", provider: "OpenAI", image:"https://uxwing.com/wp-content/themes/uxwing/download/brands-and-social-media/openai-icon.png", model: "gpt-4o", apiKey: "", baseUrl: "https://api.openai.com/v1", purchaseUrl: "https://uniapi.ai/login?returnTo=%2Fdashboard" },
  { id: "paid-4", name: "Gemini 2.5 Pro", provider: "Google", image:"https://upload.wikimedia.org/wikipedia/commons/thumb/1/1d/Google_Gemini_icon_2025.svg/1024px-Google_Gemini_icon_2025.svg.png", model: "gemini-2.5-pro", apiKey: "", baseUrl: "https://generativelanguage.googleapis.com/v1", purchaseUrl: "https://uniapi.ai/login?returnTo=%2Fdashboard" },
  { id: "paid-5", name: "DeepSeek-V3.2-Exp", provider: "DeepSeek", image:"https://brandlogos.net/wp-content/uploads/2025/02/deepseek_logo_icon-logo_brandlogos.net_s5bgc-512x389.png", model: "deepseek-v3.2-exp", apiKey: "", baseUrl: "https://api.deepseek.com/v1", purchaseUrl: "https://platform.deepseek.com/sign_in" },
  { id: "paid-6", name: "Qwen3-MAX", provider: "Alibaba", image:"https://img.alicdn.com/imgextra/i2/O1CN01Qta2HJ20Hu4u7BbWM_!!6000000006825-2-tps-1024-1024.png", model: "qwen3-max", apiKey: "", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", purchaseUrl: "https://account.aliyun.com/register/qr_register.htm?spm=a2c4g.11186623.0.0.25102562KQm021&oauth_callback=https%3A%2F%2Fbailian.console.aliyun.com%2F%3FapiKey%3D1" },
]

// --- Reusable ModelCard Component (Original Layout) ---
function ModelCard({
  model,
  isPaid,
  userModels,
  onSaveApiKey,
  cachedApiKey
}: {
  model: Model,
  isPaid: boolean,
  userModels: ModelSummaryWithKey[],
  onSaveApiKey?: (modelId: string, apiKey: string, modelData: Model) => void,
  cachedApiKey?: string | null
}) {
  const [apiKey, setApiKey] = useState(cachedApiKey || "")
  const [isKeyVisible, setIsKeyVisible] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setIsKeyVisible(false)
    setApiKey(cachedApiKey || "")
  }, [model.id, cachedApiKey])

  const normalize = (val?: string) => (val || "").replace(/\s+/g, "").toLowerCase()
  const existingUserModel = userModels.find(um =>
    um.modelId !== "system_llm" && (
      normalize(um.model) === normalize(model.model) ||
      normalize(um.name) === normalize(model.name)
    )
  )

  const hasApiKey = existingUserModel?.hasApiKey || false
  const maskedPlaceholder = hasApiKey && !apiKey && !isKeyVisible
  const inputValue = maskedPlaceholder ? "•••••••••••••••••••" : apiKey

  const handleSave = async () => {
    if (saving) return
    setSaving(true)
    try {
      await onSaveApiKey?.(model.id, apiKey, model)
    } finally {
      setSaving(false)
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
        <CardHeader className="flex flex-col items-center justify-center pt-6 pb-4">
          {model.image ? (
            <img src={model.image} alt={model.provider} className="w-12 h-12 rounded-full mb-3 object-contain" />
          ) : (
            <div className="w-12 h-12 rounded-full mb-3 bg-gray-200" />
          )}
          <p className="text-sm font-medium text-gray-600">{model.provider}</p>
        </CardHeader>
        
        <CardContent className="text-center py-2">
          <p className="text-lg font-bold text-gray-800 h-14 flex items-center justify-center">{model.name}</p>
        </CardContent>

          <CardContent className="pt-4">
          <div className="space-y-2">
            <Label htmlFor={`api-key-${model.id}`} className="text-xs font-medium text-gray-500">API Key</Label>
            {isPaid ? (
              <div className="flex items-center gap-2">
                <Input
                  id={`api-key-${model.id}`}
                  type={isKeyVisible ? "text" : "password"}
                  value={inputValue}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={hasApiKey ? "已保存，输入可更新或清除" : "Enter your API Key"}
                  className="h-9 text-sm"
                  onFocus={() => {
                    if (maskedPlaceholder) {
                      setApiKey("")
                    }
                  }}
                />
                <Button variant="ghost" size="icon" className="h-9 w-9 flex-shrink-0" onClick={() => setIsKeyVisible(!isKeyVisible)}>
                  {isKeyVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
                <Button variant="ghost" size="icon" className="h-9 w-9 flex-shrink-0 border" onClick={handleSave} disabled={saving}>
                  <Save className="h-4 w-4 text-blue-600" />
                </Button>
              </div>
            ) : (
              <div className="flex items-center justify-center text-xs text-gray-400 bg-gray-50 h-9 rounded-md">
                无需配置
              </div>
            )}
          </div>
        </CardContent>
      </div>

      <div>
        {isPaid && model.purchaseUrl && (
          <CardContent className="pt-2">
            <a href={model.purchaseUrl} target="_blank" rel="noopener noreferrer">
                <Button variant="secondary" className="w-full h-9">
                    <ExternalLink className="w-4 h-4 mr-2" />
                    前往获取API Key
                </Button>
            </a>
          </CardContent>
        )}
      </div>
    </Card>
  )
}


// --- Main Page Content ---
function ModelSettingsContent() {
  const { toast } = useToast()

  const [userModels, setUserModels] = useState<ModelSummaryWithKey[]>([])
  const [loading, setLoading] = useState(true)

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

  return (
    <main className="flex flex-col flex-grow px-[3%] overflow-y-auto">
      <div className="flex-1 py-6 pt-[3%]">
      <div className="flex items-center justify-between mb-8">
        <div className="flex items-center gap-4">
          <div>
            <h1 className="text-3xl font-bold">模型市场</h1>
            <p className="text-muted-foreground">探索并配置适合您研究的模型</p>
            </div>
          </div>
        </div>

        <div className="relative mb-12">
          <div className="absolute left-0 top-1 h-7 w-1 bg-green-500 rounded-full"></div>
          <h2 className="text-2xl font-bold tracking-tight text-gray-800 mb-2 pl-4">提供的模型</h2>
          <p className="text-sm text-gray-500 mb-6 pl-4">我们提供了一系列高性能的开源模型供您免费使用。</p>
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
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

        <div className="relative mt-12">
          <div className="absolute left-0 top-1 h-7 w-1 bg-blue-500 rounded-full"></div>
          <h2 className="text-2xl font-bold tracking-tight text-gray-800 mb-2 pl-4">付费模型</h2>
          <p className="text-sm text-gray-500 mb-6 pl-4">集成行业领先的商业模型，需要您提供自己的API密钥以使用。</p>
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4">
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
                  cachedApiKey={userModel?.apiKey}
                />
              )
            })}
          </div>
        </div>

      </div>

    </main>
  )
}

export default function ModelSettingsPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <ModelSettingsContent />
    </Suspense>
  )
}
