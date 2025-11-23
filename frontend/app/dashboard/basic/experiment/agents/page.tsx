"use client"

import { useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { toast } from "@/hooks/use-toast"

import { useAgents, Agent } from "./hooks/useAgents"
import { useGeneration } from "./hooks/useGeneration"

import { AgentsToolbar } from "./components/AgentsToolbar"
import { EmptyState } from "./components/EmptyState"
import { GenerationStatusDisplay } from "./components/GenerationStatusDisplay"
import { AgentsListPanel } from "./components/AgentsListPanel"
import { AgentDetailPanel } from "./components/AgentDetailPanel"
import { ConfirmationDialog, DialogInfo } from "./components/ConfirmationDialog"
import { Button } from "@/components/ui/button"
import { Save } from "lucide-react"

export default function AgentsPage() {
  const searchParams = useSearchParams()
  const experimentID = searchParams.get("experimentID")
  const router = useRouter()

  const {
    agents,
    selectedAgent,
    setSelectedAgent,
    filteredAgents,
    searchTerm,
    setSearchTerm,
    filterType,
    setFilterType,
    fetchAgents,
    addAgent,
    copyAgent,
    deleteAgent,
    updateAgent,
    saveAgent,
    saveChanges,
    hasUnsavedChanges,
    isSaving,
    agentTypes,
  } = useAgents(experimentID)

  const { generationStatus, isGenerating, startGeneration, stopGeneration } = useGeneration(experimentID, fetchAgents)

  const [dialogInfo, setDialogInfo] = useState<DialogInfo | null>(null)

  // 离开页面前提示保存
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = "您有未保存的更改，确定要离开吗？";
        return e.returnValue;
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [hasUnsavedChanges]);

  const handleRegenerate = () => {
    if (hasUnsavedChanges) {
      setDialogInfo({
        title: "未保存的更改",
        message: "您有未保存的更改，重新生成将丢失这些更改。是否继续？",
        onConfirm: () => {
          startGeneration();
          setDialogInfo(null);
        },
      });
    } else {
      setDialogInfo({
        title: "重新生成智能体",
        message: "这将删除所有现有智能体并重新生成。此操作不可撤销。",
        onConfirm: () => {
          startGeneration();
          setDialogInfo(null);
        },
      });
    }
  }

  const handleImport = () => {
    if (hasUnsavedChanges) {
      setDialogInfo({
        title: "未保存的更改",
        message: "您有未保存的更改，导入将丢失这些更改。是否继续？",
        onConfirm: () => {
          // 导入逻辑
          toast({ title: "导入成功", description: "智能体数据已成功导入" });
          setDialogInfo(null);
        },
      });
    } else {
      setDialogInfo({
        title: "导入智能体数据",
        message: "导入新数据将覆盖现有的所有智能体。此操作不可撤销。",
        onConfirm: () => {
          toast({ title: "导入成功", description: "智能体数据已成功导入" });
          setDialogInfo(null);
        },
      });
    }
  }

  const handleExport = () => {
    const dataStr = JSON.stringify(agents, null, 2)
    const dataBlob = new Blob([dataStr], { type: "application/json" })
    const url = URL.createObjectURL(dataBlob)
    const link = document.createElement("a")
    link.href = url
    link.download = "agents.json"
    link.click()
    URL.revokeObjectURL(url)
    toast({ title: "导出成功", description: "智能体数据已导出到文件" })
  }

  const handleDeleteAgent = (agent: Agent) => {
    setDialogInfo({
      title: "删除智能体",
      message: `确定要删除智能体 "${agent.actor_id}" 吗？此操作不可撤销。`,
      onConfirm: () => {
        deleteAgent(agent)
        setDialogInfo(null)
      },
    })
  }

  const handleBackToBlueprint = () => {
    if (hasUnsavedChanges) {
      setDialogInfo({
        title: "未保存的更改",
        message: "您有未保存的更改，离开页面将丢失这些更改。是否保存更改后再离开？",
        confirmText: "保存并离开",
        cancelText: "直接离开",
        onConfirm: async () => {
          await saveChanges();
          router.push(`/dashboard/basic/experiment/blueprint?experimentID=${experimentID}`);
        },
        onCancel: () => {
          router.push(`/dashboard/basic/experiment/blueprint?experimentID=${experimentID}`);
        }
      });
    } else {
      router.push(`/dashboard/basic/experiment/blueprint?experimentID=${experimentID}`);
    }
  }

  const handleStartExperiment = () => {
    if (hasUnsavedChanges) {
      setDialogInfo({
        title: "未保存的更改",
        message: "您有未保存的更改，开始实验前需要保存这些更改。是否保存？",
        onConfirm: async () => {
          await saveChanges();
          router.push(`/dashboard/basic/experiment/running?experimentID=${experimentID}`);
        },
      });
    } else {
      router.push(`/dashboard/basic/experiment/running?experimentID=${experimentID}`);
    }
  }

  const isPopulated = agents.length > 0

  console.log("--------------------------------")
  console.log("generationStatus", generationStatus)
  console.log("agents", agents)
  console.log("isGenerating", isGenerating)
  console.log("isPopulated", isPopulated)

  return (
    <div className="h-screen flex flex-col bg-gray-50">
      <AgentsToolbar
        agentCount={agents.length}
        isGenerating={isGenerating}
        isPopulated={isPopulated}
        onBack={handleBackToBlueprint}
        onRegenerate={handleRegenerate}
        onImport={handleImport}
        onExport={handleExport}
        onStartExperiment={handleStartExperiment}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-4 py-3 sm:py-6 overflow-hidden">
        {!isPopulated && !isGenerating ? (
          <EmptyState onGenerate={startGeneration} onImport={handleImport} />
        ) : (
          <div className="h-full flex flex-col">
            {isGenerating && <GenerationStatusDisplay status={generationStatus} onStop={stopGeneration} />}

            {/* 批量保存按钮 */}
            {hasUnsavedChanges && !isGenerating && (
              <div className="mb-3 sm:mb-4 flex justify-end px-1">
                <Button
                  onClick={saveChanges}
                  disabled={isSaving}
                  className="bg-green-500 hover:bg-green-600 text-white text-xs sm:text-sm px-2 sm:px-4 h-7 sm:h-9"
                >
                  <Save className="w-3 h-3 sm:w-4 sm:h-4 sm:mr-1" />
                  <span className="hidden sm:inline">{isSaving ? "保存中..." : "保存所有更改"}</span>
                  <span className="sm:hidden">{isSaving ? "保存" : "保存"}</span>
                </Button>
              </div>
            )}

            {/* Mobile Layout: Stacked panels */}
            <div className="flex-1 lg:hidden flex flex-col gap-3">
              {/* Agent List Panel - Mobile */}
              <div className="h-[30vh] min-h-[250px]">
                <AgentsListPanel
                  agents={filteredAgents}
                  selectedAgent={selectedAgent}
                  searchTerm={searchTerm}
                  filterType={filterType}
                  onSearchTermChange={setSearchTerm}
                  onFilterTypeChange={setFilterType}
                  onSelectAgent={setSelectedAgent}
                  onAddAgent={addAgent}
                  onCopyAgent={copyAgent}
                  onDeleteAgent={handleDeleteAgent}
                  agentTypes={agentTypes}
                />
              </div>

              {/* Agent Detail Panel - Mobile */}
              <div className="flex-1 min-h-[350px]">
                <AgentDetailPanel
                  selectedAgent={selectedAgent}
                  onUpdate={updateAgent}
                  onSave={saveAgent}
                  agentTypes={agentTypes}
                  isSaving={isSaving}
                />
              </div>
            </div>

            {/* Desktop Layout: Side by side panels */}
            <div className="hidden lg:flex lg:flex-col h-full">
              <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 h-full">
                <div className="lg:col-span-2 h-full flex flex-col">
                  <AgentsListPanel
                    agents={filteredAgents}
                    selectedAgent={selectedAgent}
                    searchTerm={searchTerm}
                    filterType={filterType}
                    onSearchTermChange={setSearchTerm}
                    onFilterTypeChange={setFilterType}
                    onSelectAgent={setSelectedAgent}
                    onAddAgent={addAgent}
                    onCopyAgent={copyAgent}
                    onDeleteAgent={handleDeleteAgent}
                    agentTypes={agentTypes}
                  />
                </div>
                <div className="lg:col-span-3 h-full">
                  <AgentDetailPanel
                    selectedAgent={selectedAgent}
                    onUpdate={updateAgent}
                    onSave={saveAgent}
                    agentTypes={agentTypes}
                    isSaving={isSaving}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      <ConfirmationDialog dialogInfo={dialogInfo} onOpenChange={() => setDialogInfo(null)} />
    </div>
  )
}
