"use client"

// This file is used to isolate the react-force-graph import
// to prevent SSR issues with libraries that depend on window objects like A-Frame.

import React from 'react';
import dynamic from 'next/dynamic';

// 动态导入 ForceGraph2D 组件，避免 SSR 问题
export const ForceGraph2D = dynamic(() =>
  import('react-force-graph').then(mod => ({ default: mod.ForceGraph2D })),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center h-full">
        <div className="text-sm text-gray-500">加载可视化组件...</div>
      </div>
    )
  }
);

// 导出一个备用组件，用于处理导入失败的情况
export const FallbackGraph: React.FC<any> = (props) => {
  return (
    <div className="flex items-center justify-center h-full">
      <div className="text-center">
        <div className="text-sm text-gray-500 mb-2">可视化组件加载失败</div>
        <div className="text-xs text-gray-400">请刷新页面重试</div>
      </div>
    </div>
  );
};