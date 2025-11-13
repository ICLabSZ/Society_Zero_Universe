"use client"

import Link from "next/link"
import {
  Bot,
  Component,
  Cpu,
  FileJson,
  Library,
  Loader2,
  MessageSquare,
  Notebook,
  PlaySquare,
  Share2,
  User,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"

const featureHighlights = [
    {
        title: "实验蓝图 (Blueprint)",
        description: "AI将您的想法自动分解为详细、可执行的实验结构和参数。",
        icon: <FileJson className="h-6 w-6 text-gray-600"/>
    },
    {
        title: "实时模拟与可视化",
        description: "在2D/3D视图中直观地观察智能体的行为和互动，实时跟踪实验进展。",
        icon: <PlaySquare className="h-6 w-6 text-gray-600"/>
    },
    {
        title: "模块化能力协议 (MCP)",
        description: "为智能体赋予使用外部工具（如API、文件）的能力，扩展模拟的真实性。",
        icon: <Share2 className="h-6 w-6 text-gray-600"/>
    },
    {
        title: "Notebook 集成",
        description: "无缝集成Jupyter Notebook，提供强大的数据分析和自定义脚本能力。",
        icon: <Notebook className="h-6 w-6 text-gray-600"/>
    },
]

export default function OverviewPage() {
  return (
    <div className="relative flex min-h-screen w-full flex-col bg-muted/40 overflow-hidden">
      {/* Background Logo Watermark */}
      <img
        src="/logo/Society Zero Universe-black.png"
        alt="Logo Watermark"
        className="absolute bottom-0 right-0 w-1/4 h-auto translate-x-1/4 translate-y-1/4 opacity-20 pointer-events-none z-0"
      />

      <main className="relative z-10 flex flex-1 flex-col gap-4 p-4 md:gap-8 md:p-8">
        {/* Welcome/Introduction Section */}
        <Card className="bg-gradient-to-br from-gray-50 to-gray-100 border-0 shadow-sm">
            <CardContent className="p-8 flex flex-col md:flex-row items-center gap-8">
                <div className="flex-1">
                    <h1 className="text-4xl font-bold tracking-tight text-gray-900">欢迎来到智能体社会模拟平台</h1>
                    <p className="mt-4 text-lg text-gray-600">
                        在这里，您可以构建复杂的虚拟社会，设计拥有不同行为逻辑的智能体（Agent），并通过运行模拟实验来探索和验证您的社会科学理论。从信息传播到经济市场，释放您的想象力，洞察复杂系统背后的规律。
                    </p>
                </div>
            </CardContent>
        </Card>

        {/* Key Metrics */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">精选实验案例</CardTitle>
              <Bot className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">20+</div>
              <p className="text-xs text-muted-foreground">内置社会学、经济学等经典场景</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">开放模型架构</CardTitle>
              <Cpu className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">开放架构</div>
              <p className="text-xs text-muted-foreground">内置免费模型，并支持接入付费API</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">公共数据集</CardTitle>
              <Library className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">14+</div>
              <p className="text-xs text-muted-foreground">覆盖新闻、金融、健康等领域</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">支持的模拟结构</CardTitle>
              <Component className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">3+</div>
              <p className="text-xs text-muted-foreground">城市、网络、市场等多种结构</p>
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-4 md:gap-8 lg:grid-cols-2 lg:items-stretch">
            {/* Conversational Design Section */}
            <Card className="lg:col-span-1 bg-blue-50 border-blue-200 shadow-sm flex flex-col min-h-[450px]">
                <CardHeader>
                    <CardTitle className="flex items-center gap-3">
                        <MessageSquare className="h-8 w-8 text-blue-600"/>
                        <span className="text-2xl">对话式实验设计</span>
                    </CardTitle>
                    <CardDescription className="pt-2 text-base">
                        忘掉繁琐的参数配置。只需用一句话描述您的实验想法，我们的AI助手将自动为您构建完整的实验蓝图。
                    </CardDescription>
                </CardHeader>
                <CardContent className="flex-grow flex flex-col justify-center space-y-4">
                    {/* User Message */}
                    <div className="flex items-start gap-3 justify-end">
                        <div className="bg-primary text-primary-foreground p-3 rounded-lg max-w-[85%]">
                            <p className="text-sm italic">
                                “模拟一个包含基本面投资者和趋势投资者的金融市场，观察在没有外部冲击的情况下，资产泡沫如何内生形成与崩溃...”
                            </p>
                        </div>
                        <Avatar>
                            <AvatarFallback><User className="h-5 w-5"/></AvatarFallback>
                        </Avatar>
                    </div>

                    {/* Assistant Message */}
                    <div className="flex items-start gap-3">
                        <Avatar>
                            <AvatarFallback className="bg-blue-600 text-white">
                                <Bot className="h-5 w-5"/>
                            </AvatarFallback>
                        </Avatar>
                        <div className="bg-white border p-3 rounded-lg max-w-[85%]">
                            <p className="text-sm">
                                好的，已理解您的实验意图。正在为您生成包含两种投资者Agent的金融市场蓝图，并配置价格波动和交易行为的核心逻辑...
                            </p>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground mt-2">
                                <Loader2 className="h-3 w-3 animate-spin"/>
                                蓝图生成中...
                            </div>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Core Features Section */}
            <Card className="lg:col-span-1 flex flex-col">
                <CardHeader>
                    <CardTitle>平台特色功能</CardTitle>
                    <CardDescription>我们提供了一系列强大工具来支持您的研究。</CardDescription>
                </CardHeader>
                <CardContent className="flex-grow grid grid-cols-1 sm:grid-cols-2 gap-6">
                    {featureHighlights.map((feature, index) => (
                        <div key={index} className="flex items-start gap-4">
                            <div className="p-3 bg-gray-100 rounded-lg">{feature.icon}</div>
                            <div>
                                <h3 className="font-semibold text-lg">{feature.title}</h3>
                                <p className="text-sm text-muted-foreground mt-1">{feature.description}</p>
                            </div>
                        </div>
                    ))}
                </CardContent>
            </Card>
        </div>
      </main>
    </div>
  )
}
