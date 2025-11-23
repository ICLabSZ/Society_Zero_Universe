"use client"

import type { Blueprint, WorldParam } from "../types"
import { Globe } from "lucide-react"
import { Textarea } from "@/components/ui/textarea"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { ListManager } from "./list-manager"
import { McpSelector } from "./mcp-selector"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { HelpTooltip } from "./HelpTooltip"
import { SectionTitle } from "./SectionTitle"

interface Props {
  blueprint: Blueprint
  updateBlueprint: (updater: (prev: Blueprint) => Blueprint) => void
  engineModel: string
  setEngineModel: (model: string) => void
  actorModel: string
  setActorModel: (model: string) => void
}

export function WorldConfigSection({ blueprint, updateBlueprint, engineModel, setEngineModel, actorModel, setActorModel }: Props) {
  return (
    <div id="world-config">
      <SectionTitle
        icon={<Globe className="w-5 h-5 text-blue-500" />}
        title="世界配置"
        helpText="定义实验世界的基础设置，包括运行逻辑、参数配置和可用的MCP工具。这些设置将影响整个实验环境的行为模式。"
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="space-y-6">
          <div>
            <div className="flex items-center gap-1 mb-3">
              <label className="text-sm font-medium">世界运行逻辑</label>
              <HelpTooltip content="描述世界的基本运行规则和物理法则。例如：时间流逝方式、空间结构、资源分配机制、事件触发条件等。这将作为所有Agent行为的基础约束。" />
            </div>
            <Textarea
              placeholder="描述世界的运行逻辑和规则..."
              value={blueprint.world_logic || ""}
              onChange={(e) => updateBlueprint(prev => ({ ...prev, world_logic: e.target.value }))}
              rows={4}
              className="text-sm"
            />
          </div>

          
        </div>

        <div className="space-y-6">
          <div>
            <div className="flex items-center gap-1 mb-3">
              <label className="text-sm font-medium">世界参数</label>
              <HelpTooltip content="定义世界的可配置参数，如重力系数、经济通胀率、信息传播速度等。这些参数可以在实验过程中被引用和修改。" />
            </div>
            <Collapsible defaultOpen={false} className="w-full">
              <CollapsibleTrigger asChild>
                <Button variant="ghost" size="sm" className="flex items-center justify-between w-full border rounded-md px-3 py-1 mb-2">
                  <span className="text-xs font-medium">
                    {blueprint.world_params?.length || 0} 个世界参数
                  </span>
                  <span className="text-xs text-gray-500">点击展开/折叠</span>
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <ListManager
                  items={blueprint.world_params || []}
                  onItemsChange={(items) => updateBlueprint(prev => ({ ...prev, world_params: items as WorldParam[] }))}
                  itemType="参数"
                  fields={[
                    { key: "name", label: "参数名称", type: "text" },
                    { key: "value", label: "参数值", type: "text" },
                    { key: "description", label: "描述", type: "textarea" },
                  ]}
                />
              </CollapsibleContent>
            </Collapsible>
          </div>
          
          <div>
            <div className="flex items-center gap-1 mb-3">
              <label className="text-sm font-medium">MCPs 工具集</label>
              <HelpTooltip content="Model Context Protocol工具集，为世界提供外部能力。如文件系统访问、数据库操作、网络请求等。选择的MCP将决定世界和Agent可以执行的操作类型。" />
            </div>
            <McpSelector
              selectedMcps={blueprint.world_mcps || []}
              onMcpsChange={(mcps) => updateBlueprint(prev => ({ ...prev, world_mcps: mcps }))}
              placeholder="搜索并选择MCP工具..."
            />
          </div>

          {/* 模型选择区域 */}
          {/* <div className="space-y-6 pt-6 border-t">
            <div>
              <div className="flex items-center gap-1 mb-2">
                <label className="text-sm font-medium">大模型</label>
              </div>
              <p className="text-xs text-gray-500 mb-3">驱动模拟环境运作的模型</p>
              <Select value={engineModel} onValueChange={(value) => setEngineModel(value)}>
                <SelectTrigger className="w-full text-sm">
                  <SelectValue placeholder="选择大模型" />
                </SelectTrigger>
                <SelectContent>
                <SelectItem value="qwen3-32b">Qwen3-32B</SelectItem>
                  <SelectItem value="deepseek-r1" disabled>GPT-4o</SelectItem>
                  <SelectItem value="chatgpt-4o">ChatGPT-4o</SelectItem>
                  <SelectItem value="doubao1.5-pro">豆包1.5-Pro</SelectItem>
                  <SelectItem value="qwen2.5-72b">Qwen2.5-72B</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <div className="flex items-center gap-1 mb-2">
                <label className="text-sm font-medium">Agent模型</label>
              </div>
              <p className="text-xs text-gray-500 mb-3">驱动Agent运作的模型</p>
              <Select value={actorModel} onValueChange={(value) => setActorModel(value)}>
                <SelectTrigger className="w-full text-sm">
                  <SelectValue placeholder="选择Agent模型" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="qwen3-32b">Qwen3-32B</SelectItem>
                  <SelectItem value="deepseek-r1" disabled>GPT-4o</SelectItem>
                  <SelectItem value="chatgpt-4o">ChatGPT-4o</SelectItem>
                  <SelectItem value="doubao1.5-pro">豆包1.5-Pro</SelectItem>
                  <SelectItem value="qwen2.5-72b">Qwen2.5-72B</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div> */}

        </div>
      </div>
    </div>
  )
}
