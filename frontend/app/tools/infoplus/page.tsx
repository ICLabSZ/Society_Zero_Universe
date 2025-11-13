'use client'

import React from 'react'

export default function InfoPulsePage() {
  return (
    <div className="h-full w-full flex flex-col">
      {/* 页面标题 */}
      <div className="p-4 border-b bg-background">
        <h1 className="text-3xl font-bold text-foreground">InfoPulse</h1>
        <p className="text-muted-foreground">社交机器人分析平台</p>
      </div>
      
      {/* iframe 容器 */}
      <div className="flex-1 relative">
        <iframe
          src="http://172.31.226.59:8007/SocialBot/"
          className="w-full h-full border-0"
          title="InfoPulse - SocialBot"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          sandbox="allow-scripts allow-popups allow-forms allow-downloads"
          loading="lazy"
        />
        
        {/* 加载状态覆盖层 */}
        <div className="absolute inset-0 bg-background flex items-center justify-center pointer-events-none opacity-0 transition-opacity duration-300" id="loading-overlay">
          <div className="flex flex-col items-center space-y-4">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
            <p className="text-muted-foreground">正在加载 InfoPulse...</p>
          </div>
        </div>
      </div>
    </div>
  )
}
