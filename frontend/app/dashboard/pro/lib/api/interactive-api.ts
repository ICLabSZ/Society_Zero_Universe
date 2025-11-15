/** @format */

import apiClient, { apiPrefix } from "../api-client"
import type { LogicKind } from "@/app/dashboard/pro/types/logics"

export interface LogicParameterContextPayload {
	name: string
	type: string
	optional: boolean
	default?: unknown
	description?: string
}

export interface LogicFunctionContextPayload {
	funcName: string
	logicKind: LogicKind
	name: string
	description?: string
	docstring?: string
	tags: string[]
	parameters: LogicParameterContextPayload[]
	targetEnvType?: string | string[]
	targetAgentType?: string | string[]
	isAsync?: boolean
}

export interface InjectLogicContextPayload {
	moduleName: string
	metadata: {
		displayName: string
		description?: string
		tags: string[]
		author?: string
		version?: string
	}
	functions: LogicFunctionContextPayload[]
	code: string
}

class InteractiveAPI {
	private projectId: string

	constructor(projectId: string) {
		this.projectId = projectId
	}

	async injectLogicContext(payload: InjectLogicContextPayload): Promise<void> {
		await apiClient.post(
			`${apiPrefix}/projects/${this.projectId}/interactive/magic-context/logic`,
			payload,
		)
	}
}

export function createInteractiveAPI(projectId: string): InteractiveAPI {
	return new InteractiveAPI(projectId)
}
