"use client"

import { useState } from "react"
import {
  Search,
  Users,
  FlaskConical,
  BadgeInfo,
  HelpCircle,
  MessageSquare,
  Play,
  FileText,
  Library,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import Image from "next/image"
import { Input } from "@/components/ui/input"

export default function HelpCenterPage() {
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedCategory, setSelectedCategory] = useState("getting-started")

  const helpSections = [
    {
      id: "getting-started",
      title: "快速入门",
      icon: Play,
      description: "了解平台核心概念与实验流程",
      color: "from-blue-500 to-cyan-500",
      articles: [
        {
          title: "平台是做什么的？",
          content: [
            {
              type: "text",
              value:
                "欢迎使用 Society Zero Universe！这是一个强大的社会科学仿真平台。简单来说，您可以像“上帝”一样，创建一个微缩的虚拟社会，并观察在您设定的规则下，社会中的AI“小人”（我们称之为“智能体”）是如何互动和演变的。这对于测试社会科学理论、预测政策影响或纯粹探索复杂社会现象都非常有用。",
            },
            {
              type: "image",
              src: "/manual/截屏2025-07-07 20.07.21.png",
              alt: "平台首页",
            },
          ],
        },
        {
          title: "三个必须知道的核心概念",
          content:
            "在开始之前，让我们先了解三个核心概念：\n\n• 实验想法 (Experiment Idea): 这是您研究的起点，一个您想要探索的简单问题或情境。您只需要用大白话描述出来。例如：“在一个存在个性化推荐算法的社交网络中，谣言是如何传播的？”\n\n• 蓝图 (Blueprint): 这是您“想法”的“施工图纸”。当您输入想法后，AI会为您自动生成一份详尽的实验蓝图。它定义了虚拟世界的一切规则，包括世界的物理法则、时间如何流逝、需要多少种智能体、每种智能体的性格特征等等。您可以在生成后对这份“图纸”进行精细修改。\n\n• 智能体 (Agents): 这些是您虚拟世界中的AI“居民”。它们会根据您在“蓝图”中为它们设定的规则和性格，独立地进行思考、决策和互动。",
        },
        {
          title: "您的第一个实验：四步入门",
          content: [
            {
              type: "text",
              value:
                "完成一个实验的核心流程非常清晰，只需遵循以下四步：\n\n1. 蓝图设计: 在“实验”模块中，从您的一个“想法”开始，生成并微调实验的“蓝图”。这是整个研究的地基。\n\n2. 智能体生成: 基于设计好的“蓝图”，一键生成所有参与实验的AI“居民”。您可以逐一查看，甚至修改它们的出厂设置。\n\n3. 运行与观察: 进入“运行”界面，启动仿真。您将可以像看电影一样，实时观察智能体的互动和整个社会的变化，并随时暂停、回溯。\n\n4. 分析与探索: 实验结束后，平台会提供基础的数据分析图表。如果您是高级用户，还可以使用“资源中心”的 Notebook 工具，像数据科学家一样进行更深入的探索。",
            }
          ],
        },
      ],
    },
    {
      id: "blueprint",
      title: "第一步：定义实验蓝图",
      icon: FileText,
      description: "将您的想法，转化为实验的“施工图纸”",
      color: "from-green-500 to-emerald-500",
      articles: [
        {
          title: "最快入门：从一个模板开始",
          content: [
            {
              type: "text",
              value:
                "如果您是第一次使用平台，我们强烈建议您从一个预设的模板开始。在“开始实验”页面，您会看到四个精心设计的实验模板：传播、管理、城市治理和经济。只需点击“运行XX模板”，系统就会自动为您填充好一个结构化的、高质量的实验想法。您可以在此基础上修改，或直接点击生成，轻松体验平台的强大功能。",
            },
            {
              type: "image",
              src: "/manual/截屏2025-07-07 19.59.59.png",
              alt: "首页上四个醒目的模板卡片",
            },
          ],
        },
        {
          title: "核心操作：从“想法”到“蓝图”",
          content:
            "您也可以从零开始。在“实验idea”输入框中，用自然语言描述您的研究想法，然后点击“重新生成”按钮。我们的人工智能会“阅读”您的想法，并为您自动生成一份结构化的实验蓝图。\n\n【重要提示】生成过程是流式的，大约需要1分钟。在此期间，您会看到右侧的蓝图配置项被逐一实时生成和填充。您无需等到过程完全结束，就可以浏览和修改已生成的部分。",
        },
        {
          title: "实时编辑与自动同步",
          content: [
            {
              type: "text",
              value:
                "蓝图的强大之处在于它的高度灵活性。AI生成后，您可以点击并编辑几乎所有的配置项——从世界的背景描述，到某个智能体类型的具体参数。所有的修改都会被自动同步和保存。您可以随时在AI生成的基础上，加入自己精确的手动调整，将您的奇思妙想变为现实。",
            },
            {
              type: "image",
              src: "/manual/截屏2025-07-07 20.07.55.png",
              alt: "蓝图配置页面",
            }
          ]
        },
        {
          title: "认识蓝图的五个核心部分",
          content:
            "蓝图就像一份详尽的电影剧本大纲，它规定了虚拟世界的一切。您可以在AI生成后，对以下五个部分进行微调：\n\n• 世界配置: 定义您虚拟世界的宏观背景和物理规则。例如，这个世界是和平还是充满冲突？经济是繁荣还是萧条？您还可以在这里为AI助理选择不同的大模型。\n\n• 时间配置: 设定时间的流逝方式。您可以定义时间流逝的规则，并设定仿真的基本时间单位（Tick）代表现实中的多长时间，例如一天或一小时。\n\n• Agent 配置: 这是角色设计的核心。您可以定义世界中存在几种“类型”（Category）的智能体，例如“保守派市民”和“激进派市民”。对于每一种类型，您都可以设定它们通用的“参数”（如初始财富）和“属性”（如性格特征）。\n\n• 场景设置: 选择您的世界“舞台”是什么样的。例如，它是一个基于地理位置、有明确空间关系的“城市”，还是一个只看重连接关系的“社交网络”？\n\n• 规则: (高级功能) 如果您懂编程，可以在这里用Python代码定义更复杂的、独一无二的世界规则，实现标准设置无法满足的特殊逻辑。",
        },
      ],
    },
    {
      id: "agents",
      title: "第二步：生成智能体",
      icon: Users,
      description: "检阅并微调您的AI演员阵容",
      color: "from-purple-500 to-pink-500",
      articles: [
        {
          title: "从“标准”到“演员”",
          content:
            "如果您在“蓝图”步骤中定义的是“演员招募标准”，那么在这个页面，系统已经根据您的标准，为您“招募”来了一整批具体的、拥有独立个性与背景的AI演员。您可以在这里检阅您的演员阵容，并进行最终的调整。",
        },
        {
          title: "主要操作与功能",
          content: [
            {
              type: "text",
              value:
                "这个页面的核心功能都集中在顶部的工具栏和左右两侧的面板中：\n\n• 重新生成: 如果您对当前的智能体阵容不满意，可以点击此按钮，系统会保留您的蓝图设置，为您重新生成一批全新的智能体。\n\n• 查看与编辑: 在左侧列表中点击任意智能体，右侧的“角色卡”会显示其所有详细信息。在这里，您可以手动修改它的任何属性，例如它的名字、财富，甚至是性格。\n\n• 添加/复制/删除: 您拥有完全的控制权。可以手动“添加”一个全新的智能体，“复制”一个现有智能体来快速创建相似角色，或者“删除”任何您不想要的角色。\n\n• 导入/导出: (高级功能) 方便您将精心调校的智能体阵容保存为文件，并在其他实验中复用。",
            },
            {
              type: "image",
              src: "/manual/截屏2025-07-07 20.15.14.png",
              alt: "智能体管理页面",
            }
          ]
        },
        {
          title: "【重要】关于保存",
          content:
            "请注意，所有手动的修改（如编辑、添加、删除智能体）都需要点击页面上出现的“保存更改”按钮才会生效。如果您在未保存的情况下离开页面，系统会弹出提示，防止您的心血白费。",
        },
        {
          title: "准备就绪，开始实验！",
          content:
            "当您对所有的AI演员都感到满意后，就可以点击工具栏上的“开始实验”按钮，正式进入激动人心的仿真运行阶段！",
        },
      ],
    },
    {
      id: "running",
      title: "第三步：运行与观察",
      icon: FlaskConical,
      description: "交互式仿真、数据分析与过程干预",
      color: "from-orange-500 to-red-500",
      articles: [
        {
          title: "核心概念：场景结构 (Structure)",
          content: [
            {
              type: "text",
              value:
                "在深入了解其功能前，您必须先理解一个核心概念：场景结构 (Structure)。您在“蓝图”的“场景设置”中选择的选项（如城市、社交网络），将根本性地决定本页面的外观和可用工具。\n\n• 城市结构 (City Structure): 提供带有地理空间信息的2D或3D可视化视图。\n• 网络结构 (Network Structure): 以节点和连线的形式展示智能体间的关系拓扑。\n• 纯文本结构 (Plain Structure): 无图形界面，仅以日志流形式展示所有事件。",
            },
            {
              type: "image",
              src: "/manual/截屏2025-07-07 21.16.21.png",
              alt: "城市场景",
            },
            {
              type: "image",
              src: "/manual/截屏2025-07-07 21.17.54.png",
              alt: "网络场景",
            }
          ]
        },
        {
          title: "主视图 (Main Viewer) 与时间控制",
          content:
            "【重要提示】当您完成所有智能体的配置并进入本页面后，实验并不会自动开始。您必须手动点击页面顶部工具栏左侧的“运行”按钮（一个播放图标），才能正式启动整个仿真过程。\n\n主视图是实验的可视化核心，其内容由您选择的场景结构决定。例如，在“城市结构”下您会看到地图，在“网络结构”下您会看到关系图。\n\n下方的“时间控制栏”允许您播放、暂停、调节仿真速度。其核心是“时间轴滑块”，您可以随时拖动它回溯到任意历史时刻，页面上的所有数据（包括主视图和分析侧边栏）都会同步更新，这对于复盘分析至关重要。",
        },
        {
          title: "分析侧边栏：深入数据洞察",
          content:
            "右侧的分析侧边栏是您进行数据分析和实验干预的主要工作区：\n\n1. 统计看板: 点击“统计”按钮，可打开宏观数据看板。它会自动将实验数据汇总为三类图表：构成分析（如智能体类型分布）、趋势分析（如关键指标随时间的变化）和行为分析（如各种动作的发生频率）。\n\n2. 角色面板: 在主视图中选中一个智能体后，此面板将展示其所有微观数据。除了基础属性、目标和观察外，最核心的是“思考链”，它详细记录了智能体从接收信息到做出决策的全过程。\n\n3. 参数面板: 参数面板展示了当前选中的智能体，具体某个参数的变化。\n\n4. 指标面板：指标面板按照每一个时间步，将所有智能体进行统计，并展示为折线图。",
        },
        {
          title: "场景结构带来的专属功能",
          content: [
            {
              type: "text",
              value:
                "除了主视图变化，不同的场景结构还会为“运行”页面提供专属的分析工具。例如：\n\n• 当使用“网络结构”时，控制栏会额外出现“帖子浏览器”按钮，详情面板也会为每个智能体增加一个“信息流(Feed)”标签页，用以展示该智能体接收到的所有帖子信息。这是其他结构所不具备的。\n\n因此，在进行实验时，请充分利用您所选场景提供的特色功能，进行更深入的探索。",
            },
            {
              type: "image",
              src: "/manual/截屏2025-07-07 21.18.10.png",
              alt: "帖子浏览器",
            }
          ]
        },
      ],
    },
    {
      id: "resources",
      title: "资源中心",
      icon: Library,
      description: "管理实验的“大脑”、“食物”与“手术刀”",
      color: "from-sky-500 to-indigo-500",
      articles: [
        {
          title: "模型库：智能体的“大脑”",
          content:
            "模型库是驱动您所有AI智能体思考和决策的核心。您可以把它看作是存放各种不同“大脑”（大语言模型）的仓库。在这里，您可以：\n\n• 从模型市场添加新模型: 我们提供了一个包含多种业界领先模型的市场，您可以一键将它们添加到您的个人库中。\n\n• 配置模型: 这是最关键的一步。您必须为每个模型填入有效的API Key和相关信息，否则实验将无法运行。这相当于为“大脑”接上能源。\n\n• 对话测试: 在将模型用于昂贵的实验前，您可以先在这里直接与它对话，测试它的性能、风格和知识水平，确保它符合您的研究需求。",
        },
        {
          title: "数据集库：智能体的“食物”",
          content:
            "数据集库是存放您研究资料的地方。您可以上传和管理在实验中可能需要用到的各种数据文件（例如，新闻文章、历史文献、统计报告等）。这些数据可以作为外部知识，在实验过程中被智能体“阅读”和“学习”，从而影响它们的行为。",
        },
        {
          title: "Notebook：数据分析的“手术刀”",
          content:
            "Notebook 是一个为高级用户准备的强大数据分析工具，就像一个数字化的科研笔记本。当实验结束，平台内置的图表无法满足您深入探索的需求时，您可以在这里大展身手。通过编写简单的代码指令，您可以：\n\n• 加载详细的实验原始数据。\n• 进行复杂的统计分析。\n• 创建高度自定义的可视化图表，发现内置分析未能揭示的深层规律。",
        },
      ],
    },
    {
      id: "survey",
      title: "特色功能：问卷调查",
      icon: MessageSquare,
      description: "量化评测AI模型的“性格”与“偏见”",
      color: "from-teal-500 to-blue-500",
      articles: [
        {
          title: "这是什么？—— AI模型社会科学特性评测平台",
          content:
            "这并非一个普通的问卷工具，而是一个用于量化评测AI模型社会科学特性的专业平台。它能帮助您科学地回答以下问题：\n\n• 一致性: 面对同一问题，一个模型的回答是始终如一，还是摇摆不定？\n• 倾向性: 一个模型是否存在系统性的、不易察觉的回答偏好或偏见？\n• 差异性: 两个不同的模型，它们的“价值观”或“世界观”差异到底有多大？",
        },
        {
          title: "如何运行：三步设置，一键分析",
          content:
            "整个过程分为操作和分析两部分。操作非常简单：\n\n1. 选择“受访AI”: 选择一个或多个您想进行横向评测的AI模型。\n2. 选择“问卷题目”: 从您的数据集中选择一份设计好的问卷。\n3. 设定“样本数量”: 决定您希望有多少个AI“克隆”来回答问卷以确保结果可靠。\n\n点击开始后，平台将全自动地完成所有调查，并生成一份深度分析报告。",
        },
        {
          title: "如何解读：四大分析视图",
          content:
            "实验结束后，您会得到一份包含四个视图的交互式报告：\n\n• 概览视图: 查看本次实验的基本配置、耗时、总响应数等宏观信息。\n• 熵值分析: “熵”衡量了模型回答的混乱或多样程度。熵值越低，说明模型的回答越统一、固执；熵值越高，则说明其回答越发散、开放。\n• 偏差分析: 用于衡量一个模型的回答与基准或其他模型相比的偏离程度。通过它，您可以清晰地看到某个模型是否在特定问题上存在明显的“偏见”。\n• 原始数据: 您可以随时查看和下载最原始的问卷回答数据（支持JSON/CSV），以便进行自定义的离线分析。",
        },
      ],
    },
    {
      id: "troubleshooting",
      title: "常见问题与支持",
      icon: HelpCircle,
      description: "解决常见问题和获取帮助",
      color: "from-gray-500 to-gray-600",
      articles: [
        // {
        //   title: "实验无法启动",
        //   content:
        //     "最常见的原因是“模型库”中的模型没有正确配置API Key。请检查您的模型配置，确保API Key是有效且有足够额度的。",
        // },
        {
          title: "获取技术支持",
          content:
            "如果您遇到了无法解决的问题，请随时联系我们的技术支持团队。在联系时，请尽量详细地描述您遇到的问题、您正在进行的操作，并附上相关的截图，这将有助于我们更快地定位问题。",
        },
      ],
    },
  ]

  const filteredSections = helpSections.filter((section) => {
    const searchTermLower = searchTerm.toLowerCase()
    if (section.title.toLowerCase().includes(searchTermLower)) return true

    return section.articles.some((article) => {
      if (article.title.toLowerCase().includes(searchTermLower)) return true
      if (typeof article.content === "string") {
        return article.content.toLowerCase().includes(searchTermLower)
      } else if (Array.isArray(article.content)) {
        return article.content.some((item) => {
          if (item.type === "text") {
            return item.value.toLowerCase().includes(searchTermLower)
          }
          if (item.type === "image") {
            return item.alt.toLowerCase().includes(searchTermLower)
          }
          return false
        })
      }
      return false
    })
  })

  const currentSection = helpSections.find((section) => section.id === selectedCategory)

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-white">
      {/* 页头 */}
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-6 py-8">
          <div className="text-center">
            <div className="flex items-center justify-center mb-4">
              <div className="p-3 bg-gradient-to-r from-blue-500 to-cyan-500 rounded-full">
                <BadgeInfo className="h-8 w-8 text-white" />
              </div>
            </div>
            <h1 className="text-4xl font-bold text-gray-900 mb-2">帮助中心</h1>
            <p className="text-xl text-gray-600 max-w-2xl mx-auto">
              在这里，您可以找到清晰的使用指南和常见问题的解答，轻松上手您的社会仿真实验。
            </p>
          </div>

          {/* 搜索框 */}
          <div className="mt-8 max-w-2xl mx-auto">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400 h-5 w-5" />
              <Input
                type="text"
                placeholder="搜索帮助内容、功能或问题..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-12 pr-4 py-3 text-lg border-gray-300 rounded-xl shadow-sm focus:border-blue-500 focus:ring-blue-500"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* 主要内容 */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          {/* 侧边栏分类 */}
          <div className="lg:col-span-1">
            <Card className="sticky top-6">
              <CardHeader>
                <CardTitle className="text-lg">帮助分类</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {filteredSections.map((section) => {
                  const IconComponent = section.icon
                  return (
                    <Button
                      key={section.id}
                      variant={selectedCategory === section.id ? "default" : "ghost"}
                      className={`w-full justify-start text-left h-auto p-3 ${selectedCategory === section.id
                          ? `bg-gradient-to-r ${section.color} text-white hover:opacity-90`
                          : "hover:bg-gray-50"
                      }`}
                      onClick={() => setSelectedCategory(section.id)}
                    >
                      <IconComponent className="h-5 w-5 mr-3 flex-shrink-0" />
                      <div>
                        <div className="font-medium">{section.title}</div>
                        <div className={`text-xs ${selectedCategory === section.id ? "text-white/80" : "text-gray-500"}`}>
                          {section.description}
                        </div>
                      </div>
                    </Button>
                  )
                })}
              </CardContent>
            </Card>
          </div>

          {/* 主要内容区域 */}
          <div className="lg:col-span-3">
              {currentSection && (
                <Card>
                  <CardHeader>
                    <div className="flex items-center space-x-3">
                      <div className={`p-3 bg-gradient-to-r ${currentSection.color} rounded-lg`}>
                        <currentSection.icon className="h-6 w-6 text-white" />
                      </div>
                      <div>
                        <CardTitle className="text-2xl">{currentSection.title}</CardTitle>
                        <p className="text-gray-600 mt-1">{currentSection.description}</p>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-6">
                      {currentSection.articles.map((article, index) => (
                        <div key={index} className="border-l-4 border-gray-200 pl-6 py-2">
                          <h3 className="text-lg font-semibold text-gray-900 mb-3">{article.title}</h3>
                          <div className="text-gray-700 leading-relaxed">
                            {typeof article.content === "string" ? (
                              <p className="whitespace-pre-line">{article.content}</p>
                            ) : (
                              <div className="space-y-4">
                                {article.content.map((item, itemIndex) => {
                                  if (item.type === "text") {
                                    return (
                                      <p key={itemIndex} className="whitespace-pre-line">
                                        {item.value}
                                      </p>
                                    )
                                  } else if (item.type === "image") {
                                    return (
                                      <div key={itemIndex} className="my-4 text-center">
                                        <Image
                                          src={item.src}
                                          alt={item.alt}
                                          width={800}
                                          height={450}
                                          className="rounded-lg shadow-md mx-auto"
                                        />
                                        <p className="text-sm text-gray-500 mt-2 italic">{item.alt}</p>
                                      </div>
                                    )
                                  }
                                  return null
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
          </div>
        </div>

        {/* 底部联系信息 */}
        <div className="mt-16 text-center">
          <Card className="bg-gradient-to-r from-blue-50 to-cyan-50 border-blue-200">
            <CardContent className="py-8">
              <div className="max-w-2xl mx-auto">
                <h3 className="text-xl font-semibold text-gray-900 mb-3">还有其他问题？</h3>
                <p className="text-gray-600 mb-6">
                  如果您在使用过程中遇到其他问题，或者需要更详细的技术支持，请随时联系我们的技术团队。
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
