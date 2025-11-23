"use client"

import { useState, useEffect, useCallback } from "react"
import { ExperimentSidebar } from "@/app/dashboard/basic/experiment/running/components/experiment-sidebar"
import { ControlBar } from "@/app/dashboard/basic/experiment/running/components/control-bar"
import { DetailPanel } from "@/app/dashboard/basic/experiment/running/components/detail-panel"
import { MainViewer } from "@/app/dashboard/basic/experiment/running/components/main-viewer"
// import { CreateExperimentModal } from "@/components/create-experiment-modal"
import { AiAssistant } from "@/app/dashboard/basic/experiment/running/components/ai-assistant"
import { StatsModal } from "@/app/dashboard/basic/experiment/running/components/stats-modal"
import { ABTestModal } from "@/app/dashboard/basic/experiment/running/components/ab-test-modal"
import { Toaster } from "@/app/dashboard/basic/experiment/running/components/ui/toaster"
import { useToast } from "@/app/dashboard/basic/experiment/running/components/ui/use-toast"
import { useSimulationManager } from "@/app/dashboard/basic/experiment/running/lib/society-zero" // 使用新的hooks
import { FrontendActor, FrontendExperiment, FrontendExperimentListItem } from "@/app/dashboard/basic/experiment/running/lib/adapters/types"
import { useSearchParams } from "next/navigation"
import { getStructureUIConfig } from "./components/structures/config-loader";
import { StructureUIConfig } from "./components/structures/types";

// 扩展Experiment类型，添加apiData字段
// export interface EnhancedExperiment extends FrontendExperiment {
//   apiData?: FrontendExperiment;
// }

