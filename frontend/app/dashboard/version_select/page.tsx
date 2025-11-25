"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Check, Zap, Sparkles } from "lucide-react"

export default function VersionSelector() {
  const router = useRouter()
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
    // Check if user has already selected a version
    const selectedVersion = sessionStorage.getItem("experimentVersion")
    if (selectedVersion) {
      router.push(`/dashboard/${selectedVersion}`)
    }
  }, [router])

  const selectVersion = (version: "basic" | "pro") => {
    sessionStorage.setItem("experimentVersion", version)
    router.push(`/dashboard/${version}`)
  }

  if (!mounted) {
    return null
  }

  return (
    <div className="flex w-full justify-center px-3 sm:px-4 md:px-6 py-4 sm:py-6 lg:py-8">
      <div className="w-full max-w-4xl sm:max-w-5xl">
        <div className="mb-4 sm:mb-6 lg:mb-8 text-center">
          <h1 className="mb-2 text-2xl sm:text-3xl lg:text-4xl font-bold text-foreground">选择实验版本</h1>
          <p className="text-sm sm:text-base lg:text-lg text-muted-foreground max-w-xl sm:max-w-2xl mx-auto px-2 sm:px-4">选择适合您需求的实验环境版本</p>
        </div>

        <div className="grid w-full gap-3 sm:gap-4 md:gap-6 lg:gap-8 md:grid-cols-2">
          {/* Basic Version */}
          <div className="relative group">
            <div className="h-[280px] sm:h-[400px] bg-white rounded-2xl shadow-lg hover:shadow-xl transition-all duration-300 border border-gray-200 overflow-hidden flex flex-col">
              {/* Header */}
              <div className="bg-gradient-to-r from-blue-500 to-blue-600 p-3 sm:p-4 md:p-5 text-white">
                <div className="flex items-center justify-between mb-2">
                  <Badge className="bg-white/20 text-white text-xs font-medium px-2 py-1">
                    基础版
                  </Badge>
                  <Zap className="h-4 w-4 sm:h-5 sm:w-5" />
                </div>
                <div className="flex items-baseline gap-1">
                  <h2 className="text-base sm:text-3xl font-bold">Basic</h2>
                </div>
                <p className="text-xs opacity-90">适合入门用户的体验社会模拟</p>
              </div>

              {/* Content */}
              <div className="p-3 sm:p-4 md:p-5 flex-1 flex flex-col justify-center">
                <div className="space-y-2 sm:space-y-3 mb-6">
                  {[
                    "简洁易用界面",
                    "支持MCPs功能",
                    "使用自然语言启动模拟实验",
                    "体验仿真实验运行",
                    "四种可用的模拟模版",
                  ].map((feature, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <div className="w-3 h-3 sm:w-4 sm:h-4 bg-blue-100 rounded-full flex items-center justify-center flex-shrink-0">
                        <Check className="h-2 w-2 sm:h-3 sm:w-3 text-blue-600" />
                      </div>
                      <span className="text-xs sm:text-sm text-gray-700">{feature}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Button - Fixed position at bottom */}
              <div className="p-3 sm:p-4 md:p-5 pt-0">
                <Button
                  className="w-full bg-blue-500 hover:bg-blue-600 text-white font-medium py-2 sm:py-3 rounded-lg transition-colors"
                  onClick={() => selectVersion("basic")}
                >
                  选择 Basic 版本
                </Button>
              </div>
            </div>
          </div>

          {/* Pro Version */}
          <div className="relative group">
            <div className="absolute -top-2 left-1/2 transform -translate-x-1/2 z-10">
              <div className="bg-gradient-to-r from-purple-600 to-pink-600 text-white px-3 sm:px-4 py-1 rounded-full text-xs font-medium shadow-lg">
                ⭐ 推荐选择
              </div>
            </div>
            <div className="h-[280px] sm:h-[400px] bg-white rounded-2xl shadow-xl hover:shadow-2xl transition-all duration-300 border border-purple-300 overflow-hidden flex flex-col">
              {/* Header */}
              <div className="bg-gradient-to-r from-purple-600 to-pink-600 p-3 sm:p-4 md:p-5 text-white">
                <div className="flex items-center justify-between mb-2">
                  <Badge className="bg-white/20 text-white text-xs font-medium px-2 py-1">
                    专业版
                  </Badge>
                  <Sparkles className="h-4 w-4 sm:h-5 sm:w-5" />
                </div>
                <div className="flex items-baseline gap-1">
                  <h2 className="text-base sm:text-3xl font-bold">Pro</h2>
                </div>
                <p className="text-xs opacity-90">专业的社会模拟实验设计</p>
              </div>

              {/* Content */}
              <div className="p-3 sm:p-4 md:p-5 flex-1 flex flex-col justify-center">
                <div className="space-y-1 sm:space-y-1.5 mb-4">
                  {[
                    "对话式实验设计",
                    "全自动资产生成",
                    "支持10万+智能体模拟",
                    "支持全息实验记录本",
                    "模拟实验全流程可跟踪",
                  ].map((feature, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <div className="w-3 h-3 sm:w-4 sm:h-4 bg-purple-100 rounded-full flex items-center justify-center flex-shrink-0">
                        <Check className="h-2 w-2 sm:h-3 sm:w-3 text-purple-600" />
                      </div>
                      <span className="text-xs sm:text-sm text-gray-700">{feature}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Button - Fixed position at bottom */}
              <div className="p-3 sm:p-4 md:p-5 pt-0">
                <Button
                  className="w-full bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-700 hover:to-pink-700 text-white font-medium py-2 sm:py-3 rounded-lg transition-all transform hover:scale-105"
                  onClick={() => selectVersion("pro")}
                >
                  选择 Pro 版本
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
