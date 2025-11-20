"use client"

import { useMemo } from 'react';
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  Node,
  Edge,
  ReactFlowProvider,
  Panel,
} from 'reactflow';
import dagre from 'dagre';
import 'reactflow/dist/style.css';

import { ScheduleNode } from './ScheduleNode';
import { convertScheduleToFlow, estimateNodeHeight } from '@/app/dashboard/pro/lib/schedule/schedule-to-flow';
import type { Schedule } from '@/app/dashboard/pro/lib/schedule/types';
import { Workflow } from 'lucide-react';

const nodeTypes = {
  scheduleNode: ScheduleNode,
};

/**
 * 使用 Dagre 进行自动布局
 */
function getLayoutedElements(nodes: Node[], edges: Edge[]) {
  const dagreGraph = new dagre.graphlib.Graph();
  dagreGraph.setDefaultEdgeLabel(() => ({}));
  dagreGraph.setGraph({
    rankdir: 'LR',        // 从左到右布局
    nodesep: 80,          // 节点垂直间距
    ranksep: 150,         // 层级水平间距
    marginx: 40,
    marginy: 40,
  });

  nodes.forEach((node) => {
    const height = estimateNodeHeight(node.data);
    dagreGraph.setNode(node.id, { width: 320, height });
  });

  edges.forEach((edge) => {
    dagreGraph.setEdge(edge.source, edge.target);
  });

  dagre.layout(dagreGraph);

  const layoutedNodes = nodes.map((node) => {
    const nodeWithPosition = dagreGraph.node(node.id);
    return {
      ...node,
      position: {
        x: nodeWithPosition.x - 160,  // 中心对齐
        y: nodeWithPosition.y - estimateNodeHeight(node.data) / 2,
      },
    };
  });

  return { nodes: layoutedNodes, edges };
}

interface ScheduleCanvasProps {
  schedule?: Schedule;
  onNodeClick?: (event: React.MouseEvent, node: Node) => void;
}

export function ScheduleCanvas({ schedule, onNodeClick }: ScheduleCanvasProps) {
  // 如果没有schedule，显示空状态
  if (!schedule) {
    return (
			<div className="flex h-full items-center justify-center">
				<div className="flex flex-col items-center text-center p-8 max-w-md space-y-6">
				<div className="text-muted-foreground/50">
					<Workflow size={64} />
				</div>
				<div className="space-y-2">
					<h2 className="text-xl font-semibold">暂无可用模拟空间</h2>
					<p className="text-muted-foreground text-sm">
					与AI沟通一下吧
					</p>
				</div>
				</div>
			</div>
    );
  }

  // 如果实验流程为空（没有节点），显示空实验流程状态
  if (!schedule.nodes || schedule.nodes.length === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-muted/20">
        <div className="text-center space-y-3">
          <div className="text-muted-foreground text-lg">
            空实验流程
          </div>
          <div className="text-muted-foreground/60 text-sm">
            实验流程 "{schedule.name}" 没有节点，请添加节点以开始构建
          </div>
        </div>
      </div>
    );
  }

  const { nodes: initialNodes, edges: initialEdges } = useMemo(
    () => convertScheduleToFlow(schedule, onNodeClick),
    [schedule, onNodeClick]
  );

  const { nodes, edges } = useMemo(
    () => getLayoutedElements(initialNodes, initialEdges),
    [initialNodes, initialEdges]
  );

  
  return (
    <div className="w-full h-full bg-slate-50/50" style={{ height: '600px', width: '100%', minHeight: '400px' }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        minZoom={0.1}
        maxZoom={2}
        defaultViewport={{ x: 0, y: 0, zoom: 0.8 }}
        style={{ width: '100%', height: '100%', background: '#f8fafc' }}
      >
        <Background color="#e2e8f0" gap={20} />
        <Controls />
        <MiniMap
          nodeColor={(node) => {
            if (node.data?.meta?.isStartNode) return '#22c55e';
            if (node.data?.meta?.hasConverter) return '#3b82f6';
            return '#94a3b8';
          }}
          maskColor="rgb(240, 240, 240, 0.6)"
        />
        <Panel position="top-left" className="bg-white/90 backdrop-blur p-3 rounded-md shadow-md border">
          <div className="text-sm font-semibold">{schedule.name || 'Schedule 可视化'}</div>
          <div className="text-xs text-muted-foreground mt-1">
            {schedule.nodes.length} 个环节
          </div>
        </Panel>
      </ReactFlow>
    </div>
  );
}

/**
 * 带 Provider 的画布组件
 */
export function ScheduleCanvasWithProvider(props: ScheduleCanvasProps) {
  return (
    <ReactFlowProvider>
      <ScheduleCanvas {...props} />
    </ReactFlowProvider>
  );
}
