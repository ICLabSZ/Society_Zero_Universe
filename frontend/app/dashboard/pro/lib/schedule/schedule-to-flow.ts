import { Node, Edge } from 'reactflow';
import type { Schedule, ScheduleNodeData } from './types';
import { generateNodeDesc } from './types';
/**
 * 将 Schedule 数据转换为 React Flow 的 nodes 和 edges
 */
export function convertScheduleToFlow(schedule: Schedule, onNodeClick?: (event: React.MouseEvent, node: Node) => void) {
  // 计算终止节点（用于元数据）
  const nodeIds = new Set(schedule.nodes.map(n => n.id));
  const dependentNodes = new Set(
    schedule.nodes.flatMap(n => n.dependencies || [])
  );

  const nodes: Node<ScheduleNodeData>[] = schedule.nodes.map(nodeData => {
    const isStartNode = !nodeData.dependencies || nodeData.dependencies.length === 0;
    const isEndNode = !dependentNodes.has(nodeData.id);

    return {
      id: nodeData.id,
      type: 'scheduleNode',
      data: {
        ...nodeData,
        displayDesc: generateNodeDesc(nodeData),  // 处理缺失的 desc
        meta: {
          operatorCount: nodeData.operators.length,
          hasConverter: !!nodeData.converter,
          isStartNode,
          isEndNode,
        },
        onNodeClick,
      },
      position: { x: 0, y: 0 }, // 初始位置，后续由 Dagre 计算
    };
  });

  const edges: Edge[] = [];
  schedule.nodes.forEach(nodeData => {
    if (nodeData.dependencies) {
      nodeData.dependencies.forEach(depId => {
        edges.push({
          id: `e-${depId}-${nodeData.id}`,
          source: depId,
          target: nodeData.id,
          type: 'smoothstep',
          animated: true,
        });
      });
    }
  });

  return { nodes, edges };
}

/**
 * 估算节点高度（用于 Dagre 布局）
 */
export function estimateNodeHeight(nodeData: ScheduleNodeData): number {
  const baseHeight = 160;  // header + selector
  const operatorHeight = nodeData.operators.length * 50; // 每个 operator 约 50px
  const converterHeight = nodeData.converter ? 80 : 0;
  return Math.max(baseHeight + operatorHeight + converterHeight, 200);
}
