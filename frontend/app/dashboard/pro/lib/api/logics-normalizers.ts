/** @format */

import type {
	LogicFunction,
	LogicModuleDetail,
	LogicModuleSummary,
	LogicParameter,
	LogicKind,
} from "@/app/dashboard/pro/types/logics"

const LOGIC_KIND_VALUES: LogicKind[] = ["rule", "behavior", "action", "fov", "selector"]

function toLogicKind(value: unknown): LogicKind | null {
	if (typeof value !== "string") {
		return null
	}
	return LOGIC_KIND_VALUES.find((item) => item === value) ?? null
}

function normalizeTags(value: unknown): string[] {
	if (!Array.isArray(value)) return []
	return value
		.map((item) => (typeof item === "string" ? item : String(item)))
		.map((item) => item.trim())
		.filter((item) => item.length > 0)
}

function normalizeParameter(raw: any): LogicParameter | null {
	if (!raw || typeof raw !== "object") return null
	const name = typeof raw.name === "string" ? raw.name : null
	if (!name) return null
	const kind =
		raw.kind === "positional_only" ||
		raw.kind === "positional_or_keyword" ||
		raw.kind === "var_positional" ||
		raw.kind === "keyword_only" ||
		raw.kind === "var_keyword"
			? (raw.kind as LogicParameter["kind"])
			: "positional_or_keyword"
	const parameter: LogicParameter = {
		name,
		type: typeof raw.type === "string" && raw.type.trim().length > 0 ? raw.type : "Any",
		kind,
		optional: Boolean(raw.optional),
	}
	if (raw.description && typeof raw.description === "string") {
		parameter.description = raw.description
	}
	if (Object.prototype.hasOwnProperty.call(raw, "default")) {
		parameter.default = raw.default
	}
	if (raw.is_injected || raw.isInjected) {
		parameter.isInjected = true
		const provider = raw.injection_provider || raw.injectionProvider
		if (provider) {
			parameter.injectionProvider = String(provider)
		}
	}
	return parameter
}

function normalizeFunction(raw: any): LogicFunction | null {
	if (!raw || typeof raw !== "object") return null
	const funcName = typeof raw.func_name === "string" ? raw.func_name : typeof raw.funcName === "string" ? raw.funcName : null
	if (!funcName) return null
	const logicKind = toLogicKind(raw.logic_kind || raw.logicKind)
	if (!logicKind) return null
	const parametersRaw: unknown[] = Array.isArray(raw.parameters) ? raw.parameters : []
	const parameters = parametersRaw
		.map((item) => normalizeParameter(item))
		.filter((item): item is LogicParameter => Boolean(item))
	const logicFn: LogicFunction = {
		funcName,
		logicKind,
		name: typeof raw.name === "string" && raw.name.trim().length > 0 ? raw.name : funcName,
		description: typeof raw.description === "string" ? raw.description : "",
		docstring: typeof raw.docstring === "string" ? raw.docstring : undefined,
		tags: normalizeTags(raw.tags),
		parameters,
	}
	if (typeof raw.author === "string" && raw.author.trim()) {
		logicFn.author = raw.author
	}
	if (typeof raw.version === "string" && raw.version.trim()) {
		logicFn.version = raw.version
	}
	if (raw.target_env_type) {
		logicFn.targetEnvType = raw.target_env_type
	}
	if (raw.target_agent_type) {
		logicFn.targetAgentType = raw.target_agent_type
	}
	const startLine = typeof raw.start_line === "number" ? raw.start_line : typeof raw.startLine === "number" ? raw.startLine : null
	if (startLine !== null) {
		logicFn.startLine = startLine
	}
	const endLine = typeof raw.end_line === "number" ? raw.end_line : typeof raw.endLine === "number" ? raw.endLine : null
	if (endLine !== null) {
		logicFn.endLine = endLine
	}
	const isAsync = raw.is_async ?? raw.isAsync
	if (typeof isAsync === "boolean") {
		logicFn.isAsync = isAsync
	}
	if (typeof raw.source === "string" && raw.source.trim().length > 0) {
		logicFn.source = raw.source
	}
	return logicFn
}

export function normalizeLogicModuleSummary(raw: any): LogicModuleSummary | null {
	if (!raw || typeof raw !== "object") return null
	const moduleName =
		typeof raw.module_name === "string"
			? raw.module_name
			: typeof raw.moduleName === "string"
			? raw.moduleName
			: null
	if (!moduleName) return null
	const logicKinds = Array.isArray(raw.logic_kinds)
		? raw.logic_kinds
			.map((item: unknown) => toLogicKind(item))
			.filter((item): item is LogicKind => item !== null)
		: []
	return {
		moduleName,
		displayName:
			typeof raw.display_name === "string"
				? raw.display_name
				: typeof raw.displayName === "string"
				? raw.displayName
				: moduleName,
		description: typeof raw.description === "string" ? raw.description : "",
		tags: normalizeTags(raw.tags),
		logicKinds,
		functionsCount:
			typeof raw.functions_count === "number"
				? raw.functions_count
				: typeof raw.functionsCount === "number"
				? raw.functionsCount
				: 0,
		updatedAt:
			typeof raw.updated_at === "string"
				? raw.updated_at
				: typeof raw.updatedAt === "string"
				? raw.updatedAt
				: undefined,
		hasDivergence: Boolean(raw.has_divergence ?? raw.hasDivergence),
	}
}

export function normalizeLogicModuleDetail(raw: any): LogicModuleDetail | null {
	if (!raw || typeof raw !== "object") return null
	const module = raw.module ?? raw
	const moduleName =
		typeof module.module_name === "string"
			? module.module_name
			: typeof module.moduleName === "string"
			? module.moduleName
			: null
	if (!moduleName) return null
	const metadataRaw = module.metadata && typeof module.metadata === "object" ? module.metadata : {}
	const functionsRaw: unknown[] = Array.isArray(module.functions) ? module.functions : []
	const functions = functionsRaw
		.map((item) => normalizeFunction(item))
		.filter((item): item is LogicFunction => Boolean(item))
	return {
		moduleName,
		code: typeof module.code === "string" ? module.code : "",
		metadata: {
			displayName:
				typeof metadataRaw.display_name === "string"
					? metadataRaw.display_name
					: typeof metadataRaw.displayName === "string"
					? metadataRaw.displayName
					: moduleName,
			description:
				typeof metadataRaw.description === "string"
					? metadataRaw.description
					: "",
			tags: normalizeTags(metadataRaw.tags),
			author:
				typeof metadataRaw.author === "string" && metadataRaw.author.trim()
					? metadataRaw.author
					: undefined,
			version:
				typeof metadataRaw.version === "string" && metadataRaw.version.trim()
					? metadataRaw.version
					: undefined,
		},
		functions,
		generatedAt:
			typeof module.generated_at === "string"
				? module.generated_at
				: undefined,
		metaMtime:
			typeof module.meta_mtime === "string"
				? module.meta_mtime
				: undefined,
		sourceMtime:
			typeof module.source_mtime === "string"
				? module.source_mtime
				: undefined,
		metaSource:
			typeof module.meta_source === "string"
				? module.meta_source
				: undefined,
		hasDivergence: Boolean(module.has_divergence ?? module.hasDivergence),
	}
}
