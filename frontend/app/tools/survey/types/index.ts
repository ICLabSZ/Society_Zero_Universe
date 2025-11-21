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
  surveyType: 'acs2019' | 'anes' | 'opinions' | 'custom';
  experimentType: 'naive' | 'adjusted' | 'sequential';
  batchSize: number;
  maxPermutations: number;
  apiKeys: Record<string, string>;
  sleepTime: number;
  customSurveyData?: CustomSurveyData; // 自定义问卷数据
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
  provider: 'openai' | 'anthropic';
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

// 自定义问卷相关类型
export interface CustomSurveyData {
  name: string;
  description?: string;
  questions: CustomQuestion[];
  uploadedAt?: string;
  uploadedBy?: string;
}

export interface CustomQuestion {
  key: string;
  text: string;
  type: 'multiple_choice' | 'yes_no' | 'text_input' | 'rating_scale';
  choices?: CustomChoice[];
  condition?: string;
  description?: string;
  required?: boolean;
  order?: number;
}

export interface CustomChoice {
  text: string;
  code: number;
  description?: string;
}

// 简化的问卷上传格式
export interface SimpleSurveyUpload {
  title: string; // 问卷标题
  description?: string; // 问卷描述（可选）
  questions: Array<{
    id?: string; // 问题ID，可选，自动生成
    question: string; // 问题内容
    type?: 'choice' | 'yes_no' | 'text' | 'rating'; // 问题类型，默认choice
    options?: string[]; // 选择题选项，选择类型时必需
    required?: boolean; // 是否必填，默认true
  }>;
}

// 保持原有格式兼容性
export interface CustomSurveyUpload {
  survey: {
    name: string;
    description?: string;
    questions: Array<{
      key: string;
      text: string;
      type: 'multiple_choice' | 'yes_no' | 'text_input' | 'rating_scale';
      choices?: Array<{
        text: string;
        code: number;
        description?: string;
      }>;
      condition?: string;
      description?: string;
      required?: boolean;
    }>;
  };
}

// 问卷验证结果
export interface SurveyValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
  questionCount: number;
}

export interface ValidationError {
  questionKey?: string;
  field: string;
  message: string;
  severity: 'error';
}

export interface ValidationWarning {
  questionKey?: string;
  field: string;
  message: string;
  severity: 'warning';
} 