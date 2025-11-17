"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Card, CardContent } from "@/components/ui/card"
import { toast } from "@/components/ui/use-toast"
import {
  Play,
  Pause,
  RotateCcw,
  FastForward,
  Menu,
  GitBranch,
  RefreshCw,
  Download,
  Camera,
  Search,
  PanelRightOpen,
  PanelRightClose,
  BarChart3,
  FlaskConical,
} from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { FrontendExperiment } from "@/app/dashboard/basic/experiment/running/lib/society-zero"
import { api } from "@/app/dashboard/basic/experiment/running/lib/society-zero"

interface ControlBarProps {
  leftPanelOpen: boolean
  rightPanelOpen: boolean
  onToggleLeftPanel: () => void
  onToggleRightPanel: () => void
  isPlaying: boolean
  onTogglePlay: () => void
  displayTick: number
  onTickChange: (tick: number) => void
  currentExperiment: FrontendExperiment | null
  completedTicks: number
  // maxTicks: number
  syncToLatest: boolean
  onSyncToggle: () => void
  onOpenStats?: () => void
  onOpenABTest?: () => void
  structureControls?: React.ReactNode // 结构化控制插槽
}

export function ControlBar({
  leftPanelOpen,
  rightPanelOpen,
  onToggleLeftPanel,
  onToggleRightPanel,
  isPlaying,
  onTogglePlay,
  displayTick,
  onTickChange,
  currentExperiment,
  completedTicks,
  syncToLatest,
  onSyncToggle,
  onOpenStats,
  onOpenABTest,
  structureControls, // 接收插槽内容
}: ControlBarProps) {
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")

  // 获取API数据

  // 计算最大tick数和完成的tick数
  // const completedTicks = currentExperiment?.completedTicks || 0;
  // const expectedTicks = currentExperiment?.expectedTicks || maxTicks;
  // const actualMaxTicks = Math.max(completedTicks, expectedTicks);

  const handleScreenshot = () => {
    toast({
      title: "截图成功",
      description: "已保存到本地下载文件夹",
      duration: 2000,
    })
  }

  // 处理导出实验
  const handleExportExperiment = () => {
    if (!currentExperiment) {
      toast({
        title: "无法导出",
        description: "当前没有有效的实验。",
        variant: "destructive",
      })
      return
    }
    const url = api.getExperimentExportUrl(currentExperiment.id);
    window.open(url, '_blank');
  }

  return (
    <div className="h-16 bg-background border-b border-border flex items-center justify-between px-4 shadow-sm relative">
      {/* 左侧控制 */}
      <div className="flex items-center gap-3 flex-1">
        {/* <Button
          variant="ghost"
          size="sm"
          onClick={onToggleLeftPanel}
          className="p-2 hover:bg-accent transition-colors"
          title="切换实验列表"
        >
          <Menu className="h-4 w-4" />
        </Button> */}

        {/* <div className="text-lg font-semibold text-foreground">Society0</div> */}

        {currentExperiment && (
          <Badge variant="secondary" className="ml-2 shadow-sm">
            {currentExperiment.name}
          </Badge>
        )}

        {/* 播放控制组 */}
        {currentExperiment && (
          <div className="flex items-center gap-2 ml-4 border-r pr-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onTickChange(0)}
              disabled={displayTick === 0 || true}
              title="重置到开始"
              className="hover:bg-accent transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
            </Button>

            <Button
              variant={isPlaying ? "default" : "ghost"}
              size="sm"
              onClick={onTogglePlay}
              title={isPlaying ? "暂停" : "播放"}
              className={isPlaying ? "shadow-sm" : "hover:bg-accent transition-colors"}
            >
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              title="快进"
              disabled={displayTick >= completedTicks || true}
              onClick={() => onTickChange(Math.min(displayTick + 5, completedTicks))}
              className="hover:bg-accent transition-colors"
            >
              <FastForward className="h-4 w-4" />
            </Button>

            <Button
              variant="ghost"
              size="sm"
              title="从当前Tick创建分支"
              className="hover:bg-blue-50 hover:text-blue-600 transition-colors"
            >
              <GitBranch className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>

      {/* 中间Tick控制 */}
      {currentExperiment && (
        <div className="flex items-center gap-3 min-w-[350px] justify-center">
          <span className="text-sm text-muted-foreground whitespace-nowrap">Step:</span>
          <div className="flex items-center gap-2">
            <span className="text-sm font-mono font-semibold min-w-[40px] text-right">{displayTick}</span>
            <span className="text-sm text-muted-foreground">/</span>
            <span className="text-sm font-mono min-w-[40px]">{completedTicks}</span>
            {/* <span className="text-sm text-muted-foreground ml-1">({expectedTicks})</span> */}
          </div>
          <Slider
            value={[displayTick]}
            onValueChange={(value) => onTickChange(value[0])}
            max={completedTicks}
            step={1}
            className="w-48"
          />

          {/* 同步按钮 - 保留激活状态的强调样式 */}
          <Button
            variant={syncToLatest ? "default" : "ghost"}
            size="sm"
            onClick={onSyncToggle}
            className={`transition-all ${
              syncToLatest
                ? "bg-green-500 hover:bg-green-600 border-green-500 text-white shadow-sm"
                : "hover:bg-green-50 hover:text-green-700"
            }`}
            title={syncToLatest ? "已同步至最新Tick" : "点击同步至最新Tick"}
          >
            <RefreshCw className={`h-4 w-4`} />
          </Button>
        </div>
      )}

      {/* 右侧控制 */}
      <div className="flex items-center gap-2 flex-1 justify-end">
        {/* 结构化插槽 */}
        {structureControls}

        {/* 统计和测试按钮 */}
        <Button
          variant="ghost"
          size="sm"
          title="统计数据"
          className="hover:bg-accent transition-colors"
          onClick={onOpenStats}
        >
          <BarChart3 className="h-4 w-4" />
        </Button>

        <Button
          variant="ghost"
          size="sm"
          title="AB测试"
          className="hover:bg-accent transition-colors"
          onClick={onOpenABTest}
          disabled={true}
        >
          <FlaskConical className="h-4 w-4" />
        </Button>

        <div className="border-l pl-2 ml-2 flex items-center gap-2">
          {/* 搜索 */}
          <div className="relative">
            <Button
              variant="ghost"
              size="sm"
              title="搜索"
              className="hover:bg-accent transition-colors"
              onClick={() => setSearchOpen(!searchOpen)}
            >
              <Search className="h-4 w-4" />
            </Button>

            {searchOpen && (
              <Card className="absolute top-12 right-0 w-64 z-50 shadow-lg animate-in slide-in-from-top-2 duration-200">
                <CardContent className="p-3">
                  <Input
                    placeholder="搜索Actor、事件、参数..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="text-sm"
                    autoFocus
                  />
                </CardContent>
              </Card>
            )}
          </div>

          <Button
            variant="ghost"
            size="sm"
            title="截图"
            className="hover:bg-accent transition-colors"
            onClick={handleScreenshot}
            disabled={true}
          >
            <Camera className="h-4 w-4" />
          </Button>

          {/* 导出菜单 */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" title="导出" className="hover:bg-accent transition-colors">
                <Download className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="animate-in slide-in-from-top-2 duration-200">
              <DropdownMenuItem onClick={handleExportExperiment}>
                <Download className="h-4 w-4 mr-2" />
                导出实验
              </DropdownMenuItem>
              {/* <DropdownMenuItem>
                <BarChart3 className="h-4 w-4 mr-2" />
                导出数据
              </DropdownMenuItem> */}
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            variant="ghost"
            size="sm"
            onClick={onToggleRightPanel}
            className="p-2 hover:bg-accent transition-colors"
            title={rightPanelOpen ? "关闭详情面板" : "打开详情面板"}
          >
            {rightPanelOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {/* 搜索遮罩 */}
      {searchOpen && <div className="fixed inset-0 z-40" onClick={() => setSearchOpen(false)} />}
    </div>
  )
}
