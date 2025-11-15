/** @format */

import apiClient, { apiPrefix } from "@/app/dashboard/pro/lib/api-client"
import type {
  EnvTypesResponse,
  EnvSchemaResponse,
} from "@/src/types/environments"

// 只读类型与Schema API 客户端

export async function listEnvTypes(): Promise<EnvTypesResponse> {
  const resp = await apiClient.get(`${apiPrefix}/environments/types`)
  return resp.data as EnvTypesResponse
}

export async function getEnvSchema(type: string): Promise<EnvSchemaResponse> {
  const resp = await apiClient.get(`${apiPrefix}/environments/${encodeURIComponent(type)}/schema`)
  return resp.data as EnvSchemaResponse
}

export async function listAllEnvSchemas(): Promise<Record<string, EnvSchemaResponse>> {
  const resp = await apiClient.get(`${apiPrefix}/environments/schemas`)
  return resp.data as Record<string, EnvSchemaResponse>
}

export interface EnvironmentsCatalogAPI {
  listTypes: () => Promise<EnvTypesResponse>
  listAllSchemas: () => Promise<Record<string, EnvSchemaResponse>>
  getSchema: (type: string) => Promise<EnvSchemaResponse>
}

export function createEnvironmentsCatalogAPI(): EnvironmentsCatalogAPI {
  return {
    listTypes: () => listEnvTypes(),
    listAllSchemas: () => listAllEnvSchemas(),
    getSchema: (type: string) => getEnvSchema(type),
  }
}
