import { FrontendExperiment, FrontendActor } from "@/app/dashboard/basic/experiment/running/lib/adapters/types";

// Plain structure的Props接口
export interface PlainStructureProps {
  experiment: FrontendExperiment;
  currentTick: number;
  interaction?: {
    selectedActorId?: string;
    onActorSelect?: (actorId: string) => void;
  };
}

// Actor卡片项
export interface ActorCardItem {
  id: string;
  name: string;
  role: string;
  say: string;
  attrs: Record<string, any>;
  params: Record<string, any>;
  isSelected: boolean;
}

// 时间线事件
export interface TimelineEvent {
  tick: number;
  description: string;
  actors?: string[];
  type?: 'normal' | 'important' | 'system';
}