"use client"

import { VersionSelector } from "@/app/dashboard/version_select/page"

export default function DashboardPage() {
  return (
    <div className="flex min-h-full items-center justify-center p-8">
      <VersionSelector />
    </div>
  )
}
