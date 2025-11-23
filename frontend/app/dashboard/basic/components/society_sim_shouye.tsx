"use client"

import { useState, useEffect } from 'react'
import { useRouter } from "next/navigation"
import {
  MessageSquare,
  BarChart3,
  Building2,
  DollarSign,
  Zap,
  Brain,
  Rocket
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { motion } from "framer-motion"
import TaskInterface, { type Structure, type Model, structures as allStructures, models as allModels } from "@/app/dashboard/basic/search/qa"

const templatesData = [
  {
    id: "communication",
    name: "舆情传播",
    description: "分析社交网络中的观点极化与回音室效应",
    icon: MessageSquare,
    color: "text-rose-500",
    bgColor: "bg-rose-500/10",
    hoverBgColor: "hover:bg-rose-500/20",
    borderColor: "border-rose-500/20",
  },
  {
    id: "management",
    name: "推荐助理",
    description: "验证大模型驱动的对话式推荐系统效能",
    icon: BarChart3,
    color: "text-cyan-500",
    bgColor: "bg-cyan-500/10",
    hoverBgColor: "hover:bg-cyan-500/20",
    borderColor: "border-cyan-500/20",
  },
  {
    id: "city",
    name: "台风应急",
    description: "模拟台风灾害下城市居民行为模式转变",
    icon: Building2,
    color: "text-emerald-500",
    bgColor: "bg-emerald-500/10",
    hoverBgColor: "hover:bg-emerald-500/20",
    borderColor: "border-emerald-500/20",
  },
  {
    id: "economy",
    name: "宏观经济",
    description: "研究微观决策如何影响宏观经济指标",
    icon: DollarSign,
    color: "text-amber-500",
    bgColor: "bg-amber-500/10",
    hoverBgColor: "hover:bg-amber-500/20",
    borderColor: "border-amber-500/20",
  },
]

export function BasicExperimentContent() {
  const [selectedStructure, setSelectedStructure] = useState<Structure | null>(allStructures[0]);
  const [selectedModel, setSelectedModel] = useState<Model | null>(allModels[0]);
  const [taskInput, setTaskInput] = useState("");
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [isHighlighting, setIsHighlighting] = useState(false);
  const [templates, setTemplates] = useState<any>(null);

  useEffect(() => {
    import('../../../../data/templates/experiments.json')
      .then((data) => setTemplates(data.default))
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

    setIsHighlighting(true);
    setTimeout(() => setIsHighlighting(false), 1500);

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="relative z-10 w-full max-w-5xl mx-auto p-3 sm:p-4 md:p-6 lg:p-8 min-h-[80vh] flex flex-col">
      <div className="flex-1 flex flex-col justify-center">
        <div className="mb-6 sm:mb-8 text-center">
          <div className="inline-flex items-center justify-center mb-3">
            <img src="/logo/logob.png" alt="Logo" className="w-20 h-20 sm:w-24 sm:h-24 lg:w-27 lg:h-27" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold mb-2">
            <span className="bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 bg-clip-text text-transparent">
              欢迎使用 Society Zero Universe
            </span>
          </h1>
          <p className="text-gray-600 dark:text-gray-400 text-xs sm:text-sm px-2">
            在这里您可以创建自定义的社会科学智能体，观察它们在虚拟环境中的交互行为
          </p>
        </div>

        <div className="w-full">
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

          <div className="mt-4 sm:mt-6 text-center">
            <div className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mb-2 sm:mb-3">
              💡 快速开始：选择一个预设模板
            </div>
            <div className="grid grid-cols-2 gap-2 sm:gap-3 max-w-md mx-auto">
              {templatesData.map((template, index) => {
                const IconComponent = template.icon;
                return (
                  <motion.div
                    key={template.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.1 * index }}
                  >
                    <Button
                      onClick={() => handleApplyTemplate(template.id)}
                      variant="outline"
                      className={`flex items-center justify-center gap-2 sm:gap-3 px-2 py-2 sm:px-4 h-auto text-xs sm:text-sm w-full ${template.bgColor} ${template.borderColor} ${template.hoverBgColor} hover:border-gray-400 dark:hover:border-gray-500 transition-colors`}
                    >
                      <IconComponent className={`w-4 h-4 sm:w-5 sm:h-5 flex-shrink-0 ${template.color}`} />
                      <span className="text-gray-700 dark:text-gray-300 truncate">{template.name}</span>
                    </Button>
                  </motion.div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}