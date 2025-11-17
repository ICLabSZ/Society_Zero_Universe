"use client"

import { Sidebar } from "@/app/sidebar/page"
import { SidebarProvider, useSidebar } from "@/lib/sidebar-context"
import { ProtectedRoute } from "@/app/users/protected-route"

function DashboardLayout({ children }: { children: React.ReactNode }) {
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

export default function DashboardLayoutProvider({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider>
      <ProtectedRoute>
        <DashboardLayout>{children}</DashboardLayout>
      </ProtectedRoute>
    </SidebarProvider>
  )
}
