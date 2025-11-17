"use client"

import type React from "react"
import { HelpTooltip } from "./HelpTooltip"

export function SectionTitle({ icon, title, helpText }: { icon: React.ReactNode; title: string; helpText: string }) {
  return (
    <div className="flex items-center gap-2 mb-6 pb-3 border-b border-gray-100">
      {icon}
      <h3 className="text-lg font-semibold text-gray-800">{title}</h3>
      <HelpTooltip content={helpText} />
    </div>
  )
}