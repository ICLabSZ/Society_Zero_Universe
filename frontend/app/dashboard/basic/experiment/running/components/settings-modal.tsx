"use client"

import { useState } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Moon, Sun, Monitor, Zap, Bell, Key, Palette } from "lucide-react"

interface SettingsModalProps {
  isOpen: boolean
  onClose: () => void
}

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const [theme, setTheme] = useState("light")
  const [animationLevel, setAnimationLevel] = useState([2])
  const [notifications, setNotifications] = useState(true)
  const [autoSave, setAutoSave] = useState(true)

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        // Only allow closing via the close button, not by clicking outside
        if (!open) onClose()
      }}
      modal={true}
    >
      <DialogContent className="max-w-2xl h-[80vh] flex flex-col">
        <DialogHeader className="flex-shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <Monitor className="h-5 w-5" />
            系统设置
          </DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="appearance" className="flex-1 flex flex-col mt-4">
          <TabsList className="grid w-full grid-cols-4 flex-shrink-0">
            <TabsTrigger value="appearance">外观</TabsTrigger>
            <TabsTrigger value="performance">性能</TabsTrigger>
            <TabsTrigger value="notifications">通知</TabsTrigger>
            <TabsTrigger value="api">API</TabsTrigger>
          </TabsList>

          {/* 固定高度的内容区域 */}
          <div className="flex-1 mt-6 overflow-hidden">
            <div className="h-full overflow-y-auto">
              <TabsContent value="appearance" className="space-y-4 mt-0">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Palette className="h-4 w-4" />
                      主题设置
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label className="text-sm font-medium">主题模式</Label>
                      <div className="flex gap-2 mt-2">
                        <Button
                          variant={theme === "light" ? "default" : "outline"}
                          size="sm"
                          onClick={() => setTheme("light")}
                          className="flex-1"
                        >
                          <Sun className="h-4 w-4 mr-2" />
                          浅色
                        </Button>
                        <Button
                          variant={theme === "dark" ? "default" : "outline"}
                          size="sm"
                          onClick={() => setTheme("dark")}
                          className="flex-1"
                        >
                          <Moon className="h-4 w-4 mr-2" />
                          深色
                        </Button>
                        <Button
                          variant={theme === "auto" ? "default" : "outline"}
                          size="sm"
                          onClick={() => setTheme("auto")}
                          className="flex-1"
                        >
                          <Monitor className="h-4 w-4 mr-2" />
                          自动
                        </Button>
                      </div>
                    </div>

                    <div>
                      <Label className="text-sm font-medium">字体大小</Label>
                      <Select defaultValue="medium">
                        <SelectTrigger className="mt-2">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="small">小</SelectItem>
                          <SelectItem value="medium">中</SelectItem>
                          <SelectItem value="large">大</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label className="text-sm font-medium">界面缩放</Label>
                      <Select defaultValue="100">
                        <SelectTrigger className="mt-2">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="75">75%</SelectItem>
                          <SelectItem value="100">100%</SelectItem>
                          <SelectItem value="125">125%</SelectItem>
                          <SelectItem value="150">150%</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="performance" className="space-y-4 mt-0">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Zap className="h-4 w-4" />
                      性能优化
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label className="text-sm font-medium">动画效果等级</Label>
                      <div className="mt-2 space-y-2">
                        <Slider
                          value={animationLevel}
                          onValueChange={setAnimationLevel}
                          max={3}
                          min={0}
                          step={1}
                          className="w-full"
                        />
                        <div className="flex justify-between text-xs text-gray-500">
                          <span>关闭</span>
                          <span>低</span>
                          <span>中</span>
                          <span>高</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm font-medium">自动保存</Label>
                        <p className="text-xs text-gray-500 mt-1">自动保存实验进度和设置</p>
                      </div>
                      <Switch checked={autoSave} onCheckedChange={setAutoSave} />
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm font-medium">硬件加速</Label>
                        <p className="text-xs text-gray-500 mt-1">启用GPU加速渲染</p>
                      </div>
                      <Switch defaultChecked />
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm font-medium">预加载资源</Label>
                        <p className="text-xs text-gray-500 mt-1">提前加载常用资源</p>
                      </div>
                      <Switch defaultChecked />
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="notifications" className="space-y-4 mt-0">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Bell className="h-4 w-4" />
                      通知设置
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm font-medium">实验完成通知</Label>
                        <p className="text-xs text-gray-500 mt-1">实验运行完成时发送通知</p>
                      </div>
                      <Switch checked={notifications} onCheckedChange={setNotifications} />
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm font-medium">错误警告</Label>
                        <p className="text-xs text-gray-500 mt-1">系统错误时发送警告</p>
                      </div>
                      <Switch defaultChecked />
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm font-medium">性能警告</Label>
                        <p className="text-xs text-gray-500 mt-1">系统性能异常时提醒</p>
                      </div>
                      <Switch defaultChecked />
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm font-medium">桌面通知</Label>
                        <p className="text-xs text-gray-500 mt-1">允许浏览器桌面通知</p>
                      </div>
                      <Switch />
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <Label className="text-sm font-medium">声音提醒</Label>
                        <p className="text-xs text-gray-500 mt-1">重要事件时播放提示音</p>
                      </div>
                      <Switch />
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="api" className="space-y-4 mt-0">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Key className="h-4 w-4" />
                      API 配置
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <Label htmlFor="amap-key" className="text-sm font-medium">
                        高德地图 API Key
                      </Label>
                      <Input id="amap-key" type="password" placeholder="请输入您的高德地图API Key" className="mt-2" />
                      <p className="text-xs text-gray-500 mt-1">用于City结构的地图显示功能</p>
                    </div>

                    <div>
                      <Label htmlFor="ai-key" className="text-sm font-medium">
                        AI 模型 API Key
                      </Label>
                      <Input id="ai-key" type="password" placeholder="请输入您的AI模型API Key" className="mt-2" />
                      <p className="text-xs text-gray-500 mt-1">用于AI秘书和智能生成功能</p>
                    </div>

                    <div>
                      <Label className="text-sm font-medium">API 服务器</Label>
                      <Select defaultValue="default">
                        <SelectTrigger className="mt-2">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="default">默认服务器</SelectItem>
                          <SelectItem value="custom">自定义服务器</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label htmlFor="timeout" className="text-sm font-medium">
                        请求超时时间 (秒)
                      </Label>
                      <Input id="timeout" type="number" defaultValue="30" className="mt-2" />
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t flex-shrink-0">
            <Button variant="outline" onClick={onClose}>
              取消
            </Button>
            <Button onClick={onClose}>保存设置</Button>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
