"use client"

import { createContext, useContext, useState, useEffect, type ReactNode, useCallback } from "react"

export interface User {
  id: string
  email?: string
  name?: string
  role: string
  avatar?: string
  cas_data?: any
}

interface AuthContextType {
  user: User | null
  login: (email: string, password: string) => Promise<boolean>
  register: (email: string, password: string, name: string) => Promise<boolean>
  resetPassword: (email: string, newPassword: string) => Promise<boolean>
  updateUser: (userData: Partial<User> | FormData) => Promise<boolean>
  logout: () => void
  loading: boolean
  isAdmin: () => boolean
  loginWithCas: (user: User) => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return context
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  // 获取当前用户（从sessionStorage读取会话信息）
  const getCurrentUser = () => {
    if (typeof window !== "undefined") {
      const currentUser = sessionStorage.getItem("currentUser")
      return currentUser ? JSON.parse(currentUser) : null
    }
    return null
  }

  // 设置当前用户（在sessionStorage中存储会话信息）
  const setCurrentUser = (userData: User | null) => {
    if (typeof window !== "undefined") {
      if (userData) {
        sessionStorage.setItem("currentUser", JSON.stringify(userData))
      } else {
        sessionStorage.removeItem("currentUser")
        sessionStorage.removeItem("experimentVersion") // Also remove version selection
      }
    }
  }

  useEffect(() => {
    // 清理旧的localStorage数据（如果存在）
    if (typeof window !== "undefined") {
      const oldUser = localStorage.getItem("currentUser")
      if (oldUser) {
        localStorage.removeItem("currentUser")
      }
    }

    // 检查是否有已登录的用户
    const currentUser = getCurrentUser()
    if (currentUser) {
      setUser(currentUser)
    }
    setLoading(false)
  }, [])

  const loginWithCas = useCallback((casUser: User) => {
    setUser(casUser)
    setCurrentUser(casUser)
  }, [])

  const login = useCallback(async (email: string, password: string): Promise<boolean> => {
    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "login",
          email,
          password,
        }),
      })

      const result = await response.json()

      if (result.success) {
        setUser(result.user)
        setCurrentUser(result.user)
        return true
      }
      return false
    } catch (error) {
      console.error("Login error:", error)
      return false
    }
  }, [])

  const register = useCallback(async (email: string, password: string, name: string): Promise<boolean> => {
    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "register",
          email,
          password,
          name,
        }),
      })

      const result = await response.json()

      if (result.success) {
        setUser(result.user)
        setCurrentUser(result.user)
        return true
      }
      return false
    } catch (error) {
      console.error("Register error:", error)
      return false
    }
  }, [])

  const resetPassword = useCallback(async (email: string, newPassword: string): Promise<boolean> => {
    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "resetPassword",
          email,
          newPassword,
        }),
      })

      const result = await response.json()
      return result.success
    } catch (error) {
      console.error("Reset password error:", error)
      return false
    }
  }, [])

  const updateUser = useCallback(async (userData: Partial<User> | FormData): Promise<boolean> => {
    try {
      if (!user) return false

      // 如果有头像文件，使用FormData
      if (userData instanceof FormData) {
        const response = await fetch("/api/auth", {
          method: "PUT",
          body: userData
        })

        const result = await response.json()
        if (result.success) {
          const updatedUser = { ...user, ...result.user }
          setUser(updatedUser)
          setCurrentUser(updatedUser)
          return true
        }
        return false
      }

      // 普通的JSON请求
      const response = await fetch("/api/auth", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "update",
          userId: user.id,
          ...userData
        }),
      })

      const result = await response.json()
      if (result.success) {
        const updatedUser = { ...user, ...result.user }
        setUser(updatedUser)
        setCurrentUser(updatedUser)
        return true
      }
      return false
    } catch (error) {
      console.error("Update user error:", error)
      return false
    }
  }, [user])

  const logout = useCallback(() => {
    const casServerUrl = "https://authserver.szu.edu.cn/authserver/"
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"

    // 如果是CAS用户，则重定向到CAS登出
    if (user?.cas_data) {
      setUser(null)
      setCurrentUser(null)
      window.location.href = `${casServerUrl}logout?service=${encodeURIComponent(appUrl)}`
    } else {
      setUser(null)
      setCurrentUser(null)
    }
  }, [user])

  const isAdmin = useCallback(() => {
    return user?.role === "admin"
  }, [user])

  return <AuthContext.Provider value={{ user, login, register, resetPassword, updateUser, logout, loading, isAdmin, loginWithCas }}>{children}</AuthContext.Provider>
}
