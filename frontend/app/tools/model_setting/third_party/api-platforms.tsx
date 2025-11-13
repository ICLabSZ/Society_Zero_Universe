import { Card } from "@/components/ui/card"
import { ExternalLink } from "lucide-react"

const platforms = [
  {
    name: "OpenAI",
    description: "领先的AI模型提供商，提供GPT系列模型",
    url: "https://platform.openai.com",
    image: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcS2LmgGUNPfLs9NmqfycQ0lLiBFplJXOi70EA&s",
    color: "from-emerald-500/10 to-teal-500/10",
    borderColor: "hover:border-emerald-500/30",
  },
  {
    name: "Anthropic",
    description: "Claude系列模型的开发者，专注于AI安全",
    url: "https://console.anthropic.com",
    image: "https://registry.npmmirror.com/@lobehub/icons-static-png/latest/files/light/anthropic.png",
    color: "from-orange-500/10 to-amber-500/10",
    borderColor: "hover:border-orange-500/30",
  },
  {
    name: "DeepSeek",
    description: "国产大模型平台，提供高性能推理服务",
    url: "https://platform.deepseek.com",
    image: "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcTqKHD28rGat3WVaqRkRDgIL-SHgOTHB6MrNg&s",
    color: "from-cyan-500/10 to-blue-500/10",
    borderColor: "hover:border-cyan-500/30",
  },
  {
    name: "Google AI",
    description: "Gemini系列模型和AI开发工具",
    url: "https://ai.google.dev",
    image: "https://www.logoshape.com/wp-content/uploads/2025/03/Google_Ai_vector_Logo.png",
    color: "from-blue-500/10 to-indigo-500/10",
    borderColor: "hover:border-blue-500/30",
  },
  {
    name: "阿里云",
    description: "通义千问系列模型API服务",
    url: "https://dashscope.aliyun.com",
    image: "https://img.alicdn.com/imgextra/i2/O1CN01Qta2HJ20Hu4u7BbWM_!!6000000006825-2-tps-1024-1024.png",
    color: "from-violet-500/10 to-purple-500/10",
    borderColor: "hover:border-violet-500/30",
  },
  {
    name: "Groq",
    description: "超高速AI推理平台，极致性能体验",
    url: "https://console.groq.com",
    image: "https://console.groq.com/groq-logo.svg",
    color: "from-yellow-500/10 to-orange-500/10",
    borderColor: "hover:border-yellow-500/30",
  },
]

export function ApiPlatforms() {
  return (
    <section className="space-y-6">
      {/* Section Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">第三方API平台</h2>
          <p className="mt-2 text-sm text-muted-foreground">快速访问主流AI模型提供商的开发者平台</p>
        </div>
      </div>

      {/* Platforms Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {platforms.map((platform) => (
          <a key={platform.name} href={platform.url} target="_blank" rel="noopener noreferrer" className="group">
            <Card
              className={`relative h-full overflow-hidden border-border bg-gradient-to-br ${platform.color} p-6 transition-all duration-300 hover:scale-[1.02] ${platform.borderColor}`}
            >
              {/* Icon */}
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-card text-2xl shadow-sm">
                  <img src={platform.image} alt={platform.name} className="h-12 w-12 rounded-lg" />
                </div>
                <ExternalLink className="h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
              </div>

              {/* Content */}
              <div className="space-y-2">
                <h3 className="text-lg font-semibold text-card-foreground">{platform.name}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{platform.description}</p>
              </div>

              {/* Hover Effect */}
              <div className="absolute inset-0 -z-10 bg-gradient-to-br from-transparent to-accent/5 opacity-0 transition-opacity group-hover:opacity-100" />
            </Card>
          </a>
        ))}
      </div>

      {/* Additional Info */}
      <div className="mt-8 rounded-lg border border-border bg-card/50 p-4">
        <p className="text-sm text-muted-foreground">
          💡 <span className="font-medium text-card-foreground">提示：</span>{" "}
          点击任意平台卡片即可跳转到对应的开发者控制台，获取API密钥和查看文档。
        </p>
      </div>
    </section>
  )
}
