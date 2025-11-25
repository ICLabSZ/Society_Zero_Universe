"use client"

import React from "react"
import { SidebarProvider } from "@/lib/sidebar-context"
import { AppStateProvider } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { EventBusProvider } from "@/app/dashboard/pro/components/core/event-bus"
import { BackendStatusProvider } from "@/app/dashboard/pro/components/contexts/backend-status-context"
import { Sidebar } from "@/app/sidebar/page"
import { useSidebar } from "@/lib/sidebar-context"
import { useIsMobile } from "@/hooks/use-mobile"
import { usePathname } from "next/navigation"
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet"
import { Menu } from "lucide-react"
import { Button } from "@/components/ui/button"
import Image from "next/image"

function LayoutContent({ children }: { children: React.ReactNode }) {
  const { isCollapsed } = useSidebar()
  const isMobile = useIsMobile()
  const pathname = usePathname()
  const [sidebarOpen, setSidebarOpen] = React.useState(false)

  // 检测是否在项目页面，如果是则隐藏左边栏
  const isProjectPage = pathname.startsWith("/dashboard/pro/project/")

  // 移动端：根据是否在项目页面决定是否显示左边栏
  if (isMobile) {
    if (isProjectPage) {
      // 项目页面：直接显示内容，不显示左边栏
      return (
        <div className="flex h-screen overflow-hidden">
          <div className="flex-1 flex flex-col overflow-y-auto">
            {children}
          </div>
        </div>
      )
    } else {
      // 其他页面：显示左边栏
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
                  <Sidebar />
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
  }

  // 桌面端：根据是否在项目页面决定是否显示左边栏
  if (isProjectPage) {
    // 项目页面：直接显示内容，不显示左边栏
    return (
      <div className="flex h-screen overflow-hidden">
        <div className="flex-1 flex flex-col transition-all duration-300 ease-in-out overflow-y-auto">
          {children}
        </div>
      </div>
    )
  } else {
    // 其他页面：显示左边栏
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
}

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider>
      <BackendStatusProvider>
        <EventBusProvider>
          <AppStateProvider>
            <LayoutContent>{children}</LayoutContent>
          </AppStateProvider>
        </EventBusProvider>
      </BackendStatusProvider>
    </SidebarProvider>
  )
}