import { StructureUIConfig } from './types';

// 定义一个映射，将structureType映射到其配置的动态导入
const configRegistry: Record<string, () => Promise<{ [key: string]: StructureUIConfig }>> = {
  'Network': () => import('./network-structure/config'),
  'Plain': () => import('./plain-structure/config'),
  // 'City': () => import('./city-structure/config'), // 未来可以为City也添加配置
};

// 加载并返回指定structureType的UI配置
export const getStructureUIConfig = async (type: string | undefined): Promise<StructureUIConfig | null> => {
  if (!type) return null;

  const loadConfig = configRegistry[type];
  if (!loadConfig) {
    console.log(`No UI config found for structure type "${type}"`);
    return null; // 没有找到该类型的配置
  }
  try {
    // 动态导入模块，并找到导出的配置对象
    const module = await loadConfig();
    const config = Object.values(module).find(
      (exported) => typeof exported === 'object' && exported !== null && ('controlBarItems' in exported || 'modals' in exported || 'detailPanelTabs' in exported)
    );
    return config as StructureUIConfig || null;
  } catch (error) {
    console.error(`Error loading UI config for structure type "${type}":`, error);
    return null;
  }
};