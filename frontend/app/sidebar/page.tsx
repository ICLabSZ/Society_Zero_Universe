"use client"

import { Button } from "@/components/ui/button"
import Link from "next/link"
import { useState, useEffect } from "react"
import { usePathname } from 'next/navigation'
import { useSidebar, SidebarProvider } from "@/lib/sidebar-context"
import Image from "next/image"
import {
  Home,
  Component,
  FlaskConical,
  Rocket,
  ClipboardList,
  Menu
} from "lucide-react"
  
  // Reusable component for sidebar text to handle animation
  const SidebarText = ({ isCollapsed, children }: { isCollapsed: boolean, children: React.ReactNode }) => (
    <span className={`text-base whitespace-nowrap overflow-hidden transition-all duration-200 ease-in-out ${isCollapsed ? 'opacity-0 max-w-0 ml-0 mr-0' : 'opacity-100 max-w-full ml-3'}`}>
      {children}
    </span>
  );

  const SidebarNav = () => {
    const { isCollapsed, closeSidebar } = useSidebar()
    const pathname = usePathname()
    const [openSections, setOpenSections] = useState<string[]>([]);

    const handleNavigationClick = () => {
      closeSidebar()
    }

    useEffect(() => {
        // 不再需要分组逻辑，直接返回
        setOpenSections([]);
    }, [pathname]);

    
    const getButtonClass = (path: string) => {
        const baseClasses = `w-full h-10 hover:bg-gray-800 hover:text-gray-100 ${pathname === path ? 'bg-gray-700' : ''}`;
        return isCollapsed ? `${baseClasses} justify-center` : `${baseClasses} justify-start pl-6`;
    }

    if (isCollapsed) {
        return (
                    <nav className="flex-1 p-2 overflow-y-auto space-y-1">
                        <Link href="/dashboard" onClick={handleNavigationClick}>
                            <Button className={`w-full justify-center h-12 px-4 mb-5 bg-[#61CBF4] hover:bg-[#4BB5E3] text-white font-bold text-lg rounded-full shadow-md hover:shadow-lg transition-all duration-200 ${pathname === '/dashboard' ? 'ring-2 ring-[#61CBF4] ring-offset-2 ring-offset-gray-900' : ''}`} title="开始实验">
                                <Rocket className="h-5 w-5 flex-shrink-0 font-bold" />
                            </Button>
                        </Link>

                        {/* 实验空间三个功能直接显示 */}
                        <Link href="/dashboard/management/experiments" onClick={handleNavigationClick}>
                            <Button variant="ghost" className={getButtonClass("/dashboard/management/experiments")} title="实验管理">
                                <FlaskConical className="h-4 w-4 flex-shrink-0" />
                            </Button>
                        </Link>

                        <Link href="/tools/model_setting?from=basic" onClick={handleNavigationClick}>
                            <Button variant="ghost" className={getButtonClass("/tools/model_setting")} title="我的模型">
                                <Component className="h-4 w-4 flex-shrink-0" />
                            </Button>
                        </Link>

                        <Link href="/tools/survey" onClick={handleNavigationClick}>
                            <Button variant="ghost" className={getButtonClass("/tools/survey")} title="问卷调查">
                                <ClipboardList className="h-4 w-4 flex-shrink-0" />
                            </Button>
                        </Link>
                    </nav>
        )
    }

    return (
        <nav className="flex-1 p-2 overflow-y-auto space-y-1">
            <div className="mb-2"></div>
            <Link href="/" onClick={handleNavigationClick}>
                <Button className={`w-full justify-center h-12 px-4 mb-6 bg-[#61CBF4] hover:bg-[#4BB5E3] text-white font-bold text-lg rounded-full shadow-md hover:shadow-lg transition-all duration-200 ${pathname === '/dashboard' ? 'ring-2 ring-[#61CBF4] ring-offset-2 ring-offset-gray-900' : ''}`}>
                    <Rocket className="h-7 w-7 flex-shrink-0" />
                    <span className="ml-2 text-xl font-bold">开始实验</span>
                </Button>
            </Link>

            {/* 实验空间三个功能直接显示 */}
            <Link href="/management/experiments" onClick={handleNavigationClick}>
                <Button variant="ghost" className={getButtonClass("/dashboard/management/experiments")} title="实验管理">
                    <FlaskConical className="h-4 w-4 flex-shrink-0" />
                    <SidebarText isCollapsed={isCollapsed}>实验管理</SidebarText>
                </Button>
            </Link>

            <Link href="/model_setting?from=basic" onClick={handleNavigationClick}>
                <Button variant="ghost" className={getButtonClass("/tools/model_setting")} title="我的模型">
                    <Component className="h-4 w-4 flex-shrink-0" />
                    <SidebarText isCollapsed={isCollapsed}>我的模型</SidebarText>
                </Button>
            </Link>
        </nav>
    )
  }

// Default export for the page
export default function SidebarPage() {
    return <Sidebar />
}

  export function Sidebar() {
    const { isCollapsed, toggleSidebar } = useSidebar()

    return (
        <div className={`bg-gray-900 text-gray-200 border-r border-gray-700 flex flex-col h-screen relative transition-all duration-300 ease-in-out ${isCollapsed ? 'w-20' : 'w-60'}`}>
        {/* Toggle Button and Logo */}
        <div className={`p-4 border-b border-gray-700 flex h-[100px] ${isCollapsed ? 'flex-col justify-center items-center space-y-2' : 'flex-row items-center justify-between'}`}>
          <Link href="/dashboard/overview" className="flex items-center cursor-pointer">
            <Image
                src={isCollapsed ? "/logo/logow.png" : "/logo/wenzi.png"}
                alt="Society Zero Universe Logo"
                width={isCollapsed ? 40 : 140}
                height={isCollapsed ? 40 : 50}
                className="text-black flex-shrink-0 hover:opacity-80 transition-opacity"
              />
            <SidebarText isCollapsed={isCollapsed}> </SidebarText>
          </Link>
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleSidebar}
            className="p-1 h-8 w-8 hover:bg-gray-800"
          >
            <Menu className="h-4 w-4" />
          </Button>
        </div>

        {/* Navigation */}
        <SidebarNav />


        </div>
    )
}