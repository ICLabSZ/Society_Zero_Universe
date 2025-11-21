"use client"

import { useRef } from "react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { toast } from "sonner"

// Default avatar list from public/default/
const DEFAULT_AVATARS = [
  "Beep-Boop.gif",
  "Blocks.gif",
  "Coder.gif",
  "Dark Roast.gif",
  "Game Handheld.gif",
  "Hipster.gif",
  "Invader.gif",
  "Light Brew.gif",
  "Lumberjack.gif",
  "Mac Classic.gif",
  "Mk II.gif",
  "Player 1.png",
  "Slime.gif",
  "Smartie.gif",
  "The Grey.gif"
]

interface AvatarMatrixProps {
  currentAvatar?: string
  onSelectAvatar: (avatarSelection: string | File) => void
}

export function AvatarMatrix({ currentAvatar, onSelectAvatar }: AvatarMatrixProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleAvatarClick = (avatar: string) => {
    onSelectAvatar(`/default/${avatar}`)
    toast.success("头像选择成功")
  }

  const handleCustomUpload = () => {
    fileInputRef.current?.click()
  }

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      const fileSizeMB = file.size / 1024 / 1024
      if (fileSizeMB > 10) { // 10MB限制
        toast.error(`图片文件过大 (${fileSizeMB.toFixed(1)}MB)，请选择小于10MB的图片`)
        return
      }
      onSelectAvatar(file)
      toast.success("图片正在压缩并上传...")
    }
    // 清空input值，允许重复选择同一文件
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  // 16个格子：15个默认头像 + 1个自定义上传
  const avatarSlots = [...DEFAULT_AVATARS, null] // null表示自定义上传格子

  return (
    <div className="space-y-4">
      {/* 隐藏的文件上传input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* 4x4 矩阵网格 */}
      <div className="grid grid-cols-4 gap-4">
        {avatarSlots.map((avatar, index) => (
          <div
            key={index}
            className={`
              relative cursor-pointer rounded-full p-1 transition-all
              ${avatar !== null
                ? currentAvatar === `/default/${avatar}`
                  ? 'ring-2 ring-blue-500 ring-offset-2'
                  : 'hover:ring-2 hover:ring-gray-300 hover:ring-offset-1'
                : 'hover:ring-2 hover:ring-blue-300 hover:ring-offset-1'
              }
            `}
            onClick={() => avatar !== null ? handleAvatarClick(avatar) : handleCustomUpload()}
          >
            {avatar !== null ? (
              <Avatar className="w-16 h-16">
                <AvatarImage
                  src={`/default/${avatar}`}
                  alt={avatar.replace(/\.[^/.]+$/, "")}
                  className="object-cover"
                />
                <AvatarFallback>
                  {avatar.replace(/\.[^/.]+$/, "").charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>
            ) : (
              // 自定义上传格子
              <div className="w-16 h-16 rounded-full border-2 border-dashed border-gray-300 flex items-center justify-center bg-gray-50 hover:bg-gray-100 transition-colors">
                <svg className="w-6 h-6 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                </svg>
              </div>
            )}

            {/* 当前使用中的头像标记 */}
            {avatar !== null && currentAvatar === `/default/${avatar}` && (
              <div className="absolute -bottom-1 -right-1 bg-blue-500 rounded-full p-1">
                <svg className="w-3 h-3 text-white" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                </svg>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* 提示文字 */}
      <div className="text-center text-sm text-gray-500 space-y-1">
        <p>点击头像直接选择，或点击右下角 <span className="font-medium">+</span> 上传自定义头像</p>
        <p className="text-xs">图片会自动压缩优化 (最大400×400像素, 支持最大10MB)</p>
      </div>
    </div>
  )
}