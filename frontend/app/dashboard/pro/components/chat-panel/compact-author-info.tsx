"use client"

import { User } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import CustomBotIcon from "@/public/logo/Society Zero Universe-white.png"

interface CompactAuthorInfoProps {
  author: "user" | "agent"
}

export function CompactAuthorInfo({ author }: CompactAuthorInfoProps) {
  const isUser = author === 'user';

  return (
    <div className="flex flex-col items-center gap-0.5 pt-0.5">
      <Avatar className="w-7 h-7 border-2 border-border/50">
        {isUser ? (
          <>
            <AvatarImage src="/placeholder-user.jpg" alt="User" />
            <AvatarFallback className="bg-primary/80">
              <User className="w-4 h-4 text-primary-foreground" />
            </AvatarFallback>
          </>
        ) : (
          <>
            <AvatarImage src={CustomBotIcon.src} alt="Agent" className="p-1" />
            <AvatarFallback className="bg-muted" />
          </>
        )}
      </Avatar>
    </div>
  )
}
