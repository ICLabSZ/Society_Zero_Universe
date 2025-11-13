"use client"

import { User } from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import CustomBotIcon from "@/public/Society Zero Universe-white.png"

interface AuthorInfoProps {
  author: "user" | "agent"
}

export function AuthorInfo({ author }: AuthorInfoProps) {
  return (
    <div className="flex flex-col items-center gap-1">
      <Avatar className="w-8 h-8">
        <AvatarFallback className={author === "user" ? "bg-[#6366F1]" : "bg-[#10B981]"}>
          {author === "user" ? <User className="w-4 h-4 text-white" /> : <img src={CustomBotIcon.src} alt="bot icon" className="w-7 h-7" />}
        </AvatarFallback>
      </Avatar>
      <span className="text-xs text-[#888] capitalize">{author}</span>
    </div>
  )
}
