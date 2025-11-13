/** @format */

"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createTwoFilesPatch } from "diff"
import { useCurrentProject } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { useResourceProcess } from "@/app/dashboard/pro/components/contexts/resource-process-context"
import { createLogicsAPI } from "@/app/dashboard/pro/lib/api/logics-api"
import { createInteractiveAPI, type InjectLogicContextPayload } from "@/app/dashboard/pro/lib/api/interactive-api"
import type {
	LogicKind,
	LogicModuleDetail,
	LogicModuleSummary,
} from "@/app/dashboard/pro/types/logics"

interface CreateLogicFunctionInput {
	moduleName: string
	logicKind: LogicKind
	functionName: string
	parameters: string
	isAsync: boolean
	displayName?: string
	description?: string
	docstring?: string
	body?: string
	tags?: string[]
	targetEnvType?: string[]
	targetAgentType?: string[]
}

type CreateLogicModuleInput = {
	moduleName: string
	code: string
	displayName?: string
	description?: string
	tags?: string[]
	author?: string
	version?: string
}

type DuplicateLogicModuleInput = {
	sourceModuleName: string
	moduleName: string
	displayName?: string
	description?: string
	tags?: string[]
	author?: string
	version?: string
}

const DEFAULT_SIGNATURE_BY_KIND: Record<LogicKind, string> = {
	rule: "env",
	behavior: "agent, env",
	action: "agent, env",
	fov: "agent, env",
	selector: "agents, env",
}

function escapePythonString(value: string): string {
	return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
}

function normalizeListLiteral(items: string[]): string {
	if (items.length === 0) return "[]"
	const quoted = items.map((item) => `"${escapePythonString(item)}"`)
	return `[${quoted.join(", ")}]`
}

function indentBlock(block: string, indent = "    "): string {
	const lines = block.split(/\r?\n/)
	const hasContent = lines.some((line) => line.trim().length > 0)
	if (!hasContent) {
		return `${indent}pass`
	}
	return lines
		.map((line) => {
			if (line.trim().length === 0) {
				return indent
			}
			return `${indent}${line}`
		})
		.join("\n")
}

