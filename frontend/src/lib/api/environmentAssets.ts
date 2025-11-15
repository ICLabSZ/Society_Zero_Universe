/** @format */

import apiClient, { apiPrefix } from "@/app/dashboard/pro/lib/api-client"
import type {
  EnvAssetSummary,
  EnvAssetDetail,
  EnvAssetsListResponse,
  EnvAssetGetResponse,
  EnvAssetCreateResponse,
  EnvAssetUpdateResponse,
} from "@/src/types/environments"
import type { PatchOperation } from "@/app/dashboard/pro/lib/json-patch-utils"

// 项目内 Environment 资产 CRUD API 客户端

export async function listEnvironments(projectId: string): Promise<EnvAssetSummary[]> {
  const resp = await apiClient.get(`${apiPrefix}/projects/${encodeURIComponent(projectId)}/environments`)
  const data = resp.data as EnvAssetsListResponse
  return data.items || []
}

export async function getEnvironment(projectId: string, name: string): Promise<EnvAssetDetail> {
  const resp = await apiClient.get(`${apiPrefix}/projects/${encodeURIComponent(projectId)}/environments/${encodeURIComponent(name)}`)
  const data = resp.data as EnvAssetGetResponse
  return data.env
}

export interface CreateEnvironmentBody {
  name: string
  type: string
  config: Record<string, any>
  state_schema?: any // 服务端会校验禁止高级特性
  description?: string
  author?: string
  version?: string
  tags?: string[]
}

export async function createEnvironment(
  projectId: string,
  body: CreateEnvironmentBody,
): Promise<EnvAssetSummary> {
  const resp = await apiClient.post(`${apiPrefix}/projects/${encodeURIComponent(projectId)}/environments`, body)
  const data = resp.data as EnvAssetCreateResponse
  return data.summary
}

export interface UpdateEnvironmentBody {
  description?: string
  author?: string
  version?: string
  config: Record<string, any>
  state_schema?: any
  tags?: string[]
}

export async function updateEnvironment(
  projectId: string,
  name: string,
  body: UpdateEnvironmentBody,
): Promise<EnvAssetDetail> {
  const resp = await apiClient.put(`${apiPrefix}/projects/${encodeURIComponent(projectId)}/environments/${encodeURIComponent(name)}`, body)
  const data = resp.data as EnvAssetUpdateResponse
  return data.env
}

export async function deleteEnvironment(projectId: string, identifier: string): Promise<void> {
  await apiClient.delete(`${apiPrefix}/projects/${encodeURIComponent(projectId)}/environments/${encodeURIComponent(identifier)}`)
}

/**
 * 使用 JSON Patch 增量更新环境
 */
export async function patchEnvironment(
  projectId: string,
  name: string,
  patches: PatchOperation[]
): Promise<EnvAssetDetail> {
  const resp = await apiClient.patch(
    `${apiPrefix}/projects/${encodeURIComponent(projectId)}/environments/${encodeURIComponent(name)}`,
    { patches }
  )
  const data = resp.data as EnvAssetUpdateResponse
  return data.env
}

export interface EnvironmentAssetsAPI {
  listEnvironments: () => Promise<EnvAssetSummary[]>
  getEnvironment: (name: string) => Promise<EnvAssetDetail>
  createEnvironment: (body: CreateEnvironmentBody) => Promise<EnvAssetSummary>
  updateEnvironment: (name: string, body: UpdateEnvironmentBody) => Promise<EnvAssetDetail>
  deleteEnvironment: (identifier: string) => Promise<void>
  patchEnvironment: (name: string, patches: PatchOperation[]) => Promise<EnvAssetDetail>
}

/**
 * 组合根调用，基于项目 ID 生成绑定后的环境资产 API
 */
export function createEnvironmentAssetsAPI(projectId: string): EnvironmentAssetsAPI {
  return {
    listEnvironments: () => listEnvironments(projectId),
    getEnvironment: (name: string) => getEnvironment(projectId, name),
    createEnvironment: (body: CreateEnvironmentBody) => createEnvironment(projectId, body),
    updateEnvironment: (name: string, body: UpdateEnvironmentBody) =>
      updateEnvironment(projectId, name, body),
    deleteEnvironment: (identifier: string) => deleteEnvironment(projectId, identifier),
    patchEnvironment: (name: string, patches: PatchOperation[]) =>
      patchEnvironment(projectId, name, patches),
  }
}
