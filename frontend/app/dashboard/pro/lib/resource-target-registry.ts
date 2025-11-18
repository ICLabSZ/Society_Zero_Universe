/**
 * 资源目标注册表
 * 定义 resource_process_status target 与 UI 的映射关系
 * @format
 */

export type ResourceProcessTarget = "agent_sets" | "environments" | "logics" | "schedules" | string

export interface ResourceTargetUIConfig {
    /** 固定标签页 ID，例如 "agents" */
    tabId: string
    /** 对应视图注册类型 */
    viewType: string
    /** 聚焦事件名称 */
    focusEvent?: string
    /** 高亮事件名称 */
    highlightEvent?: string
}


const registry: Record<ResourceProcessTarget, ResourceTargetUIConfig> = {
	agent_sets: {
		tabId: "project-assets",
		viewType: "ProjectAssets",
		focusEvent: "agents:focus",
		highlightEvent: "agents:highlight",
	},
	environments: {
		tabId: "project-assets",
		viewType: "ProjectAssets",
		focusEvent: "environments:focus",
		highlightEvent: "environments:highlight",
	},
	logics: {
        tabId: "project-assets",
        viewType: "ProjectAssets",
        focusEvent: "logics:focus",
        highlightEvent: "logics:highlight",
    },
    schedules: {
        tabId: "project-assets",
        viewType: "ProjectAssets",
        focusEvent: "schedules:focus",
        highlightEvent: "schedules:highlight",
    },
    experiments: {
        tabId: "experiments",
        viewType: "Experiments",
    },
}

export function getResourceTargetConfig(target: ResourceProcessTarget): ResourceTargetUIConfig | undefined {
    return registry[target]
}

export function registerResourceTarget(target: ResourceProcessTarget, config: ResourceTargetUIConfig) {
    registry[target] = config
}
