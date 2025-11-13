"use client"

import { useState } from "react"
import {
  Search,
  HelpCircle,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"

export default function FaqPage() {
  const [searchTerm, setSearchTerm] = useState("")

  const faqItems = [
    {
      question: "我应该如何开始我的第一个实验？",
      answer:
        "非常简单！只需跟着“四步入门”走：1. 在“蓝图”页用一句话描述您的想法并生成蓝图。2. 进入“智能体”页检阅AI为您生成的角色。3. 进入“运行”页点击播放，开始观察。4. 结束后，您还可以在“资源中心”的 Notebook 里进行深度分析。",
    },
    {
      question: "我必须会写代码才能使用这个平台吗？",
      answer:
        "完全不需要！平台的核心功能都为非技术人员设计，通过点击和输入文字即可完成。仅当您想实现标准设置无法满足的特殊逻辑（在蓝图的“规则”部分）或进行深度数据挖掘（使用“Notebook”）时，才需要编写代码。这些都是可选的高级功能。",
    },
    {
      question: "“蓝图”和“智能体”页面有什么区别？",
      answer:
        "这是一个核心概念。“蓝图”是设计阶段，您在这里定义的是智能体的“类型”和规则，就像制定“演员招募标准”。而“智能体”页面是准备阶段，系统会根据您的“标准”，为您“招募”来一大批具体的、拥有独立个性的AI演员，供您检阅和微调。",
    },
    {
      question: "模型库和我实验里用的模型有什么关系？",
      answer:
        "模型库是您的个人“AI大脑”仓库。您必须先在模型库中添加并正确配置（例如填入API Key）您想使用的模型，然后才能在实验的“蓝图”中选择它来驱动您的AI。可以理解为“先入库，后使用”。",
    },
    {
      question: "什么是 Notebook？我需要用它吗？",
      answer:
        "Notebook 是一个为高级用户准备的数据分析“手术刀”。如果平台自带的图表和分析无法满足您深入研究的需求，您可以使用 Notebook 通过编程方式对数据进行更复杂的处理和可视化。对于大多数用户来说，这不是一个必需的工具。",
    },
    {
      question: "为什么我点击“重新生成蓝图”，有些设置没有变？",
      answer:
        "“重新生成”功能主要影响由AI自动填充的创造性内容，如“世界逻辑”的详细描述或具体的智能体参数。而您手动固定的结构化设置（例如您选择的“场景设置”类型或您添加的特定参数），通常会予以保留，以便您可以在一个稳定的框架下，探索不同的AI生成内容。",
    },
    {
      question: "为什么我创建了实验，但它没有自动运行？",
      answer:
        "为了给您最终检查和准备的机会，实验在创建后不会自动运行。您需要进入‘运行与观察’页面，然后手动点击顶部工具栏左侧的‘运行’按钮（一个播放图标）来正式启动仿真。",
    },
  ]

  const filteredFaqItems = faqItems.filter((item) => {
    const searchTermLower = searchTerm.toLowerCase()
    if (item.question.toLowerCase().includes(searchTermLower)) return true
    if (item.answer.toLowerCase().includes(searchTermLower)) return true
    return false
  })

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-white">
      {/* 页头 */}
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-6 py-8">
          <div className="text-center">
            <div className="flex items-center justify-center mb-4">
              <div className="p-3 bg-gradient-to-r from-green-500 to-emerald-500 rounded-full">
                <HelpCircle className="h-8 w-8 text-white" />
              </div>
            </div>
            <h1 className="text-4xl font-bold text-gray-900 mb-2">常见问题</h1>
            <p className="text-xl text-gray-600 max-w-2xl mx-auto">
              在这里，您可以找到常见问题的解答，快速解决您的疑惑。
            </p>
          </div>

          {/* 搜索框 */}
          <div className="mt-8 max-w-2xl mx-auto">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400 h-5 w-5" />
              <Input
                type="text"
                placeholder="搜索问题..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-12 pr-4 py-3 text-lg bg-white border-gray-300 rounded-xl shadow-sm focus:border-blue-500 focus:ring-blue-500 text-gray-900"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-8">
        <Card className="bg-white border-gray-200">
          <CardHeader>
            <CardTitle className="text-2xl text-gray-900">常见问题解答</CardTitle>
            <p className="text-gray-600">查找常见问题的解决方案</p>
          </CardHeader>
          <CardContent>
            <Accordion type="single" collapsible className="w-full">
              {filteredFaqItems.map((item, index) => (
                <AccordionItem key={index} value={`item-${index}`}>
                  <AccordionTrigger className="text-left hover:text-blue-600">{item.question}</AccordionTrigger>
                  <AccordionContent className="text-gray-700 leading-relaxed">{item.answer}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}