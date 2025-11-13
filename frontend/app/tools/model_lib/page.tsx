"use client"

import { useState, useEffect } from "react"
import { Plus, ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import ModelChat from "@/app/tools/model_lib/components/model-chat"
import ModelMarketplace from "@/app/tools/model_lib/components/model-marketplace"
import { type ModelInfo } from "@/app/tools/model_lib/components/model-card"
import { useAuth } from "@/app/login/context"

export interface ModelConfig {
  id: string
  name: string
  apiKey: string
  baseUrl: string
  model: string
  temperature: number
  maxTokens: number
  topP: number
  // 新增SiliconFlow支持的参数
  enableThinking?: boolean
  thinkingBudget?: number
  minP?: number
  topK?: number
  frequencyPenalty?: number
  n?: number
  stop?: string | string[] | null
  // 新增收藏标记
  isFavorite?: boolean
}

export interface ChatMessage {
  id: string
  role: "user" | "assistant"
  content: string
  thinking?: string // 新增思考内容
  timestamp: Date
}

const defaultConfig: Omit<ModelConfig, "id" | "name"> = {
  apiKey: process.env.NEXT_PUBLIC_DEFAULT_API_KEY || "sk-hmcloyqlruxzstojwexnhzvjvxwuqmevkokdhvtryxmsuvow",
  baseUrl: process.env.NEXT_PUBLIC_DEFAULT_BASE_URL || "https://api.siliconflow.cn/v1",
  model: "Qwen/QwQ-32B-Preview",
  temperature: 0.7,
  maxTokens: 512,
  topP: 0.7,
  // SiliconFlow 默认参数
  enableThinking: true, // 对于支持thinking的模型默认开启
  thinkingBudget: 4096,
  minP: 0.05,
  topK: 50,
  frequencyPenalty: 0.5,
  n: 1,
  stop: null,
}

type ViewMode = "marketplace" | "chat"

export default function HomePage() {
  const { user } = useAuth()
  const [models, setModels] = useState<ModelConfig[]>([])
  const [viewMode, setViewMode] = useState<ViewMode>("marketplace")
  const [favoriteModels, setFavoriteModels] = useState<{ [key: string]: boolean }>({})
  
  // 新增对话框状态管理
  const [dialogModels, setDialogModels] = useState<{ [key: string]: ModelConfig }>({})
  const [openDialogs, setOpenDialogs] = useState<Set<string>>(new Set())
  
  // 新增：每个模型的对话记录状态管理
  const [modelMessages, setModelMessages] = useState<{ [key: string]: ChatMessage[] }>({})
  const [dialogMessages, setDialogMessages] = useState<{ [key: string]: ChatMessage[] }>({})

  // 跟踪是否已经加载了初始数据
  const [isDataLoaded, setIsDataLoaded] = useState(false)

  // 本地存储的键名
  const STORAGE_KEYS = {
    MODELS: 'ai-chat-models',
    MODEL_MESSAGES: 'ai-chat-model-messages',
    DIALOG_MESSAGES: 'ai-chat-dialog-messages',
    DIALOG_MODELS: 'ai-chat-dialog-models',
    FAVORITE_MODELS: 'ai-chat-favorite-models' // 新增收藏模型的存储键
  }

  const addModel = () => {
    const newModel: ModelConfig = {
      id: `model-${Date.now()}`,
      name: `模型 ${models.length + 1}`,
      ...defaultConfig,
    }
    setModels([...models, newModel])
    // 初始化该模型的对话记录（如果不存在的话）
    setModelMessages(prev => ({ 
      ...prev, 
      [newModel.id]: prev[newModel.id] || [] 
    }))
    setViewMode("chat")
  }

  const addModelFromMarketplace = (modelInfo: ModelInfo) => {
    // 智能判断是否需要开启thinking功能
    const supportsThinking = modelInfo.name.includes("QwQ") || modelInfo.name.includes("thinking")
    
    const newModel: ModelConfig = {
      id: `model-${Date.now()}`,
      name: modelInfo.displayName,
      ...defaultConfig,
      // 使用模型的默认API配置，如果没有则使用全局默认配置
      apiKey: modelInfo.defaultApiKey || defaultConfig.apiKey,
      baseUrl: modelInfo.defaultBaseUrl || defaultConfig.baseUrl,
      model: modelInfo.name,
      enableThinking: supportsThinking, // 根据模型智能开启thinking
    }
    setModels([...models, newModel])
    // 初始化该模型的对话记录（如果不存在的话）
    setModelMessages(prev => ({ 
      ...prev, 
      [newModel.id]: prev[newModel.id] || [] 
    }))
    setViewMode("chat")
  }

  // 新增：从模型广场开始对话的函数
  const startChatFromMarketplace = (modelInfo: ModelInfo) => {
    // 使用稳定的ID，基于模型信息而不是时间戳
    const modelId = `dialog-${modelInfo.id}`
    // 智能判断是否需要开启thinking功能
    const supportsThinking = modelInfo.name.includes("QwQ") || modelInfo.name.includes("thinking")
    
    const newModel: ModelConfig = {
      id: modelId,
      name: modelInfo.displayName,
      ...defaultConfig,
      // 使用模型的默认API配置，如果没有则使用全局默认配置
      apiKey: modelInfo.defaultApiKey || defaultConfig.apiKey,
      baseUrl: modelInfo.defaultBaseUrl || defaultConfig.baseUrl,
      model: modelInfo.name,
      enableThinking: supportsThinking, // 根据模型智能开启thinking
    }
    
    setDialogModels(prev => ({ ...prev, [modelId]: newModel }))
    setOpenDialogs(prev => new Set(prev).add(modelId))
    // 如果该对话框还没有记录，初始化空数组
    setDialogMessages(prev => ({ 
      ...prev, 
      [modelId]: prev[modelId] || [] 
    }))
  }

  const updateModel = (id: string, updates: Partial<ModelConfig>) => {
    setModels(models.map((model) => (model.id === id ? { ...model, ...updates } : model)))
  }

  // 新增：更新对话框模型配置
  const updateDialogModel = (id: string, updates: Partial<ModelConfig>) => {
    setDialogModels(prev => ({
      ...prev,
      [id]: { ...prev[id], ...updates }
    }))
  }

  const removeModel = (id: string) => {
    setModels(models.filter((model) => model.id !== id))
    // 删除该模型的对话记录
    setModelMessages(prev => {
      const newMessages = { ...prev }
      delete newMessages[id]
      return newMessages
    })
    if (models.length === 1) {
      setViewMode("marketplace")
    }
  }

  // 新增：关闭对话框
  const closeDialog = (id: string) => {
    setOpenDialogs(prev => {
      const newSet = new Set(prev)
      newSet.delete(id)
      return newSet
    })
    
    // 延迟删除模型数据，给关闭动画时间
    // 注意：不删除对话记录，保留历史以便下次重新打开
    setTimeout(() => {
      setDialogModels(prev => {
        const newModels = { ...prev }
        delete newModels[id]
        return newModels
      })
      // 不再删除对话记录，保留历史
      // setDialogMessages(prev => {
      //   const newMessages = { ...prev }
      //   delete newMessages[id]
      //   return newMessages
      // })
    }, 300)
  }

  // 新增：清空某个模型的聊天记录
  const clearModelMessages = (id: string) => {
    setModelMessages(prev => ({ ...prev, [id]: [] }))
  }

  // 新增：清空某个对话框的聊天记录
  const clearDialogMessages = (id: string) => {
    setDialogMessages(prev => ({ ...prev, [id]: [] }))
  }



  // 新增：更新某个模型的聊天记录
  const updateModelMessages = (id: string, messages: ChatMessage[]) => {
    setModelMessages(prev => ({ ...prev, [id]: messages }))
  }

  // 新增：更新某个对话框的聊天记录
  const updateDialogMessages = (id: string, messages: ChatMessage[]) => {
    setDialogMessages(prev => ({ ...prev, [id]: messages }))
  }

  // 加载收藏的模型列表
  useEffect(() => {
    const loadFavorites = async () => {
      try {
        if (!user) return // 如果用户未登录，不加载收藏

        const response = await fetch(`/api/models/favorite?userId=${user.id}`)
        const data = await response.json()
        
        if (response.ok && data.favorites) {
          const favoritesMap: { [key: string]: boolean } = {}
          data.favorites.forEach((model: any) => {
            favoritesMap[model.id] = true
          })
          setFavoriteModels(favoritesMap)
        }
      } catch (error) {
        console.error('加载收藏列表失败:', error)
      }
    }

    loadFavorites()
  }, [user]) // 添加user作为依赖项

  // 新增：切换收藏状态的函数
  const toggleFavorite = async (modelId: string) => {
    if (!user) return // 如果用户未登录，不允许收藏

    try {
      const action = favoriteModels[modelId] ? 'remove' : 'add'
      const response = await fetch('/api/models/favorite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userId: user.id,
          modelId,
          action,
        }),
      })

      if (response.ok) {
        const newFavoriteModels = { ...favoriteModels }
        newFavoriteModels[modelId] = !favoriteModels[modelId]
        setFavoriteModels(newFavoriteModels)
        
        // 更新模型的收藏状态
        setModels(models.map(model => 
          model.id === modelId 
            ? { ...model, isFavorite: newFavoriteModels[modelId] }
            : model
        ))
        
        // 更新对话框模型的收藏状态
        setDialogModels(prev => {
          const newDialogModels = { ...prev }
          if (newDialogModels[modelId]) {
            newDialogModels[modelId] = {
              ...newDialogModels[modelId],
              isFavorite: newFavoriteModels[modelId]
            }
          }
          return newDialogModels
        })
      }
    } catch (error) {
      console.error('更新收藏状态失败:', error)
    }
  }

  // 从本地存储加载数据
  useEffect(() => {
    try {
      // 加载模型配置
      const savedModels = localStorage.getItem(STORAGE_KEYS.MODELS)
      if (savedModels) {
        const parsedModels = JSON.parse(savedModels)
        setModels(parsedModels)
        if (parsedModels.length > 0) {
          setViewMode("chat")
        }
      }

      // 加载模型对话记录
      const savedModelMessages = localStorage.getItem(STORAGE_KEYS.MODEL_MESSAGES)
      if (savedModelMessages) {
        const parsedMessages = JSON.parse(savedModelMessages)
        // 恢复时间戳为Date对象
        const restoredMessages: { [key: string]: ChatMessage[] } = {}
        Object.keys(parsedMessages).forEach(modelId => {
          restoredMessages[modelId] = parsedMessages[modelId].map((msg: any) => ({
            ...msg,
            timestamp: new Date(msg.timestamp)
          }))
        })
        setModelMessages(restoredMessages)
      }

      // 加载对话框记录
      const savedDialogMessages = localStorage.getItem(STORAGE_KEYS.DIALOG_MESSAGES)
      if (savedDialogMessages) {
        const parsedMessages = JSON.parse(savedDialogMessages)
        // 恢复时间戳为Date对象
        const restoredMessages: { [key: string]: ChatMessage[] } = {}
        Object.keys(parsedMessages).forEach(dialogId => {
          restoredMessages[dialogId] = parsedMessages[dialogId].map((msg: any) => ({
            ...msg,
            timestamp: new Date(msg.timestamp)
          }))
        })
        setDialogMessages(restoredMessages)
      }

      // 加载对话框模型配置
      const savedDialogModels = localStorage.getItem(STORAGE_KEYS.DIALOG_MODELS)
      if (savedDialogModels) {
        const parsedModels = JSON.parse(savedDialogModels)
        setDialogModels(parsedModels)
      }

      // 加载收藏数据
      const savedFavorites = localStorage.getItem(STORAGE_KEYS.FAVORITE_MODELS)
      if (savedFavorites) {
        const parsedFavorites = JSON.parse(savedFavorites)
        setFavoriteModels(parsedFavorites)
      }

      // 标记数据已加载完成
      setIsDataLoaded(true)
    } catch (error) {
      console.error('加载本地存储数据失败:', error)
      setIsDataLoaded(true) // 即使失败也要标记为已加载，避免卡住
    }
  }, [])

  // 优化的保存effect - 仅在数据实际变化时保存
  useEffect(() => {
    if (!isDataLoaded) return
    
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEYS.MODELS, JSON.stringify(models))
        localStorage.setItem(STORAGE_KEYS.MODEL_MESSAGES, JSON.stringify(modelMessages))
        localStorage.setItem(STORAGE_KEYS.DIALOG_MESSAGES, JSON.stringify(dialogMessages))
        localStorage.setItem(STORAGE_KEYS.DIALOG_MODELS, JSON.stringify(dialogModels))
        localStorage.setItem(STORAGE_KEYS.FAVORITE_MODELS, JSON.stringify(favoriteModels))
      } catch (error) {
        console.error('保存到localStorage失败:', error)
      }
    }, 500)
    
    return () => clearTimeout(timer)
  }, [models, modelMessages, dialogMessages, dialogModels, favoriteModels, isDataLoaded])

  return (
    <div className="min-h-screen bg-background">
      <div className="container p-4 pt-[3%] pl-[3%]">
        {/* 顶部导航 */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-4">
            {viewMode === "chat" && models.length > 0 && (
              <Button variant="ghost" onClick={() => setViewMode("marketplace")}>
                <ArrowLeft className="w-4 h-4 mr-2" />
                返回模型广场
              </Button>
            )}
            <h1 className="text-3xl font-bold">
              了解大模型
            </h1>
          </div>
          <div className="flex gap-2">
            {viewMode === "chat" && (
              <Button onClick={addModel}>
                <Plus className="w-4 h-4 mr-2" />
                添加模型
              </Button>
            )}
          </div>
        </div>

        {/* 主要内容区域 */}
        {viewMode === "marketplace" ? (
          <ModelMarketplace 
            onSelectModel={addModelFromMarketplace}
            onStartChat={startChatFromMarketplace}
            favoriteModels={favoriteModels}
            onToggleFavorite={toggleFavorite}
          />
        ) : (
          <>
            {models.length === 0 ? (
              <Card className="text-center py-12">
                <CardContent>
                  <p className="text-muted-foreground mb-4">还没有添加任何模型，点击上方按钮开始添加</p>
                  <Button onClick={addModel}>
                    <Plus className="w-4 h-4 mr-2" />
                    添加第一个模型
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-8 md:grid-cols-2">
                {models.map((model) => (
                  <ModelChat
                    key={model.id}
                    config={model}
                    messages={modelMessages[model.id] || []}
                    onUpdateConfig={(updates) => updateModel(model.id, updates)}
                    onUpdateMessages={(messages) => updateModelMessages(model.id, messages)}
                    onClearMessages={() => clearModelMessages(model.id)}
                    onRemove={() => removeModel(model.id)}
                    isDialog={false}
                    isFavorite={favoriteModels[model.id]}
                    onToggleFavorite={() => toggleFavorite(model.id)}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {/* 对话框 */}
        {Array.from(openDialogs).map((dialogId) => {
          const model = dialogModels[dialogId]
          if (!model) return null
          
          return (
            <Dialog
              key={dialogId}
              open={true}
              onOpenChange={(open) => {
                if (!open) {
                  closeDialog(dialogId)
                }
              }}
            >
              <DialogContent className="max-w-4xl max-h-[85vh] p-0">
                <DialogHeader className="sr-only">
                  <DialogTitle>{model.name}</DialogTitle>
                </DialogHeader>
                <ModelChat
                  config={model}
                  messages={dialogMessages[dialogId] || []}
                  onUpdateConfig={(updates) => updateDialogModel(dialogId, updates)}
                  onUpdateMessages={(messages) => updateDialogMessages(dialogId, messages)}
                  onClearMessages={() => clearDialogMessages(dialogId)}
                  onRemove={() => closeDialog(dialogId)}
                  isDialog={true}
                  isFavorite={favoriteModels[dialogId]}
                  onToggleFavorite={() => toggleFavorite(dialogId)}
                />
              </DialogContent>
            </Dialog>
          )
        })}
      </div>
    </div>
  )
}
