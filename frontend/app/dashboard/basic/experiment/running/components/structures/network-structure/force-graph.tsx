"use client"

// This file is used to isolate the react-force-graph import
// to prevent SSR issues with libraries that depend on window objects like A-Frame.

import React from 'react';

// 导出从react-force-graph导入的ForceGraph2D组件
export { ForceGraph2D } from 'react-force-graph';