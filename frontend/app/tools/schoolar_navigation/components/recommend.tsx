"use client"

import Link from "next/link"
import { useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { ExternalLink } from "lucide-react"

export function Recommend() {
  const [isConnected, setIsConnected] = useState(false)
  const recommendations = [
    {
      id: 1,
      title: "中国城市治理研究的过去、现在与未来",
      journal: "中国行政管理",
      authors: ["吴建南", "郑长旭"],
      date: "2017-07-14",
      citations: 429,
      views: 3400,
      type: "Open Access",
      description: "从研究热点、学科分布、合作网络三个维度，分析了中国城市治理研究的过去与现在，并对未来进行了预测。",
      link: "https://ciug.sjtu.edu.cn/ewebeditor/uploadfile/20171109162718442001.pdf"
    },
    {
      id: 2,
      title: "中国海外子公司绩效：国家距离、组织学习和海外华侨华人网络",
      journal: "Management Decision",
      authors: ["余杰", "衣长军", "黄健", "申慧云"],
      date: "2021-11-23",
      citations: 253,
      views: 1800,
      type: "Open Access",
      description: "文化距离、组织学习、华侨华人网络等前因条件的5种配置会使得海外子公司获得高绩效，另有2种配置会导致海外子公司产生非高绩效。本文为理解海外子公司绩效和前因条件之间的复杂因果关系提供了新的见解，也为海外子公司跨国经营提供了有益的实践启示。",
      link: "https://www.emerald.com/insight/content/doi/10.1108/md-02-2021-0262/full/html"
    },
    {
      id: 3,
      title: "Behavioral consequences of second-person pronouns in written communications between authors and reviewers of scientific papers",
      journal: "Nature Communications",
      authors: ["Zhuanlan Sun", "C. Clark Cao", "Sheng Liu", "Yiwei Li", "Chao Ma"],
      date: "2024-01-02",
      citations: 819,
      views: 4200,
      type: "Open Access",
      description: "该研究以科技论文的同行评审过程为背景，通过爬取《Nature Communications》期刊2016-2021年间公开的论文同行评议文本(包括审稿意见和作者对审稿意见的回复)，揭示了第二人称代词在互动书面交流中的行为和心理影响。",
      link: "https://www.nature.com/articles/s41467-023-44515-1"
    },
    {
      id: 4,
      title: "Spreading dynamics of information on online social networks",
      journal: "PNAS",
      authors: ["Fanhui Meng", "Jiarong Xie", "Yanqing Hu"],
      date: "2025-01-23",
      citations: 819,
      views: 4200,
      type: "Open Access",
      description: "基于国内外各大主流社交媒体平台上累计共74亿用户的传播行为数据，提出了一个能准确描述信息传播机制的简洁的物理方程，解决了该领域长期存在的诸多争议。",
      link: "https://www.pnas.org/doi/10.1073/pnas.2410227122"
    },
  ]

  return (
    <div className="mb-6 sm:mb-8">
      <div className="flex items-center justify-between mb-4 sm:mb-6">
        <h2 className="text-lg sm:text-xl font-semibold text-gray-900">为你推荐</h2>
      </div>

      <div className="space-y-4">
        {recommendations.map((paper) => (
          <Card key={paper.id} className="hover:shadow-md transition-shadow">
            <CardContent className="p-4 sm:p-6">
              <div className="flex items-start justify-between mb-3">
                <div className="flex-1">
                  <div className="flex flex-col sm:flex-row sm:items-center space-y-1 sm:space-y-0 sm:space-x-2 mb-2">
                    <Badge variant="secondary" className="bg-green-100 text-green-800 text-xs w-fit">
                      {paper.type}
                    </Badge>
                    <span className="text-xs sm:text-sm text-gray-500">{paper.journal}</span>
                  </div>
                  <Link
                    href={paper.link}
                    target="_blank"
                    className="group"
                  >
                    <h3 className="text-base sm:text-lg font-semibold text-gray-900 mb-2 group-hover:text-blue-600 flex items-start sm:items-center gap-2 leading-tight">
                      {paper.title}
                      <ExternalLink className="h-3 w-3 sm:h-4 sm:w-4 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0 mt-0.5 sm:mt-0" />
                    </h3>
                  </Link>
                  <p className="text-gray-600 text-xs sm:text-sm mb-3 line-clamp-2 sm:line-clamp-none">{paper.description}</p>
                  <div className="flex flex-col space-y-1 sm:flex-row sm:items-center sm:space-y-0 sm:space-x-4 text-xs sm:text-sm text-gray-500">
                    <span className="break-words">作者: {paper.authors.join(", ")}</span>
                    <span>{paper.date}</span>
                  </div>
                </div>
              </div>
              {/* <div className="flex items-center justify-between">
                <div className="flex items-center space-x-4 text-sm text-gray-500">
                  <div className="flex items-center space-x-1">
                    <MessageSquare className="h-4 w-4" />
                    <span>{paper.citations}</span>
                  </div>
                  <div className="flex items-center space-x-1">
                    <Eye className="h-4 w-4" />
                    <span>{paper.views}</span>
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <Button variant="ghost" size="sm">
                    <Star className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="sm">
                    <Share2 className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="sm" asChild>
                    <Link href={paper.link} target="_blank">
                      <ExternalLink className="h-4 w-4" />
                    </Link>
                  </Button>
                </div>
              </div> */}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
