"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/app/login/context"

interface ProtectedRouteProps {
  children: React.ReactNode
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    // 如果不在加载状态且用户未登录，则重定向到登录页面
    if (!loading && !user) {
      router.push("/login")
    }
  }, [user, loading, router])

  // 如果正在加载，显示加载状态
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  // 如果未登录，返回null（会被useEffect中的重定向处理）
  if (!user) {
    return null
  }

  // 如果已登录，显示子组件
  return <>{children}</>
}