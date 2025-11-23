"use client"

import { Recommend } from "@/app/tools/schoolar_navigation/components/recommend"
import { Schoolar } from "@/app/tools/schoolar_navigation/components/schoolar"
import { Navigation } from "@/app/tools/schoolar_navigation/components/navigation"

export default function DashboardPage() {

  return (
    <main className="flex flex-col flex-grow px-[3%] sm:px-[5%] overflow-y-auto min-h-screen">
      <div className="flex-1">
        {/* 页面标题 */}
        <div className="py-4 sm:py-6 pt-[2%] sm:pt-[3%]">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">论文助手</h1>
          <p className="text-muted-foreground mt-1 sm:mt-2 text-sm sm:text-base">学术相关信息，掌握学术动态</p>
        </div>

        <Navigation />
        <Recommend />
        <Schoolar />
      </div>
    </main>
  )
}
