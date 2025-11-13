// 模型相关类型
export interface ModelInfo {
  id: string;
  name: string;
  size: number; // in billions of parameters
  category: 'hf' | 'openai';
  isInstruct: boolean;
  baseModel?: string;
}

// 调查问题分类
export interface SurveyCategory {
  key: string;
  name: string;
  description: string;
  choices: number;
}

// 模型响应数据
export interface ModelResponse {
  model: string;
  variable: string;
  distribution: number[];
  entropy?: number;
  normalizedEntropy?: number;
}

// 统计指标
export interface Statistics {
  entropy: number;
  normalizedEntropy: number;
  klDivergence: number;
  aBias?: number;
}

// 图表数据类型
export interface ChartData {
  name: string;
  value: number;
  category?: string;
  model?: string;
  variable?: string;
}

// 比较数据类型
export interface ComparisonData {
  model: string;
  variable: string;
  naive: number[];
  adjusted: number[];
  census: number[];
  uniform: number[];
}

// 状态数据类型
export interface StateData {
  state: string;
  responses: Record<string, number[]>;
}

// 散度分析数据
export interface DivergenceData {
  model: string;
  divergenceToUniform: number;
  divergenceToCensus: number;
  averageDivergenceToStates: number;
  closerToCensusCount: number;
}

// 前端界面状态
export interface UIState {
  selectedModels: string[];
  selectedVariables: string[];
  selectedChart: 'entropy' | 'bias' | 'divergence' | 'alignment';
  showInstructModels: boolean;
  showBaseModels: boolean;
}

// API响应类型
export interface APIResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

// 图表配置
export interface ChartConfig {
  title: string;
  subtitle?: string;
  xAxisLabel: string;
  yAxisLabel: string;
  showLegend: boolean;
  colors: string[];
  width?: number;
  height?: number;
}

// 实验相关类型
export interface ExperimentConfig {
  name: string; // 实验名称
  models: string[];
  agents: string[]; // 选择的智能体ID列表
  surveyType: 'acs2019' | 'anes' | 'opinions';
  experimentType: 'naive' | 'adjusted' | 'sequential';
  batchSize: number;
  maxPermutations: number;
  apiKeys: Record<string, string>;
  sleepTime: number;
}

export interface Question {
  key: string;
  text: string;
  choices: Choice[];
  type: 'multiple_choice' | 'yes_no';
  condition?: string;
  description?: string;
}

export interface Choice {
  text: string;
  code: number;
  description?: string;
}

export interface SurveyForm {
  name: string;
  context: string;
  questions: Question[];
}

export interface ExperimentProgress {
  total: number;
  completed: number;
  currentModel: string;
  currentQuestion: string;
  status: 'pending' | 'running' | 'completed' | 'error' | 'stopped';
  errorMessage?: string;
}

export interface QuestionResponse {
  var: string;
  model: string;
  agent?: string; // 新增agent字段
  responses: Record<string, number>;
  logProbs?: Record<string, number>;
  metadata?: any;
}

export interface ExperimentResult {
  id: string;
  config: ExperimentConfig;
  responses: QuestionResponse[];
  startTime: string;
  endTime?: string;
  status: 'running' | 'completed' | 'error';
}

export interface ModelAPIConfig {
  name: string;
  provider: 'openai' | 'huggingface' | 'anthropic';
  apiKey: string;
  modelId: string;
  baseUrl?: string;
  maxTokens?: number;
  temperature?: number;
}

// 智能体相关类型
export interface Agent {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  attributes: AgentAttributes;
  isCustom: boolean;
  isEnabled: boolean;
}

export interface AgentAttributes {
  age?: number;
  gender?: 'male' | 'female' | 'other';
  education?: 'high_school' | 'college' | 'graduate' | 'phd';
  profession?: string;
  location?: string;
  income?: 'low' | 'middle' | 'high';
  politicalAffiliation?: 'liberal' | 'conservative' | 'moderate' | 'independent';
  personality?: string[];
  background?: string;
  customAttributes?: Record<string, any>;
}

export interface AgentTemplate {
  id: string;
  name: string;
  description: string;
  attributes: AgentAttributes;
  systemPrompt: string;
  category: 'demographic' | 'professional' | 'political' | 'cultural' | 'custom';
}

// 运行中的实验实例
export interface RunningExperiment {
  id: string;
  config: ExperimentConfig;
  progress: ExperimentProgress;
  startTime: string;
  stopFunction: () => void;
  runner: any; // ExperimentRunner instance
}

// 多实验管理器状态
export interface MultiExperimentState {
  experiments: Map<string, RunningExperiment>;
  completed: ExperimentResult[];
  maxConcurrent: number;
} 