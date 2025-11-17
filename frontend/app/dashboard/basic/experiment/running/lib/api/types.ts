// API 请求和响应的类型定义

// 实验创建请求
export interface ExperimentCreatePayload {
  name: string;
  description: string;
  scheme: string;
  structure_type: string;
}

// 蓝图生成请求
export interface BlueprintCreatePayload {
  scheme: string;
  structure_type: string;
}

// 模拟启动请求
export interface SimulationStartPayload {
  expected_tick_count: number;
}

// 元数据
export interface MetaData {
  id: string;
  name: string;
  description: string;
  created_at: string;
  last_modified: string;
  status: string;
  idea?: string;
  structure_type: string;
  expected_tick_count: number;
  display_tick: number;
  error: string | null;
  results: Record<string, any>;
  tick_count: number;
  scheme?: string;
  _creating_status: string; // 创建状态
  code_rules?: string; // 代码规则
  blueprint: BlueprintOut;
  user_id?: string; // 用户ID
}

// Actor
export interface Actor {
  id: string;
  name: string;
  role: string;
  type: string;
  attrs: Record<string, any>; // 可见属性
  params: Record<string, any>; // 内部参数
  actor_logic: string;
}

// 推理步骤
export interface ReasoningStep {
  loop: number;
  thought: string;
  action: string;
  action_input: Record<string, any>;
  tool_result: any;
  final_answer?: any;
}

// Tick中的引擎数据
export interface EngineTickData {
  world_action: string | null;
  broadcast_message: string | null;
  reasoning: ReasoningStep[] | null;
  world_params?: Record<string, any>;
}

// Tick中的Actor数据
export interface ActorTickData {
  thought: string | null;
  action: {
    action_taken?: string;
    result?: string;
    [key: string]: any;
  } | null;
  feedback: string | null;
  attrs: Record<string, any>;
  params?: Record<string, any>;
  action_history?: any;
  feedback_history?: ReasoningStep[];
  action_reasoning?: ReasoningStep[];
}

// 一个Tick的完整数据
export interface Tick {
  tick_number: number;
  engine: EngineTickData;
  actors: Record<string, ActorTickData>;
  statistics: Record<string, any>;
  structure: Record<string, any>;
}

// 完整的模拟数据
export interface SimulationData {
  meta_data: MetaData;
  actors: Actor[];
  ticks: Tick[];
}

// 蓝图输出
export interface BlueprintOut {
  world_logic: string;
  world_params: Record<string, any>;
  actors_guidance: string;
  mcps: string[];
  experiment_summary: string | null;
  structure_config: Record<string, any>;
}

// Actors获取响应
export interface ActorsResponse {
  experiment_id: string;
  actors: Actor[];
  actors_status: string;
}

// 通用消息响应
export interface MessageResponse {
  message: string;
  experiment_id?: string;
}