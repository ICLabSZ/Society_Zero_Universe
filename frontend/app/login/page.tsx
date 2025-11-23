"use client"

import type React from "react"

import { useState } from "react"
import { useAuth } from "@/app/login/context"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, Mail, Lock, User, Send } from "lucide-react"
import Image from "next/image"

export default function AuthPage() {
  const { login, register, resetPassword } = useAuth()
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [showForgotPassword, setShowForgotPassword] = useState(false)

  const [loginForm, setLoginForm] = useState({
    email: "",
    password: "",
  })

  const [registerForm, setRegisterForm] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
    verificationCode: "",
  })

  const [resetForm, setResetForm] = useState({
    email: "",
    verificationCode: "",
    newPassword: "",
    confirmPassword: "",
  })

  // 验证码相关状态
  const [emailCodeSent, setEmailCodeSent] = useState(false)
  const [emailCodeSending, setEmailCodeSending] = useState(false)
  const [emailCodeCountdown, setEmailCodeCountdown] = useState(0)

  // 重置密码验证码相关状态
  const [resetCodeSent, setResetCodeSent] = useState(false)
  const [resetCodeSending, setResetCodeSending] = useState(false)
  const [resetCodeCountdown, setResetCodeCountdown] = useState(0)

  const handleCasLogin = () => {
    const casServerUrl = "https://authserver.szu.edu.cn/authserver/"
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
    const serviceUrl = `${appUrl}/api/auth/cas`
    window.location.href = `${casServerUrl}login?service=${encodeURIComponent(serviceUrl)}`
  }

  // 密码验证函数
  const validatePassword = (password: string): { isValid: boolean; message: string } => {
    // 密码必须以字母开头
    if (!/^[a-zA-Z]/.test(password)) {
      return { isValid: false, message: "密码必须以字母开头" }
    }

    // 密码长度至少8位
    if (password.length < 8) {
      return { isValid: false, message: "密码长度至少8位" }
    }

    // 必须包含至少一个大写字母
    if (!/[A-Z]/.test(password)) {
      return { isValid: false, message: "密码必须包含至少一个大写字母" }
    }

    // 必须包含至少一个小写字母
    if (!/[a-z]/.test(password)) {
      return { isValid: false, message: "密码必须包含至少一个小写字母" }
    }

    // 必须包含至少一个数字
    if (!/\d/.test(password)) {
      return { isValid: false, message: "密码必须包含至少一个数字" }
    }

    // 必须包含至少一个特殊字符
    if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
      return { isValid: false, message: "密码必须包含至少一个特殊字符(!@#$%^&*(),.?\":{}|<>)" }
    }

    return { isValid: true, message: "" }
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError("")

    try {
      const success = await login(loginForm.email, loginForm.password)
      if (success) {
        setSuccess("登录成功！正在跳转...")
        setTimeout(() => {
          router.push("/dashboard/overview")
        }, 1000)
      } else {
        setError("邮箱或密码错误")
      }
    } catch (err) {
      setError("登录失败，请重试")
    } finally {
      setLoading(false)
    }
  }

  // 发送邮箱验证码
  const sendEmailVerificationCode = async () => {
    if (!registerForm.email) {
      setError("请先输入邮箱地址")
      return
    }

    setEmailCodeSending(true)
    setError("")

    try {
      const response = await fetch("/api/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "send",
          email: registerForm.email,
        }),
      })

      const result = await response.json()

      if (result.success) {
        setEmailCodeSent(true)
        setSuccess(result.message)
        setEmailCodeCountdown(60)

        // 开始倒计时
        const timer = setInterval(() => {
          setEmailCodeCountdown((prev) => {
            if (prev <= 1) {
              clearInterval(timer)
              return 0
            }
            return prev - 1
          })
        }, 1000)
      } else {
        setError(result.message)
      }
    } catch (err) {
      setError("发送验证码失败，请重试")
    } finally {
      setEmailCodeSending(false)
    }
  }

  // 验证邮箱验证码
  const verifyEmailCode = async (email: string, code: string): Promise<boolean> => {
    try {
      const response = await fetch("/api/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "verify",
          email: email,
          code: code,
        }),
      })

      const result = await response.json()
      return result.success
    } catch (err) {
      return false
    }
  }

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError("")

    if (registerForm.password !== registerForm.confirmPassword) {
      setError("密码确认不匹配")
      setLoading(false)
      return
    }

    // 验证密码复杂度
    const passwordValidation = validatePassword(registerForm.password)
    if (!passwordValidation.isValid) {
      setError(passwordValidation.message)
      setLoading(false)
      return
    }

    if (!registerForm.verificationCode) {
      setError("请输入邮箱验证码")
      setLoading(false)
      return
    }

    // 先验证邮箱验证码
    const isCodeValid = await verifyEmailCode(registerForm.email, registerForm.verificationCode)
    if (!isCodeValid) {
      setError("验证码错误或已过期")
      setLoading(false)
      return
    }

    try {
      const success = await register(registerForm.email, registerForm.password, registerForm.name)
      if (success) {
        setSuccess("注册成功！正在跳转...")
        setTimeout(() => {
          router.push("/dashboard/overview")
        }, 1000)
      } else {
        setError("该邮箱已被注册")
      }
    } catch (err) {
      setError("注册失败，请重试")
    } finally {
      setLoading(false)
    }
  }

  // 发送重置密码验证码
  const sendResetVerificationCode = async () => {
    if (!resetForm.email) {
      setError("请先输入邮箱地址")
      return
    }

    setResetCodeSending(true)
    setError("")

    try {
      const response = await fetch("/api/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "send",
          email: resetForm.email,
          type: "reset",
        }),
      })

      const result = await response.json()

      if (result.success) {
        setResetCodeSent(true)
        setSuccess(result.message)
        setResetCodeCountdown(60)

        // 开始倒计时
        const timer = setInterval(() => {
          setResetCodeCountdown((prev) => {
            if (prev <= 1) {
              clearInterval(timer)
              return 0
            }
            return prev - 1
          })
        }, 1000)
      } else {
        setError(result.message)
      }
    } catch (err) {
      setError("发送验证码失败，请重试")
    } finally {
      setResetCodeSending(false)
    }
  }

  // 处理重置密码
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError("")

    if (resetForm.newPassword !== resetForm.confirmPassword) {
      setError("密码确认不匹配")
      setLoading(false)
      return
    }

    // 验证密码复杂度
    const passwordValidation = validatePassword(resetForm.newPassword)
    if (!passwordValidation.isValid) {
      setError(passwordValidation.message)
      setLoading(false)
      return
    }

    if (!resetForm.verificationCode) {
      setError("请输入邮箱验证码")
      setLoading(false)
      return
    }

    // 先验证邮箱验证码
    const isCodeValid = await verifyEmailCode(resetForm.email, resetForm.verificationCode)
    if (!isCodeValid) {
      setError("验证码错误或已过期")
      setLoading(false)
      return
    }

    try {
      const success = await resetPassword(resetForm.email, resetForm.newPassword)
      if (success) {
        setSuccess("密码重置成功！请使用新密码登录")
        setShowForgotPassword(false)
        setResetForm({
          email: "",
          verificationCode: "",
          newPassword: "",
          confirmPassword: "",
        })
        setResetCodeSent(false)
        setResetCodeCountdown(0)
      } else {
        setError("密码重置失败，请重试")
      }
    } catch (err) {
      setError("密码重置失败，请重试")
    } finally {
      setLoading(false)
    }
  }

    return (

      <main className="w-screen h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-950 p-4">
        <div className="fixed top-4 left-4 md:top-6 md:left-6 z-20">
          <Link href="/">
            <Button variant="ghost" className="text-muted-foreground hover:text-foreground bg-slate-300 dark:bg-slate-800">
              <ArrowLeft className="mr-2 h-4 w-4" />
              返回首页
            </Button>
          </Link>
        </div>

        <div className="w-full max-w-5xl mx-auto h-auto max-h-[85vh] flex flex-col md:flex-row rounded-2xl shadow-2xl overflow-hidden bg-card">
          {/* Left Panel - 桌面端显示，移动端隐藏 */}
          <div className="hidden md:flex md:w-2/5 bg-slate-900 flex-col items-center justify-center p-12 text-center">
            <Image src="/logo/logow.png" alt="Society Zero Universe Logo" width={150} height={150} className="mb-6" />
            <h2 className="text-2xl lg:text-3xl font-bold text-white mb-4">
              探索、模拟、洞察
            </h2>
            <p className="text-slate-400 max-w-sm text-sm lg:text-base">
              在 Society Zero Universe 中构建复杂的虚拟社会，运行模拟实验，并从智能体的涌现行为中获得前所未有的洞察。
            </p>
          </div>

          {/* Right Panel */}
          <div className="w-full md:w-3/5 flex flex-col items-center justify-center p-6 sm:p-8 lg:p-12 overflow-y-auto min-h-[500px]">
            <div className="w-full max-w-md">
    
                          <CardHeader className="text-center px-0 pb-4">
                            <CardTitle className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">欢迎使用 Society Zero Universe</CardTitle>
                          </CardHeader>
              <CardContent className="px-0">
                {error && (
                  <Alert className="mb-4 border-red-200 bg-red-50">
                    <AlertDescription className="text-red-700">{error}</AlertDescription>
                  </Alert>
                )}

                <Tabs defaultValue="login" className="w-full">
                  <TabsList className="grid w-full grid-cols-2">
                    <TabsTrigger value="login" className="text-sm sm:text-base data-[state=active]:text-blue-600">登录</TabsTrigger>
                    <TabsTrigger value="register" className="text-sm sm:text-base data-[state=active]:text-blue-600">注册</TabsTrigger>
                  </TabsList>
                  <TabsContent value="login">
                    <div className="space-y-6 pt-6">
                      <form onSubmit={handleLogin} className="space-y-4">
                        <div className="space-y-2">
                          <Label htmlFor="login-email">邮箱</Label>
                          <div className="relative">
                            <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground pointer-events-none" />
                            <Input
                              id="login-email"
                              type="email"
                              placeholder="您的邮箱地址"
                              value={loginForm.email}
                              onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                              required
                              withLeftIcon
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="login-password">密码</Label>
                          <div className="relative">
                            <Lock className="absolute left-3 top-3 h-4 w-4 text-muted-foreground pointer-events-none" />
                            <Input
                              id="login-password"
                              type="password"
                              placeholder="请输入密码"
                              value={loginForm.password}
                              onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                              required
                              withLeftIcon
                            />
                          </div>
                        </div>
                        <Button type="submit" className="w-full bg-blue-600 text-white hover:bg-blue-700" disabled={loading || success !== ""}>
                          {loading ? "登录中..." : success ? "登录成功！正在跳转..." : "登录"}
                        </Button>
                      </form>
                      <div className="mt-4 text-center text-sm">
                        <button onClick={() => setShowForgotPassword(true)} className="underline">
                          忘记密码？
                        </button>
                      </div>
                      <div className="relative my-4">
                        <div className="absolute inset-0 flex items-center">
                          <span className="w-full border-t" />
                        </div>
                        <div className="relative flex justify-center text-xs uppercase">
                          <span className="bg-background px-2 text-muted-foreground">或者通过 <span className="font-semibold text-foreground hidden sm:inline">深圳大学统一身份认证</span><span className="font-semibold text-foreground sm:hidden">深大认证</span> 登录</span>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-4">
                        <button
                          onClick={handleCasLogin}
                          className="flex flex-col justify-center items-center py-3 px-4 border rounded-lg hover:bg-accent transition-colors"
                        >
                          <div className="h-8 w-8 mb-2 flex items-center justify-center">
                            <img
                              src="https://tse3-mm.cn.bing.net/th/id/OIP-C.6ZG5J4TBMWElqsYBPyS2aQAAAA"
                              alt="深圳大学"
                              className="h-8 w-8 object-contain"
                            />
                          </div>
                          <span className="text-xs text-muted-foreground">深圳大学</span>
                        </button>
                      </div>
                    </div>
                  </TabsContent>
                  <TabsContent value="register">
                    <div className="space-y-6 pt-6">
                      <form onSubmit={handleRegister} className="space-y-4">
                        <div className="space-y-2">
                          <Label htmlFor="register-name">姓名</Label>
                          <div className="relative">
                            <User className="absolute left-3 top-3 h-4 w-4 text-gray-400 pointer-events-none" />
                            <Input
                              id="register-name"
                              type="text"
                              placeholder="您的用户名"
                              withLeftIcon
                              value={registerForm.name}
                              onChange={(e) => setRegisterForm({ ...registerForm, name: e.target.value })}
                              required
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="register-email">邮箱</Label>
                          <div className="relative flex gap-2">
                            <div className="relative flex-1">
                              <Mail className="absolute left-3 top-3 h-4 w-4 text-gray-400 pointer-events-none" />
                              <Input
                                id="register-email"
                                type="email"
                                placeholder="您的邮箱地址"
                                withLeftIcon
                                value={registerForm.email}
                                onChange={(e) => setRegisterForm({ ...registerForm, email: e.target.value })}
                                required
                              />
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              onClick={sendEmailVerificationCode}
                              disabled={emailCodeSending || emailCodeCountdown > 0 || !registerForm.email}
                              className="whitespace-nowrap text-xs sm:text-sm px-2 sm:px-3"
                            >
                              <span className="hidden sm:inline">
                                {emailCodeSending
                                  ? "发送中..."
                                  : emailCodeCountdown > 0
                                  ? `${emailCodeCountdown}s`
                                  : "发送验证码"}
                              </span>
                              <span className="sm:hidden">
                                {emailCodeSending
                                  ? "发送中"
                                  : emailCodeCountdown > 0
                                  ? `${emailCodeCountdown}s`
                                  : "发送"}
                              </span>
                            </Button>
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="register-verification-code">验证码</Label>
                          <div className="relative">
                            <Send className="absolute left-3 top-3 h-4 w-4 text-gray-400 pointer-events-none" />
                            <Input
                              id="register-verification-code"
                              type="text"
                              placeholder="邮箱验证码"
                              withLeftIcon
                              value={registerForm.verificationCode}
                              onChange={(e) => setRegisterForm({ ...registerForm, verificationCode: e.target.value })}
                              required
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="register-password">密码</Label>
                          <div className="relative">
                            <Lock className="absolute left-3 top-3 h-4 w-4 text-gray-400 pointer-events-none" />
                            <Input
                              id="register-password"
                              type="password"
                              placeholder="字母开头，8位含大小写数字符号"
                              withLeftIcon
                              value={registerForm.password}
                              onChange={(e) => setRegisterForm({ ...registerForm, password: e.target.value })}
                              required
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="register-confirm-password">确认密码</Label>
                          <div className="relative">
                            <Lock className="absolute left-3 top-3 h-4 w-4 text-gray-400 pointer-events-none" />
                            <Input
                              id="register-confirm-password"
                              type="password"
                              placeholder="再次输入密码"
                              withLeftIcon
                              value={registerForm.confirmPassword}
                              onChange={(e) => setRegisterForm({ ...registerForm, confirmPassword: e.target.value })}
                              required
                            />
                          </div>
                        </div>
                        <Button type="submit" className="w-full bg-blue-600 text-white hover:bg-blue-700" disabled={loading || success !== ""}>
                          {loading ? "注册中..." : success ? "注册成功！正在跳转..." : "注册"}
                        </Button>
                      </form>
                    </div>
                  </TabsContent>
                </Tabs>
              </CardContent>
            </div>
          </div>
        </div>

        {/* 忘记密码对话框 */}

        {showForgotPassword && (

          <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 ">

            <Card className="w-full max-w-md shadow-xl border-0 bg-slate-100 dark:bg-slate-950 ">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-2xl">重置密码</CardTitle>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setShowForgotPassword(false)
                      setError("")
                      setSuccess("")
                      setResetForm({
                        email: "",
                        verificationCode: "",
                        newPassword: "",
                        confirmPassword: "",
                      })
                      setResetCodeSent(false)
                      setResetCodeCountdown(0)
                    }}
                  >
                    ×
                  </Button>
                </div>
                <CardDescription className="text-base">请输入您的邮箱地址，我们将发送验证码到您的邮箱</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleResetPassword} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="reset-email">邮箱</Label>
                    <div className="relative flex gap-2">
                      <div className="relative flex-1">
                        <Mail className="absolute left-3 top-3 h-4 w-4 text-gray-400 pointer-events-none" />
                        <Input
                          id="reset-email"
                          type="email"
                          placeholder="您的注册邮箱"
                          withLeftIcon
                          iconPadding="2.5rem"
                          value={resetForm.email}
                          onChange={(e) => setResetForm({ ...resetForm, email: e.target.value })}
                          required
                        />
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={sendResetVerificationCode}
                        disabled={resetCodeSending || resetCodeCountdown > 0 || !resetForm.email}
                        className="whitespace-nowrap text-xs sm:text-sm px-2 sm:px-3"
                      >
                        <span className="hidden sm:inline">
                          {resetCodeSending
                            ? "发送中..."
                            : resetCodeCountdown > 0
                            ? `${resetCodeCountdown}s`
                            : "发送验证码"}
                        </span>
                        <span className="sm:hidden">
                          {resetCodeSending
                            ? "发送中"
                            : resetCodeCountdown > 0
                            ? `${resetCodeCountdown}s`
                            : "发送"}
                        </span>
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="reset-verification-code">验证码</Label>
                    <div className="relative">
                      <Send className="absolute left-3 top-3 h-4 w-4 text-gray-400 pointer-events-none" />
                      <Input
                        id="reset-verification-code"
                        type="text"
                        placeholder="邮箱验证码"
                        withLeftIcon
                        iconPadding="2.5rem"
                        value={resetForm.verificationCode}
                        onChange={(e) => setResetForm({ ...resetForm, verificationCode: e.target.value })}
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="reset-new-password">新密码</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-3 h-4 w-4 text-gray-400 pointer-events-none" />
                      <Input
                        id="reset-new-password"
                        type="password"
                        placeholder="字母开头，8位含大小写数字符号"
                        withLeftIcon
                        iconPadding="2.5rem"
                        value={resetForm.newPassword}
                        onChange={(e) => setResetForm({ ...resetForm, newPassword: e.target.value })}
                        required
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="reset-confirm-password">确认新密码</Label>
                    <div className="relative">
                      <Lock className="absolute left-3 top-3 h-4 w-4 text-gray-400 pointer-events-none" />
                      <Input
                        id="reset-confirm-password"
                        type="password"
                        placeholder="再次输入新密码"
                        withLeftIcon
                        iconPadding="2.5rem"
                        value={resetForm.confirmPassword}
                        onChange={(e) => setResetForm({ ...resetForm, confirmPassword: e.target.value })}
                        required
                      />
                    </div>
                  </div>

                  <Button type="submit" className="w-full bg-blue-600 text-white hover:bg-blue-700" disabled={loading || success !== ""}>
                    {loading ? "重置中..." : success ? "密码重置成功！" : "重置密码"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>
        )}
      </main>
    )
  }
