"use client"

import Link from "next/link"
import { useState } from "react"
import { CircleUser } from "lucide-react"

export function Header() {
  const [isConnected, setIsConnected] = useState(false)

  return (
    <header className="relative z-10 flex items-center justify-between p-6 bg-white">
        <div className="flex items-center space-x-2">
          <CircleUser size={36} className="text-black" />
          <span className="text-black text-2xl font-bold">Society Zero Universe</span>
        </div>
      </header>
  )
}