function buildLogicFunctionSnippet(options: CreateLogicFunctionInput): string {
	const {
		logicKind,
		functionName,
		parameters,
		displayName,
		description,
		docstring,
		tags,
		targetEnvType,
		targetAgentType,
		isAsync,
		body,
	} = options

	const decoratorArgs: string[] = []
	const nameValue = displayName && displayName.trim().length > 0 ? displayName.trim() : functionName
	decoratorArgs.push(`name="${escapePythonString(nameValue)}"`)
	if (description && description.trim().length > 0) {
		decoratorArgs.push(`description="${escapePythonString(description.trim())}"`)
	}
	if (Array.isArray(tags) && tags.length > 0) {
		decoratorArgs.push(`tags=${normalizeListLiteral(tags)}`)
	}
	if (targetEnvType && targetEnvType.length > 0) {
		decoratorArgs.push(
			targetEnvType.length === 1
				? `target_env_type="${escapePythonString(targetEnvType[0])}"`
				: `target_env_type=${normalizeListLiteral(targetEnvType)}`,
		)
	}
	if (logicKind === "behavior" && targetAgentType && targetAgentType.length > 0) {
		decoratorArgs.push(
			targetAgentType.length === 1
				? `target_agent_type="${escapePythonString(targetAgentType[0])}"`
				: `target_agent_type=${normalizeListLiteral(targetAgentType)}`,
		)
	}

	const decoratorLine = `@logic.${logicKind}(${decoratorArgs.join(", ")})`
	const signatureDefaults = DEFAULT_SIGNATURE_BY_KIND[logicKind] ?? "env"
	const signatureLine = `${isAsync ? "async " : ""}def ${functionName}(${parameters || signatureDefaults}):`

	const bodyContent = body && body.trim().length > 0 ? body : "return True"
	const doc = docstring && docstring.trim().length > 0 ? docstring.trim() : ""
	let docstringBlock = ""
	if (doc) {
		const safeDoc = doc.replace(/"""/g, '\\"\\"\\"')
		docstringBlock = `    """${safeDoc}"""\n`
	}

	const indentedBody = indentBlock(bodyContent)
	return `${decoratorLine}\n${signatureLine}\n${docstringBlock}${indentedBody}\n`
}

function buildUnifiedDiff(moduleName: string, oldCode: string, newCode: string): string | null {
	if (oldCode === newCode) return null
	const fileName = `${moduleName}.py`
	const patch = createTwoFilesPatch(fileName, fileName, oldCode, newCode, "", "", { context: 3 })
	const transformed = patch
		.split("\n")
		.map((line: string) => {
			if (line.startsWith("--- ")) {
				return `--- ${fileName}`
			}
			if (line.startsWith("+++ ")) {
				return `+++ ${fileName}`
			}
			return line
		})
		.filter((line: string) => {
			if (!line) return true
			if (line.startsWith("diff --git")) return false
			if (line.startsWith("index ")) return false
			if (line.startsWith("new file mode")) return false
			if (line.startsWith("deleted file mode")) return false
			return true
		})
		.join("\n")
		.trim()
	return transformed.length > 0 ? `${transformed}\n` : null
}

function buildMagicContextPayload(module: LogicModuleDetail): InjectLogicContextPayload {
	return {
		moduleName: module.moduleName,
		metadata: {
			displayName: module.metadata.displayName,
			description: module.metadata.description,
			tags: [...module.metadata.tags],
			author: module.metadata.author,
			version: module.metadata.version,
		},
		functions: module.functions.map((fn) => ({
			funcName: fn.funcName,
			logicKind: fn.logicKind,
			name: fn.name,
			description: fn.description,
			docstring: fn.docstring,
			tags: [...fn.tags],
			parameters: fn.parameters
				.filter((param) => !param.isInjected)
				.map((param) => ({
					name: param.name,
					type: param.type,
					optional: param.optional,
					default: param.default,
					description: param.description,
				})),
			targetEnvType: Array.isArray(fn.targetEnvType)
				? [...fn.targetEnvType]
				: fn.targetEnvType,
			targetAgentType: Array.isArray(fn.targetAgentType)
				? [...fn.targetAgentType]
				: fn.targetAgentType,
			isAsync: Boolean(fn.isAsync),
		})),
		code: module.code,
	}
}

export function useLogicsState() {
	const { projectId } = useCurrentProject()
	const api = useMemo(() => createLogicsAPI(projectId), [projectId])
	const interactiveApi = useMemo(() => createInteractiveAPI(projectId), [projectId])
	const { lastCompleted } = useResourceProcess("logics")
	const lastProcessedTimestamp = useRef<number | undefined>()

	const [modules, setModules] = useState<LogicModuleSummary[]>([])
	const [currentModule, setCurrentModule] = useState<LogicModuleDetail | null>(null)
	const [isLoading, setIsLoading] = useState(false)
	const [error, setError] = useState<Error | null>(null)

	const loadModules = useCallback(async () => {
		setIsLoading(true)
		setError(null)
		try {
			const items = await api.listModules()
			setModules(items)
		} catch (err) {
			console.error("Failed to load logics modules", err)
			setError(err instanceof Error ? err : new Error("加载 Logic 模块失败"))
		} finally {
			setIsLoading(false)
		}
	}, [api])

	const selectModule = useCallback(
		async (moduleName: string) => {
			setIsLoading(true)
			setError(null)
			try {
				const detail = await api.getModule(moduleName)
				setCurrentModule(detail)
				return detail
			} catch (err) {
				console.error("Failed to fetch logic module", err)
				setError(err instanceof Error ? err : new Error("获取 Logic 模块失败"))
				throw err
			} finally {
				setIsLoading(false)
			}
		},
		[api],
	)

	const createModule = useCallback(
		async (options: CreateLogicModuleInput) => {
			setIsLoading(true)
			setError(null)
			try {
				const detail = await api.createModule(options)
				setCurrentModule(detail)
				await loadModules()
				return detail
			} catch (err) {
				console.error("Failed to create logic module", err)
				setError(err instanceof Error ? err : new Error("创建 Logic 模块失败"))
				throw err
			} finally {
				setIsLoading(false)
			}
		},
		[api, loadModules],
	)

	const createFunction = useCallback(
		async (options: CreateLogicFunctionInput) => {
			setIsLoading(true)
			setError(null)
			try {
				const shouldFetch = currentModule?.moduleName !== options.moduleName
				const baseDetail = shouldFetch ? await api.getModule(options.moduleName) : currentModule
				if (!baseDetail) {
					throw new Error("当前 Logic 模块未加载")
				}
				const snippet = buildLogicFunctionSnippet(options)
				const originalCode = baseDetail.code ?? ""
				const trimmed = originalCode.trimEnd()
				const separator = trimmed.length > 0 ? "\n\n" : ""
				const newCode = `${trimmed}${separator}${snippet}`.trimEnd() + "\n"
				const patch = buildUnifiedDiff(options.moduleName, originalCode, newCode)
				if (!patch) {
					throw new Error("未检测到任何源码变更")
				}
				const detail = await api.updateModuleSource(options.moduleName, patch)
				setCurrentModule(detail)
				await loadModules()
				return detail
			} catch (err) {
				console.error("Failed to append logic function", err)
				setError(err instanceof Error ? err : new Error("新增 Logic 函数失败"))
				throw err
			} finally {
				setIsLoading(false)
			}
		},
		[api, currentModule, loadModules],
	)

	const updateModuleSource = useCallback(
		async (moduleName: string, oldCode: string, newCode: string) => {
			const patch = buildUnifiedDiff(moduleName, oldCode, newCode)
			if (!patch) {
				return currentModule
			}
			setIsLoading(true)
			setError(null)
			try {
				const detail = await api.updateModuleSource(moduleName, patch)
				setCurrentModule(detail)
				await loadModules()
				return detail
			} catch (err) {
				console.error("Failed to update logic module", err)
				setError(err instanceof Error ? err : new Error("更新 Logic 模块失败"))
				throw err
			} finally {
				setIsLoading(false)
			}
		},
		[api, currentModule, loadModules],
	)

	const updateModuleMetadata = useCallback(
		async (
			moduleName: string,
			payload: Partial<{
				displayName: string
				description: string
				tags: string[]
				author: string
				version: string
			}>,
		) => {
			setIsLoading(true)
			setError(null)
			try {
				const detail = await api.updateModuleMetadata(moduleName, payload)
				setCurrentModule(detail)
				await loadModules()
				return detail
			} catch (err) {
				console.error("Failed to update logic metadata", err)
				setError(err instanceof Error ? err : new Error("更新 Logic 元数据失败"))
				throw err
			} finally {
				setIsLoading(false)
			}
		},
		[api, loadModules],
	)

	const deleteModule = useCallback(
		async (moduleName: string) => {
			setIsLoading(true)
			setError(null)
			try {
				await api.deleteModule(moduleName)
				setModules((prev) => prev.filter((item) => item.moduleName !== moduleName))
				setCurrentModule((prev) => (prev?.moduleName === moduleName ? null : prev))
			} catch (err) {
				console.error("Failed to delete logic module", err)
				setError(err instanceof Error ? err : new Error("删除 Logic 模块失败"))
				throw err
			} finally {
				setIsLoading(false)
			}
		},
		[api],
	)

	const duplicateModule = useCallback(
		async (options: DuplicateLogicModuleInput) => {
			setIsLoading(true)
			setError(null)
			try {
				const { sourceModuleName, moduleName, ...rest } = options
				const sourceDetail =
					currentModule && currentModule.moduleName === sourceModuleName
						? currentModule
						: await api.getModule(sourceModuleName)
				const detail = await api.createModule({
					moduleName,
					code: sourceDetail.code,
					displayName: rest.displayName ?? sourceDetail.metadata.displayName,
					description: rest.description ?? sourceDetail.metadata.description,
					tags: rest.tags ?? sourceDetail.metadata.tags,
					author: rest.author ?? sourceDetail.metadata.author,
					version: rest.version ?? sourceDetail.metadata.version,
				})
				setCurrentModule(detail)
				await loadModules()
				return detail
			} catch (err) {
				console.error("Failed to duplicate logic module", err)
				setError(err instanceof Error ? err : new Error("复制 Logic 模块失败"))
				throw err
			} finally {
				setIsLoading(false)
			}
		},
		[api, currentModule, loadModules],
	)

	useEffect(() => {
		void loadModules()
	}, [loadModules])

	useEffect(() => {
		if (lastCompleted && lastCompleted.timestamp > (lastProcessedTimestamp.current ?? 0)) {
			console.log("Detected new completed logic asset, reloading modules...")
			loadModules()
			lastProcessedTimestamp.current = lastCompleted.timestamp
		}
	}, [lastCompleted, loadModules])

	const injectMagicContext = useCallback(
		async (module: LogicModuleDetail) => {
			try {
				await interactiveApi.injectLogicContext(buildMagicContextPayload(module))
			} catch (err) {
				console.error("Failed to inject logic context", err)
				throw err
			}
		},
		[interactiveApi],
	)

	return {
		modules,
		currentModule,
		isLoading,
		error,
		loadModules,
		selectModule,
		createModule,
		updateModuleSource,
		updateModuleMetadata,
		deleteModule,
		createFunction,
		duplicateModule,
		setCurrentModule,
		injectMagicContext,
	}
}
