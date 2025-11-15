/** @format */

import apiClient, { apiPrefix } from "../api-client"
import {
  normalizeScheduleContext,
  normalizeScheduleSpec,
  normalizeScheduleSummary,
  normalizeScheduleOverview,
} from "./schedules-normalizers"
import type {
  ScheduleContextData,
  ScheduleSpec,
  ScheduleSummary,
  ScheduleOverview,
} from "@/src/types/schedules"

function ensureProjectId(projectId: string): string {
  if (!projectId) {
    throw new Error("projectId is required")
  }
  return projectId
}

function encode(value: string): string {
  return encodeURIComponent(value)
}

export async function listSchedules(projectId: string): Promise<ScheduleSummary[]> {
  const pid = ensureProjectId(projectId)
  const response = await apiClient.get(`${apiPrefix}/projects/${encode(pid)}/schedules`)
  const itemsRaw = Array.isArray(response.data?.items) ? response.data.items : []
  return itemsRaw
    .map((item) => normalizeScheduleSummary(item))
    .filter((item): item is ScheduleSummary => item !== null)
}

export async function getSchedule(projectId: string, name: string): Promise<ScheduleSpec> {
  const pid = ensureProjectId(projectId)
  const response = await apiClient.get(
    `${apiPrefix}/projects/${encode(pid)}/schedules/${encode(name)}`,
  )
  const normalized = normalizeScheduleSpec(response.data?.schedule ?? response.data)
  if (!normalized) {
    throw new Error("invalid schedule payload")
  }
  return normalized
}

export async function createSchedule(
  projectId: string,
  name: string,
  schedule: ScheduleSpec,
): Promise<ScheduleSummary> {
  const pid = ensureProjectId(projectId)
  const response = await apiClient.post(`${apiPrefix}/projects/${encode(pid)}/schedules`, {
    name,
    schedule,
  })
  const normalized = normalizeScheduleSummary(response.data?.summary ?? response.data)
  if (!normalized) {
    throw new Error("invalid schedule summary payload on create")
  }
  return normalized
}

export async function updateSchedule(
  projectId: string,
  name: string,
  schedule: ScheduleSpec,
): Promise<ScheduleSpec> {
  const pid = ensureProjectId(projectId)
  const response = await apiClient.put(
    `${apiPrefix}/projects/${encode(pid)}/schedules/${encode(name)}`,
    { schedule },
  )
  const normalized = normalizeScheduleSpec(response.data?.schedule ?? response.data)
  if (!normalized) {
    throw new Error("invalid schedule payload on update")
  }
  return normalized
}

export async function deleteSchedule(projectId: string, name: string): Promise<void> {
  const pid = ensureProjectId(projectId)
  await apiClient.delete(`${apiPrefix}/projects/${encode(pid)}/schedules/${encode(name)}`)
}

export async function getScheduleContext(projectId: string): Promise<ScheduleContextData> {
  const pid = ensureProjectId(projectId)
  const response = await apiClient.get(
    `${apiPrefix}/projects/${encode(pid)}/schedules/context`,
  )
  const normalized = normalizeScheduleContext(response.data?.context ?? response.data)
  if (!normalized) {
    throw new Error("invalid schedule context payload")
  }
  return normalized
}

export async function getScheduleOverview(
  projectId: string,
  scheduleName: string,
): Promise<ScheduleOverview> {
  const pid = ensureProjectId(projectId)
  if (!scheduleName) {
    throw new Error("scheduleName is required")
  }
  const response = await apiClient.get(
    `${apiPrefix}/projects/${encode(pid)}/schedules/${encode(scheduleName)}/overview`,
  )
  const normalized = normalizeScheduleOverview(response.data?.overview ?? response.data)
  if (!normalized) {
    throw new Error("invalid schedule overview payload")
  }
  return normalized
}
