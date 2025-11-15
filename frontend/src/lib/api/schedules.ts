/** @format */

import apiClient, { apiPrefix } from "@/app/dashboard/pro/lib/api-client"
import type {
  ScheduleSummary,
  ScheduleListResponse,
  ScheduleDetailResponse,
  ScheduleCreateResponse,
  ScheduleSpec,
  ScheduleContextResponse,
  ScheduleContextData,
} from "@/src/types/schedules"

const encode = encodeURIComponent

export async function listSchedules(projectId: string): Promise<ScheduleSummary[]> {
  const resp = await apiClient.get(`${apiPrefix}/projects/${encode(projectId)}/schedules`)
  const data = resp.data as ScheduleListResponse
  return data.items || []
}

export async function getSchedule(projectId: string, name: string): Promise<ScheduleSpec> {
  const resp = await apiClient.get(`${apiPrefix}/projects/${encode(projectId)}/schedules/${encode(name)}`)
  const data = resp.data as ScheduleDetailResponse
  return data.schedule
}

export async function createSchedule(
  projectId: string,
  name: string,
  schedule: ScheduleSpec,
): Promise<ScheduleSummary> {
  const resp = await apiClient.post(`${apiPrefix}/projects/${encode(projectId)}/schedules`, {
    name,
    schedule,
  })
  const data = resp.data as ScheduleCreateResponse
  return data.summary
}

export async function updateSchedule(
  projectId: string,
  name: string,
  schedule: ScheduleSpec,
): Promise<ScheduleSpec> {
  const resp = await apiClient.put(`${apiPrefix}/projects/${encode(projectId)}/schedules/${encode(name)}`, {
    schedule,
  })
  const data = resp.data as ScheduleDetailResponse
  return data.schedule
}

export async function deleteSchedule(projectId: string, name: string): Promise<void> {
  await apiClient.delete(`${apiPrefix}/projects/${encode(projectId)}/schedules/${encode(name)}`)
}

export async function getScheduleContext(projectId: string): Promise<ScheduleContextData> {
  const resp = await apiClient.get(`${apiPrefix}/projects/${encode(projectId)}/schedules/context`)
  const data = resp.data as ScheduleContextResponse
  return data.context
}

