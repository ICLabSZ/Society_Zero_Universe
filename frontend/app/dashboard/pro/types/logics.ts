/** @format */

export type LogicKind = "rule" | "behavior" | "action" | "fov" | "selector"

export interface LogicModuleSummary {
	moduleName: string
	displayName: string
	description: string
	tags: string[]
	logicKinds: LogicKind[]
	functionsCount: number
	updatedAt?: string
	hasDivergence: boolean
}

export interface LogicParameter {
	name: string
	type: string
	kind: "positional_only" | "positional_or_keyword" | "var_positional" | "keyword_only" | "var_keyword"
	optional: boolean
	description?: string
	default?: unknown
	isInjected?: boolean
	injectionProvider?: string
}

export interface LogicFunction {
	funcName: string
	logicKind: LogicKind
	name: string
	description: string
	docstring?: string
	tags: string[]
	author?: string
	version?: string
	targetEnvType?: string | string[]
	targetAgentType?: string | string[]
	parameters: LogicParameter[]
	startLine?: number
	endLine?: number
	isAsync?: boolean
	source?: string
}

export interface LogicModuleDetail {
	moduleName: string
	code: string
	metadata: {
		displayName: string
		description: string
		tags: string[]
		author?: string
		version?: string
	}
	functions: LogicFunction[]
	generatedAt?: string
	metaMtime?: string
	sourceMtime?: string
	metaSource?: string
	hasDivergence: boolean
}
