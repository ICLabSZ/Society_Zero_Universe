"use client"

import { useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"

interface ScholarStats {
  papers: number;
  repositories: number;
  citations: number;
  marketValue: string;
  personalPageUrl: string;
  positions: string[];
}

interface Scholar {
  id: string;
  name: string;
  englishName: string;
  avatar: string;
  institution: string;
  downloads: number;
  papers: number;
  fieldIndex: number;
  recentPaper: string;
  stats: ScholarStats;
  highlights: Array<{
    title: string;
    description: string;
    stats: {
      stars?: number;
      forks?: number;
    };
  }>;
}

const scholars: Scholar[] = [
  {
    id: "1",
    name: "高鹏程",
    englishName: "Pengcheng Gao",
    avatar: "https://www.sg.pku.edu.cn/images/content/2020-09/20200911142758424429.jpg",
    institution: "北京大学政府管理学院",
    downloads: 19159,
    papers: 31,
    fieldIndex: 146,
    recentPaper: "张宁,高鹏程.生成式人工智能情感模拟的伦理风险与治理路径：基于技术—社会互构理论框架的分析[J].科学决策,2025,(02):123-134.",
    stats: {
      papers: 31,
      repositories: 5,
      citations: 19159,
      marketValue: "550K",
      personalPageUrl: "https://www.sg.pku.edu.cn/szdw/zzjs/zzxx11/1323796.htm",
      positions: [
        "“马克思主义工程”教材《政治学概论》专家",
        "国家教育部高等学校政治学类教学指导委员会秘书处副秘书长",
        "中国政治学会第九届理事会理事",
        "国家税务总局绩效评估委员会专家",
        "中国人民公安大学教学指导委员会委员"
      ]
    },
    highlights: [
      {
        title: "政治学基础理论研究",
        description: "首次在政治学理论中提出国家义务概念，发表《政治利益分析》等重要著作",
        stats: {
          stars: 978,
          forks: 143
        }
      },
      {
        title: "危机学研究",
        description: "在国际上出版首部对危机进行一般性理论研究的专著《危机学（Crisisology）》",
        stats: {
          stars: 756,
          forks: 89
        }
      }
    ]
  },
  {
    id: "2",
    name: "崔 军",
    englishName: "Jun Cui",
    avatar: "http://spap.ruc.edu.cn/images/2024-10/a6029a93c9554c8ca9c044d8dd6d47db.jpg",
    institution: "中国人民大学公共管理学院",
    downloads: 71935,
    papers: 80,
    fieldIndex: 194,
    recentPaper: "崔军,花培严,王泓澄.政府引导基金扩张之谜：官员更替、特征与地方投融资模式创新[J].厦门大学学报(哲学社会科学版),2025,75(03):54-65.",
    stats: {
      papers: 80,
      repositories: 15,
      citations: 72319,
      marketValue: "680K",
      personalPageUrl: "http://spap.ruc.edu.cn/jytd/qzjs/qb_qz/cj/index.htm",
      positions: [
        "中国人民大学公共管理学院副院长",
        "国家自然科学基金委员会评议专家",
        "浙江省自然科学基金委员会评议专家",
        "公安部装备财务专家",
        "中国注册会计师（CPA）"
      ]
    },
    highlights: [
      {
        title: "公共财政管理研究",
        description: '主持国家社科基金重点项目：基于构建橄榄型分配格局目标的我国直接税体系建设研究',
        stats: {
          stars: 1245,
          forks: 234
        }
      },
      {
        title: "教材编写",
        description: "《公共部门经济学》（中国人民大学出版社，已出版4版）",
        stats: {
          stars: 867,
          forks: 156
        }
      }
    ]
  }
];

export function Schoolar() {
  const [isConnected, setIsConnected] = useState(false)

  return (
    <div>
      <h2 className="text-lg sm:text-xl font-semibold text-gray-900 mb-4 sm:mb-6">推荐学者</h2>
      <div className="space-y-3 sm:space-y-4">
        {scholars.map((scholar) => (
          <Dialog key={scholar.id}>
            <DialogTrigger asChild>
              <Card className="cursor-pointer hover:shadow-lg transition-shadow">
                <CardContent className="p-4 sm:p-6">
                  <div className="flex items-start space-x-3 sm:space-x-4">
                    <Avatar className="w-12 h-12 sm:w-16 sm:h-16 flex-shrink-0">
                      <AvatarImage className="object-cover" src={scholar.avatar} sizes="64x64"/>
                      <AvatarFallback>{scholar.name.slice(0, 2)}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between mb-2">
                        <h3 className="text-base sm:text-lg font-semibold text-gray-900 leading-tight">{scholar.name} ({scholar.englishName})</h3>
                        {/* <Button variant="outline" size="sm" onClick={(e) => e.stopPropagation()}>
                          + 关注
                        </Button> */}
                      </div>
                      <p className="text-gray-600 text-xs sm:text-sm mb-2">{scholar.institution}</p>
                      <div className="flex flex-wrap gap-2 sm:gap-4 text-xs sm:text-sm text-gray-500 mb-3">
                        <span>总下载量 {scholar.downloads.toLocaleString()}</span>
                        <span>论文 {scholar.papers}</span>
                        <span>领域指数 {scholar.fieldIndex}</span>
                      </div>
                      <p className="text-gray-700 text-xs sm:text-sm line-clamp-2 sm:line-clamp-none">
                        {scholar.recentPaper}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </DialogTrigger>
            <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="flex flex-col sm:flex-row sm:items-center space-y-3 sm:space-y-0 sm:space-x-4">
                  <Avatar className="w-16 h-16 sm:w-24 sm:h-24 rounded-lg flex-shrink-0">
                    <AvatarImage
                      src={scholar.avatar}
                      className="object-cover w-full h-full"
                      style={{ aspectRatio: '1/1' }}
                    />
                    <AvatarFallback>{scholar.name.slice(0, 2)}</AvatarFallback>
                  </Avatar>
                  <div>
                    <h2 className="text-xl sm:text-2xl font-bold">{scholar.name} ({scholar.englishName})</h2>
                    <p className="text-gray-500 text-sm sm:text-base">{scholar.institution}</p>
                  </div>
                </DialogTitle>
              </DialogHeader>
              <div className="mt-4 sm:mt-6">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                  <div className="bg-white rounded-lg p-4 sm:p-6 shadow-sm">
                    <h3 className="text-base sm:text-lg font-semibold mb-3 sm:mb-4">📊 概览</h3>
                    <div className="grid grid-cols-2 gap-4 mb-4 sm:mb-6">
                      <div className="text-center">
                        <div className="text-xl sm:text-2xl font-bold">{scholar.stats.papers}</div>
                        <div className="text-xs sm:text-sm text-gray-500">论文数量</div>
                      </div>
                      {/* <div className="text-center">
                        <div className="text-2xl font-bold">{scholar.stats.repositories}</div>
                        <div className="text-sm text-gray-500">项目数量</div>
                      </div> */}
                      <div className="text-center">
                        <div className="text-xl sm:text-2xl font-bold">{scholar.stats.citations}</div>
                        <div className="text-xs sm:text-sm text-gray-500">知网论文总下载量</div>
                      </div>
                    </div>
                    <div className="space-y-3 sm:space-y-4">
                      <div className="flex items-start">
                        <span className="text-gray-600 font-medium mb-2 text-sm sm:text-base">兼任职务</span>
                      </div>
                      <div className="space-y-1 sm:space-y-2">
                        {scholar.stats.positions.map((position, index) => (
                          <div
                            key={index}
                            className="flex items-start text-gray-700 text-xs sm:text-sm"
                          >
                            <span className="mr-2 mt-0.5">•</span>
                            <span className="leading-tight">{position}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="bg-white rounded-lg p-4 sm:p-6 shadow-sm">
                    <h3 className="text-base sm:text-lg font-semibold mb-3 sm:mb-4">🌟 研究亮点</h3>
                    <div className="space-y-3 sm:space-y-4">
                      {scholar.highlights.map((highlight, index) => (
                        <div key={index} className="p-3 sm:p-4 bg-gray-50 rounded-lg">
                          <h4 className="font-semibold mb-2 text-sm sm:text-base">{highlight.title}</h4>
                          <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">{highlight.description}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="mt-4 sm:mt-6 p-4 sm:p-6 bg-white rounded-lg shadow-sm">
                  <div className="flex justify-start items-center">
                    <a
                      href={scholar.stats.personalPageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:text-blue-800 flex items-center text-sm sm:text-base"
                    >
                      <span className="mr-2">👨‍🏫</span>
                      <span>个人主页</span>
                    </a>
                  </div>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        ))}
      </div>
    </div>
  )
}
