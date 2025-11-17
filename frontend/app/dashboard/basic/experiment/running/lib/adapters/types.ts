// 转换后的前端友好数据类型

// 前端友好的实验数据
export interface FrontendExperiment {
  id: string;
  name: string;
  description: string;
  status: string;
  creatingStatus: string;
  createdAt: Date;
  lastModified: Date;
  idea?: string;
  scheme?: string;
  expectedTicks: number;
  completedTicks: number;
  displayTick: number;
  actors: FrontendActor[];
  ticks: FrontendTick[];
  error?: string;
  structureType: string;
  structure_type?: string;
  user_id: string;
  // 蓝图相关字段
  blueprint?: {
    worldLogic: string;
    worldParams: Record<string, any>;
    actorsGuidance: string;
    mcps: string[];
    summary: string | null;
    structure_config?: Record<string, any>;
  };
}

// 前端友好的Actor
export interface FrontendActor {
  id: string;
  name?: string;
  role: string;
  type: string;
  // 常用属性直接提取到顶层
  say: string;
  lnglat?: number[];
  // 存储所有原始属性
  attrs: Record<string, any>;
  params: Record<string, any>;
  logic: string;
  thought?: string;
  action?: string;
  action_reasoning?: [];
  feedback?: string;
  feedback_reasoning?: [];
}

// 前端友好的Tick
export interface FrontendTick {
  number: number;
  worldAction: string | null;
  broadcastMessage: string | null;
  // 世界参数的最新状态
  worldParams: Record<string, any>;
  // 由特定Structure在后端收集的、未指定类型的结构化数据
  structure?: Record<string, any>;
  // 各个Actor在此tick的状态
  actorStates: Record<string, FrontendActorState>;
  // 统计指标
  statistics: Record<string, any>;
}

// 单个tick中的Actor状态
export interface FrontendActorState {
  id: string;
  thought?: string;
  name?: string;
  action?: {
    taken: string;
    result: string;
    [key: string]: any;
  };
  feedback?: string;
  action_reasoning?: any[];
  // 此tick后Actor的最新状态
  say: string;
  lnglat?: number[];
  attrs: Record<string, any>;
  params: Record<string, any>;
}

// 用于展示的简化实验列表项
export interface FrontendExperimentListItem {
  id: string;
  name: string;
  description: string;
  status: string;
  creatingStatus: string;
  createdAt: Date;
  lastModified: Date;
  actorCount: number;
  tickCount: number;
  structureType: string;
  user_id: string;
}

