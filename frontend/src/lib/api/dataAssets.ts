/** @format */

import apiClient, { apiPrefix } from "@/app/dashboard/pro/lib/api-client"
import type {
  DataAssetsListResponse,
  DataAssetDetailResponse,
  DataAssetUploadResponse,
  DataAssetDeleteResponse,
  DataAssetUploadRecord,
} from "@/src/types/dataAssets"

export interface DataAssetPreviewParams {
  maxLines?: number
  chunkOffset?: number
  sampleMode?: "head" | "tail" | "random"
}

const encodeProjectId = (projectId: string) => encodeURIComponent(projectId)

const encodeAssetPath = (path: string) =>
  path
    .split("/")
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join("/")

const buildPreviewParams = (params?: DataAssetPreviewParams) => {
  if (!params) return undefined
  const query: Record<string, string | number> = {}
  if (typeof params.maxLines === "number") {
    query.max_lines = params.maxLines
  }
  if (typeof params.chunkOffset === "number" && params.chunkOffset > 0) {
    query.chunk_offset = params.chunkOffset
  }
  if (params.sampleMode) {
    query.sample_mode = params.sampleMode
  }
  return query
}

export async function listDataAssets(projectId: string, path?: string): Promise<DataAssetsListResponse> {
  const resp = await apiClient.get(
    `${apiPrefix}/projects/${encodeProjectId(projectId)}/data/assets`,
    {
      params: path ? { path } : undefined,
    }
  )
  return resp.data as DataAssetsListResponse
}

export async function getDataAsset(
  projectId: string,
  path: string,
  params?: DataAssetPreviewParams,
) {
  const encoded = encodeAssetPath(path)
  const resp = await apiClient.get(
    `${apiPrefix}/projects/${encodeProjectId(projectId)}/data/assets/${encoded}`,
    {
      params: buildPreviewParams(params),
    }
  )
  return resp.data as DataAssetDetailResponse
}

export async function uploadDataAssets(
  projectId: string,
  files: File[],
  directory?: string,
): Promise<DataAssetUploadRecord[]> {
  if (!files.length) {
    return []
  }
  const formData = new FormData()
  files.forEach((file) => formData.append("files", file))
  if (directory) {
    formData.append("directory", directory)
  }
  const resp = await apiClient.post<DataAssetUploadResponse>(
    `${apiPrefix}/projects/${encodeProjectId(projectId)}/data/assets/upload`,
    formData,
    {
      headers: { "Content-Type": "multipart/form-data" },
    }
  )
  return resp.data.uploaded
}

export async function deleteDataAsset(projectId: string, path: string): Promise<void> {
  const encoded = encodeAssetPath(path)
  await apiClient.delete<DataAssetDeleteResponse>(
    `${apiPrefix}/projects/${encodeProjectId(projectId)}/data/assets/${encoded}`
  )
}

export async function downloadDataAsset(projectId: string, path: string): Promise<Blob> {
  const encoded = encodeAssetPath(path)
  const resp = await apiClient.get(
    `${apiPrefix}/projects/${encodeProjectId(projectId)}/data/assets/${encoded}/download`,
    {
      responseType: "blob",
    }
  )
  return resp.data as Blob
}

export interface DataAssetsAPI {
  list: (path?: string) => Promise<DataAssetsListResponse>
  get: (path: string, params?: DataAssetPreviewParams) => Promise<DataAssetDetailResponse>
  upload: (files: File[], directory?: string) => Promise<DataAssetUploadRecord[]>
  delete: (path: string) => Promise<void>
  download: (path: string) => Promise<Blob>
}

export function createDataAssetsAPI(projectId: string): DataAssetsAPI {
  return {
    list: (path?: string) => listDataAssets(projectId, path),
    get: (path: string, params?: DataAssetPreviewParams) => getDataAsset(projectId, path, params),
    upload: (files: File[], directory?: string) => uploadDataAssets(projectId, files, directory),
    delete: (path: string) => deleteDataAsset(projectId, path),
    download: (path: string) => downloadDataAsset(projectId, path),
  }
}
