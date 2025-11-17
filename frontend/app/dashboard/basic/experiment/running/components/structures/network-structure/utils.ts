import { FrontendExperiment, FrontendActor } from "@/app/dashboard/basic/experiment/running/lib/adapters/types";
import { NodeObject, LinkObject } from "./types";

/**
 * 将后端的实验和tick数据转换为前端网络图所需的数据格式
 * @param experiment - 完整的实验对象
 * @param currentTick - 当前的tick
 * @returns { nodes, links } - 可直接用于 react-force-graph 的数据
 */
export const transformDataForNetworkStructure = (
  experiment: FrontendExperiment,
  currentTick: number
): { nodes: NodeObject[]; links: LinkObject[] } => {
  if (!experiment) return { nodes: [], links: [] };

  const currentTickData = experiment.ticks?.find(t => t.number === currentTick);
  if (!currentTickData || !currentTickData.structure) {
    return { nodes: [], links: [] };
  }

  // 1. 从 structure 数据中获取网络图
  const graph = currentTickData.structure.graph || {};

  // 2. 创建节点数组
  const nodes: NodeObject[] = [];

  if (experiment.actors) {
    experiment.actors.forEach((actor: FrontendActor) => {
      nodes.push({
        id: actor.id,
        name: actor.name || actor.id,
        group: actor.params?.group || 0, // 社区/分组
        size: 5,
        color: getColorForGroup(actor.params?.group || 0)
      });
    });
  }

  // 创建一个 Set 用于快速查找存在的节点ID
  const existingNodeIds = new Set(nodes.map(n => n.id));

  // 3. 创建边数组
  const links: LinkObject[] = [];

  // 从图中提取边数据
  Object.entries(graph).forEach(([sourceId, targets]) => {
    if (Array.isArray(targets)) {
      targets.forEach(targetId => {
        // 确保源节点和目标节点都存在
        if (existingNodeIds.has(sourceId) && existingNodeIds.has(targetId.toString())) {
          links.push({
            source: sourceId,
            target: targetId.toString(), // 确保目标ID是字符串
          });
        }
      });
    }
  });

  return { nodes, links };
};

/**
 * 根据分组ID生成一致的颜色
 */
const getColorForGroup = (groupId: number): string => {
  const colors = [
    '#4285F4', // 蓝色
    '#EA4335', // 红色
    '#FBBC05', // 黄色
    '#34A853', // 绿色
    '#FF6D01', // 橙色
    '#46BDC6', // 青色
    '#7B1FA2', // 紫色
    '#C2185B', // 粉色
    '#5D4037', // 棕色
    '#607D8B'  // 蓝灰色
  ];

  return colors[groupId % colors.length];
};