"use client"

import { useState, useEffect } from 'react'
import { useRouter } from "next/navigation"
import {
  MessageSquare,
  DollarSign,
  BarChart3,
  Building2,
  Activity,
  Users,
  Clock,
  Zap,
  Brain,
  Target
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { motion } from "framer-motion"
import TaskInterface, { type Structure, type Model, structures as allStructures, models as allModels, type TaskInterfaceProps } from "@/app/dashboard/basic/search/qa"
// import apiClient from '@/lib/api/client'

const videoTutorials = [
  {
    title: "平台入门指南",
    duration: "5:32",
    views: "2.3K",
    videoUrl: "/videos/oceans.mp4",
    thumbnail: "/videos/thumbnails/howtouse.png",
  },
  {
    title: "智能体配置教程",
    duration: "8:15",
    views: "1.8K",
    videoUrl: "/videos/agent-config.mp4",
    thumbnail: "/videos/thumbnails/howtouse.png",
  },
  {
    title: "模拟实验演示",
    duration: "12:48",
    views: "3.1K",
    videoUrl: "/videos/simulation-demo.mp4",
    thumbnail: "/videos/thumbnails/howtouse.png",
  },
]

// 系统状态数据
const systemStats = [
  {
    title: "活跃实验",
    value: "127",
    unit: "个",
    icon: Activity,
    trend: "+12%",
    color: "from-blue-400 to-blue-600",
    bgColor: "bg-blue-500/10",
    borderColor: "border-blue-500/20",
  },
  {
    title: "研究人员",
    value: "3.2K",
    unit: "人",
    icon: Users,
    trend: "+8%",
    color: "from-emerald-400 to-emerald-600",
    bgColor: "bg-emerald-500/10",
    borderColor: "border-emerald-500/20",
  },
  {
    title: "模型精度",
    value: "98.7",
    unit: "%",
    icon: Target,
    trend: "+0.3%",
    color: "from-amber-400 to-amber-600",
    bgColor: "bg-amber-500/10",
    borderColor: "border-amber-500/20",
  },
  {
    title: "系统运行时间",
    value: "99.9",
    unit: "%",
    icon: Clock,
    trend: "稳定",
    color: "from-green-400 to-green-600",
    bgColor: "bg-green-500/10",
    borderColor: "border-green-500/20",
  },
]

export function BasicExperimentContent() {
  const router = useRouter()
  const agents = [
    {
      id: 1,
      name: "传播智能体",
      englishName: "Propagation Agent",
      description: "信息传播与舆情分析的智能化解决方案",
      icon: MessageSquare,
      color: "from-rose-500 to-pink-600",
      bgColor: "bg-gradient-to-br from-rose-500/5 to-pink-600/5",
      borderColor: "border-rose-500/20",
      iconBg: "bg-rose-500/10",
      iconColor: "text-rose-400",
      buttonColor: "bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700",
      stats: {
        activeUsers: "1.2K",
        models: "156",
        accuracy: "99.2%",
      },
      features: ["舆论演化与反转", "信息茧房与极化", "网络结构与扩散", "群体智能与决策"],
      status: "",
      daihao: "dissemination",
      statusColor: "text-green-600",
      performance: 94,
      templateKey: "communication",
    },
    {
      id: 2,
      name: "管理智能体",
      englishName: "Management Agent",
      description: "组织管理与决策支持的智能化平台",
      icon: BarChart3,
      color: "from-cyan-500 to-blue-600",
      bgColor: "bg-gradient-to-br from-cyan-500/5 to-blue-600/5",
      borderColor: "border-cyan-500/20",
      iconBg: "bg-cyan-500/10",
      iconColor: "text-cyan-400",
      buttonColor: "bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-600 hover:to-blue-700",
      stats: {
        activeUsers: "856",
        models: "89",
        accuracy: "97.8%",
      },
      features: ["团队构成与创新", "组织结构与效率", "激励机制与行为", "文化领导与韧性"],
      status: "",
      daihao: "management",
      statusColor: "text-green-600",
      performance: 89,
      templateKey: "management",
    },
    {
      id: 3,
      name: "城市治理智能体",
      englishName: "Urban Governance Agent",
      description: "智慧城市建设与公共服务优化系统",
      icon: Building2,
      color: "from-emerald-500 to-green-600",
      bgColor: "bg-gradient-to-br from-emerald-500/5 to-green-600/5",
      borderColor: "border-emerald-500/20",
      iconBg: "bg-emerald-500/10",
      iconColor: "text-emerald-400",
      buttonColor: "bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700",
      stats: {
        activeUsers: "2.1K",
        models: "234",
        accuracy: "98.5%",
      },
      features: ["应急管理与韧性", "交通拥堵与定价", "公共政策与执行", "空间规划与融合"],
      status: "",
      daihao: "city",
      statusColor: "text-green-600",
      performance: 96,
      templateKey: "city",
    },
    {
      id: 4,
      name: "经济智能体",
      englishName: "Economic Agent",
      description: "市场分析与投资决策的智能化工具",
      icon: DollarSign,
      color: "from-amber-500 to-orange-600",
      bgColor: "bg-gradient-to-br from-amber-500/5 to-orange-600/5",
      borderColor: "border-amber-500/20",
      iconBg: "bg-amber-500/10",
      iconColor: "text-amber-400",
      buttonColor: "bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700",
      stats: {
        activeUsers: "432",
        models: "67",
        accuracy: "98.3%",
      },
      features: ["市场失灵与信任", "金融泡沫与风险", "政策冲击与行为", "算法博弈与合谋"],
      status: "",
      daihao: "economy",
      statusColor: "text-green-600",
      performance: 91,
      templateKey: "economy",
    },
  ]

  // Lifted state from qa.tsx
  const [selectedStructure, setSelectedStructure] = useState<Structure | null>(allStructures[0]);
  const [selectedModel, setSelectedModel] = useState<Model | null>(allModels[0]);
  const [taskInput, setTaskInput] = useState("");
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [isHighlighting, setIsHighlighting] = useState(false);

  const [templates, setTemplates] = useState<any>(null);

  useEffect(() => {
    // Load templates from the JSON file
    import('../../../../data/templates/experiments.json')
      .then((data) => {
        setTemplates(data.default);
      })
      .catch(error => console.error("Failed to load templates:", error));
  }, []);

  const handleApplyTemplate = (templateKey: string) => {
    if (!templates || !templates[templateKey]) return;

    const template = templates[templateKey];

    setTaskInput(template.idea);

    const structureFromTemplate = allStructures.find(s => s.type === template.structure);
    if (structureFromTemplate) {
      setSelectedStructure(structureFromTemplate);
    }

    // Trigger highlight effect
    setIsHighlighting(true);
    setTimeout(() => {
      setIsHighlighting(false);
    }, 1500); // Highlight for 1.5 seconds

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const [hoveredAgent, setHoveredAgent] = useState<string | null>(null)
  const [isPlaying, setIsPlaying] = useState<{ [key: string]: boolean }>({})

  const handleSwitchToPro = () => {
    router.push('/dashboard/pro/chat_page');
  };

  return (
    <div className="min-h-screen bg-white">
      {/* 背景装饰 */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-sky-400/8 rounded-full blur-3xl"></div>
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-blue-400/8 rounded-full blur-3xl"></div>
        <div className="absolute top-3/4 left-1/2 w-64 h-64 bg-cyan-400/8 rounded-full blur-3xl"></div>
      </div>

      {/* Main Content */}
      <div className="relative z-10 w-[90%] mx-auto flex-1">
        {/* Chat Box */}
        <div className="p-8 space-y-8">
          <div className="mb-8 min-h-[600px] flex items-center w-full">
            <TaskInterface
              taskInput={taskInput}
              onTaskInputChange={setTaskInput}
              selectedStructure={selectedStructure}
              onStructureChange={setSelectedStructure}
              selectedModel={selectedModel}
              onModelChange={setSelectedModel}
              uploadedFile={uploadedFile}
              onFileChange={setUploadedFile}
              isHighlighting={isHighlighting}
            />
          </div>

          {/* Agents Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 w-full">
            {agents.map((agent, index) => {
              const IconComponent = agent.icon
              return (
                <motion.div
                  key={agent.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.4 + index * 0.1 }}
                  onMouseEnter={() => setHoveredAgent(agent.id.toString())}
                  onMouseLeave={() => setHoveredAgent(null)}
                >
                                     <Card className={`
                     bg-white/90 backdrop-blur-sm border border-gray-200
                     transition-all duration-300 hover:bg-white hover:border-gray-300
                     hover:shadow-xl hover:shadow-gray-200/50
                     ${agent.borderColor}
                     ${hoveredAgent === agent.id.toString() ? 'scale-[1.02] shadow-xl' : ''}
                   `}>
                    <CardHeader className="pb-4">
                      <div className="flex items-start justify-between">
                        <div className="flex items-center space-x-4">
                          <div className={`p-3 rounded-xl ${agent.iconBg} backdrop-blur-sm border border-slate-600/30`}>
                            <IconComponent className={`w-7 h-7 ${agent.iconColor}`} />
                          </div>
                          <div>
                                                         <h3 className="text-xl font-semibold text-gray-900 flex items-center">
                               {agent.name}
                               <div className={`ml-3 w-2 h-2 rounded-full ${agent.statusColor} animate-pulse`}></div>
                             </h3>
                             <p className="text-sm text-gray-600 mt-1">{agent.englishName}</p>
                          </div>
                        </div>
                        <Badge className="bg-green-500/20 text-green-300 border-green-500/30 backdrop-blur-sm">
                          <Activity className="w-3 h-3 mr-1" />
                          {agent.status}
                        </Badge>
                      </div>
                                             <p className="text-sm text-gray-600 mt-3 leading-relaxed">{agent.description}</p>
                    </CardHeader>

                    <CardContent className="space-y-6">
                      {/* Features */}
                      <div className="mb-4">
                                                 <h4 className="text-sm font-medium text-gray-700 mb-4 flex items-center">
                           <Brain className="w-4 h-4 mr-2 text-blue-600" />
                           核心功能
                         </h4>
                        <div className="grid grid-cols-2 gap-3">
                          {agent.features.map((feature, featureIndex) => (
                            <motion.div
                              key={featureIndex}
                              initial={{ opacity: 0, x: -10 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{ delay: 0.6 + index * 0.1 + featureIndex * 0.05 }}
                                                             className={`
                                 px-3 py-2 rounded-lg text-sm
                                 bg-gray-100 border border-gray-300
                                 hover:bg-gray-200 hover:border-gray-400
                                 transition-all duration-200
                                 flex items-center space-x-2
                                 text-gray-700
                               `}
                            >
                              <div className={`w-1.5 h-1.5 rounded-full bg-gradient-to-r ${agent.color}`}></div>
                              <span>{feature}</span>
                            </motion.div>
                          ))}
                        </div>
                      </div>

                      {/* Action Button */}
                      <Button
                        onClick={() => handleApplyTemplate(agent.templateKey)}
                        className={`
                          w-full ${agent.buttonColor} text-white font-medium
                          shadow-lg shadow-slate-900/30
                          hover:shadow-xl hover:shadow-slate-900/40
                          transition-all duration-300
                          flex items-center justify-center space-x-2
                        `}>
                          <Zap className="w-4 h-4" />
                          <span>应用 {agent.name} 模板</span>
                          <span>→</span>
                        </Button>
                    </CardContent>
                  </Card>
                </motion.div>
              )
            })}
          </div>

          {/* Additional Info
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1 }}
            className="mt-8 text-center"
          >
                         <div className="bg-white/90 backdrop-blur-sm rounded-lg p-4 border border-gray-200 inline-block shadow-md">
                             <div className="text-sm text-gray-600 flex items-center space-x-4">
                 <span className="flex items-center">
                   <div className="w-2 h-2 bg-green-400 rounded-full mr-2 animate-pulse"></div>
                   系统运行状态良好
                 </span>
                 <span>•</span>
                 <span className="flex items-center">
                   <RefreshCw className="w-4 h-4 mr-2" />
                   最后更新: {new Date().toLocaleString("zh-CN")}
                 </span>
               </div>
            </div>
          </motion.div> */}
        </div>
      </div>
    </div>
  )
}
