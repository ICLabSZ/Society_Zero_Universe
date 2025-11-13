"use client"

import { useAuth } from "@/app/login/context"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Home, LogOut, User, Settings, BarChart3, Calendar, Mail, Shield, Activity, Waypoints } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useState } from "react"
import { toast } from "sonner"

export default function UserProfile() {
  const { user, logout, loading, isAdmin, updateUser } = useAuth()
  const router = useRouter()
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false)
  const [isPasswordDialogOpen, setIsPasswordDialogOpen] = useState(false)
  const [newName, setNewName] = useState("")
  const [avatarFile, setAvatarFile] = useState<File | null>(null)
  const [oldPassword, setOldPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")

  // 处理头像上传
  const handleAvatarChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      if (file.size > 5 * 1024 * 1024) { // 5MB限制
        toast.error("头像文件大小不能超过5MB")
        return
      }
      setAvatarFile(file)
    }
  }

  // 处理用户信息更新
  const handleUpdateProfile = async () => {
    if (!user) return

    try {
      if (avatarFile) {
        const formData = new FormData()
        formData.append("action", "update")
        formData.append("userId", user.id)
        if (newName) formData.append("name", newName)
        formData.append("avatar", avatarFile)

        const success = await updateUser(formData as any)
        if (success) {
          toast.success("个人信息更新成功")
          setIsEditDialogOpen(false)
          setNewName("")
          setAvatarFile(null)
        } else {
          toast.error("更新失败")
        }
      } else if (newName) {
        const success = await updateUser({ name: newName })
        if (success) {
          toast.success("昵称更新成功")
          setIsEditDialogOpen(false)
          setNewName("")
        } else {
          toast.error("更新失败")
        }
      }
    } catch (error) {
      toast.error("更新失败，请稍后重试")
    }
  }

  // 处理密码修改
  const handleChangePassword = async () => {
    if (!user) return

    if (newPassword !== confirmPassword) {
      toast.error("两次输入的密码不一致")
      return
    }

    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "resetPassword",
          email: user.email,
          oldPassword,
          newPassword
        })
      })

      const data = await response.json()
      if (data.success) {
        toast.success("密码修改成功")
        setIsPasswordDialogOpen(false)
        // 清空输入框
        setOldPassword("")
        setNewPassword("")
        setConfirmPassword("")
      } else {
        toast.error(data.message || "密码修改失败")
      }
    } catch (error) {
      toast.error("密码修改失败，请稍后重试")
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">未登录</h2>
          <p className="text-gray-600 mb-4">请先登录以查看个人信息</p>
          <Link href="/login">
            <Button>前往登录</Button>
          </Link>
        </div>
      </div>
    )
  }

  const handleLogout = () => {
    logout()
    router.push("/")
  }

  // 根据用户动态生成统计数据
  const stats = [
    { title: "我的项目", value: "5", icon: BarChart3, color: "text-blue-600" },
    { title: "关注", value: "23", icon: User, color: "text-green-600" },
    { title: "收藏", value: "12", icon: Calendar, color: "text-orange-600" },
    { title: "在线状态", value: "活跃", icon: Activity, color: "text-emerald-600" },
  ]

  // 根据用户生成最近活动记录
  const recentActivities = [
    { action: `${user.name} 登录系统`, time: "2分钟前", icon: Shield },
    { action: "更新个人资料", time: "1小时前", icon: User },
    { action: "查看实验数据", time: "3小时前", icon: BarChart3 },
    { action: "发送协作邀请", time: "5小时前", icon: Mail },
  ]

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Main Content */}
      <main className="px-6 pb-8 pt-[3%]">
        {/* Welcome Section */}
        <div className="mb-8">
          <h2 className="text-3xl font-bold text-gray-900 mb-2">欢迎回来，{user.name}！</h2>
          {/* <p className="text-gray-600">这是您的个人仪表板，您可以在这里管理您的账户和查看相关信息。</p> */}
        </div>

        {/* Stats Grid */}
        {/* <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          {stats.map((stat, index) => (
            <Card key={index} className="hover:shadow-lg transition-shadow">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-gray-600">{stat.title}</CardTitle>
                <stat.icon className={`h-5 w-5 ${stat.color}`} />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-gray-900">{stat.value}</div>
              </CardContent>
            </Card>
          ))}
        </div> */}

        {/* Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* User Profile Card */}
          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle className="flex items-center">
                <User className="mr-2 h-5 w-5" />
                个人信息
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center space-x-4">
                <Avatar className="h-16 w-16 cursor-pointer relative group">
                  {user.avatar ? (
                    <AvatarImage src={user.avatar} alt={user.name} />
                  ) : (
                    <AvatarFallback className="bg-blue-600 text-white text-xl">
                      {user.name.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  )}
                </Avatar>
                <div>
                  <h3 className="font-semibold text-lg">{user.name}</h3>
                  <p className="text-gray-600">{user.email}</p>
                  <Badge className="mt-1">活跃用户</Badge>
                </div>
              </div>
              <div className="pt-4 space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-600">用户ID:</span>
                  <span className="font-mono text-sm">{user.id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">注册时间:</span>
                  <span className="text-sm">{new Date().toLocaleDateString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">最后登录:</span>
                  <span className="text-sm">{new Date().toLocaleTimeString()}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">用户类型:</span>
                  <span className="text-sm">研究员</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">权限级别:</span>
                  <span className={`text-sm font-medium ${user.role === 'admin' ? 'text-red-600' : 'text-gray-600'}`}>
                    {user.role === 'admin' ? '管理员' : '普通用户'}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Recent Activities */}
          {/* <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center">
                <Activity className="mr-2 h-5 w-5" />
                最近活动
              </CardTitle>
              <CardDescription>您最近的系统活动记录</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {recentActivities.map((activity, index) => (
                  <div key={index} className="flex items-center space-x-4 p-3 rounded-lg bg-gray-50">
                    <div className="p-2 bg-white rounded-full">
                      <activity.icon className="h-4 w-4 text-blue-600" />
                    </div>
                    <div className="flex-1">
                      <p className="font-medium text-gray-900">{activity.action}</p>
                      <p className="text-sm text-gray-500">{activity.time}</p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card> */}
        </div>

        {/* 修改个人信息对话框 */}
        <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
          <DialogContent className="sm:max-w-[425px] bg-white dark:bg-gray-800">
            <DialogHeader>
              <DialogTitle>修改个人信息</DialogTitle>
              <DialogDescription>
                在这里修改您的昵称和头像
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="name" className="text-right">
                  昵称
                </Label>
                <Input
                  id="name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="col-span-3"
                  placeholder={user.name}
                />
              </div>
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="avatar" className="text-right">
                  头像
                </Label>
                <div className="col-span-3">
                  <Input
                    id="avatar"
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarChange}
                    className="col-span-3"
                  />
                  <p className="text-sm text-gray-500 mt-1">
                    支持jpg、png格式，大小不超过5MB
                  </p>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsEditDialogOpen(false)}>
                取消
              </Button>
              <Button onClick={handleUpdateProfile}>
                保存修改
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* 修改密码对话框 */}
        <Dialog open={isPasswordDialogOpen} onOpenChange={setIsPasswordDialogOpen}>
          <DialogContent className="sm:max-w-[425px] bg-white dark:bg-gray-800">
            <DialogHeader>
              <DialogTitle>修改密码</DialogTitle>
              <DialogDescription>
                请输入您的旧密码和新密码
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="oldPassword" className="text-right">
                  旧密码
                </Label>
                <Input
                  id="oldPassword"
                  type="password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  className="col-span-3"
                />
              </div>
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="newPassword" className="text-right">
                  新密码
                </Label>
                <Input
                  id="newPassword"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="col-span-3"
                />
              </div>
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="confirmPassword" className="text-right">
                  确认密码
                </Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="col-span-3"
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsPasswordDialogOpen(false)}>
                取消
              </Button>
              <Button onClick={handleChangePassword}>
                修改密码
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Action Buttons */}
        <div className="mt-8 flex flex-wrap gap-4">
          {/* <Link href="/dashboard">
            <Button variant="outline" className="flex items-center">
              <Home className="mr-2 h-4 w-4" />
              返回
            </Button>
          </Link> */}
          {isAdmin() && (
            <Link href="/dashboard/admin">
              <Button variant="outline" className="flex items-center">
                <User className="mr-2 h-4 w-4" />
                用户管理
              </Button>
            </Link>
          )}
          <Button variant="outline" className="flex items-center" onClick={() => setIsEditDialogOpen(true)}>
            <Settings className="mr-2 h-4 w-4" />
            修改资料
          </Button>
          <Button variant="outline" className="flex items-center" onClick={() => setIsPasswordDialogOpen(true)}>
            <Shield className="mr-2 h-4 w-4" />
            修改密码
          </Button>
          {/* <Link href="/dashboard/proxy">
            <Button variant="outline" className="flex items-center">
              <Waypoints className="mr-2 h-4 w-4" />
              代理设置
            </Button>
          </Link> */}
          <Button variant="destructive" onClick={handleLogout} className="flex items-center">
            <LogOut className="mr-2 h-4 w-4" />
            退出登录
          </Button>
        </div>
      </main>
    </div>
  )
} 