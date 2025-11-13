"use client"

import { useState, useEffect, Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Eye, EyeOff, Save, ExternalLink } from "lucide-react"

// Model interface updated with image
interface Model {
  id: string
  name: string
  image?: string
  provider?: string
  model?: string
  apiKey?: string
  base_url?: string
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
  { id: "paid-1", name: "GPT-5", provider: "OpenAI", image:"https://uxwing.com/wp-content/themes/uxwing/download/brands-and-social-media/openai-icon.png", model: "gpt-5", apiKey: "", base_url: "https://api.openai.com/v1", purchaseUrl: "https://uniapi.ai/login?returnTo=%2Fdashboard" },
  { id: "paid-2", name: "GPT 5 Mini", provider: "OpenAI", image:"https://uxwing.com/wp-content/themes/uxwing/download/brands-and-social-media/openai-icon.png",model: "gpt-5-pro", apiKey: "", base_url: "https://api.openai.com/v1", purchaseUrl: "https://uniapi.ai/login?returnTo=%2Fdashboard" },
  { id: "paid-3", name: "GPT-4o", provider: "OpenAI", image:"https://uxwing.com/wp-content/themes/uxwing/download/brands-and-social-media/openai-icon.png", model: "gpt-4o", apiKey: "", base_url: "https://api.google.com/v1", purchaseUrl: "https://uniapi.ai/login?returnTo=%2Fdashboard" },
  { id: "paid-4", name: "Gemini 2.5 Pro", provider: "Google", image:"https://upload.wikimedia.org/wikipedia/commons/thumb/1/1d/Google_Gemini_icon_2025.svg/1024px-Google_Gemini_icon_2025.svg.png", model: "Google: Gemini 2.5 Pro", apiKey: "", base_url: "https://api.google.com/v1", purchaseUrl: "https://uniapi.ai/login?returnTo=%2Fdashboard" },
  { id: "paid-5", name: "DeepSeek-V3.2-Exp", provider: "DeepSeek", image:"https://brandlogos.net/wp-content/uploads/2025/02/deepseek_logo_icon-logo_brandlogos.net_s5bgc-512x389.png", model: "deepseek-chat", apiKey: "", base_url: "https://api.deepseek.com/v1", purchaseUrl: "https://platform.deepseek.com/sign_in" },
  { id: "paid-6", name: "Qwen3-MAX", provider: "Alibaba", image:"https://img.alicdn.com/imgextra/i2/O1CN01Qta2HJ20Hu4u7BbWM_!!6000000006825-2-tps-1024-1024.png", model: "qwen3-max", apiKey: "", base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1", purchaseUrl: "https://account.aliyun.com/register/qr_register.htm?spm=a2c4g.11186623.0.0.25102562KQm021&oauth_callback=https%3A%2F%2Fbailian.console.aliyun.com%2F%3FapiKey%3D1" },
]

// --- Reusable ModelCard Component (New Layout) ---
function ModelCard({ 
  model, 
  isPaid,
  onSaveApiKey 
}: { 
  model: Model, 
  isPaid: boolean,
  onSaveApiKey?: (apiKey: string) => void 
}) {
  const [apiKey, setApiKey] = useState(model.apiKey || "")
  const [isKeyVisible, setIsKeyVisible] = useState(false)

  const handleSave = () => {
    onSaveApiKey?.(apiKey)
    alert(`API Key for ${model.name} has been saved!`)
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
      {/* Top section of the card */}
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
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Enter your API Key"
                  className="h-9 text-sm"
                />
                <Button variant="ghost" size="icon" className="h-9 w-9 flex-shrink-0" onClick={() => setIsKeyVisible(!isKeyVisible)}>
                  {isKeyVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
                <Button variant="ghost" size="icon" className="h-9 w-9 flex-shrink-0 border" onClick={handleSave}>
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

      {/* Bottom section of the card (pushed to the very bottom) */}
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
  const router = useRouter()
  const searchParams = useSearchParams()
  const from = searchParams.get('from')
  
  const [paidModels, setPaidModels] = useState<Model[]>(initialPaidModels)

  // Load API keys from localStorage on component mount
  useEffect(() => {
    const savedKeys = localStorage.getItem("paidModelApiKeys")
    if (savedKeys) {
      const keys = JSON.parse(savedKeys)
      setPaidModels(prevModels => 
        prevModels.map(model => ({
          ...model,
          apiKey: keys[model.id] || model.apiKey,
        }))
      )
    }
  }, [])

  const handleSaveApiKey = (modelId: string, apiKey: string) => {
    // Update state
    setPaidModels(prevModels =>
      prevModels.map(model =>
        model.id === modelId ? { ...model, apiKey } : model
      )
    )
    
    // Update localStorage
    const savedKeys = localStorage.getItem("paidModelApiKeys")
    const keys = savedKeys ? JSON.parse(savedKeys) : {}
    keys[modelId] = apiKey
    localStorage.setItem("paidModelApiKeys", JSON.stringify(keys))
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

        {/* Provided Models Section */}
        <div className="relative mb-12">
          <div className="absolute left-0 top-1 h-7 w-1 bg-green-500 rounded-full"></div>
          <h2 className="text-2xl font-bold tracking-tight text-gray-800 mb-2 pl-4">提供的模型</h2>
          <p className="text-sm text-gray-500 mb-6 pl-4">我们提供了一系列高性能的开源模型供您免费使用。</p>
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {initialProvidedModels.map(model => (
              <ModelCard key={model.id} model={model} isPaid={false} />
            ))}
          </div>
        </div>

        {/* Paid Models Section */}
        <div className="relative mt-12">
          <div className="absolute left-0 top-1 h-7 w-1 bg-blue-500 rounded-full"></div>
          <h2 className="text-2xl font-bold tracking-tight text-gray-800 mb-2 pl-4">付费模型</h2>
          <p className="text-sm text-gray-500 mb-6 pl-4">集成行业领先的商业模型，需要您提供自己的API密钥以使用。</p>
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4">
            {paidModels.map(model => (
              <ModelCard 
                key={model.id} 
                model={model} 
                isPaid={true}
                onSaveApiKey={(apiKey) => handleSaveApiKey(model.id, apiKey)}
              />
            ))}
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
