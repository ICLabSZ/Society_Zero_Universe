"use client"

import { Button } from "@/components/ui/button"
import Link from "next/link"
import { useState, useEffect } from "react"
import { usePathname } from 'next/navigation'
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { useAuth } from "@/app/login/context"
import { useSidebar } from "@/lib/sidebar-context"
import Image from "next/image"
import {
  Search,
    Home,
    LayoutDashboard,
    Settings,
    Component,
    Store,
    LibraryBig,
    Container,
    FlaskConical,
    Activity,
    BadgeInfo,
    Menu,
    BookOpen,
    ChevronDown,
    HelpCircle
  } from "lucide-react"
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
  } from "@/components/ui/collapsible"

  // Reusable component for sidebar text to handle animation
  const SidebarText = ({ isCollapsed, children }: { isCollapsed: boolean, children: React.ReactNode }) => (
    <span className={`text-base whitespace-nowrap overflow-hidden transition-all duration-200 ease-in-out ${isCollapsed ? 'opacity-0 max-w-0 ml-0 mr-0' : 'opacity-100 max-w-full ml-3'}`}>
      {children}
    </span>
  );

  const SidebarNav = () => {
    const { isCollapsed } = useSidebar()
    const { user, isAdmin } = useAuth()
    const pathname = usePathname()
    const [openSections, setOpenSections] = useState<string[]>([]);

    useEffect(() => {
        const sections: { [key: string]: string[] } = {
            'experiment-space': ['/dashboard', '/tools/experiment_status', '/tools/model_setting', '/tools/survey', '/dashboard/management/experiments'],
            'admin': ['/dashboard/admin/experiments'],
            'resource-center': ['/tools/model_lib', '/tools/datasets_lib', '/tools/notebook_ib'],
            'intelligent-tools': ['http://172.31.226.59:8000/SocialBot/', '/tools/schoolar_navigation'],
            'help': ['/tools/help_center', '/tools/faq']
        };

        setOpenSections(prev => {
            const updatedSections = [...prev];
            for (const section in sections) {
                const shouldOpen = sections[section].some(path => pathname.startsWith(path));
                const isCurrentlyOpen = updatedSections.includes(section);

                if (shouldOpen && !isCurrentlyOpen) {
                    updatedSections.push(section);
                }
            }
            return updatedSections;
        });
    }, [pathname]);

    const toggleSection = (section: string) => {
        setOpenSections(prev => 
            prev.includes(section) 
                ? prev.filter(s => s !== section) 
                : [...prev, section]
        );
    }

    const getButtonClass = (path: string) => {
        const baseClasses = `w-full h-10 hover:bg-gray-800 hover:text-gray-100 ${pathname === path ? 'bg-gray-700' : ''}`;
        return isCollapsed ? `${baseClasses} justify-center` : `${baseClasses} justify-start pl-6`;
    }

    if (isCollapsed) {
        return (
                    <nav className="flex-1 p-2 overflow-y-auto space-y-1">
                        <Link href="/dashboard">
                            <Button className={`w-full justify-center h-12 px-4 mb-5 bg-[#61CBF4] hover:bg-[#4BB5E3] text-white font-bold text-lg rounded-full shadow-md hover:shadow-lg transition-all duration-200 ${pathname === '/dashboard' ? 'ring-2 ring-[#61CBF4] ring-offset-2 ring-offset-gray-900' : ''}`} title="开始实验">
                                <Home className="h-5 w-5 flex-shrink-0 font-bold" />
                            </Button>
                        </Link>

                        <Collapsible open={openSections.includes('experiment-space')} onOpenChange={() => toggleSection('experiment-space')}>
                            <CollapsibleTrigger className="w-full">
                                <div className="flex items-center justify-center w-full h-10 px-2 rounded-md hover:bg-gray-800">
                                    <FlaskConical className="h-4 w-4" />
                                </div>
                            </CollapsibleTrigger>
                            <CollapsibleContent className="space-y-1 pt-1">
                                {openSections.includes('experiment-space') && (
                                    <>
                                        <Link href="/dashboard/management/experiments">
                                            <Button variant="ghost" className={getButtonClass("/dashboard/management/experiments")} title="实验管理">
                                                <FlaskConical className="h-4 w-4 flex-shrink-0" />
                                            </Button>
                                        </Link>
                                        <Link href="/tools/model_setting?from=basic">
                                            <Button variant="ghost" className={getButtonClass("/tools/model_setting")} title="我的模型">
                                                <Component className="h-4 w-4 flex-shrink-0" />
                                            </Button>
                                        </Link>
                                        <Link href="/tools/survey">
                                            <Button variant="ghost" className={getButtonClass("/tools/survey")} title="问卷调查智能体">
                                                <FlaskConical className="h-4 w-4 flex-shrink-0" />
                                            </Button>
                                        </Link>
                                    </>
                                )}
                            </CollapsibleContent>
                        </Collapsible>

                        {user && isAdmin() && (
                            <Collapsible open={openSections.includes('admin')} onOpenChange={() => toggleSection('admin')}>
                                <CollapsibleTrigger className="w-full">
                                    <div className="flex items-center justify-center w-full h-10 px-2 rounded-md hover:bg-gray-800">
                                        <Container className="h-4 w-4" />
                                    </div>
                                </CollapsibleTrigger>
                                <CollapsibleContent className="space-y-1 pt-1">
                                    {openSections.includes('admin') && (
                                        <Link href="/dashboard/admin/experiments">
                                            <Button variant="ghost" className={getButtonClass("/dashboard/admin/experiments")} title="实验管理">
                                                <Container className="h-4 w-4 flex-shrink-0" />
                                            </Button>
                                        </Link>
                                    )}
                                </CollapsibleContent>
                            </Collapsible>
                        )}

                        <Collapsible open={openSections.includes('resource-center')} onOpenChange={() => toggleSection('resource-center')}>
                            <CollapsibleTrigger className="w-full">
                                <div className="flex items-center justify-center w-full h-10 px-2 rounded-md hover:bg-gray-800">
                                    <Store className="h-4 w-4" />
                                </div>
                            </CollapsibleTrigger>
                            <CollapsibleContent className="space-y-1 pt-1">
                                {openSections.includes('resource-center') && (
                                    <>
                                        <Link href="/tools/model_lib">
                                            <Button variant="ghost" className={getButtonClass("/tools/model_lib")} title="了解大模型">
                                                <Store className="h-4 w-4 flex-shrink-0" />
                                            </Button>
                                        </Link>
                                        <Link href="/tools/datasets_lib">
                                            <Button variant="ghost" className={getButtonClass("/tools/datasets_lib")} title="数据集">
                                                <LibraryBig className="h-4 w-4 flex-shrink-0" />
                                            </Button>
                                        </Link>
                                    </>
                                )}
                            </CollapsibleContent>
                        </Collapsible>

                        <Collapsible open={openSections.includes('intelligent-tools')} onOpenChange={() => toggleSection('intelligent-tools')}>
                            <CollapsibleTrigger className="w-full">
                                <div className="flex items-center justify-center w-full h-10 px-2 rounded-md hover:bg-gray-800">
                                    <Activity className="h-4 w-4" />
                                </div>
                            </CollapsibleTrigger>
                            <CollapsibleContent className="space-y-1 pt-1">
                                {openSections.includes('intelligent-tools') && (
                                    <>
                                        <Link href="http://172.31.226.59:8000/SocialBot/">
                                            <Button variant="ghost" className={getButtonClass("http://172.31.226.59:8000/SocialBot/")} title="InfoPulse">
                                                <Activity className="h-4 w-4 flex-shrink-0" />
                                            </Button>
                                        </Link>
                                        <Link href="/tools/schoolar_navigation">
                                            <Button variant="ghost" className={getButtonClass("/tools/schoolar_navigation")} title="论文助手">
                                                <Search className="h-4 w-4 flex-shrink-0" />
                                            </Button>
                                        </Link>
                                    </>
                                )}
                            </CollapsibleContent>
                        </Collapsible>

                        <Collapsible open={openSections.includes('help')} onOpenChange={() => toggleSection('help')}>
                            <CollapsibleTrigger className="w-full">
                                <div className="flex items-center justify-center w-full h-10 px-2 rounded-md hover:bg-gray-800">
                                    <BadgeInfo className="h-4 w-4" />
                                </div>
                            </CollapsibleTrigger>
                            <CollapsibleContent className="space-y-1 pt-1">
                                {openSections.includes('help') && (
                                    <>
                                        <Link href="/tools/help_center">
                                            <Button variant="ghost" className={getButtonClass("/tools/help_center")} title="帮助中心">
                                                <BadgeInfo className="h-4 w-4 flex-shrink-0" />
                                            </Button>
                                        </Link>
                                        <Link href="/tools/faq">
                                            <Button variant="ghost" className={getButtonClass("/tools/faq")} title="常见问题">
                                                <HelpCircle className="h-4 w-4 flex-shrink-0" />
                                            </Button>
                                        </Link>
                                    </>
                                )}
                            </CollapsibleContent>
                        </Collapsible>
                    </nav>
        )
    }

    return (
        <nav className="flex-1 p-2 overflow-y-auto space-y-1">
            <div className="mb-2"></div>
            <Link href="/dashboard">
                <Button className={`w-full justify-center h-12 px-4 mb-6 bg-[#61CBF4] hover:bg-[#4BB5E3] text-white font-bold text-lg rounded-full shadow-md hover:shadow-lg transition-all duration-200 ${pathname === '/dashboard' ? 'ring-2 ring-[#61CBF4] ring-offset-2 ring-offset-gray-900' : ''}`}>
                    <Home className="h-5 w-5 flex-shrink-0" />
                    <span className="ml-2 text-lg font-bold">开始实验</span>
                </Button>
            </Link>

  
            <Collapsible open={openSections.includes('experiment-space')} onOpenChange={() => toggleSection('experiment-space')}>
                <CollapsibleTrigger className="w-full">
                    <div className="flex items-center justify-between w-full h-10 px-2 rounded-md hover:bg-gray-800">
                        <span className="text-base font-medium">实验空间</span>
                        <ChevronDown className={`h-4 w-4 transition-transform transform ${openSections.includes('experiment-space') ? 'rotate-180' : ''}`} />
                    </div>
                </CollapsibleTrigger>
                <CollapsibleContent className="space-y-1 pt-1">
                    <Link href="/dashboard/management/experiments">
                        <Button variant="ghost" className={getButtonClass("/dashboard/management/experiments")} title="实验管理">
                            <FlaskConical className="h-4 w-4 flex-shrink-0" />
                            <SidebarText isCollapsed={isCollapsed}>实验管理</SidebarText>
                        </Button>
                    </Link>
                    <Link href="/tools/model_setting?from=basic">
                        <Button variant="ghost" className={getButtonClass("/tools/model_setting")} title="我的模型">
                            <Component className="h-4 w-4 flex-shrink-0" />
                            <SidebarText isCollapsed={isCollapsed}>我的模型</SidebarText>
                        </Button>
                    </Link>
                    <Link href="/tools/survey">
                        <Button variant="ghost" className={getButtonClass("/tools/survey")} title="问卷调查智能体">
                            <FlaskConical className="h-4 w-4 flex-shrink-0" />
                            <SidebarText isCollapsed={isCollapsed}>问卷调查智能体</SidebarText>
                        </Button>
                    </Link>
                </CollapsibleContent>
            </Collapsible>

            {user && isAdmin() && (
                <Collapsible open={openSections.includes('admin')} onOpenChange={() => toggleSection('admin')}>
                    <CollapsibleTrigger className="w-full">
                        <div className="flex items-center justify-between w-full h-10 px-2 rounded-md hover:bg-gray-800">
                            <span className="text-base font-medium">管理</span>
                            <ChevronDown className={`h-4 w-4 transition-transform transform ${openSections.includes('admin') ? 'rotate-180' : ''}`} />
                        </div>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="space-y-1 pt-1">
                        <Link href="/dashboard/management/experiments">
                            <Button variant="ghost" className={getButtonClass("/dashboard/management/experiments")} title="实验管理">
                                <Container className="h-4 w-4 flex-shrink-0" />
                                <SidebarText isCollapsed={isCollapsed}>实验管理</SidebarText>
                            </Button>
                        </Link>
                    </CollapsibleContent>
                </Collapsible>
            )}

            <Collapsible open={openSections.includes('resource-center')} onOpenChange={() => toggleSection('resource-center')}>
                <CollapsibleTrigger className="w-full">
                    <div className="flex items-center justify-between w-full h-10 px-2 rounded-md hover:bg-gray-800">
                        <span className="text-base font-medium">资源中心</span>
                        <ChevronDown className={`h-4 w-4 transition-transform transform ${openSections.includes('resource-center') ? 'rotate-180' : ''}`} />
                    </div>
                </CollapsibleTrigger>
                <CollapsibleContent className="space-y-1 pt-1">
                    <Link href="/tools/model_lib">
                        <Button variant="ghost" className={getButtonClass("/tools/model_lib")} title="了解大模型">
                            <Store className="h-4 w-4 flex-shrink-0" />
                            <SidebarText isCollapsed={isCollapsed}>了解大模型</SidebarText>
                        </Button>
                    </Link>
                    <Link href="/tools/datasets_lib">
                        <Button variant="ghost" className={getButtonClass("/tools/datasets_lib")} title="数据集">
                            <LibraryBig className="h-4 w-4 flex-shrink-0" />
                            <SidebarText isCollapsed={isCollapsed}>数据集</SidebarText>
                        </Button>
                    </Link>
                    {/* <Link href="/tools/notebook_ib">
                        <Button variant="ghost" className={getButtonClass("/tools/notebook_ib")} title="Notebook 资源库">
                            <BookOpen className="h-4 w-4 flex-shrink-0" />
                            <SidebarText isCollapsed={isCollapsed}>Notebook 资源库</SidebarText>
                        </Button>
                    </Link> */}
                </CollapsibleContent>
            </Collapsible>

            <Collapsible open={openSections.includes('intelligent-tools')} onOpenChange={() => toggleSection('intelligent-tools')}>
                <CollapsibleTrigger className="w-full">
                    <div className="flex items-center justify-between w-full h-10 px-2 rounded-md hover:bg-gray-800">
                        <span className="text-base font-medium">智能工具</span>
                        <ChevronDown className={`h-4 w-4 transition-transform transform ${openSections.includes('intelligent-tools') ? 'rotate-180' : ''}`} />
                    </div>
                </CollapsibleTrigger>
                <CollapsibleContent className="space-y-1 pt-1">
                    <Link href="http://172.31.226.59:8000/SocialBot/">
                        <Button variant="ghost" className={getButtonClass("http://172.31.226.59:8000/SocialBot/")} title="InfoPulse">
                            <Activity className="h-4 w-4 flex-shrink-0" />
                            <SidebarText isCollapsed={isCollapsed}>InfoPulse</SidebarText>
                        </Button>
                    </Link>
                    <Link href="/tools/schoolar_navigation">
                        <Button variant="ghost" className={getButtonClass("/tools/schoolar_navigation")} title="论文助手">
                            <Search className="h-4 w-4 flex-shrink-0" />
                            <SidebarText isCollapsed={isCollapsed}>论文助手</SidebarText>
                        </Button>
                    </Link>
                </CollapsibleContent>
            </Collapsible>

            <Collapsible open={openSections.includes('help')} onOpenChange={() => toggleSection('help')}>
                <CollapsibleTrigger className="w-full">
                    <div className="flex items-center justify-between w-full h-10 px-2 rounded-md hover:bg-gray-800">
                        <span className="text-base font-medium">帮助</span>
                        <ChevronDown className={`h-4 w-4 transition-transform transform ${openSections.includes('help') ? 'rotate-180' : ''}`} />
                    </div>
                </CollapsibleTrigger>
                <CollapsibleContent className="space-y-1 pt-1">
                    <Link href="/tools/help_center">
                        <Button variant="ghost" className={getButtonClass("/tools/help_center")} title="帮助中心">
                            <BadgeInfo className="h-4 w-4 flex-shrink-0" />
                            <SidebarText isCollapsed={isCollapsed}>帮助中心</SidebarText>
                        </Button>
                    </Link>
                    <Link href="/tools/faq">
                        <Button variant="ghost" className={getButtonClass("/tools/faq")} title="常见问题">
                            <HelpCircle className="h-4 w-4 flex-shrink-0" />
                            <SidebarText isCollapsed={isCollapsed}>常见问题</SidebarText>
                        </Button>
                    </Link>
                </CollapsibleContent>
            </Collapsible>
        </nav>
    )
  }


  export function Sidebar() {
    const { user, loading, isAdmin } = useAuth()
    const { isCollapsed, toggleSidebar } = useSidebar()

    return (
        <div className={`bg-gray-900 text-gray-200 border-r border-gray-700 flex flex-col h-screen relative transition-all duration-300 ease-in-out ${isCollapsed ? 'w-20' : 'w-60'}`}>
        {/* Toggle Button and Logo */}
        <div className={`p-4 border-b border-gray-700 flex h-[100px] ${isCollapsed ? 'flex-col justify-center items-center space-y-2' : 'flex-row items-center justify-between'}`}>
          <Link href="/dashboard/overview" className="flex items-center cursor-pointer">
            <Image
                src={isCollapsed ? "/logo/logow.png" : "/logo/logowrf.png"}
                alt="Society Zero Universe Logo"
                width={isCollapsed ? 40 : 120}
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

        {/* Back to Home */}
        <div className="mt-auto p-2 border-t border-gray-700">
          <Button
            variant="ghost"
            className="w-full justify-start h-10 text-gray-300 hover:text-blue-400 hover:bg-gray-800"
            onClick={() => window.location.href = '/'}
            title="回到主页"
          >
            <Home className="h-4 w-4 flex-shrink-0" />
            <SidebarText isCollapsed={isCollapsed}>回到主页</SidebarText>
          </Button>
        </div>

        {/* User Profile */}
        <div className="p-2 border-t border-gray-700">
          {loading ? (
            <div className="flex items-center p-2">
              <div className="animate-pulse flex items-center">
                <div className="rounded-full bg-gray-700 h-8 w-8 flex-shrink-0"></div>
                {!isCollapsed && (
                  <div className="space-y-2 ml-3">
                    <div className="h-3 bg-gray-700 rounded w-20"></div>
                    <div className="h-2 bg-gray-700 rounded w-16"></div>
                  </div>
                )}
              </div>
            </div>
          ) : user ? (
            <Link href="/dashboard/user_info">
              <div className="flex items-center hover:bg-gray-800 rounded-lg p-2 cursor-pointer transition-colors" title={user.name}>
                <Avatar className="h-8 w-8 flex-shrink-0 bg-white">
                  {user.avatar ? (
                    <AvatarImage src={user.avatar} alt={user.name} />
                  ) : (
                    <AvatarFallback className="bg-blue-700 text-white">
                      {user.name.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  )}
                </Avatar>
                <div className={`overflow-hidden transition-all duration-200 ease-in-out ${isCollapsed ? 'max-w-0 ml-0' : 'max-w-full ml-3'}`}>
                  <p className="text-sm font-medium text-gray-100 truncate">
                    {user.name}
                  </p>
                  <p className="text-xs text-gray-400 truncate">
                    {user.email}
                  </p>
                </div>
                {!isCollapsed && <Settings className="h-4 w-4 text-gray-400 ml-auto" />}
              </div>
            </Link>
          ) : (
            <Link href="/login">
              <div className="flex items-center hover:bg-gray-800 rounded-lg p-2 cursor-pointer transition-colors" title="未登录">
                <Avatar className="h-8 w-8 flex-shrink-0">
                  <AvatarFallback className="bg-gray-600 text-white">
                    ?
                  </AvatarFallback>
                </Avatar>
                <div className={`overflow-hidden transition-all duration-200 ease-in-out ${isCollapsed ? 'max-w-0 ml-0' : 'max-w-full ml-3'}`}>
                    <p className="text-sm font-medium text-gray-100 truncate">
                      未登录
                    </p>
                    <p className="text-xs text-gray-400 truncate">
                      点击登录
                    </p>
                </div>
              </div>
            </Link>
          )}
        </div>
      </div>
    )
}