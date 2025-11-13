/**
 * Schedule 可视化编辑器的核心类型定义
 */

import { Node } from 'reactflow';

// Selector 类型
export interface Selector {
  type: 'all_agents' | 'environment' | 'by_id' | string;
  desc?: string;
  agent_ids?: string[];  // for 'by_id' selector
  [key: string]: any;    // 其他扩展参数
}

// Operator 类型
export interface Operator {
  id?: string;           // 操作符标识符（用于数据流）
  type: 'instruct' | 'interview' | 'behavior' | 'rule' | string;
  desc?: string;

  // instruct 操作符参数
  instruction?: string;
  fovs?: string[];
  action_tags?: string[];

  // interview 操作符参数
  question?: string;
  output_schema?: Record<string, any>;

  // behavior 操作符参数
  name?: string;
  input_mapping?: Record<string, string>;

  // rule 操作符参数
  hashtag?: string;
  intervention_rate?: number;
  tag_to_apply?: string;

  [key: string]: any;    // 其他扩展参数
}

// Converter 输出字段类型
export interface ConverterOutputField {
  name: string;
  desc: string;
  type?: string;  // 可选：字段类型
}

// Converter 类型
export interface Converter {
  type: 'jmespath' | string;
  desc?: string;
  expression?: string;
  output_fields?: ConverterOutputField[];  // 输出字段定义
  [key: string]: any;
}

// Schedule Node 类型
export interface ScheduleNode {
  id: string;
  desc?: string;         // 可选！需要 fallback 机制
  dependencies?: string[];
  selector: Selector;
  operators: Operator[];
  converter?: Converter;
}

// Schedule 类型
export interface Schedule {
  id?: string;
  name?: string;
  desc?: string;
  dependencies?: ScheduleDependencies;
  running_steps?: string[];
  nodes: ScheduleNode[];
}

export interface ScheduleDependencies {
  agent_set: string;
  environment: string;
  logics?: string[];
}

// 用于 React Flow 的扩展类型
export interface ScheduleNodeData extends ScheduleNode {
  // 自动生成的展示用描述
  displayDesc: string;
  // 元数据
  meta: {
    operatorCount: number;
    hasConverter: boolean;
    isStartNode: boolean;  // 无依赖的起始节点
    isEndNode: boolean;    // 无后继的终止节点
  };
  // 节点点击回调
  onNodeClick?: (event: React.MouseEvent, node: Node) => void;
}

// 工具函数：生成 fallback 描述
export function generateNodeDesc(node: ScheduleNode): string {
  if (node.desc) return node.desc;

  // 基于 id 和 selector 生成基本描述
  const selectorDesc = node.selector?.desc ?? `选择 ${node.selector?.type ?? '未知'}`;
  const operatorDesc = node.operators.length > 0
    ? `执行 ${node.operators.length} 个操作`
    : '无操作';

  return `${selectorDesc}，${operatorDesc}`;
}

export function generateOperatorDesc(operator: Operator): string {
  if (operator.desc) return operator.desc;

  // 基于 type 生成描述
  switch (operator.type) {
    case 'instruct':
      return `指示智能体：${operator.instruction?.slice(0, 50)}...`;
    case 'interview':
      return '执行问卷调查';
    case 'behavior':
      return `执行行为：${operator.name}`;
    case 'rule':
      return `应用规则：${operator.name}`;
    default:
      return `执行 ${operator.type} 操作`;
  }
}
