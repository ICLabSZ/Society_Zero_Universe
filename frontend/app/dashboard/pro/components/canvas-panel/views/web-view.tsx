"use client"

import { Globe, RefreshCwIcon as Refresh, ExternalLink } from "lucide-react"
import { Button } from "@/components/ui/button"

export function WebView() {
  return (
    <div className="h-full flex flex-col">
      <div className="h-10 border-b border-[#333] flex items-center justify-between px-4 bg-[#252525]">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 text-[#6366F1]" />
          <span className="text-sm text-[#E0E0E0]">Web Preview</span>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="sm" className="h-7 px-2 text-[#888] hover:text-[#E0E0E0]">
            <Refresh className="w-3 h-3" />
          </Button>
          <Button variant="ghost" size="sm" className="h-7 px-2 text-[#888] hover:text-[#E0E0E0]">
            <ExternalLink className="w-3 h-3" />
          </Button>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center bg-[#1A1A1A]">
        <div className="text-center">
          <Globe className="w-16 h-16 text-[#888] mx-auto mb-4" />
          <p className="text-[#888]">Web preview will appear here</p>
        </div>
      </div>
    </div>
  )
}
