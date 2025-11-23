"use client"

import { User } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import CustomBotIcon from "@/public/logo/logob.png"

interface CompactAuthorInfoProps {
  author: "user" | "agent"
}

export function CompactAuthorInfo({ author }: CompactAuthorInfoProps) {
  const isUser = author === 'user';

  return (
    <div className="flex flex-col items-center gap-0.5 pt-0.5 flex-shrink-0">
      <Avatar className="w-6 h-6 sm:w-7 sm:h-7 border-2 border-border/50">
        {isUser ? (
          <>
            <AvatarImage src="/placeholder-user.jpg" alt="User" />
            <AvatarFallback className="bg-primary/80">
              <User className="w-3 h-3 sm:w-4 sm:h-4 text-primary-foreground" />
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
