import { motion } from "framer-motion"
import { MessageSquareText, Puzzle, BarChart3 } from "lucide-react"

interface StudyCard {
  title: string
  description: string
  icon: React.ReactNode
}

const studies: StudyCard[] = [
  {
    title: "自然语言构建场景",
    description: "无需编码，直接用自然语言设定模拟场景的运转规则。平台自动将指令转化为精确、可执行的模拟蓝图，让研究者专注于研究设计，并可随时调整模拟参数。",
    icon: <MessageSquareText className="w-8 h-8" />
  },
  {
    title: "高度可扩展的框架",
    description: '基于开放的"能力模块"(MCPs)框架，支持智能体多样化技能。系统可自动生成新规则，轻松应对复杂场景，满足不同研究需求。',
    icon: <Puzzle className="w-8 h-8" />
  },
  {
    title: "全景数据分析",
    description: "提供宏观群体行为到微观个体决策的完整数据视角，打通现象与动机的分析链路，为研究提供深度洞察。",
    icon: <BarChart3 className="w-8 h-8" />
  }
]

export function FeaturedStudies() {
  return (
    // 修改点 1: 整体背景和内边距
    <section className="relative z-10 bg-secondary py-16 sm:py-24">
      <div className="container mx-auto px-4 w-full">
        <div className="flex flex-col items-center justify-start h-full max-w-7xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1 }}
            className="text-center mb-12" // 增加了 margin-bottom
          >
            {/* 修改点 2: 标题文字颜色 */}
            <h2 className="text-5xl sm:text-6xl font-bold text-foreground mb-4">平台特点</h2>
            {/* 修改点 3: 副标题文字颜色 */}
            <p className="mx-auto max-w-2xl text-secondary-foreground text-lg sm:text-xl">我们的技术优势</p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 w-full">
            {studies.map((study, index) => (
              <motion.div
                key={index}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: index * 0.2 }}
                // 修改点 4: 卡片样式
                className="bg-card border border-border rounded-lg p-8 hover:bg-accent hover:shadow-lg transition-all cursor-pointer group"
              >
                <div className="flex items-start mb-6">
                  {/* 图标颜色保持不变，紫色在白色背景上同样醒目 */}
                  <div className="text-primary mr-3 group-hover:text-primary transition-colors">
                    {study.icon}
                  </div>
                </div>
                {/* 修改点 5: 卡片标题颜色 */}
                <h3 className="text-xl font-bold text-foreground mb-4 sm:text-2xl">
                  {study.title}
                </h3>
                {/* 修改点 6: 卡片描述颜色 */}
                <p className="text-secondary-foreground text-base mb-6 sm:text-lg">
                  {study.description}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}