import React from 'react';
import { FrontendExperiment, FrontendActor } from '@/app/dashboard/basic/experiment/running/lib/adapters/types';

// 右侧详情面板的Tab定义
export interface DetailPanelTab {
  id: string;
  label: string;
  icon: React.ElementType;
  title?: string;
  // Tab的内容组件，接收所需的所有props
  content: React.FC<{
    experiment: FrontendExperiment;
    currentTick: number;
    selectedActor: FrontendActor | null;
    onActorSelect?: (actor: FrontendActor | null) => void;
  }>;
}

// Structure的UI扩展配置接口
export interface StructureUIConfig {
  // 用于渲染在ControlBar的组件
  controlBarItems?: React.FC<{
    experiment: FrontendExperiment | null;
    // 可以提供一个回调，让插件触发全局状态变更，如打开Modal
    requestModal: (modalName: string) => void;
  }>;

  // 用于渲染在MainViewer上方的模态框等
  modals?: React.FC<{
    experiment: FrontendExperiment | null;
    // 传入当前哪个modal被请求打开
    activeModal: string | null;
    // 关闭modal的回调
    closeModal: () => void;
  }>;

  // 用于扩展右侧详情面板的Tab列表
  detailPanelTabs?: DetailPanelTab[];
}