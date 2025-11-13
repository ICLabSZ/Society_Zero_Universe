// 环境类型与资产的类型定义（供前端消费）

import type { JSONSchemaProperty } from "@/app/dashboard/pro/types/agents"

// 只读类型信息（来自 /api/environments/types）
export interface EnvTypeInfo {
  type: string;
  display_name: string;
  description: string;
}

export type EnvTypesResponse = Record<string, EnvTypeInfo>;

// 类型 Schema（来自 /api/environments/{type}/schema 或 /schemas）
export interface EnvSchemaResponse {
  type: string;
  display_name: string;
  description: string;
  // 统一复用 agents 模块中的 JSONSchemaProperty，避免重复定义
  config_schema: JSONSchemaProperty;
  state_schema: JSONSchemaProperty;
}

// 项目内的 Environment 资产摘要
export interface EnvAssetSummary {
  name: string;
  type: string;
  version: string;
  id: string;
  updated_at: string;
  tags?: string[];
  author?: string;
  description?: string;
}

// 项目内的 Environment 资产详情
export interface EnvAssetDetail extends EnvAssetSummary {
  // 保存完整配置与额外状态声明（与服务约束保持一致）
  config: Record<string, any>;
  state_schema: JSONSchemaProperty; // 仅常规字段（不支持 $defs/$ref 等）
  created_at?: string;
}

// API 响应包装（与后端保持一致）
export interface EnvAssetsListResponse {
  kind: "environments";
  items: EnvAssetSummary[];
}

export interface EnvAssetGetResponse {
  kind: "environments";
  env: EnvAssetDetail;
}

export interface EnvAssetCreateResponse {
  kind: "environments";
  summary: EnvAssetSummary;
}

export interface EnvAssetUpdateResponse {
  kind: "environments";
  env: EnvAssetDetail;
}

