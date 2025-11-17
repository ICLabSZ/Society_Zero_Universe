import { useState, useEffect, useRef } from 'react';
import { FrontendExperiment } from "../../../lib/adapters/types";
import { NodeObject, LinkObject } from './types';
import { transformDataForNetworkStructure } from './utils';
import fastDeepEqual from 'fast-deep-equal';

// 帮助类型，处理 ForceGraph 中的链接端点，可能是字符串或对象
interface LinkEndpoint {
  id?: string;
  [key: string]: any;
}

/**
 * 创建一个纯粹的数据对象用于比较，忽略库内部生成的临时属性
 */
const getPureData = (data: { nodes: NodeObject[], links: LinkObject[] }) => {
  const pureNodes = data.nodes.map(node => ({
    id: node.id,
    name: node.name,
    group: node.group,
    size: node.size,
    color: node.color,
  }));

  const pureLinks = data.links.map(link => {
    // 处理 source 和 target 可能是字符串或对象的情况
    const source = typeof link.source === 'object' && link.source !== null ?
      (link.source as LinkEndpoint).id : link.source;

    const target = typeof link.target === 'object' && link.target !== null ?
      (link.target as LinkEndpoint).id : link.target;

    return {
      source,
      target,
      value: link.value,
      color: link.color,
    };
  });

  return { nodes: pureNodes, links: pureLinks };
};

/**
 * 自定义Hook，提供稳定的图数据引用，仅当数据真正变化时才更新引用
 * 这样可以防止不必要的图重排，改善性能和用户体验
 */
export const useStableGraphData = (experiment: FrontendExperiment, currentTick: number) => {
  // 存储上一次计算的稳定图数据
  const [stableGraphData, setStableGraphData] = useState<{ nodes: NodeObject[], links: LinkObject[] }>({ nodes: [], links: [] });

  // 存储上一次的纯数据，用于比较
  const lastPureDataRef = useRef<ReturnType<typeof getPureData> | null>(null);

  // 用于存储以前看到的node/link对象
  const nodesMapRef = useRef<Map<string, NodeObject>>(new Map());

  useEffect(() => {
    // 通过原始转换获取新的图数据
    const newGraphData = transformDataForNetworkStructure(experiment, currentTick);

    // 创建新的稳定数据，尽可能保持引用稳定
    const stableNodes: NodeObject[] = [];
    const newNodesMap = new Map<string, NodeObject>();

    // 处理节点：尽可能复用已存在节点的引用
    newGraphData.nodes.forEach(newNode => {
      const existingNode = nodesMapRef.current.get(newNode.id);

      if (existingNode) {
        // 节点已存在，只更新属性，保持引用不变
        Object.assign(existingNode, newNode);
        stableNodes.push(existingNode);
        newNodesMap.set(newNode.id, existingNode);
      } else {
        // 新节点，添加到结果中
        stableNodes.push(newNode);
        newNodesMap.set(newNode.id, newNode);
      }
    });

    // 更新引用缓存
    nodesMapRef.current = newNodesMap;

    // 处理链接：确保链接引用源节点和目标节点对象
    const stableLinks: LinkObject[] = newGraphData.links.map(link => {
      return {
        source: link.source,
        target: link.target
      };
    });

    // 准备要返回的新图数据
    const newStableGraphData = { nodes: stableNodes, links: stableLinks };

    // 提取纯数据进行比较，忽略 ForceGraph 内部生成的属性如 __indexColor
    const newPureData = getPureData(newStableGraphData);

    // 如果纯数据发生了变化，或是第一次加载，更新状态
    if (!lastPureDataRef.current || !fastDeepEqual(newPureData, lastPureDataRef.current)) {
      console.log("图数据真正发生了变化", newPureData, lastPureDataRef.current);
      setStableGraphData(newStableGraphData);
      lastPureDataRef.current = newPureData;
    }
  }, [experiment, currentTick]);

  return stableGraphData;
};