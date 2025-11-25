import { motion } from "framer-motion"
import { MessageSquareText, UsersRound, NotebookPen, PencilRuler } from "lucide-react"

interface StudyCard {
  title: string
  description: string
  icon: React.ReactNode
}

const studies: StudyCard[] = [
  {
    title: "人文社科引领",
    description: "以人文社科研究为核心导向，AI为辅助工具，聚焦社会科学实验研究。",
    icon: <UsersRound className="w-8 h-8" />
  },
  {
    title: "生成式工作流程",
    description: '通过自然语言描述模拟构想，自动生成实验所需的资产。',
    icon: <MessageSquareText className="w-8 h-8" />
  },
  {
    title: "动态生态扩展",
    description: "使用模型上下文协议（MCP）作为平台的USB接口，获取外部数据用于模拟实验研究。",
    icon: <PencilRuler className="w-8 h-8" />
  },
    {
    title: "全流程数据捕捉",
    description: "每一步模拟均记录模拟环境变化与智能体思维过程，实验过程清晰。",
    icon: <NotebookPen className="w-8 h-8" />
  },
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

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 w-full">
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