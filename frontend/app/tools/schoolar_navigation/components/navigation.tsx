"use client"

import { Card, CardContent } from "@/components/ui/card"
import { ExternalLink } from "lucide-react"
import Image from "next/image"

export function Navigation() {
  const sites = [
    {
      name: "中国知网",
      description: "收录中国学术期刊、博硕士论文、会议论文等学术资源的综合性数据库",
      features: ["期刊论文", "学位论文", "会议论文", "年鉴", "工具书"],
      logo: "/schoolar/cnki-logo.png",
      url: "https://www.cnki.net",
      bgColor: "bg-stone-50",
      borderColor: "border-stone-200",
      hoverColor: "hover:border-stone-300",
      iconBg: "bg-stone-100",
      tagColor: "bg-stone-100 text-stone-700"
    },
    {
      name: "Web of Science",
      description: "科睿唯安推出的世界顶级学术研究平台，收录高质量学术资源",
      features: ["SCI论文", "SSCI论文", "引文索引", "期刊影响因子", "学科分析"],
      logo: "/schoolar/wos-logo.png",
      url: "https://www.webofscience.com",
      bgColor: "bg-stone-50",
      borderColor: "border-stone-200",
      hoverColor: "hover:border-stone-300",
      iconBg: "bg-stone-100",
      tagColor: "bg-stone-100 text-stone-700"
    },
    {
      name: "深圳大学图书馆",
      description: "深圳大学图书馆数字资源门户，提供丰富的学术资源和服务",
      features: ["馆藏目录", "电子期刊", "学位论文", "数据库导航", "文献传递"],
      logo: "/schoolar/szu-library-logo.svg",
      url: "https://www.lib.szu.edu.cn/",
      bgColor: "bg-stone-50",
      borderColor: "border-stone-200",
      hoverColor: "hover:border-stone-300",
      iconBg: "bg-stone-100",
      tagColor: "bg-stone-100 text-stone-700"
    },
    {
      name: "国家哲学社会科学文献中心",
      description: "国内最大的开放获取人文社科文献资源库，提供海量学术资源",
      features: ["期刊论文", "学位论文", "古籍文献", "研究报告", "会议论文"],
      logo: "/schoolar/cass-logo.png",
      url: "https://www.ncpssd.cn/",
      bgColor: "bg-stone-50",
      borderColor: "border-stone-200",
      hoverColor: "hover:border-stone-300",
      iconBg: "bg-stone-100",
      tagColor: "bg-stone-100 text-stone-700"
    }
  ]

  return (
    <div className="mb-6 sm:mb-8">
      <div className="flex items-center justify-between mb-4 sm:mb-6">
        <h2 className="text-lg sm:text-xl font-semibold text-gray-900">图书馆资源</h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {sites.map((site) => (
          <a
            key={site.name}
            href={site.url}
            target="_blank"
            rel="noopener noreferrer"
            className="block group"
          >
            <Card className={`h-full transition-all duration-300 border-2 ${site.borderColor} ${site.hoverColor} transform group-hover:-translate-y-1`}>
              <CardContent className={`p-4 sm:p-6 ${site.bgColor}`}>
                <div className="flex flex-col space-y-3 sm:space-y-4">
                  <div className={`${site.iconBg} p-4 sm:p-6 rounded-lg w-full flex justify-center items-center h-[80px] sm:h-[100px]`}>
                    <Image
                      src={site.logo}
                      alt={`${site.name} logo`}
                      className="h-[40px] sm:h-[60px] w-auto object-contain"
                      width={300}
                      height={100}
                      priority
                    />
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-lg sm:text-xl font-semibold text-gray-900">
                        {site.name}
                      </h3>
                      <ExternalLink className="h-4 w-4 sm:h-5 sm:w-5 text-gray-400 group-hover:text-gray-600 flex-shrink-0" />
                    </div>
                    <p className="text-gray-600 text-sm sm:text-base mb-3 sm:mb-4 line-clamp-2 sm:line-clamp-none">
                      {site.description}
                    </p>
                    <div className="flex flex-wrap gap-1.5 sm:gap-2">
                      {site.features.map((feature, index) => (
                        <span
                          key={feature}
                          className={`px-2 py-0.5 rounded-full text-xs sm:text-sm ${site.tagColor} ${index >= 3 ? 'hidden sm:inline-flex' : ''}`}
                        >
                          {feature}
                        </span>
                      ))}
                      {site.features.length > 3 && (
                        <span className="text-xs text-gray-500 px-2 py-0.5 sm:hidden">
                          +{site.features.length - 3}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </a>
        ))}
      </div>
    </div>
  )
}
