"use client"

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { cn } from "@/lib/utils"

interface UserAvatarProps {
  user: {
    id: string
    name?: string
    email?: string
    avatar?: string
  }
  className?: string
  size?: "sm" | "md" | "lg" | "xl"
  showFallback?: boolean
}

export function UserAvatar({
  user,
  className,
  size = "md",
  showFallback = true
}: UserAvatarProps) {
  const sizeClasses = {
    sm: "h-6 w-6",
    md: "h-8 w-8",
    lg: "h-12 w-12",
    xl: "h-16 w-16"
  }

  const getInitials = (name?: string, email?: string) => {
    if (name) {
      return name.charAt(0).toUpperCase()
    }
    if (email) {
      return email.charAt(0).toUpperCase()
    }
    return "?"
  }

  const getAvatarSrc = (avatar?: string) => {
    if (!avatar) return undefined

    // If it's already a full URL or starts with http, use as is
    if (avatar.startsWith('http') || avatar.startsWith('//')) {
      return avatar
    }

    // For relative paths, ensure they start with /
    return avatar.startsWith('/') ? avatar : `/${avatar}`
  }

  return (
    <Avatar className={cn(sizeClasses[size], className)}>
      {user.avatar && (
        <AvatarImage
          src={getAvatarSrc(user.avatar)}
          alt={user.name || user.email || "User"}
          className="object-cover"
        />
      )}
      {showFallback && (
        <AvatarFallback className="bg-blue-600 text-white">
          {getInitials(user.name, user.email)}
        </AvatarFallback>
      )}
    </Avatar>
  )
}