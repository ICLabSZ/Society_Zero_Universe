"use client"

import { useState } from "react"
import { Search, Download, FileText, Tag, Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { useDownload } from "@/hooks/use-download"

// 模拟数据集数据
const datasets = [
  {
    id: 1,
    name: "南亚增长与发展数据（2000-2023年）",
    category: "经济",
    description: "该数据集涵盖了2000年至2023年南亚国家的主要社会经济、环境和治理指标",
    size: "55.3KB",
    format: "csv",
    lastUpdated: "2024-10",
    downloads: 2106,
    tags: ["南亚", "经济增长", "发展"],
    fullDescription:
      "来源于<b>世界银行数据库</b>，该数据集包括以下国家：<br/><br/>• 孟加拉国<br/>• 不丹<br/>• 印度<br/>• 巴基斯坦<br/>• 尼泊尔<br/>• 斯里兰卡<br/>• 阿富汗<br/>• 马尔代夫<br/><br/>数据时间跨度：<b>2000年至2023年</b><br/>主要指标包括：<br/>• GDP<br/>• 失业率<br/>• 识字率<br/>• 能源使用情况<br/>• 治理指标<br/><br/>该数据集可以深入分析该地区的增长、稳定和发展。",
    downloadUrl: "#",
    sourceUrl: "https://www.kaggle.com/datasets/rezwananik/south-asia-growth-and-development-data-2000-23",
  },
  {
    id: 2,
    name: "全球人口和移民数据集",
    category: "社会学",
    description: "世界银行 1960 年至 2023 年 186 个国家的数据",
    size: "407KB",
    format: "csv",
    lastUpdated: "2016",
    downloads: 29437,
    tags: ["人口", "移民", "社会学"],
    fullDescription:
      "该数据集详细呈现了186个国家（1960年至2023年）63年间的人口数据和净移民趋势。该数据集源自世界银行API，结合可靠数据和全球覆盖范围，可满足多样化的研究需求。<br/><br/><b>主要特点</b>：<br/>人口数据：各国年度人口统计数据。<br/>净移民数据：年度净移民数据，反映人口流动情况。<br/>该数据集非常适合探索全球人口结构变化、分析移民模式及其与经济、社会和政治因素的相关性。适用于时间序列分析、可视化和预测建模等任务。<br/><br/><b>列描述</b>：<br/>国家：国家或地区的名称。<br/>年份：数据点的年份（1960-2023）。<br/>人口：特定年份该国的准确总人口。<br/>人口（百万）：以百万为单位的人口值，忽略小数部分。<br/>净移民：特定年份内某个国家的净移民数量，表示进入或离开该国的人数。",
    downloadUrl: "#",
    sourceUrl: "https://www.kaggle.com/datasets/hashimkhanwazir/global-population-and-migration-dataset",
  },
  {
    id: 3,
    name: "虚假新闻分类",
    category: "传播",
    description: "WELFake 数据集上的假新闻分类",
    size: "233MB",
    format: "csv",
    lastUpdated: "2023",
    downloads: 22773,
    tags: ["假新闻", "分类", "传播"],
    fullDescription:
      "<b>数据集概述</b><br/>WELFake是一个包含72,134篇新闻文章的综合数据集：<br/>• 35,028篇真实新闻<br/>• 37,106篇虚假新闻<br/><br/><b>数据来源</b><br/>合并了四个热门新闻数据集：<br/>• Kaggle<br/>• McIntire<br/>• Reuters<br/>• BuzzFeed Political<br/><br/><b>数据结构</b><br/>数据集包含四列：<br/>• 序列号（从0开始）<br/>• 标题（新闻标题）<br/>• 文本（新闻内容）<br/>• 标签（0=假新闻，1=真实新闻）<br/><br/><b>发表信息</b><br/>发表于：IEEE 计算社会系统学报（doi：10.1109/TCSS.2021.3068519）",
    downloadUrl: "#",
    sourceUrl: "https://www.kaggle.com/datasets/saurabhshahane/fake-news-classification",
  },
  {
    id: 4,
    name: "世界幸福报告2015-2024年",
    category: "社会学",
    description: "联合国为衡量幸福的可持续发展方案，于网络出版的国际调查报告",
    size: "174KB",
    format: "csv",
    lastUpdated: "2024",
    downloads: 10436,
    tags: ["社会调查", "统计", "幸福感"],
    fullDescription:
      "<b>报告简介</b><br/>《世界幸福报告》是一项具有里程碑意义的全球幸福状况调查。随着各国政府、组织和民间社会越来越多地将幸福指标纳入其政策制定，该报告持续获得全球认可。<br/><br/><b>专家领域</b><br/>涉及多个领域的顶尖专家参与：<br/>• 经济学<br/>• 心理学<br/>• 调查分析<br/>• 国家统计<br/>• 卫生<br/>• 公共政策<br/><br/><b>评估方法</b><br/>幸福感评估基于以下因素：<br/>• 经济生产<br/>• 社会支持<br/>• 预期寿命<br/>• 自由程度<br/>• 廉洁程度<br/>• 慷慨程度<br/><br/><b>数据来源</b><br/>• 基于盖洛普世界民意调查的数据<br/>• 包含详细的国家级幸福感得分和排名",
    downloadUrl: "#",
    sourceUrl: "https://www.kaggle.com/datasets/jainaru/world-happiness-report-2024-yearly-updated",
  },
  {
    id: 5,
    name: "虚拟营销和销售数据",
    category: "营销",
    description: "利用电视、影响者、广播和社交媒体广告预算数据来预测销售额",
    size: "201KB",
    format: "csv",
    lastUpdated: "2023",
    downloads: 10436,
    tags: ["营销", "销售", "预测"],
    fullDescription:
      "<b>数据集内容</b><br/>包含多个营销渠道的预算数据：<br/>• 电视宣传预算（百万）<br/>• 社交媒体推广预算（百万）<br/>• 电台宣传预算（百万）<br/><br/><b>影响者合作</b><br/>记录了与不同级别影响者的合作情况：<br/>• 超级影响者<br/>• 宏观影响者<br/>• 纳米影响者<br/>• 微型影响者<br/><br/><b>应用场景</b><br/>该数据集适用于：<br/>• 数据预处理<br/>• 探索性数据分析<br/>• 数据可视化<br/>• 线性回归预测<br/>• 模型评估",
    downloadUrl: "#",
    sourceUrl: "https://www.kaggle.com/datasets/harrimansaragih/dummy-advertising-and-sales-data",
  },
  {
    id: 6,
    name: "学生抑郁症数据集",
    category: "心理",
    description: "分析学生的心理健康趋势和预测因素",
    size: "2.67MB",
    format: "csv",
    lastUpdated: "2023",
    downloads: 10436,
    tags: ["心理", "抑郁症", "学生"],
    fullDescription:
      "<b>数据集特点</b><br/>该数据集包含多维度信息用于分析和预测学生抑郁程度：<br/><br/><b>基础信息</b><br/>• 人口统计信息（年龄、性别）<br/>• 学业表现（成绩、出勤率）<br/><br/><b>生活习惯</b><br/>• 睡眠模式<br/>• 运动情况<br/>• 社交活动<br/><br/><b>健康信息</b><br/>• 心理健康史<br/>• 标准化抑郁量表评分<br/><br/><b>研究价值</b><br/>适用于：<br/>• 心理学研究<br/>• 数据科学分析<br/>• 教育领域研究<br/>• 早期干预策略设计",
    downloadUrl: "#",
    sourceUrl: "https://www.kaggle.com/datasets/adilshamim8/student-depression-dataset",
  },
  {
    id: 7,
    name: "韩国COVID-19数据集",
    category: "传播",
    description: "韩国在COVID-19疫情中的数据统计",
    size: "49.5MB",
    format: "csv",
    lastUpdated: "2023",
    downloads: 10436,
    tags: ["COVID-19", "传播", "韩国"],
    fullDescription:
      "<b>数据来源</b><br/>• 韩国疾病管理本部（KCDC）<br/>• 地方政府报告材料<br/><br/><b>数据内容</b><br/>包含多个维度的疫情信息：<br/>• 确诊病例详情<br/>• 政策措施记录<br/>• 天气数据<br/><br/><b>数据特点</b><br/>• 结构化的疫情数据<br/>• 完整的时间序列<br/>• 多维度关联分析<br/>• 政策响应追踪",
    downloadUrl: "#",
    sourceUrl: "https://www.kaggle.com/datasets/kimjihoo/coronavirusdataset",
  },
  {
    id: 8,
    name: "远程工作与心理健康",
    category: "心理",
    description: "远程工作时代的心理健康分析",
    size: "584KB",
    format: "csv",
    lastUpdated: "2023",
    downloads: 10436,
    tags: ["心理", "远程工作", "健康"],
    fullDescription:
      "<b>研究背景</b><br/>随着远程办公持续影响现代职场，该数据集致力于分析：<br/>• 心理健康状况<br/>• 压力水平<br/>• 工作满意度<br/><br/><b>数据特征</b><br/>• 合成数据集：模拟现实世界趋势<br/>• 样本量：5,000条AI生成记录<br/><br/><b>工作模式分析</b><br/>涵盖多种办公方式：<br/>• 远程办公<br/>• 混合办公<br/>• 现场办公<br/><br/><b>应用价值</b><br/>适用于：<br/>• 人力资源专业分析<br/>• 学术研究<br/>• 数据分析实践",
    downloadUrl: "#",
    sourceUrl: "https://www.kaggle.com/datasets/waqi786/remote-work-and-mental-health",
  },
  {
    id: 9,
    name: "意大利某城市一周的手机活动数据",
    category: "传播",
    description: "移动电话活动数据集由来自米兰市和特伦蒂诺省（意大利）的一周通话详细记录（CDR）组成。",
    size: "1.42GB",
    format: "csv",
    lastUpdated: "2023",
    downloads: 10436,
    tags: ["互联网", "城市", "信息"],
    fullDescription:
      "<b>数据采集</b><br/>通过通话记录（CDR）捕捉用户活动：<br/>• 短信收发<br/>• 电话通话<br/>• 互联网活动<br/><br/><b>记录规则</b><br/>互联网活动记录生成条件：<br/>• 连接开始时<br/>• 连接结束时<br/>• 每15分钟生成一次<br/>• 每传输5MB数据生成一次<br/><br/><b>空间聚合</b><br/>• 覆盖米兰地区1000个方形单元网格<br/>• 每个单元格约235x235米（WGS84投影）<br/><br/><b>时间维度</b><br/>• 60分钟时间窗口<br/>• 汇总内容：<br/>  - 电信活动<br/>  - 蜂窝ID（CellID）<br/>  - 国家代码（CountryCode）",
    downloadUrl: "#",
    sourceUrl: "https://www.kaggle.com/datasets/marcodena/mobile-phone-activity",
  },
  {
    id: 10,
    name: "标准普尔 500 SPY 每日价格历史记录",
    category: "经济",
    description: "标准普尔 500 SPY 每日价格历史记录",
    size: "864KB",
    format: "csv",
    lastUpdated: "2025",
    downloads: 10436,
    tags: ["经济", "指数", "基金"],
    fullDescription:
      "<b>数据集概述</b><br/>标准普尔500指数是全球顶级经济体的重要指标：<br/>• 涵盖排名前500的公司<br/>• SPY是美国首只ETF基金<br/>• 与标准普尔500指数高度相关<br/><br/><b>数据特点</b><br/>• 时间范围：1993年1月至2025年4月<br/>• 数据类型：每日价格数据<br/>• 指标意义：反映美国经济走势<br/><br/><b>应用价值</b><br/>适用于：<br/>• 时间序列分析<br/>• 金融市场研究<br/>• 投资策略制定<br/>• 经济趋势预测",
    downloadUrl: "#",
    sourceUrl: "https://www.kaggle.com/datasets/gkitchen/s-and-p-500-spy",
  },
  {
    id: 11,
    name: "洛杉矶犯罪数据（2020至今）",
    category: "社会学",
    description: "分析美国各地的犯罪模式：对犯罪和逮捕的洞察",
    size: "227MB",
    format: "csv",
    lastUpdated: "2025",
    downloads: 10436,
    tags: ["犯罪", "社会学", "美国"],
    fullDescription:
      "这个全面的数据集提供了从2020 年至今的详细犯罪数据，涵盖了美国各地的各种刑事犯罪、逮捕统计数据和执法活动。该数据集捕捉了受COVID-19 大流行、社会正义运动和不断变化的社会政治动态影响的关键时期内犯罪的演变状况。每条记录都提供有关犯罪类型的详细信息，包括暴力犯罪、财产犯罪、毒品相关事件等。数据包括位置详细信息、时间范围、罪犯和受害者的人口统计信息以及逮捕结果等关键变量，从而可以深入分析国家、州和地方各级的犯罪趋势。该数据集是刑事司法研究人员、政策制定者、执法机构和数据分析师的宝贵资源，为理解公共安全模式、制定预防犯罪策略和为数据驱动的政策决策提供重要见解。它支持对重大社会事件期间和之后的犯罪波动进行比较研究，帮助利益相关者解决公共安全和社区福祉方面的紧迫问题。<br/>它通常包含以下详细列：<br/>事件详情：唯一事件标识符、犯罪类型（例如暴力犯罪、财产犯罪、毒品犯罪）和描述性分类。<br/>地理信息：事件发生的州、城市和精确位置数据，可以对犯罪分布进行空间分析。<br/>时间数据：报告事件的日期和时间，可以检查时间犯罪趋势。<br/>人口统计：有关受害者和罪犯的信息，例如年龄、性别和种族（如果有且匿名）。<br/>执法行动：逮捕细节、案件状态和管辖信息。<br/>附加属性：犯罪报告方法（UCR/NIBRS）、受害者与罪犯的关系以及武器使用情况（如适用）。",
    downloadUrl: "#",
    sourceUrl: "https://www.kaggle.com/datasets/yashdogra/lacrime",
  },
  {
    id: 12,
    name: "保健品销售数据",
    category: "经济",
    description: "食品补充剂销售数据 (2020-2025)",
    size: "290KB",
    format: "csv",
    lastUpdated: "2025",
    downloads: 10436,
    tags: ["经济", "销售", "保健品"],
    fullDescription:
      "此数据集包含 2020 年 1 月至 2025 年 4 月期间各种健康保健补充剂的每周销售数据。数据涵盖蛋白质、维生素、欧米伽和氨基酸等类别的产品，并涵盖亚马逊、沃尔玛和 iHerb 等多个电商平台。该数据集还跟踪了美国、英国和加拿大等多个地区的销售情况。<br/><br/><b>数据时间范围</b><br/>• 起始：2020年1月<br/>• 截止：2025年4月<br/>• 更新频率：每周（周一）<br/>",
    downloadUrl: "#",
    sourceUrl: "https://www.kaggle.com/datasets/zahidmughal2343/supplement-sales-data",
  },
]


export default function DatasetsShowcase() {
  const [selectedCategory, setSelectedCategory] = useState("全部")
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedDataset, setSelectedDataset] = useState(null)
  
  // 使用下载hook
  const { downloadState, downloadDataset, supportsFileSystemAccess } = useDownload()

  const filteredDatasets = datasets.filter((dataset) => {
    const matchesCategory = selectedCategory === "全部" || dataset.category === selectedCategory
    const matchesSearch =
      dataset.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      dataset.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
      dataset.tags.some((tag) => tag.toLowerCase().includes(searchTerm.toLowerCase()))
    return matchesCategory && matchesSearch
  })

  const handleDownload = async (datasetId: number) => {
    await downloadDataset(datasetId)
  }

  return (
    <div className="space-y-8">
      {/* 页面标题 */}
      <div className="pt-[3%]">
        <h1 className="text-3xl font-semibold mb-2">数据集</h1>
        <p className="text-gray-500">精选的数据集，支持学术研究和教学应用</p>
      </div>

      {/* 全局下载进度提示 */}
      {downloadState.isDownloading && (
        <div className="fixed top-20 right-4 z-50 bg-white border rounded-lg shadow-lg p-4 min-w-[300px]">
          <div className="flex items-center gap-2 mb-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span className="text-sm font-medium">正在下载文件...</span>
          </div>
          <Progress value={downloadState.progress} className="w-full" />
          <p className="text-xs text-muted-foreground mt-1">
            {downloadState.progress}% 完成
          </p>
        </div>
      )}

      {/* 搜索和筛选 */}
      <div className="space-y-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
          <Input
            placeholder="搜索数据集名称、描述或标签..."
            value={searchTerm}
            withLeftIcon
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>
      </div>

      {/* 数据集网格 */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredDatasets.map((dataset) => (
          <Dialog key={dataset.id}>
            <DialogTrigger asChild>
              <Card className="cursor-pointer hover:shadow-lg transition-shadow duration-200">
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <Badge variant="secondary" className="mb-2">
                      {dataset.category}
                    </Badge>
                  </div>
                  <CardTitle className="text-lg leading-tight">{dataset.name}</CardTitle>
                  <CardDescription className="line-clamp-2">{dataset.description}</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div className="flex flex-row gap-1">
                      {dataset.tags.slice(0, 3).map((tag) => (
                        <Badge key={tag} variant="outline" className="text-xs">
                          {tag}
                        </Badge>
                      ))}
                      {dataset.tags.length > 3 && (
                        <Badge variant="outline" className="text-xs">
                          +{dataset.tags.length - 3}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-sm text-muted-foreground">
                      <div className="flex items-center">
                        <FileText className="w-4 h-4 mr-1" />
                        {dataset.size}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </DialogTrigger>

            <DialogContent className="max-w-[75vw] sm:max-w-2xl max-h-[80vh] sm:max-h-[80vh] overflow-y-auto bg-white dark:bg-gray-800 p-4 sm:p-5 lg:p-8">
              <DialogHeader className="pb-2 sm:pb-3">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <DialogTitle className="text-base sm:text-lg mb-1 sm:mb-2">{dataset.name}</DialogTitle>
                    <div className="flex items-center gap-1 sm:gap-2 mb-2 sm:mb-3">
                      <Badge variant="secondary" className="text-xs">{dataset.category}</Badge>
                    </div>
                  </div>
                </div>
              </DialogHeader>

              <div className="space-y-3 sm:space-y-5">
                <DialogDescription className="text-xs sm:text-sm leading-relaxed" dangerouslySetInnerHTML={{ __html: dataset.fullDescription }}>
                </DialogDescription>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-4">
                  <div className="space-y-1 sm:space-y-2">
                    <h4 className="font-medium flex items-center text-xs sm:text-sm">
                      <FileText className="w-3 h-3 sm:w-4 sm:h-4 mr-1 sm:mr-2" />
                      数据规模
                    </h4>
                    <p className="text-xs text-muted-foreground">{dataset.size}</p>
                  </div>
                  <div className="space-y-1 sm:space-y-2">
                    <h4 className="font-medium text-xs sm:text-sm">数据格式</h4>
                    <p className="text-xs text-muted-foreground">{dataset.format}</p>
                  </div>
                </div>

                <div className="space-y-1 sm:space-y-2">
                  <h4 className="font-medium flex items-center text-xs sm:text-sm">
                    <Tag className="w-3 h-3 sm:w-4 sm:h-4 mr-1 sm:mr-2" />
                    标签
                  </h4>
                  <div className="flex flex-wrap gap-1">
                    {dataset.tags.map((tag) => (
                      <Badge key={tag} variant="outline" className="text-xs px-1 sm:px-2">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t">
                  <div className="flex flex-col sm:flex-row gap-2 mb-3">
                    <Button
                      className="w-full sm:flex-1 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm"
                      size="sm"
                      disabled={downloadState.isDownloading}
                      onClick={() => handleDownload(dataset.id)}
                    >
                      {downloadState.isDownloading ? (
                        <>
                          <Loader2 className="w-3 h-3 sm:w-4 sm:h-4 mr-1 sm:mr-2 animate-spin" />
                          下载中... {downloadState.progress}%
                        </>
                      ) : (
                        <>
                          <Download className="w-3 h-3 sm:w-4 sm:h-4 mr-1 sm:mr-2" />
                          下载数据集
                        </>
                      )}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full sm:flex-1 bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm"
                      onClick={() => window.open(dataset.sourceUrl, '_blank')}
                    >
                      <FileText className="w-3 h-3 sm:w-4 sm:h-4 mr-1 sm:mr-2" />
                      查看数据源
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 text-center px-1">
                    {supportsFileSystemAccess
                      ? "所有文件都可选择保存位置，大文件会直接下载到选定位置 • 请遵守数据使用协议和学术伦理规范"
                      : "文件将下载到默认下载文件夹 • 请遵守数据使用协议和学术伦理规范"
                    }
                  </p>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        ))}
      </div>

      {/* 无结果提示 */}
      {filteredDatasets.length === 0 && (
        <div className="text-center py-12">
          <FileText className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-medium mb-2">未找到匹配的数据集</h3>
          <p className="text-muted-foreground">尝试调整搜索关键词或选择不同的分类</p>
        </div>
      )}

      {/* 页面底部信息 */}
      <div className="mt-12 pt-8 border-t text-center text-sm text-muted-foreground">
        <p>共收录 {datasets.length} 个数据集 • 持续更新中</p>
      </div>
    </div>
  )
}
