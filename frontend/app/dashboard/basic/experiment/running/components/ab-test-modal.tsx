"use client"

import { useState } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { FlaskConical, Plus, Play, BarChart3, Target } from "lucide-react"

interface ABTestModalProps {
  isOpen: boolean
  onClose: () => void
  experiment: any
}

export function ABTestModal({ isOpen, onClose, experiment }: ABTestModalProps) {
  const [tests] = useState([
    {
      id: 1,
      name: "交通信号灯优化",
      status: "running",
      groupA: "当前算法",
      groupB: "新优化算法",
      progress: 65,
      participants: 500,
      significance: 0.85,
    },
    {
      id: 2,
      name: "市民行为模式",
      status: "completed",
      groupA: "随机行为",
      groupB: "目标导向行为",
      progress: 100,
      participants: 800,
      significance: 0.95,
    },
  ])

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        // Only allow closing via the close button, not by clicking outside
        if (!open) onClose()
      }}
      modal={true}
    >
      <DialogContent className="max-w-4xl h-[80vh] flex flex-col">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <FlaskConical className="h-5 w-5" />
            AB测试管理
            {experiment && <Badge variant="outline">{experiment.name}</Badge>}
          </DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="tests" className="flex-1 flex flex-col">
          <TabsList className="grid w-full grid-cols-3 flex-shrink-0">
            <TabsTrigger value="tests">测试列表</TabsTrigger>
            <TabsTrigger value="create">创建测试</TabsTrigger>
            <TabsTrigger value="results">结果分析</TabsTrigger>
          </TabsList>

          <ScrollArea className="flex-1 mt-4">
            <TabsContent value="tests" className="space-y-4">
              <div className="flex justify-between items-center">
                <h3 className="text-lg font-medium">当前测试</h3>
                <Button size="sm">
                  <Plus className="h-4 w-4 mr-2" />
                  新建测试
                </Button>
              </div>

              <div className="space-y-4">
                {tests.map((test) => (
                  <Card key={test.id}>
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <CardTitle className="text-base">{test.name}</CardTitle>
                        <div className="flex items-center gap-2">
                          <Badge variant={test.status === "running" ? "default" : "secondary"}>
                            {test.status === "running" && <Play className="h-3 w-3 mr-1" />}
                            {test.status}
                          </Badge>
                          <Button variant="outline" size="sm">
                            查看详情
                          </Button>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <div>
                          <Label className="text-xs text-gray-500">对照组A</Label>
                          <div className="text-sm font-medium">{test.groupA}</div>
                        </div>
                        <div>
                          <Label className="text-xs text-gray-500">实验组B</Label>
                          <div className="text-sm font-medium">{test.groupB}</div>
                        </div>
                        <div>
                          <Label className="text-xs text-gray-500">参与者</Label>
                          <div className="text-sm font-medium">{test.participants} 个Actor</div>
                        </div>
                        <div>
                          <Label className="text-xs text-gray-500">统计显著性</Label>
                          <div className="text-sm font-medium">{(test.significance * 100).toFixed(1)}%</div>
                        </div>
                      </div>

                      <div className="mt-4">
                        <div className="flex justify-between text-sm mb-1">
                          <span>测试进度</span>
                          <span>{test.progress}%</span>
                        </div>
                        <div className="w-full bg-gray-200 rounded-full h-2">
                          <div
                            className="bg-blue-600 h-2 rounded-full transition-all"
                            style={{ width: `${test.progress}%` }}
                          />
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="create" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">创建新的AB测试</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label htmlFor="test-name">测试名称</Label>
                    <Input id="test-name" placeholder="输入测试名称" className="mt-1" />
                  </div>

                  <div>
                    <Label htmlFor="test-description">测试描述</Label>
                    <Textarea id="test-description" placeholder="描述这个AB测试的目的和预期结果" className="mt-1" />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="group-a">对照组A设置</Label>
                      <Textarea id="group-a" placeholder="描述对照组的配置" className="mt-1" />
                    </div>
                    <div>
                      <Label htmlFor="group-b">实验组B设置</Label>
                      <Textarea id="group-b" placeholder="描述实验组的配置" className="mt-1" />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="sample-size">样本大小</Label>
                      <Input id="sample-size" type="number" placeholder="500" className="mt-1" />
                    </div>
                    <div>
                      <Label htmlFor="duration">测试时长 (Ticks)</Label>
                      <Input id="duration" type="number" placeholder="1000" className="mt-1" />
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <Button className="flex-1">创建并开始测试</Button>
                    <Button variant="outline" className="flex-1">
                      保存草稿
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="results" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <BarChart3 className="h-4 w-4" />
                    测试结果汇总
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="text-center">
                      <div className="text-2xl font-bold text-green-600">2</div>
                      <div className="text-sm text-gray-500">显著改进</div>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold text-yellow-600">1</div>
                      <div className="text-sm text-gray-500">无显著差异</div>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold text-red-600">0</div>
                      <div className="text-sm text-gray-500">性能下降</div>
                    </div>
                  </div>

                  <div className="mt-6">
                    <h4 className="text-sm font-medium mb-3">最佳实践建议</h4>
                    <div className="space-y-2 text-sm text-gray-600">
                      <div className="flex items-center gap-2">
                        <Target className="h-4 w-4 text-green-500" />
                        <span>交通信号灯优化算法建议全面部署</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Target className="h-4 w-4 text-green-500" />
                        <span>目标导向行为模式显著提升效率</span>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </ScrollArea>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
