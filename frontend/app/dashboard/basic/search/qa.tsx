"use client"

import type React from "react"
import { useCallback, useState } from "react"
import { Button } from "@/components/ui/button"
import TextareaAutosize from 'react-textarea-autosize';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { Upload, Settings, Brain, Play, ChevronDown, X, File } from "lucide-react"
import axiosClient from "@/app/dashboard/basic/lib/api/client"
import { useRouter } from "next/navigation"
import { ScrollArea } from "@/components/ui/scroll-area"

export interface Structure {
  id: string;
  name: string;
  type: string;
}

export interface Model {
  id: string;
  name: string;
  disabled?: boolean;
}

export const structures: Structure[] = [
  { id: "City", name: "城市", type: "City" },
  { id: "Network", name: "网络", type: "Network" },
  { id: "Plain", name: "通用", type: "Plain" },
]

export const models: Model[] = [
  { id: "gpt-5-mini", name: "gpt-5-mini" },
  { id: "gpt-4o", name: "GPT-4o", disabled: true},
]

export interface TaskInterfaceProps {
  taskInput: string;
  onTaskInputChange: (value: string) => void;
  selectedStructure: Structure | null;
  onStructureChange: (structure: Structure | null) => void;
  selectedModel: Model | null;
  onModelChange: (model: Model | null) => void;
  uploadedFile: File | null;
  onFileChange: (file: File | null) => void;
  isHighlighting?: boolean;
}


