import apiClient, { apiPrefix } from "@/app/dashboard/pro/lib/api-client"

export interface ModelSummary {
	modelId: string
	name: string
	type: string
	baseUrl: string
	model: string
	concurrency?: number | null
	timeout?: number | null
	metadata: Record<string, unknown>
	hasApiKey: boolean
	apiKey?: string | null
}

export interface ModelUpsertPayload {
	modelId?: string
	name: string
	baseUrl: string
	model: string
	apiKey?: string | null
	concurrency?: number | null
	timeout?: number | null
	providerType?: string
	apiVersion?: string | null
	deploymentName?: string | null
}

function transformSummary(raw: any): ModelSummary {
	// 支持新格式（嵌套）和旧格式（扁平）
	const config = raw.config || {}
	return {
		modelId: raw.model_id,
		name: raw.name,
		type: raw.type,
		baseUrl: config.base_url || raw.base_url,
		model: config.model || raw.model,
		concurrency: config.concurrency ?? raw.concurrency ?? null,
		timeout: config.timeout ?? raw.timeout ?? null,
		metadata: config.metadata ?? raw.metadata ?? {},
		hasApiKey: Boolean(raw.has_api_key),
	}
}

export async function listModels(): Promise<ModelSummary[]> {
	const resp = await apiClient.get(`${apiPrefix}/models`)
	const data = Array.isArray(resp.data) ? resp.data : []
	return data.map(transformSummary)
}

export async function createModel(payload: ModelUpsertPayload): Promise<ModelSummary> {
	const resp = await apiClient.post(`${apiPrefix}/models`, toApiPayload(payload))
	return transformSummary(resp.data)
}

export async function updateModel(
	modelId: string,
	payload: ModelUpsertPayload,
): Promise<ModelSummary> {
	const resp = await apiClient.put(`${apiPrefix}/models/${encodeURIComponent(modelId)}`, toApiPayload(payload))
	return transformSummary(resp.data)
}

export async function deleteModel(modelId: string): Promise<void> {
	await apiClient.delete(`${apiPrefix}/models/${encodeURIComponent(modelId)}`)
}

function toApiPayload(payload: ModelUpsertPayload) {
	const apiPayload: any = {
		model_id: payload.modelId,
		name: payload.name,
		base_url: payload.baseUrl,
		model: payload.model,
		// 明确处理API Key：undefined表示不更新，null表示清除，其他值表示设置
		api_key: payload.apiKey === null ? null : payload.apiKey,
		concurrency: payload.concurrency,
		timeout: payload.timeout,
	}

	// Azure特定字段
	if (payload.providerType) {
		apiPayload.provider_type = payload.providerType
	}
	if (payload.apiVersion) {
		apiPayload.api_version = payload.apiVersion
	}
	if (payload.deploymentName) {
		apiPayload.deployment_name = payload.deploymentName
	}

	return apiPayload
}