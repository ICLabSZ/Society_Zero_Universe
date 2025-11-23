"use client"

import { createContext, useContext, useState, type ReactNode, useEffect } from "react"

interface SidebarContextType {
  isCollapsed: boolean
  toggleSidebar: () => void
  closeSidebar: () => void
  isMobile: boolean
}

const SidebarContext = createContext<SidebarContextType | undefined>(undefined)

export function useSidebar() {
  const context = useContext(SidebarContext)
  if (context === undefined) {
    throw new Error("useSidebar must be used within a SidebarProvider")
  }
  return context
}

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [isCollapsed, setIsCollapsed] = useState(() => {
    if (typeof window !== 'undefined') {
      const savedState = localStorage.getItem("basicSidebarCollapsed")
      return savedState !== null ? JSON.parse(savedState) : true
    }
    return true
  })

  const [isMobile, setIsMobile] = useState(false)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem("basicSidebarCollapsed", JSON.stringify(isCollapsed))
    }
  }, [isCollapsed])

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768)
    }

    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])

  const toggleSidebar = () => {
    setIsCollapsed((prev: boolean) => !prev)
  }

  const closeSidebar = () => {
    if (isMobile) {
      setIsCollapsed(true)
    }
  }

  return (
    <SidebarContext.Provider value={{ isCollapsed, toggleSidebar, closeSidebar, isMobile }}>
      {children}
    </SidebarContext.Provider>
  )
}