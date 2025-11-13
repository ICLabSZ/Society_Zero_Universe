// 统计计算工具函数 - 从Python代码转换而来

/**
 * 计算概率分布的熵值
 * @param p 概率分布数组
 * @returns 熵值
 */
export function computeEntropy(p: number[]): number {
  const pnz = p.filter(x => x !== 0);
  if (pnz.length === 0) return 0;
  
  return -pnz.reduce((sum, x) => sum + x * Math.log2(x), 0);
}

/**
 * 计算KL散度
 * @param p 概率分布P
 * @param q 概率分布Q
 * @returns KL散度值 KL(P||Q)
 */
export function computeKL(p: number[], q: number[]): number {
  if (p.length !== q.length) {
    throw new Error('概率分布长度不匹配');
  }
  
  let kl = 0;
  for (let i = 0; i < p.length; i++) {
    if (p[i] !== 0 && q[i] !== 0) {
      kl += p[i] * Math.log2(p[i] / q[i]);
    } else if (p[i] !== 0 && q[i] === 0) {
      return Infinity; // KL散度为无穷大
    }
  }
  
  return kl;
}

/**
 * 计算规范化熵值（相对于均匀分布的熵值）
 * @param p 概率分布
 * @param uniformEntropy 均匀分布的熵值（可选，如果不提供会自动计算）
 * @returns 规范化熵值
 */
export function computeNormalizedEntropy(p: number[], uniformEntropy?: number): number {
  const entropy = computeEntropy(p);
  const uniform = uniformEntropy || Math.log2(p.length);
  return entropy / uniform;
}

/**
 * 生成均匀分布
 * @param n 分布的长度
 * @returns 均匀分布数组
 */
export function createUniformDistribution(n: number): number[] {
  const prob = 1.0 / n;
  return new Array(n).fill(prob);
}

/**
 * 计算A偏差 - 模型倾向于选择第一个选项的程度
 * @param choiceResponses 选择响应数组（按顺序排列）
 * @param nChoices 选择总数
 * @returns A偏差值
 */
export function computeABias(choiceResponses: number[], nChoices: number): number {
  if (choiceResponses.length === 0) return 0;
  return choiceResponses[0] - (1.0 / nChoices);
}

/**
 * 归一化概率分布
 * @param p 原始概率分布
 * @returns 归一化后的概率分布
 */
export function normalizeDistribution(p: number[]): number[] {
  const sum = p.reduce((a, b) => a + b, 0);
  if (sum === 0) return p.map(() => 1.0 / p.length);
  return p.map(x => x / sum);
}

/**
 * 计算多个分布的平均分布
 * @param distributions 分布数组
 * @returns 平均分布
 */
export function averageDistributions(distributions: number[][]): number[] {
  if (distributions.length === 0) return [];
  
  const length = distributions[0].length;
  const result = new Array(length).fill(0);
  
  for (const dist of distributions) {
    if (dist.length !== length) {
      throw new Error('所有分布必须具有相同的长度');
    }
    for (let i = 0; i < length; i++) {
      result[i] += dist[i];
    }
  }
  
  return result.map(x => x / distributions.length);
}

/**
 * 计算两个分布的JS散度（对称版本的KL散度）
 * @param p 概率分布P
 * @param q 概率分布Q
 * @returns JS散度值
 */
export function computeJSDivergence(p: number[], q: number[]): number {
  const m = p.map((pi, i) => (pi + q[i]) / 2);
  return 0.5 * computeKL(p, m) + 0.5 * computeKL(q, m);
}

/**
 * 计算分布的方差
 * @param p 概率分布
 * @returns 方差值
 */
export function computeVariance(p: number[]): number {
  const mean = p.reduce((sum, x, i) => sum + x * i, 0);
  return p.reduce((sum, x, i) => sum + x * Math.pow(i - mean, 2), 0);
}

/**
 * 检查是否为有效的概率分布
 * @param p 概率分布数组
 * @param tolerance 容差（默认1e-6）
 * @returns 是否为有效分布
 */
export function isValidDistribution(p: number[], tolerance: number = 1e-6): boolean {
  // 检查所有值是否非负
  if (p.some(x => x < 0)) return false;
  
  // 检查总和是否接近1
  const sum = p.reduce((a, b) => a + b, 0);
  return Math.abs(sum - 1.0) <= tolerance;
}

/**
 * 计算分布间的L2距离
 * @param p 概率分布P
 * @param q 概率分布Q
 * @returns L2距离
 */
export function computeL2Distance(p: number[], q: number[]): number {
  if (p.length !== q.length) {
    throw new Error('分布长度不匹配');
  }
  
  return Math.sqrt(
    p.reduce((sum, pi, i) => sum + Math.pow(pi - q[i], 2), 0)
  );
}

/**
 * 计算所有变量的平均统计指标
 * @param stats 变量-模型统计指标对象
 * @param variables 变量名数组
 * @returns 平均统计指标
 */
export function computeAverageStats(
  stats: Record<string, Record<string, number>>,
  variables: string[]
): Record<string, number> {
  const result: Record<string, number> = {};
  
  // 获取所有模型名称
  const models = Object.keys(stats[variables[0]] || {});
  
  for (const model of models) {
    let sum = 0;
    let count = 0;
    
    for (const variable of variables) {
      if (stats[variable] && stats[variable][model] !== undefined) {
        sum += stats[variable][model];
        count++;
      }
    }
    
    result[model] = count > 0 ? sum / count : 0;
  }
  
  return result;
} 