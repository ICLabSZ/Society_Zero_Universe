"use client"

import type { Blueprint } from "../types"
import { Users } from "lucide-react"
import { ActorCategory } from "./actor-category"
import { SectionTitle } from "./SectionTitle"

interface Props {
  blueprint: Blueprint
  updateBlueprint: (updater: (prev: Blueprint) => Blueprint) => void
}

export function ActorConfigSection({ blueprint, updateBlueprint }: Props) {
  return (
    <div id="actor-config">
      <SectionTitle
        icon={<Users className="w-5 h-5 text-purple-500" />}
        title="Agent 配置"
        helpText="定义参与实验的智能体类型和数量。每个Agent分类可以有不同的行为逻辑、参数设置和工具权限。合理的Agent设计是实验成功的关键。"
      />
      <ActorCategory
        categories={blueprint.actor_categories || []}
        onCategoriesChange={(categories) => updateBlueprint(prev => ({ ...prev, actor_categories: categories }))}
      />
    </div>
  )
}
