import { FrontendExperiment, FrontendActor } from "@/app/dashboard/basic/experiment/running/lib/adapters/types";

// 节点类型，包含了react-force-graph所需的必要属性
export interface NodeObject {
  id: string;        // actor id
  name?: string;     // actor name
  size?: number;     // 节点大小, 可关联影响力
  color?: string;    // 节点颜色, 可关联角色类型或社区
  group?: number;    // 社区ID
  x?: number;        // 节点x坐标
  y?: number;        // 节点y坐标
  vx?: number;       // 速度x分量
  vy?: number;       // 速度y分量
  // 任意其他属性
  [key: string]: any;
}

// 链接类型
export interface LinkObject {
  source: string;    // 源 actor id
  target: string;    // 目标 actor id
  value?: number;    // 链接权重/强度
  color?: string;    // 链接颜色
}

// NetworkStructure 组件的 Props
export interface NetworkStructureProps {
  experiment: FrontendExperiment;
  currentTick: number;
  interaction?: {
    selectedActorId?: string;
    onActorSelect?: (actorId: string) => void;
  };
}
