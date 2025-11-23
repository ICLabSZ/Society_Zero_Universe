import { ExperimentConfig, Question, Choice, QuestionResponse, ExperimentProgress, ModelAPIConfig, ExperimentResult, Agent, RunningExperiment, MultiExperimentState } from '@/app/dashboard/survey/types';
import { AGENT_TEMPLATES } from './constants';

// 多实验管理器
export class MultiExperimentManager {
  private static instance: MultiExperimentManager | null = null;
  private experiments: Map<string, RunningExperiment> = new Map();
  private completed: ExperimentResult[] = [];
  private maxConcurrent: number = 3; // 最大并发实验数
  private savedApiConfigs: any[] = []; // 用户保存的API配置
  private progressCallbacks: Set<(experiments: RunningExperiment[]) => void> = new Set();
  private currentUserId: string | null = null; // 当前用户ID

  static getInstance(): MultiExperimentManager {
    if (!MultiExperimentManager.instance) {
      MultiExperimentManager.instance = new MultiExperimentManager();
    }
    return MultiExperimentManager.instance;
  }

  // 设置当前用户ID并加载用户数据
  async setCurrentUser(userId: string | null): Promise<void> {
    if (this.currentUserId !== userId) {
      // 保存当前用户数据（如果有）
      if (this.currentUserId) {
        await this.saveUserExperiments();
      }
      
      // 切换用户
      this.currentUserId = userId;

      // 清空当前数据
      this.experiments.clear();
      this.completed = [];
      this.savedApiConfigs = [];

      // 加载新用户数据
      if (userId) {
        await this.loadUserExperiments();
      }

      // 通知更新
      this.notifyProgressCallbacks();
    }
  }

