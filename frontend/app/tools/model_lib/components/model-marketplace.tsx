"use client"

import { useState } from "react"
import { Search } from "lucide-react"
import { Input } from "@/components/ui/input"
import ModelCard, { type ModelInfo } from "./model-card"
import { useAuth } from "@/app/login/context"

interface ModelMarketplaceProps {
  onSelectModel: (model: ModelInfo) => void
  onStartChat?: (model: ModelInfo) => void
  favoriteModels: { [key: string]: boolean }
  onToggleFavorite: (modelId: string) => void
}

const mockModels: ModelInfo[] = [
  {
    id: "deepseek-r1",
    name: "deepseek-ai/DeepSeek-R1",
    displayName: "DeepSeek R1",
    company: "DeepSeek",
    parameters: "70B 参数",
    description: "具有深度思维链的推理模型，在复杂问题求解方面表现优异",
    downloads: "923000",
    size: "6850亿",
    languages: ["中文", "英文"],
    rating: 4.9,
    category: "语言",
    defaultApiKey: "sk-hmcloyqlruxzstojwexnhzvjvxwuqmevkokdhvtryxmsuvow",
    defaultBaseUrl: "https://api.siliconflow.cn/v1"
  },
  {
    id: "ChatGPT-4o",
    name: "gpt-4o",
    displayName: "ChatGPT 4o",
    company: "OpenAI",
    parameters: "未知",
    description: "OpenAI的最新模型，支持长上下文对话生成",
    downloads: "3200000",
    size: "未知",
    languages: ["英文", "多语言"],
    rating: 4.9,
    category: "语言，图像",
    defaultApiKey: "sk-OBwPn6JduXFtaS06OFM7ZsU43KAc3s2VLChhhPrnjmQarc5Q",
    defaultBaseUrl: "https://yunwu.ai/v1"
  },
  {
    id: "qwen-3-32b",
    name: "Qwen/Qwen3-32B",
    displayName: "Qwen3 32B",
    company: "阿里巴巴",
    parameters: "32B 参数",
    description: "阿里巴巴推出的大语言模型，具有强大的中文文本理解生成能力",
    downloads: "808",
    size: "320亿",
    languages: ["中文", "英文", "+1"],
    rating: 4.8,
    category: "语言",
    defaultApiKey: "sk-hmcloyqlruxzstojwexnhzvjvxwuqmevkokdhvtryxmsuvow",
    defaultBaseUrl: "https://api.siliconflow.cn/v1"
  },
  {
    id: "Claude-3.5-Sonnet",
    name: "claude-3-5-sonnet-latest",
    displayName: "Claude 3.5 Sonnet",
    company: "Anthropic",
    parameters: "未知",
    description: "Anthropic的模型，支持长上下文对话生成，擅长代码生成",
    downloads: "未知",
    size: "未知",
    languages: ["英文", "多语言"],
    rating: 4.6,
    category: "语言",
    defaultApiKey: "sk-OBwPn6JduXFtaS06OFM7ZsU43KAc3s2VLChhhPrnjmQarc5Q",
    defaultBaseUrl: "https://yunwu.ai/v1"
  },
  {
    id: "doubao-1-5-pro-32k-250115",
    name: "doubao-1-5-pro-32k-250115",
    displayName: "豆包 1.5 Pro",
    company: "字节跳动",
    parameters: "未知",
    description: "字节跳动推出的最新模型，支持32k上下文的对话生成",
    downloads: "未知",
    size: "未知",
    languages: ["英文", "多语言"],
    rating: 4.6,
    category: "语言",
    defaultApiKey: "sk-wgh9jBi27TIg6Z9cXVPZNAs5p39aQxdL13atUbDG4RsQmuF2",
    defaultBaseUrl: "https://yunwu.ai/v1"
  },
  {
    id: "qwen-2-5-72b",
    name: "Qwen/Qwen2.5-72B-Instruct",
    displayName: "Qwen 2.5 72B",
    company: "阿里巴巴",
    parameters: "72B 参数",
    description: "阿里巴巴推出的大语言模型，具有强大的中文文本理解生成能力",
    downloads: "2100000",
    size: "720亿",
    languages: ["中文", "英文", "+1"],
    rating: 4.8,
    category: "语言",
    defaultApiKey: "sk-hmcloyqlruxzstojwexnhzvjvxwuqmevkokdhvtryxmsuvow",
    defaultBaseUrl: "https://api.siliconflow.cn/v1"
  },
  {
    id: "qwen-2-5-coder-32b",
    name: "Qwen/Qwen2.5-Coder-32B-Instruct",
    displayName: "Qwen 2.5 Coder 32B",
    company: "阿里巴巴",
    parameters: "32B 参数",
    description: "专门针对代码生成和编程任务优化的Qwen模型",
    downloads: "856000",
    size: "320亿",
    languages: ["中文", "英文"],
    rating: 4.7,
    category: "语言",
    defaultApiKey: "sk-hmcloyqlruxzstojwexnhzvjvxwuqmevkokdhvtryxmsuvow",
    defaultBaseUrl: "https://api.siliconflow.cn/v1"
  },
  {
    id: "deepseek-v3",
    name: "deepseek-ai/DeepSeek-V3",
    displayName: "DeepSeek V3",
    company: "DeepSeek",
    parameters: "671B 参数",
    description: "DeepSeek最新的大语言模型，在推理和代码方面表现出色",
    downloads: "1800000",
    size: "6850亿",
    languages: ["中文", "英文"],
    rating: 4.8,
    category: "语言",
    defaultApiKey: "sk-hmcloyqlruxzstojwexnhzvjvxwuqmevkokdhvtryxmsuvow",
    defaultBaseUrl: "https://api.siliconflow.cn/v1"
  }
]

