"use client"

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
  BookCheck,
} from "lucide-react"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import Link from "next/link"

const featureHighlights = [
    {
        title: "实验蓝图 (Blueprint)",
        description: "AI将您的想法自动分解为详细、可执行的实验结构和参数。",
        icon: <FileJson className="h-5 w-5 sm:h-6 sm:w-6 text-gray-600"/>
    },
    {
        title: "实时模拟与可视化",
        description: "在2D/3D视图中直观地观察智能体的行为和互动，实时跟踪实验进展。",
        icon: <PlaySquare className="h-5 w-5 sm:h-6 sm:w-6 text-gray-600"/>
    },
    {
        title: "模块化能力协议 (MCP)",
        description: "为智能体赋予使用外部工具（如API、文件）的能力，扩展模拟的真实性。",
        icon: <Share2 className="h-5 w-5 sm:h-6 sm:w-6 text-gray-600"/>
    },
    {
        title: "问卷调查",
        description: "集成问卷调查功能，支持使用自定义问卷对LLM模拟的预设角色进行调研。",
        icon: <Notebook className="h-5 w-5 sm:h-6 sm:w-6 text-gray-600"/>
    },
]

export default function OverviewPage() {
  return (
    <div className="relative flex min-h-screen w-full flex-col bg-muted/40">
      <main className="relative z-10 flex flex-1 flex-col gap-3 sm:gap-4 p-3 sm:p-4 pb-6 sm:pb-8 md:pb-12 md:gap-8 md:p-8">

        {/* Welcome/Introduction Section */}
        <Card className="bg-gradient-to-br from-gray-50 to-gray-100 border-0 shadow-sm">
            <CardContent className="p-4 sm:p-6 md:p-8 flex flex-col items-center gap-4 sm:gap-6 md:gap-8">
                <div className="flex-1 text-center">
                    <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-gray-900">欢迎来到LLMs社会仿真模拟平台</h1>
                    <p className="mt-3 sm:mt-4 text-sm sm:text-base md:text-lg text-gray-600">
                        在这里，您可以构建复杂的虚拟社会，设计拥有不同行为逻辑的智能体，并通过运行模拟实验来探索和验证您的社会科学理论。
                    </p>
                </div>
            </CardContent>
        </Card>

        {/* Key Metrics */}
        <div className="grid gap-3 sm:gap-4 grid-cols-2 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs sm:text-sm font-medium">精选实验案例</CardTitle>
              <BookCheck className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl sm:text-2xl font-bold">4</div>
              <p className="text-xs text-muted-foreground">内置社会学、经济学等经典场景</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs sm:text-sm font-medium">单系统并发支持</CardTitle>
              <Bot className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl sm:text-2xl font-bold">100k+</div>
              <p className="text-xs text-muted-foreground">支持十万级别的智能体数量模拟</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs sm:text-sm font-medium">公共数据集</CardTitle>
              <Library className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl sm:text-2xl font-bold">12</div>
              <p className="text-xs text-muted-foreground">覆盖新闻、金融、健康等领域</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-xs sm:text-sm font-medium">支持的模拟结构</CardTitle>
              <Component className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-xl sm:text-2xl font-bold">3+</div>
              <p className="text-xs text-muted-foreground">城市、网络、Round-Robin等多种结构</p>
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-3 sm:gap-4 lg:gap-8 lg:grid-cols-2 lg:items-stretch">
            {/* Conversational Design Section */}
            <Card className="lg:col-span-1 bg-blue-50 border-blue-200 shadow-sm flex flex-col min-h-[400px] sm:min-h-[450px]">
                <CardHeader className="pb-3 sm:pb-4">
                    <CardTitle className="flex items-center gap-2 sm:gap-3">
                        <MessageSquare className="h-6 w-6 sm:h-8 sm:w-8 text-blue-600"/>
                        <span className="text-lg sm:text-xl md:text-2xl">对话式实验设计</span>
                    </CardTitle>
                    <CardDescription className="pt-1 sm:pt-2 text-sm sm:text-base">
                        忘掉繁琐的参数配置。只需用一句话描述您的实验想法，AI助手将自动为您构建完整的实验蓝图。
                    </CardDescription>
                </CardHeader>
                <CardContent className="flex-grow flex flex-col justify-center space-y-3 sm:space-y-4">
                    {/* User Message */}
                    <div className="flex items-start gap-2 sm:gap-3 justify-end">
                        <div className="bg-primary text-primary-foreground p-2 sm:p-3 rounded-lg max-w-[75%] sm:max-w-[85%]">
                            <p className="text-xs sm:text-sm italic">
                                我想模拟一个包含100人的社区，观察谣言在社区里的传播
                            </p>
                        </div>
                        <Avatar className="h-6 w-6 sm:h-8 sm:w-8">
                            <AvatarFallback className="text-xs sm:text-sm"><User className="h-3 w-3 sm:h-4 sm:w-4"/></AvatarFallback>
                        </Avatar>
                    </div>

                    {/* Assistant Message */}
                    <div className="flex items-start gap-2 sm:gap-3">
                        <Avatar className="h-6 w-6 sm:h-8 sm:w-8">
                            <AvatarFallback className="bg-blue-600 text-white">
                                <Bot className="h-3 w-3 sm:h-4 sm:w-4"/>
                            </AvatarFallback>
                        </Avatar>
                        <div className="bg-white border p-2 sm:p-3 rounded-lg max-w-[75%] sm:max-w-[85%]">
                            <p className="text-xs sm:text-sm">
                                谣言的初始传播人数是几人呢？
                            </p>
                            {/* <div className="flex items-center gap-2 text-xs text-muted-foreground mt-2">
                                <Loader2 className="h-3 w-3 animate-spin"/>
                                <span className="text-xs">实验资产生成中...</span>
                            </div> */}
                        </div>
                    </div>
                     <div className="flex items-start gap-2 sm:gap-3 justify-end">
                        <div className="bg-primary text-primary-foreground p-2 sm:p-3 rounded-lg max-w-[75%] sm:max-w-[85%]">
                            <p className="text-xs sm:text-sm italic">
                                定为10人吧
                            </p>
                        </div>
                        <Avatar className="h-6 w-6 sm:h-8 sm:w-8">
                            <AvatarFallback className="text-xs sm:text-sm"><User className="h-3 w-3 sm:h-4 sm:w-4"/></AvatarFallback>
                        </Avatar>
                    </div>

                    {/* Assistant Message */}
                    <div className="flex items-start gap-2 sm:gap-3">
                        <Avatar className="h-6 w-6 sm:h-8 sm:w-8">
                            <AvatarFallback className="bg-blue-600 text-white">
                                <Bot className="h-3 w-3 sm:h-4 sm:w-4"/>
                            </AvatarFallback>
                        </Avatar>
                        <div className="bg-white border p-2 sm:p-3 rounded-lg max-w-[75%] sm:max-w-[85%]">
                            <p className="text-xs sm:text-sm">
                                好的，这就为您生成实验用资产！
                            </p>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground mt-2">
                                <Loader2 className="h-3 w-3 animate-spin"/>
                                <span className="text-xs">实验资产生成中...</span>
                            </div>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Core Features Section */}
            <Card className="lg:col-span-1 flex flex-col">
                <CardHeader>
                    <CardTitle className="text-lg sm:text-xl md:text-2xl">其他平台特色功能</CardTitle>
                    <CardDescription className="text-sm sm:text-base">我们提供了一系列强大工具来支持您的研究。</CardDescription>
                </CardHeader>
                <CardContent className="flex-grow grid grid-cols-1 gap-4 sm:gap-6">
                    {featureHighlights.map((feature, index) => (
                        <div key={index} className="flex items-start gap-3 sm:gap-4">
                            <div className="p-2 sm:p-3 bg-gray-100 rounded-lg flex-shrink-0">
                                {feature.icon}
                            </div>
                            <div>
                                <h3 className="font-semibold text-sm sm:text-base md:text-lg">{feature.title}</h3>
                                <p className="text-xs sm:text-sm text-muted-foreground mt-1">{feature.description}</p>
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