export default function HomePage() {

  const serachParams = useSearchParams()
  const experimentID = serachParams.get("experimentID")


  const { toast } = useToast()
  const [leftPanelOpen, setLeftPanelOpen] = useState(true)
  const [rightPanelOpen, setRightPanelOpen] = useState(true)
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [modalKey, setModalKey] = useState(0) // 添加modalKey状态
  const [statsModalOpen, setStatsModalOpen] = useState(false)
  const [abTestModalOpen, setABTestModalOpen] = useState(false)
  // const [currentExperiment, setCurrentExperiment] = useState<FrontendExperiment | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTick, setCurrentTick] = useState(0)

  const [aiChatOpen, setAiChatOpen] = useState(true)
  const [selectedActor, setSelectedActor] = useState<FrontendActor | null>(null)
  const [syncToLatest, setSyncToLatest] = useState(true)
  const [drafts, setDrafts] = useState<any[]>([])
  const [showMobileDetail, setShowMobileDetail] = useState(false) // Mobile state for switching between MainViewer and DetailPanel

  // UI 扩展相关状态
  const [uiConfig, setUiConfig] = useState<StructureUIConfig | null>(null);
  const [isUiConfigLoading, setIsUiConfigLoading] = useState(false);
  const [activeModal, setActiveModal] = useState<string | null>(null);

  const {
    experiment,
    startSimulation,
    getSimulationData,
    stopPolling,
    loading,
    running,
    error,
    currentTick: apiCurrentTick,
    completedTicks,
    displayTick,
    updateDisplayTick,
    getTickData,
    cleanup
  } = useSimulationManager({
    onSimulationStarted: useCallback(() => {
      // 模拟开始回调
      toast({
        title: "模拟开始",
        description: "实验模拟已开始运行",
      })
    }, [toast]),
    onSimulationProgress: useCallback((completedTicks: number, totalTicks: number) => {
      // 同步到最新Tick
      if (syncToLatest) {
        // 在这里我们不需要手动更新displayTick，因为useSimulationManager内部会处理
        // 如果需要强制同步，可以调用updateDisplayTick
      }
    }, [syncToLatest]),
    onSimulationCompleted: useCallback((experimentData: FrontendExperiment) => {
      setIsPlaying(false)
      toast({
        title: "模拟完成",
        description: `成功完成 ${experimentData.completedTicks} 个tick`,
        variant: "destructive",
      })
    }, [toast])
  })

  useEffect(() => {
    setIsPlaying(running)
  }, [running])

  // 加载草稿
  useEffect(() => {
    const savedDrafts = localStorage.getItem('experiment_drafts')
    if (savedDrafts) {
      try {
        setDrafts(JSON.parse(savedDrafts))
      } catch (e) {
        console.error('Failed to parse drafts:', e)
      }
    }
  }, [])

  // 清理资源
  useEffect(() => {
    return () => {
      cleanup();
    }
  }, [cleanup])

  // 当实验数据或类型变化时，加载对应的UI配置
  useEffect(() => {
    if (!experiment) {
      setUiConfig(null);
      return;
    }

    let isMounted = true;
    const loadConfig = async () => {
      setIsUiConfigLoading(true);
      const config = await getStructureUIConfig(experiment.structureType);
      if (isMounted) {
        setUiConfig(config);
        setIsUiConfigLoading(false);
      }
    };

    loadConfig();

    return () => {
      isMounted = false;
    };
  }, [experiment, experiment?.structureType]);

  useEffect(() => {
    if (experimentID) {
      getSimulationData(experimentID)
    }
  }, [experimentID, getSimulationData])

  const handleActorSelect = useCallback((actor: FrontendActor | null) => {
    setSelectedActor(actor);
  }, []); // 空依赖数组，确保函数引用稳定

  // 处理播放/暂停
  const handleTogglePlay = useCallback(async () => {
    if (!experiment) return

    if (!isPlaying) {
      // 开始模拟
      try {
        await startSimulation(experiment.id, experiment.expectedTicks);
      } catch (error: any) {
        toast({
          title: "启动模拟失败",
          description: error.message,
          variant: "destructive",
        })
      }
    } else {
      // 暂停模拟
      stopPolling();
    }
  }, [experiment, isPlaying, startSimulation, stopPolling, toast])

  // 处理tick变更
  const handleTickChange = useCallback((tick: number) => {
    // 如果有实验ID，更新显示的tick
    if (experiment?.id && experiment) {
      updateDisplayTick(tick);
    }
  }, [experiment, updateDisplayTick])


  // 用于测试，自动选择第一个Actor
  // useEffect(() => {
  //   if (currentExperiment?.actors && currentExperiment.actors.length > 0) {
  //     setSelectedActor(currentExperiment.actors[0])
  //   }
  // }, [currentExperiment])

  console.log("HomePage", experiment, currentTick, isPlaying, selectedActor)

  const handleToggleLeftPanel = useCallback(() => setLeftPanelOpen(prev => !prev), []);
  const handleToggleRightPanel = useCallback(() => setRightPanelOpen(prev => !prev), []);
  const handleOpenStats = useCallback(() => setStatsModalOpen(true), []);
  const handleOpenABTest = useCallback(() => setABTestModalOpen(true), []);
  const handleSyncToggle = useCallback(() => {
    if (experiment) {
      updateDisplayTick(completedTicks)
    }
    setSyncToLatest(prev => !prev)
  }, [experiment, updateDisplayTick, completedTicks]);

  // 从配置中获取UI组件
  const ControlBarItems = uiConfig?.controlBarItems;
  const Modals = uiConfig?.modals;

  return (
    <div className="h-screen flex flex-col bg-gray-50">
      <ControlBar
        leftPanelOpen={leftPanelOpen}
        rightPanelOpen={rightPanelOpen}
        onToggleLeftPanel={handleToggleLeftPanel}
        onToggleRightPanel={handleToggleRightPanel}
        isPlaying={isPlaying}
        onTogglePlay={handleTogglePlay}
        displayTick={displayTick}
        onTickChange={handleTickChange}
        currentExperiment={experiment}
        completedTicks={completedTicks}
        // maxTicks={maxTicks}
        syncToLatest={syncToLatest}
        onSyncToggle={handleSyncToggle}
        onOpenStats={handleOpenStats}
        onOpenABTest={handleOpenABTest}
        structureControls={
          !isUiConfigLoading && ControlBarItems && (
            <ControlBarItems
              experiment={experiment}
              requestModal={setActiveModal}
            />
          )
        }
      />

      {/* Desktop Layout: Side by side panels */}
      <div className="hidden lg:flex lg:flex-1 lg:overflow-hidden">
        <div className="flex-1 relative">
          <MainViewer
            experiment={experiment}
            currentTick={displayTick}
            isPlaying={isPlaying}
            onActorSelect={handleActorSelect}
            selectedActor={selectedActor}
          />
        </div>

        {/* 渲染由Structure配置的模态框 */}
        {Modals && (
          <Modals
            experiment={experiment}
            activeModal={activeModal}
            closeModal={() => setActiveModal(null)}
          />
        )}

        <DetailPanel
          isOpen={rightPanelOpen}
          experiment={experiment}
          currentTick={displayTick}
          selectedActor={selectedActor}
          onActorSelect={handleActorSelect}
          maxTicks={completedTicks}
          onTogglePanel={handleToggleRightPanel}
          extraTabs={uiConfig?.detailPanelTabs}
        />
      </div>

      {/* Mobile Layout: Stacked panels with tabs */}
      <div className="lg:hidden flex flex-col flex-1 overflow-hidden">
        {/* Mobile tabs for switching between MainViewer and DetailPanel */}
        <div className="flex border-b bg-white">
          <button
            className={`flex-1 px-3 py-2 text-sm font-medium ${
              !showMobileDetail ? 'border-b-2 border-blue-500 text-blue-600' : 'text-gray-600'
            }`}
            onClick={() => setShowMobileDetail(false)}
          >
            主视图
          </button>
          <button
            className={`flex-1 px-3 py-2 text-sm font-medium ${
              showMobileDetail ? 'border-b-2 border-blue-500 text-blue-600' : 'text-gray-600'
            }`}
            onClick={() => setShowMobileDetail(true)}
          >
            详细信息
          </button>
        </div>

        {/* Content area */}
        <div className="flex-1 relative overflow-hidden">
          {!showMobileDetail ? (
            <MainViewer
              experiment={experiment}
              currentTick={displayTick}
              isPlaying={isPlaying}
              onActorSelect={handleActorSelect}
              selectedActor={selectedActor}
            />
          ) : (
            <DetailPanel
              isOpen={true}
              experiment={experiment}
              currentTick={displayTick}
              selectedActor={selectedActor}
              onActorSelect={handleActorSelect}
              maxTicks={completedTicks}
              onTogglePanel={() => {}} // Mobile doesn't need toggle
              extraTabs={uiConfig?.detailPanelTabs}
            />
          )}

          {/* 渲染由Structure配置的模态框 */}
          {Modals && (
            <Modals
              experiment={experiment}
              activeModal={activeModal}
              closeModal={() => setActiveModal(null)}
            />
          )}
        </div>
      </div>

      {/* <CreateExperimentModal
        key={modalKey} // 添加key属性，强制重新创建组件
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onExperimentCreated={handleExperimentCreated}
        onDraftSaved={handleSaveDraft}
      /> */}

      <StatsModal isOpen={statsModalOpen} onClose={() => setStatsModalOpen(false)} experiment={experiment} />

      <ABTestModal isOpen={abTestModalOpen} onClose={() => setABTestModalOpen(false)} experiment={experiment} />

      {/* <AiAssistant
        isOpen={aiChatOpen}
        onToggle={() => setAiChatOpen(!aiChatOpen)}
        experiment={experiment}
        currentTick={displayTick}
      /> */}

      <Toaster />
    </div>
  )
}