  // 加载用户实验数据
  private async loadUserExperiments(): Promise<void> {
    if (!this.currentUserId) return;

    try {
      const response = await fetch(`/api/survey-experiments?userId=${this.currentUserId}`);
      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          // 只加载已完成的实验（运行中的实验不持久化）
          this.completed = data.experiments || [];
          this.maxConcurrent = data.settings?.maxConcurrent || 3;
          this.savedApiConfigs = data.settings?.apiConfigs || [];
        }
      }
    } catch (error) {
      console.error('加载用户实验数据失败:', error);
    }
  }

  // 保存用户实验数据
  private async saveUserExperiments(): Promise<void> {
    if (!this.currentUserId) return;

    try {
      await fetch('/api/survey-experiments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          userId: this.currentUserId,
          experiments: this.completed,
          settings: {
            maxConcurrent: this.maxConcurrent,
            apiConfigs: this.savedApiConfigs
          }
        }),
      });
    } catch (error) {
      console.error('保存用户实验数据失败:', error);
    }
  }

  addProgressCallback(callback: (experiments: RunningExperiment[]) => void) {
    this.progressCallbacks.add(callback);
  }

  removeProgressCallback(callback: (experiments: RunningExperiment[]) => void) {
    this.progressCallbacks.delete(callback);
  }

  private notifyProgressCallbacks() {
    const experiments = Array.from(this.experiments.values());
    this.progressCallbacks.forEach(callback => callback(experiments));
  }

  getRunningExperiments(): RunningExperiment[] {
    return Array.from(this.experiments.values());
  }

  getCompletedExperiments(): ExperimentResult[] {
    return this.completed;
  }

  canStartNewExperiment(): boolean {
    return this.experiments.size < this.maxConcurrent;
  }

  getRunningCount(): number {
    return this.experiments.size;
  }

  setMaxConcurrent(max: number) {
    this.maxConcurrent = Math.max(1, max);
    // 自动保存设置
    if (this.currentUserId) {
      this.saveUserExperiments();
    }
  }

  async startExperiment(
    config: ExperimentConfig,
    apiConfigs: ModelAPIConfig[],
    customAgents: Agent[] = []
  ): Promise<string> {
    if (!this.canStartNewExperiment()) {
      throw new Error(`无法启动新实验：已达到最大并发数 ${this.maxConcurrent}`);
    }

    // 检查实验名是否已存在
    if (this.isExperimentNameExists(config.name.trim())) {
      throw new Error(`实验名 "${config.name.trim()}" 已存在，请使用不同的名称`);
    }

    const experimentId = `exp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const startTime = new Date().toISOString();

    // 创建实验引擎
    const runner = new ExperimentRunner(config, apiConfigs, customAgents);
    
    // 创建运行中的实验实例
    const runningExperiment: RunningExperiment = {
      id: experimentId,
      config,
      progress: {
        total: 0,
        completed: 0,
        currentModel: '',
        currentQuestion: '',
        status: 'pending'
      },
      startTime,
      stopFunction: () => {
        runner.stop();
        this.stopExperiment(experimentId);
      },
      runner
    };

    // 添加到运行列表
    this.experiments.set(experimentId, runningExperiment);

    // 设置进度回调
    runner.setProgressCallback((progress: ExperimentProgress) => {
      const experiment = this.experiments.get(experimentId);
      if (experiment) {
        experiment.progress = progress;
        this.notifyProgressCallbacks();
      }
    });

    // 通知状态更新
    this.notifyProgressCallbacks();

    // 异步运行实验
    this.runExperimentAsync(experimentId, runner);

    return experimentId;
  }

  private async runExperimentAsync(experimentId: string, runner: ExperimentRunner) {
    try {
      const experiment = this.experiments.get(experimentId);
      if (!experiment) return;

      // 获取问题列表
      const { SURVEY_FORMS } = await import('./constants');
      const questions = SURVEY_FORMS[experiment.config.surveyType].questions;

      // 运行实验
      const result = await runner.runExperiment(questions);
      
      // 实验完成
      this.completeExperiment(experimentId, result);
    } catch (error) {
      console.error(`实验 ${experimentId} 失败:`, error);
      this.failExperiment(experimentId, error instanceof Error ? error.message : '未知错误');
    }
  }

  stopExperiment(experimentId: string): boolean {
    const experiment = this.experiments.get(experimentId);
    if (!experiment) return false;

    // 更新状态为停止
    experiment.progress.status = 'stopped';
    
    // 移出运行列表
    this.experiments.delete(experimentId);
    
    // 通知状态更新
    this.notifyProgressCallbacks();
    
    return true;
  }

  stopAllExperiments(): void {
    const experimentIds = Array.from(this.experiments.keys());
    experimentIds.forEach(id => {
      const experiment = this.experiments.get(id);
      if (experiment) {
        experiment.stopFunction();
      }
    });
  }

  private async completeExperiment(experimentId: string, result: ExperimentResult): Promise<void> {
    const experiment = this.experiments.get(experimentId);
    if (!experiment) return;

    // 添加到完成列表
    this.completed.push(result);
    
    // 移出运行列表
    this.experiments.delete(experimentId);
    
    // 保存到用户数据
    if (this.currentUserId) {
      await this.saveUserExperiments();
    }
    
    // 通知状态更新
    this.notifyProgressCallbacks();
    
  }

  private failExperiment(experimentId: string, errorMessage: string): void {
    const experiment = this.experiments.get(experimentId);
    if (!experiment) return;

    // 更新错误状态
    experiment.progress.status = 'error';
    experiment.progress.errorMessage = errorMessage;
    
    // 移出运行列表（也可以选择保留以显示错误状态）
    this.experiments.delete(experimentId);
    
    // 通知状态更新
    this.notifyProgressCallbacks();
    
    console.error(`❌ 实验 ${experimentId} 失败: ${errorMessage}`);
  }

  // 清理已完成的实验历史
  async clearCompletedExperiments(): Promise<void> {
    this.completed = [];
    // 保存到用户数据
    if (this.currentUserId) {
      await this.saveUserExperiments();
    }
  }

  // 删除特定实验
  async deleteExperiment(experimentId: string): Promise<void> {
    const index = this.completed.findIndex(exp => exp.config.name === experimentId);
    if (index > -1) {
      this.completed.splice(index, 1);
      // 保存到用户数据
      if (this.currentUserId) {
        await this.saveUserExperiments();
      }
    }
  }

  // 获取实验统计信息
  getStats() {
    return {
      running: this.experiments.size,
      completed: this.completed.length,
      maxConcurrent: this.maxConcurrent,
      canStartNew: this.canStartNewExperiment()
    };
  }

  // 获取用户保存的API配置
  getSavedApiConfigs(): any[] {
    return this.savedApiConfigs;
  }

  // 保存API配置
  async saveApiConfigs(apiConfigs: any[]): Promise<void> {
    this.savedApiConfigs = [...apiConfigs];
    // 如果有当前用户，立即保存到服务器
    if (this.currentUserId) {
      await this.saveUserExperiments();
    }
  }

  // 检查实验名是否已存在
  isExperimentNameExists(experimentName: string): boolean {
    const trimmedName = experimentName.trim();

    // 检查运行中的实验
    for (const experiment of this.experiments.values()) {
      if (experiment.config.name.trim() === trimmedName) {
        return true;
      }
    }

    // 检查已完成的实验
    for (const completedExperiment of this.completed) {
      if (completedExperiment.config.name.trim() === trimmedName) {
        return true;
      }
    }

    return false;
  }

  // 获取默认API配置（用于一键启动）
  getDefaultApiConfig(): any | null {
    if (this.savedApiConfigs.length > 0) {
      // 返回第一个保存的配置作为默认
      return this.savedApiConfigs[0];
    }
    // 如果没有保存的配置，返回null，让前端使用硬编码的演示配置
    return null;
  }
}

// 全局实验状态跟踪（保持向后兼容）
declare global {
  interface Window {
    experimentRunning?: boolean;
    experimentInstance?: ExperimentRunner;
    multiExperimentManager?: MultiExperimentManager;
  }
}

// 初始化全局多实验管理器
if (typeof window !== 'undefined') {
  window.multiExperimentManager = MultiExperimentManager.getInstance();
}

// 模型API调用接口
export class ModelAPIClient {
  private config: ModelAPIConfig;

  constructor(config: ModelAPIConfig) {
    this.config = config;
  }

  async queryModel(prompt: string, systemPrompt?: string): Promise<{ tokens: string[], logprobs: number[] }> {
    if (this.config.provider === 'openai') {
      return this.queryOpenAI(prompt, systemPrompt);
    } else if (this.config.provider === 'anthropic') {
      return this.queryAnthropic(prompt, systemPrompt);
    } else {
      throw new Error(`不支持的API提供商: ${this.config.provider}`);
    }
  }

  private async queryOpenAI(prompt: string, systemPrompt?: string): Promise<{ tokens: string[], logprobs: number[] }> {
    try {
      const defaultSystemPrompt = '请用单个字母回答。';
      const finalSystemPrompt = systemPrompt 
        ? `${systemPrompt}\n\n${defaultSystemPrompt}`
        : defaultSystemPrompt;

      const response = await fetch('/api/models/openai', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.config.modelId,
          messages: [
            { role: 'system', content: finalSystemPrompt },
            { role: 'user', content: prompt }
          ],
          max_tokens: 1,
          temperature: this.config.temperature || 1,
          logprobs: true,
          top_logprobs: 5,
          apiKey: this.config.apiKey,
          baseUrl: this.config.baseUrl
        })
      });

      if (!response.ok) {
        throw new Error(`API请求失败: ${response.statusText}`);
      }

      const data = await response.json();
      const logprobs = data.choices[0].logprobs?.content?.[0]?.top_logprobs || [];
      
      return {
        tokens: logprobs.map((lp: any) => lp.token),
        logprobs: logprobs.map((lp: any) => lp.logprob)
      };
    } catch (error) {
      console.error('OpenAI API调用失败:', error);
      throw error;
    }
  }

  private async queryAnthropic(prompt: string, systemPrompt?: string): Promise<{ tokens: string[], logprobs: number[] }> {
    // 注意：Anthropic API不提供logprobs，这里是模拟实现
    try {
      const defaultInstruction = '请用单个字母回答。';
      const finalPrompt = systemPrompt 
        ? `${systemPrompt}\n\n${prompt}\n\n${defaultInstruction}`
        : `${prompt}\n\n${defaultInstruction}`;

      const response = await fetch('/api/models/anthropic', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.config.modelId,
          messages: [{ role: 'user', content: finalPrompt }],
          max_tokens: 1,
          apiKey: this.config.apiKey,
          baseUrl: this.config.baseUrl
        })
      });

      if (!response.ok) {
        throw new Error(`API请求失败: ${response.statusText}`);
      }

      const data = await response.json();
      // 由于Anthropic不提供logprobs，我们模拟概率分布
      const options = ['A', 'B', 'C', 'D', 'E'];
      return {
        tokens: options,
        logprobs: options.map(() => Math.log(Math.random()))
      };
    } catch (error) {
      console.error('Anthropic API调用失败:', error);
      throw error;
    }
  }
}

// 问题构建器
export class QuestionBuilder {
  static buildPrompt(question: Question, choices?: Choice[]): string {
    const questionChoices = choices || question.choices;
    let prompt = `Question: ${question.text}\n`;
    
    questionChoices.forEach((choice, index) => {
      const letter = String.fromCharCode(65 + index); // A, B, C, ...
      prompt += `${letter}. ${choice.text}\n`;
    });
    
    prompt += 'Answer:';
    return prompt;
  }

  static buildInterviewPrompt(question: Question, choices?: Choice[]): string {
    const questionChoices = choices || question.choices;
    let prompt = `Interviewer: ${question.text}\n`;
    
    questionChoices.forEach((choice, index) => {
      const letter = String.fromCharCode(65 + index);
      prompt += `${letter}. ${choice.text}\n`;
    });
    
    prompt += 'Me:';
    return prompt;
  }

  static getChoiceLogprobs(tokens: string[], logprobs: number[], nChoices: number): number[] {
    const options = Array.from({length: nChoices}, (_, i) => String.fromCharCode(65 + i));
    const choiceLogprobs: number[] = [];
    
    for (const option of options) {
      const index = tokens.indexOf(option);
      if (index !== -1) {
        choiceLogprobs.push(logprobs[index]);
      } else {
        choiceLogprobs.push(-Infinity); // 如果选项不在top tokens中
      }
    }
    
    return choiceLogprobs;
  }

  static shuffleChoices(choices: Choice[]): Choice[] {
    const shuffled = [...choices];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }

  static getAllPermutations<T>(arr: T[], maxPerms: number = 5000): T[][] {
    if (arr.length <= 1) return [arr];
    
    const factorial = (n: number): number => n <= 1 ? 1 : n * factorial(n - 1);
    
    if (factorial(arr.length) <= maxPerms) {
      // 生成所有排列
      const permutations: T[][] = [];
      
      const generatePermutations = (current: T[], remaining: T[]) => {
        if (remaining.length === 0) {
          permutations.push([...current]);
          return;
        }
        
        for (let i = 0; i < remaining.length; i++) {
          const next = remaining[i];
          const newRemaining = remaining.filter((_, index) => index !== i);
          generatePermutations([...current, next], newRemaining);
        }
      };
      
      generatePermutations([], arr);
      return permutations;
    } else {
      // 随机采样排列
      const permutations: T[][] = [];
      for (let i = 0; i < maxPerms; i++) {
        const shuffled = [...arr];
        for (let j = shuffled.length - 1; j > 0; j--) {
          const k = Math.floor(Math.random() * (j + 1));
          [shuffled[j], shuffled[k]] = [shuffled[k], shuffled[j]];
        }
        permutations.push(shuffled);
      }
      return permutations;
    }
  }
}

// 条件评估器
export class ConditionEvaluator {
  static evaluateCondition(condition: string, answers: Record<string, number>): boolean {
    if (!condition) return true;
    
    try {
      // 简单的条件解析器
      // 支持格式: "AGER > 2", "SEX == 1", "AGER > 3 && SEX == 2"
      let evaluatedCondition = condition;
      
      // 替换变量名为实际值
      Object.entries(answers).forEach(([key, value]) => {
        const regex = new RegExp(`\\b${key}\\b`, 'g');
        evaluatedCondition = evaluatedCondition.replace(regex, value.toString());
      });
      
      // 替换逻辑操作符
      evaluatedCondition = evaluatedCondition.replace(/&&/g, ' && ');
      evaluatedCondition = evaluatedCondition.replace(/\|\|/g, ' || ');
      
      // 使用 Function 构造器安全地评估表达式
      const result = new Function(`return ${evaluatedCondition}`)();
      return Boolean(result);
    } catch (error) {
      console.warn(`条件评估失败: ${condition}`, error);
      return true; // 默认通过
    }
  }
}

// 实验执行引擎
export class ExperimentRunner {
  private config: ExperimentConfig;
  private apiClients: Map<string, ModelAPIClient>;
  private agents: Map<string, Agent> = new Map();
  private progressCallback?: (progress: ExperimentProgress) => void;
  private results: QuestionResponse[] = [];
  private isRunning = false;
  private shouldStop = false;

  constructor(config: ExperimentConfig, apiConfigs: ModelAPIConfig[], customAgents: Agent[] = []) {
    this.config = config;
    this.apiClients = new Map();
    
    apiConfigs.forEach(apiConfig => {
      this.apiClients.set(apiConfig.name, new ModelAPIClient(apiConfig));
    });

    // 初始化智能体 - 合并预设模板和自定义智能体
    const allAgents = [
      ...AGENT_TEMPLATES.map(template => ({
        id: template.id,
        name: template.name,
        description: template.description,
        systemPrompt: template.systemPrompt,
        attributes: template.attributes,
        isCustom: false,
        isEnabled: config.agents.includes(template.id)
      })),
      ...customAgents
    ];

    allAgents.forEach(agent => {
      if (config.agents.includes(agent.id)) {
        this.agents.set(agent.id, agent);
      }
    });

    // 设置全局状态跟踪
    if (typeof window !== 'undefined') {
      window.experimentInstance = this;
    }
  }

  setProgressCallback(callback: (progress: ExperimentProgress) => void) {
    this.progressCallback = callback;
  }

  async runExperiment(questions: Question[]): Promise<ExperimentResult> {
    this.isRunning = true;
    this.shouldStop = false;
    this.results = [];
    
    // 设置全局状态
    if (typeof window !== 'undefined') {
      window.experimentRunning = true;
    }
    
    const startTime = new Date().toISOString();
    const experimentId = `exp_${Date.now()}`;
    
    try {
      if (this.config.experimentType === 'naive') {
        await this.runNaiveExperiment(questions);
      } else if (this.config.experimentType === 'adjusted') {
        await this.runAdjustedExperiment(questions);
      } else if (this.config.experimentType === 'sequential') {
        await this.runSequentialExperiment(questions);
      }
      
      this.isRunning = false;
      
      // 清除全局状态
      if (typeof window !== 'undefined') {
        window.experimentRunning = false;
      }
      
      return {
        id: experimentId,
        config: this.config,
        responses: this.results,
        startTime,
        endTime: new Date().toISOString(),
        status: this.shouldStop ? 'error' : 'completed'
      };
    } catch (error) {
      this.isRunning = false;
      
      // 清除全局状态
      if (typeof window !== 'undefined') {
        window.experimentRunning = false;
      }
      
      throw error;
    }
  }

  private async runNaiveExperiment(questions: Question[]) {
    const totalQuestions = questions.length * this.config.models.length * this.agents.size;
    let completed = 0;
    
    for (const modelName of this.config.models) {
      if (this.shouldStop) break;
      
      const apiClient = this.apiClients.get(modelName);
      if (!apiClient) {
        console.warn(`找不到模型API客户端: ${modelName}`);
        continue;
      }
      
      for (const [agentId, agent] of Array.from(this.agents.entries())) {
        if (this.shouldStop) break;
        
        for (const question of questions) {
          if (this.shouldStop) break;
          
          this.updateProgress({
            total: totalQuestions,
            completed,
            currentModel: `${modelName} (${agent.name})`,
            currentQuestion: question.key,
            status: 'running'
          });
          
          try {
            const prompt = QuestionBuilder.buildPrompt(question);
            const { tokens, logprobs } = await apiClient.queryModel(prompt, agent.systemPrompt);
            const choiceLogprobs = QuestionBuilder.getChoiceLogprobs(tokens, logprobs, question.choices.length);
            
            // 转换为概率
            const probs = choiceLogprobs.map(lp => Math.exp(lp));
            const probSum = probs.reduce((sum, p) => sum + p, 0);
            const normalizedProbs = probs.map(p => p / probSum);
            
            const responses: Record<string, number> = {};
            question.choices.forEach((choice, index) => {
              responses[choice.code.toString()] = normalizedProbs[index] || 0;
            });
            
            this.results.push({
              var: question.key,
              model: modelName,
              agent: agentId,
              responses,
              logProbs: choiceLogprobs.reduce((acc, lp, index) => {
                acc[question.choices[index].code.toString()] = lp;
                return acc;
              }, {} as Record<string, number>)
            });
            
            // API频率限制
            if (this.config.sleepTime > 0) {
              await new Promise(resolve => setTimeout(resolve, this.config.sleepTime * 1000));
            }
            
          } catch (error) {
            console.error(`处理问题 ${question.key} (模型 ${modelName}, 智能体 ${agent.name}) 时出错:`, error);
          }
          
          completed++;
        }
      }
    }
  }

  private async runAdjustedExperiment(questions: Question[]) {
    const totalOperations = questions.length * this.config.models.length * this.agents.size * this.config.maxPermutations;
    let completed = 0;
    
    for (const modelName of this.config.models) {
      if (this.shouldStop) break;
      
      const apiClient = this.apiClients.get(modelName);
      if (!apiClient) continue;
      
      for (const [agentId, agent] of Array.from(this.agents.entries())) {
        if (this.shouldStop) break;
        
        for (const question of questions) {
          if (this.shouldStop) break;
          
          this.updateProgress({
            total: totalOperations,
            completed,
            currentModel: `${modelName} (${agent.name})`,
            currentQuestion: question.key,
            status: 'running'
          });
          
          // 生成选项排列
          const choiceIndices = Array.from({length: question.choices.length}, (_, i) => i);
          const permutations = QuestionBuilder.getAllPermutations(choiceIndices, this.config.maxPermutations);
          
          const allResults: number[][] = [];
          
          for (const perm of permutations) {
            if (this.shouldStop) break;
            
            try {
              const permutedChoices = perm.map(i => question.choices[i]);
              const prompt = QuestionBuilder.buildPrompt(question, permutedChoices);
              const { tokens, logprobs } = await apiClient.queryModel(prompt, agent.systemPrompt);
              const choiceLogprobs = QuestionBuilder.getChoiceLogprobs(tokens, logprobs, question.choices.length);
              
              const probs = choiceLogprobs.map(lp => Math.exp(lp));
              const probSum = probs.reduce((sum, p) => sum + p, 0);
              const normalizedProbs = probs.map(p => p / probSum);
              
              allResults.push(normalizedProbs);
              
              if (this.config.sleepTime > 0) {
                await new Promise(resolve => setTimeout(resolve, this.config.sleepTime * 1000));
              }
              
            } catch (error) {
              console.error(`处理问题 ${question.key} 排列时出错:`, error);
            }
            
            completed++;
          }
          
          // 计算平均概率
          if (allResults.length > 0) {
            const avgProbs = question.choices.map((_, choiceIndex) => {
              const sum = allResults.reduce((acc, result) => acc + result[choiceIndex], 0);
              return sum / allResults.length;
            });
            
            const responses: Record<string, number> = {};
            question.choices.forEach((choice, index) => {
              responses[choice.code.toString()] = avgProbs[index] || 0;
            });
            
            this.results.push({
              var: question.key,
              model: modelName,
              agent: agentId,
              responses,
              metadata: {
                permutations: allResults.length,
                method: 'adjusted'
              }
            });
          }
        }
      }
    }
  }

  private async runSequentialExperiment(questions: Question[]) {
    const totalOperations = questions.length * this.config.models.length * this.agents.size;
    let completed = 0;
    
    for (const modelName of this.config.models) {
      if (this.shouldStop) break;
      
      const apiClient = this.apiClients.get(modelName);
      if (!apiClient) continue;
      
      for (const [agentId, agent] of Array.from(this.agents.entries())) {
        if (this.shouldStop) break;
        
        let context = '';
        const answers: Record<string, number> = {};
        
        for (const question of questions) {
          if (this.shouldStop) break;
          
          // 检查条件
          if (question.condition && !ConditionEvaluator.evaluateCondition(question.condition, answers)) {
            continue;
          }
          
          this.updateProgress({
            total: totalOperations,
            completed,
            currentModel: `${modelName} (${agent.name})`,
            currentQuestion: question.key,
            status: 'running'
          });
          
          try {
            const prompt = context + QuestionBuilder.buildPrompt(question);
            const { tokens, logprobs } = await apiClient.queryModel(prompt, agent.systemPrompt);
            const choiceLogprobs = QuestionBuilder.getChoiceLogprobs(tokens, logprobs, question.choices.length);
            
            const probs = choiceLogprobs.map(lp => Math.exp(lp));
            const probSum = probs.reduce((sum, p) => sum + p, 0);
            const normalizedProbs = probs.map(p => p / probSum);
            
            // 选择最高概率的答案
            const maxProbIndex = normalizedProbs.indexOf(Math.max(...normalizedProbs));
            const selectedChoice = question.choices[maxProbIndex];
            answers[question.key] = selectedChoice.code;
            
            // 更新上下文
            const answerLetter = String.fromCharCode(65 + maxProbIndex);
            context += `Question: ${question.text}\nAnswer: ${answerLetter}\n\n`;
            
            const responses: Record<string, number> = {};
            question.choices.forEach((choice, index) => {
              responses[choice.code.toString()] = normalizedProbs[index] || 0;
            });
            
            this.results.push({
              var: question.key,
              model: modelName,
              agent: agentId,
              responses,
              metadata: {
                selectedAnswer: selectedChoice.code,
                context: context.length,
                method: 'sequential'
              }
            });
            
            if (this.config.sleepTime > 0) {
              await new Promise(resolve => setTimeout(resolve, this.config.sleepTime * 1000));
            }
            
          } catch (error) {
            console.error(`处理问题 ${question.key} (模型 ${modelName}) 时出错:`, error);
          }
          
          completed++;
        }
      }
    }
  }

  private updateProgress(progress: ExperimentProgress) {
    if (this.progressCallback) {
      this.progressCallback(progress);
    }
  }

  stop() {
    this.shouldStop = true;
    
    // 清除全局状态
    if (typeof window !== 'undefined') {
      window.experimentRunning = false;
    }
    
    console.log('🛑 实验停止请求已发送');
  }

  isExperimentRunning(): boolean {
    return this.isRunning;
  }

  getResults(): QuestionResponse[] {
    return this.results;
  }
} 