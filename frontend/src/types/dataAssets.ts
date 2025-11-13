/** @format */

export type DataAssetKind = "file" | "directory" | "missing"

export interface DataAssetEntry {
  name: string
  path: string
  kind: DataAssetKind
  size: number | null
  updated_at?: string | null
  uploaded_at?: string | null
  original_name?: string | null
  stored_name?: string | null
  md5?: string | null
  relative_path?: string
  children_count?: number
  preview_available?: boolean
}

export interface DataAssetsListResponse {
  kind: "data_assets"
  path: string
  exists: boolean
  entries: DataAssetEntry[]
}

export interface DataAssetPreviewMeta {
  content_format?: string
  lines_read?: number
  total_lines?: number
  start_line?: number
  max_lines?: number
  chunk_offset?: number
  sample_mode?: string
  is_truncated?: boolean
  encoding?: string
  columns?: string[]
  char_truncated?: boolean
  message?: string
}

export interface DataAssetPreview {
  path: string
  exists: boolean
  kind: "file" | "missing" | "directory"
  size: number
  content: string
  meta: DataAssetPreviewMeta
}

export interface DataAssetDetail {
  path: string
  exists: boolean
  kind: DataAssetKind
  size?: number | null
  metadata?: Record<string, unknown> | null
  preview?: DataAssetPreview
  entries?: DataAssetEntry[]
}

export interface DataAssetUploadRecord {
  original_name: string
  stored_name: string
  path: string
  relative_path: string
  directory: string
  size: number
  md5: string
  uploaded_at: string
}

export interface DataAssetUploadResponse {
  kind: "data_assets"
  uploaded: DataAssetUploadRecord[]
}

export interface DataAssetDeleteResponse {
  kind: "data_asset"
  result: {
    deleted: boolean
    path: string
    kind: DataAssetKind
  }
}

export interface DataAssetDetailResponse {
  kind: "data_asset"
  asset: DataAssetDetail
}
