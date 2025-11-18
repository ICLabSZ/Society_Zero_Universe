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
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center p-6">
      <div className="w-full max-w-5xl">
        <div className="mb-8 text-center">
          <h1 className="mb-2 text-4xl font-bold text-foreground">选择实验版本</h1>
          <p className="text-lg text-muted-foreground">选择适合您需求的实验环境版本</p>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {/* Basic Version */}
          <Card className="relative overflow-hidden border-2 transition-all hover:border-primary/50 flex flex-col">
            <CardHeader>
              <div className="mb-2 flex items-center justify-between">
                <Badge variant="secondary" className="text-xs">
                  基础版
                </Badge>
                <Zap className="h-5 w-5 text-muted-foreground" />
              </div>
              <CardTitle className="text-2xl">Basic</CardTitle>
              <CardDescription className="text-base">适合入门用户和简单实验场景</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col justify-between space-y-6">
              <div className="space-y-3">
                <div className="flex items-start gap-2">
                  <Check className="mt-0.5 h-5 w-5 text-primary" />
                  <span className="text-sm text-foreground">体验仿真实验运行</span>
                </div>
                <div className="flex items-start gap-2">
                  <Check className="mt-0.5 h-5 w-5 text-primary" />
                  <span className="text-sm text-foreground">问卷调查智能体</span>
                </div>
                <div className="flex items-start gap-2">
                  <Check className="mt-0.5 h-5 w-5 text-primary" />
                  <span className="text-sm text-foreground">多种基础学术工具</span>
                </div>
              </div>
              <Button className="w-full bg-transparent" variant="outline" onClick={() => selectVersion("basic")}>
                选择 Basic 版本
              </Button>
            </CardContent>
          </Card>

          {/* Pro Version */}
          <Card className="relative overflow-hidden border-2 border-primary transition-all hover:border-primary/80 flex flex-col">
            <div className="absolute right-0 top-0 bg-primary px-3 py-1">
              <span className="text-xs font-semibold text-primary-foreground">推荐</span>
            </div>
            <CardHeader>
              <div className="mb-2 flex items-center justify-between">
                <Badge className="bg-primary text-xs text-primary-foreground">专业版</Badge>
                <Sparkles className="h-5 w-5 text-primary" />
              </div>
              <CardTitle className="text-2xl">Pro</CardTitle>
              <CardDescription className="text-base">适合专业用户和复杂实验需求</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-1 flex-col justify-between space-y-6">
              <div className="space-y-3">
                <div className="flex items-start gap-2">
                  <Check className="mt-0.5 h-5 w-5 text-primary" />
                  <span className="text-sm text-foreground">所有 Basic 功能</span>
                </div>
                <div className="flex items-start gap-2">
                  <Check className="mt-0.5 h-5 w-5 text-primary" />
                  <span className="text-sm text-foreground">即对话即生成的体验</span>
                </div>
                <div className="flex items-start gap-2">
                  <Check className="mt-0.5 h-5 w-5 text-primary" />
                  <span className="text-sm text-foreground">定制化实验设计</span>
                </div>
                <div className="flex items-start gap-2">
                  <Check className="mt-0.5 h-5 w-5 text-primary" />
                  <span className="text-sm text-foreground">实验记录本功能</span>
                </div>
                <div className="flex items-start gap-2">
                  <Check className="mt-0.5 h-5 w-5 text-primary" />
                  <span className="text-sm text-foreground">高级数据分析和报表</span>
                </div>
              </div>
              <Button className="w-full bg-transparent" variant="outline" onClick={() => selectVersion("pro")}>
                选择 Pro 版本
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
