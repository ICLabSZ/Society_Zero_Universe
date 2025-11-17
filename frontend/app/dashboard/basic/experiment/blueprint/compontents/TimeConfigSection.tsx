"use client"

import type { Blueprint } from "../types"
import { Clock } from "lucide-react"
import { Textarea } from "@/components/ui/textarea"
import { Slider } from "@/components/ui/slider"
import { Input } from "@/components/ui/input"
import { HelpTooltip } from "./HelpTooltip"
import { SectionTitle } from "./SectionTitle"

interface Props {
  blueprint: Blueprint
  updateBlueprint: (updater: (prev: Blueprint) => Blueprint) => void
}

export function TimeConfigSection({ blueprint, updateBlueprint }: Props) {
  return (
    <div id="time-config">
      <SectionTitle
        icon={<Clock className="w-5 h-5 text-green-500" />}
        title="时间配置"
        helpText="设定实验的时间维度，包括时间流逝规则和总运行时长。时间配置直接影响实验的复杂度和所需的计算资源。"
      />
      <div className="space-y-6">
        <div>
          <div className="flex items-center gap-1 mb-3">
            <label className="text-sm font-medium">时间流逝规则</label>
            <HelpTooltip content="定义时间在实验中的流逝方式。例如：实时同步、加速模拟、事件驱动、或自定义时间步长。不同的时间规则适用于不同类型的实验场景。" />
          </div>
          <Textarea
            placeholder="描述时间在实验中的流逝规则..."
            value={blueprint.time_rules || ""}
            onChange={(e) => updateBlueprint(prev => ({ ...prev, time_rules: e.target.value }))}
            rows={4}
            className="text-sm"
          />
        </div>

        <div>
          <div className="flex items-center gap-1 mb-3">
            <label className="text-sm font-medium">模拟时间步数</label>
            <HelpTooltip content="设置实验将运行的总时间步数。时间步数越多，模拟越长，但也会消耗更多资源。" />
          </div>
          <div className="flex items-center gap-4">
            <div className="flex-1">
              <div className="flex justify-between mb-1">
                <span className="text-xs text-gray-500">较短模拟</span>
                <span className="text-xs font-medium">{blueprint.tick} 步</span>
                <span className="text-xs text-gray-500">较长模拟</span>
              </div>
              <Slider
                value={[blueprint.tick]}
                min={1}
                max={100}
                step={1}
                onValueChange={(value) => updateBlueprint(prev => ({ ...prev, tick: value[0] }))}
              />
            </div>
            <div className="w-20">
              <Input
                type="number"
                min={1}
                value={blueprint.tick}
                onChange={(e) => {
                  const value = parseInt(e.target.value);
                  if (!isNaN(value) && value > 0) {
                    updateBlueprint(prev => ({ ...prev, tick: value }));
                  }
                }}
                className="text-right"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