const categories = ["全部", "语言模型", "Llama", "DeepSeek"]

export default function ModelMarketplace({ 
  onSelectModel, 
  onStartChat, 
  favoriteModels, 
  onToggleFavorite 
}: ModelMarketplaceProps) {
  const { user } = useAuth()
  const [searchQuery, setSearchQuery] = useState("")
  const [selectedCategory, setSelectedCategory] = useState("全部")

  const filteredModels = mockModels.filter((model: ModelInfo) => {
    const matchesSearch = model.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         model.description.toLowerCase().includes(searchQuery.toLowerCase())
    const matchesCategory = selectedCategory === "全部" || 
                           (selectedCategory === "语言模型" && model.category === "语言") ||
                           (selectedCategory === "Llama" && model.name.includes("llama")) ||
                           (selectedCategory === "DeepSeek" && model.name.includes("deepseek"))
    return matchesSearch && matchesCategory
  })

  const handleModelDetail = (model: ModelInfo) => {
    console.log("查看模型详情:", model.name)
  }

  const handleModelChat = (model: ModelInfo) => {
    if (onStartChat) {
      onStartChat(model)
    } else {
      onSelectModel(model)
    }
  }

  const toggleFavorite = async (modelInfo: ModelInfo) => {
    if (!user) return // 如果用户未登录，不允许收藏
    
    const modelId = modelInfo.id
    const action = favoriteModels[modelId] ? 'remove' : 'add'

    try {
      const response = await fetch('/api/models/favorite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userId: user.id,
          modelId,
          action,
          // 添加完整的模型配置
          modelConfig: {
            id: modelId,
            name: modelInfo.displayName,
            apiKey: modelInfo.defaultApiKey || "",
            baseUrl: modelInfo.defaultBaseUrl || "https://api.siliconflow.cn/v1",
            model: modelInfo.name,
            temperature: 0.7,
            maxTokens: 4096,
            topP: 0.9,
            frequencyPenalty: 0,
            presencePenalty: 0,
            // 添加更多模型信息
            provider: modelInfo.company,
            description: modelInfo.description,
            parameters: modelInfo.parameters,
            size: modelInfo.size,
            languages: modelInfo.languages,
            rating: modelInfo.rating,
            category: modelInfo.category,
            downloads: modelInfo.downloads,
            // 模型特性
            enableThinking: modelInfo.name.includes("QwQ") || modelInfo.name.includes("thinking"),
            thinkingBudget: 4096,
            minP: 0.05,
            topK: 50,
            n: 1,
            stop: null,
            // 状态信息
            status: "active",
            isDeployed: false,
            lastUsed: new Date().toISOString()
          }
        }),
      })

      if (response.ok) {
        const { success, favorites, models } = await response.json()
        if (success) {
          onToggleFavorite(modelId)
          // 这里可以添加回调函数来更新父组件的模型列表
        }
      }
    } catch (error) {
      console.error('更新收藏状态失败:', error)
    }
  }

  return (
    <div className="space-y-6">
      {/* 标题和搜索 */}
      <div>
        <p className="text-gray-600 mb-6">通过和我们推荐的模型进行对话，体验大模型的强大能力吧</p>
        
        <div className="relative mb-6">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
          <Input
            placeholder="搜索模型名称或描述..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>
      </div>

      {/* 分类筛选 */}
      {/* <div className="flex gap-2 flex-wrap">
        {categories.map((category) => (
          <Badge
            key={category}
            variant={selectedCategory === category ? "default" : "outline"}
            className={`cursor-pointer px-4 py-2 ${
              selectedCategory === category 
                ? "bg-black text-white hover:bg-gray-800" 
                : "hover:bg-gray-100"
            }`}
            onClick={() => setSelectedCategory(category)}
          >
            {category}
          </Badge>
        ))}
      </div> */}

      {/* 模型网格 */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {filteredModels.map((model) => (
          <ModelCard
            key={model.id}
            model={model}
            onDetail={() => handleModelDetail(model)}
            onChat={() => handleModelChat(model)}
            isFavorite={favoriteModels[model.id] || false}
            onToggleFavorite={() => toggleFavorite(model)}
          />
        ))}
      </div>

      {filteredModels.length === 0 && (
        <div className="text-center py-12">
          <p className="text-gray-500">没有找到匹配的模型</p>
        </div>
      )}
    </div>
  )
} 