export default function TaskInterface({
  taskInput,
  onTaskInputChange,
  selectedStructure,
  onStructureChange,
  selectedModel,
  onModelChange,
  uploadedFile,
  onFileChange,
  isHighlighting,
}: TaskInterfaceProps) {
  const [isUploading, setIsUploading] = useState<boolean>(false)
  const router = useRouter()

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      setIsUploading(true)
      // Simulating upload for UI feedback. In a real scenario, you'd use the actual upload progress.
      const timer = setTimeout(() => {
        setIsUploading(false)
        onFileChange(file)
      }, 1000)
      return () => clearTimeout(timer)
    }
  }

  const handleRemoveFile = () => {
    onFileChange(null)
  }

  const handleStart = useCallback(async () => {
    if (!taskInput.trim() || !selectedStructure || !selectedModel) {
      return
    }

    const response = await axiosClient.post("/experiments/create", {
      idea: taskInput,
      structure: selectedStructure.type,
      model: selectedModel.id,
    })
    // 基础客户端的响应拦截器已返回 data，本地命名更明确
    const exp_id = response?.id
    if (!exp_id) {
      console.error("创建实验返回值缺少 id", response)
      return
    }

    router.push(`/dashboard/basic/experiment/blueprint?experimentID=${exp_id}&isGenerate=true`)
  }, [taskInput, selectedStructure, selectedModel, router])

  return (
    <div className="w-full h-full flex items-center justify-center p-2 sm:p-4">
      <div className={`relative w-full h-full max-w-full sm:max-w-3xl mx-auto flex flex-col rounded-xl sm:rounded-2xl bg-white/60 backdrop-blur-xl border shadow-xl sm:shadow-2xl shadow-gray-200/50 overflow-hidden transition-all duration-500 ease-in-out ${isHighlighting ? 'border-blue-500 shadow-blue-500/30' : 'border-gray-200'} min-h-[300px]`}>
        {/* 文件上传预览区域 */}
        {uploadedFile && (
          <div className="p-3 border-b border-gray-200 bg-gray-50/50 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm text-gray-700">
              <File className="w-4 h-4 text-gray-500" />
              <span>{uploadedFile.name}</span>
              <span className="text-gray-400 text-xs">({(uploadedFile.size / 1024).toFixed(2)} KB)</span>
            </div>
            <Button variant="ghost" size="icon" className="w-6 h-6" onClick={handleRemoveFile}>
              <X className="w-4 h-4" />
            </Button>
          </div>
        )}

        {/* Textarea 作为可滚动的主体区域 */}
        <ScrollArea className="flex-1">
          <textarea
            rows={4}
            placeholder="一句话创建你的实验..."
            value={taskInput}
            onChange={(e) => onTaskInputChange(e.target.value)}
            className="w-full h-full text-xl sm:text-2xl lg:text-3xl border-0 rounded-none bg-transparent resize-none focus-visible:ring-none focus-visible:ring-offset-none focus-visible:outline-none overflow-y-auto leading-relaxed"
            style={{
              paddingLeft: '16px',
              paddingRight: '16px',
              paddingTop: '16px',
              paddingBottom: '16px',
              lineHeight: '1.6',
            }}
          />
        </ScrollArea>

        {/* 底部按钮区域 */}
        <div className="p-2 sm:p-3 border-t border-gray-200 bg-gray-50/50 flex items-center justify-between flex-wrap gap-2">
          {/* 左侧按钮组 */}
          <div className="flex items-center gap-2">
            {/* 文件上传按钮 */}
            <div className="relative">
              <input
                type="file"
                id="file-upload"
                className="hidden"
                onChange={handleFileUpload}
                accept=".txt,.pdf,.doc,.docx,.json"
              />
              <Button
                variant="ghost"
                size="sm"
                className="flex items-center gap-1 px-1.5 sm:px-2 py-1 h-7 sm:h-8 text-gray-600 hover:text-gray-800 hover:bg-gray-100"
                onClick={() => document.getElementById("file-upload")?.click()}
                disabled={true}
              >
                <Upload className="w-3 h-3 sm:w-4 sm:h-4" />
                <span className="text-xs hidden sm:inline">上传</span>
              </Button>
            </div>

            {/* 结构选择下拉菜单 */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="flex items-center gap-1 px-1.5 sm:px-2 py-1 h-7 sm:h-8 text-gray-600 hover:text-gray-800 hover:bg-gray-100"
                >
                  <Settings className="w-3 h-3 sm:w-4 sm:h-4" />
                  <span className="text-xs sm:inline">{selectedStructure === null ? "结构" : selectedStructure.name}</span>
                  <ChevronDown className="w-3 h-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48 z-50">
                <div className="px-2 py-1.5 text-sm font-medium text-gray-500">结构选择</div>
                <DropdownMenuSeparator />
                {structures.map((structure) => (
                  <DropdownMenuItem
                    key={structure.id}
                    onClick={() => onStructureChange(structure)}
                    className="cursor-pointer"
                  >
                    <div className="flex flex-col">
                      <span>{structure.name}</span>
                      <span className="text-xs text-gray-500 capitalize">{structure.type}</span>
                    </div>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            {/* 模型选择下拉菜单 */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="flex items-center gap-1 px-1.5 sm:px-2 py-1 h-7 sm:h-8 text-gray-600 hover:text-gray-800 hover:bg-gray-100"
                >
                  <Brain className="w-3 h-3 sm:w-4 sm:h-4" />
                  <span className="text-xs sm:inline">{selectedModel === null ? "模型" : selectedModel.name}</span>
                  <ChevronDown className="w-3 h-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48 z-50">
                <div className="px-2 py-1.5 text-sm font-medium text-gray-500">模型选择</div>
                <DropdownMenuSeparator />
                {models.map((model) => (
                  <DropdownMenuItem
                    key={model.id}
                    onClick={() => onModelChange(model)}
                    className="cursor-pointer"
                    disabled={model.disabled}
                  >
                    {model.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <Button
            onClick={handleStart}
            size="sm"
            className="flex items-center gap-1 px-3 py-1 h-8 bg-blue-600 hover:bg-blue-700 text-white text-xs"
            disabled={!taskInput.trim() || !selectedStructure || !selectedModel}
          >
            <Play className="w-3 h-3" />
            创建
          </Button>
        </div>
      </div>
    </div>
  )
}

// {/* 选择状态显示 */}
// {(selectedStructure !== null || selectedModel !== null) && (
//   <div className="mt-6 p-4 bg-gray-50 rounded-lg">
//     <div className="text-sm text-gray-600">
//       <div className="flex gap-4">
//         {selectedStructure !== null && (
//           <span>
//             结构: <strong>{selectedStructure.name}</strong>
//           </span>
//         )}
//           {selectedModel !== null && (
//           <span>
//             模型: <strong>{selectedModel.name}</strong>
//           </span>
//         )}
//       </div>
//     </div>
//   </div>
// )}
