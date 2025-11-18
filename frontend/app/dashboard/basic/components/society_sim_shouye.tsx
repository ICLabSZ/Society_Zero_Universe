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
    name: "传播智能体",
    description: "信息传播与舆情分析的智能化解决方案",
    icon: MessageSquare,
    color: "text-rose-500",
    bgColor: "bg-rose-500/10",
    hoverBgColor: "hover:bg-rose-500/20",
    borderColor: "border-rose-500/20",
  },
  {
    id: "management",
    name: "管理智能体",
    description: "组织管理与决策支持的智能化平台",
    icon: BarChart3,
    color: "text-cyan-500",
    bgColor: "bg-cyan-500/10",
    hoverBgColor: "hover:bg-cyan-500/20",
    borderColor: "border-cyan-500/20",
  },
  {
    id: "city",
    name: "城市治理智能体",
    description: "智慧城市建设与公共服务优化系统",
    icon: Building2,
    color: "text-emerald-500",
    bgColor: "bg-emerald-500/10",
    hoverBgColor: "hover:bg-emerald-500/20",
    borderColor: "border-emerald-500/20",
  },
  {
    id: "economy",
    name: "经济智能体",
    description: "市场分析与投资决策的智能化工具",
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
    <div className="relative z-10 w-full max-w-5xl mx-auto p-4 sm:p-6 md:p-8">
      <div className="mb-12">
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

      <div className="space-y-6">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-gray-800 dark:text-gray-100 flex items-center justify-center gap-2">
            <Rocket className="w-6 h-6 text-gray-500" />
            或者从一个模板开始
          </h2>
          <p className="text-gray-500 dark:text-gray-400 mt-2">选择一个预设模板来快速启动您的社会科学实验</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {templatesData.map((template, index) => {
            const IconComponent = template.icon;
            return (
              <motion.div
                key={template.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 * index }}
              >
                <Card className={`overflow-hidden transition-all duration-300 h-full flex flex-col ${template.bgColor} ${template.borderColor} ${template.hoverBgColor} hover:shadow-lg hover:border-gray-300 dark:hover:border-gray-600`}>
                  <CardHeader className="flex-shrink-0">
                    <div className="flex items-center space-x-4">
                      <div className={`p-3 rounded-lg ${template.bgColor}`}>
                        <IconComponent className={`w-7 h-7 ${template.color}`} />
                      </div>
                      <div>
                        <CardTitle className="text-lg font-semibold text-gray-900 dark:text-gray-50">{template.name}</CardTitle>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="flex-grow flex flex-col justify-between">
                    <CardDescription className="text-sm text-gray-600 dark:text-gray-300 mb-4">
                      {template.description}
                    </CardDescription>
                    <Button
                      onClick={() => handleApplyTemplate(template.id)}
                      className="w-full bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700"
                    >
                      <Zap className="w-4 h-4 mr-2" />
                      选择模板
                    </Button>
                  </CardContent>
                </Card>
              </motion.div>
            )
          })}
        </div>
      </div>
    </div>
  )
}