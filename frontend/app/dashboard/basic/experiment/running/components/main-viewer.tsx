"use client"

import { useEffect, useState, useMemo, useCallback } from "react"
import dynamic from "next/dynamic"
import { Card } from "@/components/ui/card"
import { GlobalBroadcast } from "@/app/dashboard/basic/experiment/running/components/global-broadcast"
import { FrontendExperiment, FrontendActor } from "@/app/dashboard/basic/experiment/running/lib/adapters/types"

const CityStructure = dynamic(
  () => import("@/app/dashboard/basic/experiment/running/components/structures").then(mod => mod.CityStructure),
  { ssr: false, loading: () => <p>正在加载地图...</p> }
);

const NetworkStructure = dynamic(
  () => import("@/app/dashboard/basic/experiment/running/components/structures").then(mod => mod.NetworkStructure),
  { ssr: false, loading: () => <p>正在加载网络视图...</p> }
);

const PlainStructure = dynamic(
  () => import("@/app/dashboard/basic/experiment/running/components/structures").then(mod => mod.PlainStructure),
  { ssr: false, loading: () => <p>正在加载基础视图...</p> }
);

interface MainViewerProps {
  experiment: FrontendExperiment | undefined | null
  currentTick: number
  isPlaying: boolean
  onActorSelect?: (actor: FrontendActor | null) => void
  selectedActor?: FrontendActor | null
}

export function MainViewer({ experiment, currentTick, isPlaying, onActorSelect, selectedActor }: MainViewerProps) {
  const [broadcastCollapsed, setBroadcastCollapsed] = useState(false)
  const [globalBroadcast, setGlobalBroadcast] = useState("")

  useEffect(() => {
    if (experiment?.ticks) {
      const tickData = experiment.ticks.find(t => t.number === currentTick);
      setGlobalBroadcast(tickData?.broadcastMessage || "【无广播】");
    }
  }, [experiment, currentTick]);

  const cityMapConfig = useMemo(() => ({ fitView: true }), []);

  const handleActorSelect = useCallback((actorOrId: FrontendActor | string | null) => {
    if (!onActorSelect || !experiment?.actors) return;
    if (actorOrId === null) {
      onActorSelect(null);
      return;
    }
    const actor = typeof actorOrId === 'string'
      ? experiment.actors.find(a => a.id === actorOrId)
      : actorOrId;
    if (actor) onActorSelect(actor);
  }, [onActorSelect, experiment?.actors]);

  const interaction = useMemo(() => ({
    selectedActorId: selectedActor?.id,
    onActorSelect: handleActorSelect,
  }), [selectedActor, handleActorSelect]);

  if (!experiment) {
    return (
      <div className="h-full flex items-center justify-center bg-muted/30">
        <Card className="p-8 text-center shadow-lg"><p>正在加载实验数据...</p></Card>
      </div>
    )
  }

  const renderStructure = () => {
    switch (experiment.structureType) {
      case "City":
        return <CityStructure experiment={experiment} currentTick={currentTick} mapConfig={cityMapConfig} interaction={interaction} />;
      case "Network":
        return <NetworkStructure experiment={experiment} currentTick={currentTick} interaction={interaction} />;
      case "Plain":
        return <PlainStructure experiment={experiment} currentTick={currentTick} interaction={interaction} />;
      default:
        return (
          <div className="h-full flex items-center justify-center">
            <Card className="p-8 text-center shadow-lg">
              <h3 className="text-lg font-medium mb-2">{experiment.structureType} 结构</h3>
              <p className="text-muted-foreground">该结构类型的可视化界面正在开发中</p>
            </Card>
          </div>
        );
    }
  };

  return (
    <div className="h-full bg-muted/30 relative">
      <div className="absolute top-4 left-4 z-10 space-y-2 w-80">
        <Card className="p-3 shadow-sm">
          {/* <div className="text-sm font-medium">{experiment.name}</div> */}
          <div className="text-xs text-muted-foreground mt-1">
            结构: {experiment.structureType} | Step: {currentTick} | 状态: {isPlaying ? "运行中" : experiment.status}
          </div>
        </Card>
        <GlobalBroadcast message={globalBroadcast} isCollapsed={broadcastCollapsed} onToggleCollapse={() => setBroadcastCollapsed(!broadcastCollapsed)} />
      </div>
      {renderStructure()}
    </div>
  )
}
