"use client"

import type { Blueprint } from "../types"
import { Network } from "lucide-react"
import { StructureConfig } from "./structure-config"
import { SectionTitle } from "./SectionTitle"

interface Props {
  blueprint: Blueprint
  updateBlueprint: (updater: (prev: Blueprint) => Blueprint) => void
  structureType: string | undefined
  setStructureType: (type: string) => void
}

export function StructureConfigSection({ blueprint, updateBlueprint, structureType, setStructureType }: Props) {
  return (
    <div id="structure-config">
      <SectionTitle
        icon={<Network className="w-5 h-5 text-orange-500" />}
        title="场景设置"
        helpText="选择实验的空间结构类型。不同的结构类型提供不同的空间约束和交互模式，如城市地图支持地理位置交互，网络结构支持节点间的连接关系。"
      />
      <StructureConfig
        key={structureType}
        structureType={structureType || ""}
        onTypeChange={setStructureType}
        config={blueprint.structure_config || {}}
        onConfigChange={(config) => updateBlueprint(prev => ({ ...prev, structure_config: config }))}
      />
    </div>
  )
}
