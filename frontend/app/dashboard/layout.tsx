"use client"

import { useState, useEffect } from "react"
import { Sidebar } from "@/app/sidebar/page"
import { useSidebar } from "@/lib/sidebar-context"
import { useIsMobile } from "@/hooks/use-mobile"
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet"
import { Menu, Rocket, FlaskConical, Component, ClipboardList } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useRouter } from "next/navigation"
import Link from "next/link"
import Image from "next/image"

function MobileSidebar({ setSidebarOpen }: { setSidebarOpen: (open: boolean) => void }) {
  const router = useRouter()

  const handleNavigation = (href: string) => {
    console.log('MobileSidebar handleNavigation called with:', href)
    // 立即关闭侧边栏
    setSidebarOpen(false)
    // 短暂延迟确保Sheet关闭后再导航
    setTimeout(() => {
      router.push(href)
    }, 100)
  }

  return (
    <div className="bg-gray-900 text-gray-200 flex flex-col h-full w-full">
      {/* Logo and Close Area */}
      <div className="p-4 border-b border-gray-700">
        <button
          onClick={() => handleNavigation("/dashboard/overview")}
          className="flex items-center space-x-3 hover:opacity-80 transition-opacity"
        >
          <Image
            src="/logo/logowrf.png"
            alt="Society Zero Universe Logo"
            width={120}
            height={50}
            className="text-black flex-shrink-0"
          />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-2 overflow-y-auto space-y-1">
        <button
          onClick={() => {
            console.log('开始实验 button clicked');
            handleNavigation("/dashboard");
          }}
          className="w-full justify-start h-12 px-4 mb-5 bg-[#61CBF4] hover:bg-[#4BB5E3] text-white font-bold rounded-full shadow-md hover:shadow-lg transition-all duration-200 flex items-center"
        >
          <Rocket className="h-5 w-5 mr-3" />
          开始实验
        </button>

        {/* 实验空间三个功能直接显示 */}
        <button
          onClick={() => {
            console.log('实验管理 button clicked');
            handleNavigation("/dashboard/management/experiments");
          }}
          className="w-full justify-start h-10 px-4 hover:bg-gray-800 flex items-center text-gray-300 hover:text-white"
        >
          <FlaskConical className="h-4 w-4 mr-3" />
          实验管理
        </button>

        <button
          onClick={() => handleNavigation("/tools/model_setting?from=basic")}
          className="w-full justify-start h-10 px-4 hover:bg-gray-800 flex items-center text-gray-300 hover:text-white"
        >
          <Component className="h-4 w-4 mr-3" />
          我的模型
        </button>

        <button
          onClick={() => handleNavigation("/tools/survey")}
          className="w-full justify-start h-10 px-4 hover:bg-gray-800 flex items-center text-gray-300 hover:text-white"
        >
          <ClipboardList className="h-4 w-4 mr-3" />
          问卷调查
        </button>
      </nav>

      </div>
  )
}

function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { isCollapsed } = useSidebar()
  const isMobile = useIsMobile()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  // 添加调试信息
  useEffect(() => {
    console.log('sidebarOpen state changed:', sidebarOpen)
  }, [sidebarOpen])

// 移动端：使用抽屉式侧边栏
  if (isMobile) {
    return (
      <div className="flex h-screen overflow-hidden">
        {/* 移动端顶部导航栏 */}
        <div className="fixed top-0 left-0 right-0 z-20 bg-gray-900 border-b border-gray-700 px-4 py-3 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <Image
              src="/logo/logowrf.png"
              alt="Society Zero Universe Logo"
              width={60}
              height={15}
              className="text-white flex-shrink-0 hover:opacity-80 transition-opacity"
            />
            <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="text-white hover:bg-gray-800">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-64 p-0 bg-gray-900 border-gray-700">
                <SheetTitle className="sr-only">导航菜单</SheetTitle>
                <MobileSidebar setSidebarOpen={setSidebarOpen} />
              </SheetContent>
            </Sheet>
          </div>
        </div>

        {/* 主内容区域 - 移动端顶部留出导航栏空间 */}
        <div className="flex-1 flex flex-col overflow-y-auto pt-14">
          {children}
        </div>
      </div>
    )
  }

  // 桌面端：保持原有布局
  return (
    <div className="flex h-screen overflow-hidden">
      {/* Sidebar */}
      <div className={`${isCollapsed ? 'w-20' : 'w-60'} flex-shrink-0 transition-all duration-300 ease-in-out`}>
        <Sidebar />
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col transition-all duration-300 ease-in-out overflow-y-auto">
        {children}
      </div>
    </div>
  )
}

export default function DashboardLayoutProvider({ children }: { children: React.ReactNode }) {
  return (
    <DashboardLayout>{children}</DashboardLayout>
  )
}