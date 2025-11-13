"use client"

import { useEffect, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useAuth, User } from "@/app/login/context"

function decodeUserData(encodedUser: string): User | null {
  try {
    const jsonUser = Buffer.from(encodedUser, "base64").toString("utf-8")
    return JSON.parse(jsonUser) as User
  } catch (error) {
    console.error("Failed to decode user data:", error)
    return null
  }
}

function CasCompleteClient() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { loginWithCas } = useAuth()

  useEffect(() => {
    const encodedUser = searchParams.get("user")

    if (encodedUser) {
      const user = decodeUserData(encodedUser)
      if (user) {
        loginWithCas(user)
        router.push("/dashboard")
      } else {
        router.push("/login?error=cas_user_decode_failed")
      }
    } else {
      router.push("/login?error=cas_missing_user_data")
    }
  }, [router, searchParams, loginWithCas])

  return (
    <div className="text-center">
      <p className="text-lg text-muted-foreground">正在完成CAS登录，请稍候...</p>
    </div>
  )
}

export default function CasCompletePage() {
  return (
    <div className="flex h-screen items-center justify-center">
      <Suspense fallback={<p className="text-lg text-muted-foreground">正在加载...</p>}>
        <CasCompleteClient />
      </Suspense>
    </div>
  )
}