"use client"

import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { Sidebar } from "@/app/sidebar/page"
import { SidebarProvider, useSidebar } from "@/lib/sidebar-context"
import { ProtectedRoute } from "@/components/protected-route"

function ProLayout({ children }: { children: React.ReactNode }) {
  const { isCollapsed } = useSidebar()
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

function BasicLayout({ children }: { children: React.ReactNode }) {
  const { isCollapsed } = useSidebar()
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

function ToolsLayoutContent({ children }: { children: React.ReactNode }) {
    const searchParams = useSearchParams()
    const from = searchParams.get('from')

    if (from === 'pro') {
        return (
            <SidebarProvider>
                <ProtectedRoute>
                    <ProLayout>{children}</ProLayout>
                </ProtectedRoute>
            </SidebarProvider>
        )
    }

    // Default to basic layout
    return (
        <SidebarProvider>
            <ProtectedRoute>
                <BasicLayout>{children}</BasicLayout>
            </ProtectedRoute>
        </SidebarProvider>
    )
}

export default function ToolsLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div>Loading...</div>}>
        <ToolsLayoutContent>{children}</ToolsLayoutContent>
    </Suspense>
  )
}
