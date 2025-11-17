// File: frontend/components/structures/city-structure/types.ts

import { FrontendActor, FrontendExperiment } from "@/app/dashboard/basic/experiment/running/lib/adapters/types";

// 单个角色的数据结构
export interface ActorData {
  id: string;
  lnglat: { lng: number; lat: number }; // 经纬度
  name?: string;      // 在图标下方显示的名字
  say?: string;       // 气泡中说的话
  icon?: 'person' | 'car' | string; // 可以是预设图标，也可以是自定义图片URL
  // ... 其他未来可能需要的actor属性
}

// 多边形区域的数据结构
export interface PolygonData {
  id: string;
  path: Array<{ lng: number; lat: number }>; // 顶点坐标数组
  label?: string; // 区域名称
  style?: {
    fillColor?: string;
    fillOpacity?: number;
    strokeColor?: string;
    strokeWeight?: number;
    strokeStyle?: 'solid' | 'dashed';
  };
}

// 圆形区域的数据结构
export interface CircleData {
  id: string;
  center: { lng: number; lat: number };
  radius: number; // 半径（米）
  label?: string;
  style?: {
    fillColor?: string;
    fillOpacity?: number;
    strokeColor?: string;
    strokeWeight?: number;
  };
}

// 路线/轨迹的数据结构
export interface PolylineData {
  id: string;
  path: Array<{ lng: number; lat: number }>;
  label?: string;
  style?: {
    strokeColor?: string;
    strokeWeight?: number;
    strokeStyle?: 'solid' | 'dashed';
    showDirection?: boolean; // 是否显示方向箭头
  };
}

// 主组件的 Props
export interface CityStructureProps {
  /**
   * 核心数据：完整的实验对象和当前tick
   */
  experiment: FrontendExperiment;
  currentTick: number;

  /**
   * 地图配置：控制地图的展示
   */
  mapConfig?: {
    center?: { lng: number; lat: number }; // 地图中心点
    zoom?: number;                         // 缩放级别
    mapStyle?: 'normal' | 'dark' | 'light' | 'satellite' | 'fresh'; // 地图样式
    fitView?: boolean; // 是否自动调整视野以包含所有元素
  };

  /**
   * 叠层数据：要在地图上绘制的各种形状
   */
  overlays?: {
    polygons?: PolygonData[];
    circles?: CircleData[];
    polylines?: PolylineData[];
  };

  /**
   * 交互控制：由外部控制的交互状态
   */
  interaction?: {
    selectedActorId?: string | null;
    // The callback from parent expects a full FrontendActor object
    onActorSelect?: (actor: FrontendActor) => void;
    // 未来可以增加 onPolygonClick, onMapClick 等
  };
}