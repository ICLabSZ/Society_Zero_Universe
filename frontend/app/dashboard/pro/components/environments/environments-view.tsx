/** @format */

"use client"

import { useEffect, useMemo, useState } from "react"
import { useCurrentProject } from "@/app/dashboard/pro/components/contexts/app-state-context"
import { useEnvironmentsState } from "@/hooks/use-environments-state"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { EnvironmentsList } from "./environments-list"
import { EnvironmentEditor } from "./environment-editor"
import { useResourceProcessActions } from "@/app/dashboard/pro/components/contexts/resource-process-context"
import { createEnvironmentAssetsAPI } from "@/src/lib/api/environmentAssets"
import { createEnvironmentsCatalogAPI } from "@/src/lib/api/environments"
import { addPatch, replacePatch } from "@/app/dashboard/pro/lib/json-patch-utils"

export function EnvironmentsView() {
  const { projectId } = useCurrentProject()
  const resourceProcessActions = useResourceProcessActions()
  const assetsApi = useMemo(
    () => (projectId ? createEnvironmentAssetsAPI(projectId) : null),
    [projectId]
  )
  const catalogApi = useMemo(() => createEnvironmentsCatalogAPI(), [])
  const resourceProcess = useMemo(
    () => ({ update: resourceProcessActions.update }),
    [resourceProcessActions.update]
  )
  const [state, actions] = useEnvironmentsState({
    assetsApi,
    catalogApi,
    resourceProcess,
  })
	const {
		loadInitialData,
		selectEnv,
		changeType,
		patchEnv,
		updateConfigProperty,
		undo,
    redo,
    canUndo,
    canRedo,
  } = actions
  const [selectedName, setSelectedName] = useState<string | null>(null)

  // 仅在项目变更时加载一次，避免因 actions 引用变化造成的重复请求
  useEffect(() => {
    if (!projectId || !assetsApi) return
    void loadInitialData()
  }, [assetsApi, loadInitialData, projectId])

  const selectedEnv = useMemo(() => {
    if (!selectedName) return null
    return state.envs.find((e) => e.name === selectedName) || null
  }, [state.envs, selectedName])

  const handleOpenEnv = async (name: string) => {
    if (!assetsApi) return
    await selectEnv(name)
    setSelectedName(name)
  }

  const resolvePointer = (segments: string[]) =>
    "/" + segments.map((segment) => segment.replace(/~/g, "~0").replace(/\//g, "~1")).join("/")

  const handleUpdateMetaField = async (name: string, field: string, value: unknown) => {
    const current =
      state.currentEnv && state.currentEnv.name === name ? state.currentEnv : null
    const hasField = current
      ? Object.prototype.hasOwnProperty.call(current, field)
      : true
    const patch = hasField
      ? replacePatch(resolvePointer([field]), value)
      : addPatch(resolvePointer([field]), value)
    await patchEnv(name, [patch])
  }

  const handleUpdateConfigProperty = async (name: string, propertyPath: string, value: unknown) => {
    await updateConfigProperty(name, propertyPath, value)
  }

  const handleUpdateStateSchema = async (
    name: string,
    payload: { properties: Record<string, unknown>; required: string[] }
  ) => {
    await patchEnv(name, [
      replacePatch(resolvePointer(["state_schema"]), {
        type: "object",
        properties: payload.properties,
        required: payload.required,
      }),
    ])
  }

  if (state.error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Environments</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-destructive text-sm">加载失败：{state.error}</p>
        </CardContent>
      </Card>
    )
  }

  if (!selectedEnv) {
    return (
      <EnvironmentsList
        envs={state.envs}
        typeInfos={state.typeInfos}
        schemasByType={state.schemasByType}
        savingStatus={state.savingStatus}
        isLoading={state.isLoading}
        envDetailsMap={state.envsCache}
        onEnsureDetail={selectEnv}
        onSelect={handleOpenEnv}
        onChangeType={(name, type) => changeType(name, type)}
        onUpdateMeta={handleUpdateMetaField}
        onUpdateConfig={handleUpdateConfigProperty}
        onUpdateStateSchema={handleUpdateStateSchema}
      />)
  }

  return (
    <EnvironmentEditor
      env={state.currentEnv}
      schemasByType={state.schemasByType}
      typeInfos={state.typeInfos}
      onBack={() => setSelectedName(null)}
      onChangeType={(name, type) => changeType(name, type)}
      onUpdateMeta={handleUpdateMetaField}
      onUpdateConfig={handleUpdateConfigProperty}
      onUpdateStateSchema={handleUpdateStateSchema}
      canUndo={canUndo}
      canRedo={canRedo}
      onUndo={undo}
      onRedo={redo}
      savingStatus={state.savingStatus}
    />
  )
}
