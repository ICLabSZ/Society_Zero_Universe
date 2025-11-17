import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Input } from "@/components/ui/input"
import { Save, Plus, X, Bot } from "lucide-react"
import { ValueEditor } from "./value-editor"
import { Agent, AgentType } from "../hooks/useAgents"
// import { AGENT_TYPES } from "../lib/constants"

interface AgentDetailPanelProps {
  selectedAgent: Agent | null
  agentTypes: AgentType[]
  onUpdate: (updates: Partial<Agent>) => void
  onSave: () => void
  isSaving?: boolean
}

export const AgentDetailPanel = ({
  selectedAgent,
  agentTypes,
  onUpdate,
  onSave,
  isSaving = false,
}: AgentDetailPanelProps) => {
  if (!selectedAgent) {
    return (
      <div className="bg-white rounded-lg border p-12 text-center text-gray-500 h-full flex flex-col items-center justify-center">
        <Bot className="w-12 h-12 mx-auto mb-4 text-gray-300" />
        <p>选择一个智能体以查看和编辑详情</p>
      </div>
    )
  }

  const addKeyValue = (type: "attrs" | "params") => {
    const newKey = `new_${type.slice(0, -1)}_${Date.now()}`
    onUpdate({
      [type]: {
        ...selectedAgent[type],
        [newKey]: "",
      },
    })
  }

  const removeKeyValue = (type: "attrs" | "params", key: string) => {
    const updated = { ...selectedAgent[type] }
    delete updated[key]
    onUpdate({ [type]: updated })
  }

  const updateKeyValue = (type: "attrs" | "params", oldKey: string, newKey: string, value: any) => {
    const updated = { ...selectedAgent[type] }
    if (oldKey !== newKey) {
      delete updated[oldKey]
    }
    updated[newKey] = value
    onUpdate({ [type]: updated })
  }

  return (
    <div className="bg-white rounded-lg border p-6 space-y-6 h-full flex flex-col">
      {/* 头部信息 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Select value={selectedAgent.type} onValueChange={value => onUpdate({ type: value })}>
            <SelectTrigger className="w-32 h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {agentTypes.map(type => (
                <SelectItem key={type.value} value={type.value}>
                  {type.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-sm text-gray-600">{selectedAgent.actor_id}</span>
        </div>

        {selectedAgent.isModified && (
          <Button
            onClick={onSave}
            size="sm"
            disabled={isSaving}
            className="bg-green-500 hover:bg-green-600 text-white"
          >
            <Save className="w-4 h-4 mr-1" />
            {isSaving ? "保存中..." : "保存更改"}
          </Button>
        )}
      </div>

      {/* 角色描述 */}
      <div className="space-y-2">
        <label className="text-sm font-medium">角色描述</label>
        <Textarea
          value={selectedAgent.role}
          onChange={e => onUpdate({ role: e.target.value })}
          rows={4}
          className="resize-none"
        />
      </div>

      {/* 属性配置 */}
      <div className="space-y-3 flex flex-col flex-1 overflow-y-auto">
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium">属性 (Attributes)</label>
          <Button size="sm" variant="outline" onClick={() => addKeyValue("attrs")} className="h-7">
            <Plus className="w-3 h-3 mr-1" />
            添加属性
          </Button>
        </div>

        <div className="space-y-2">
          {Object.entries(selectedAgent.attrs).map(([key, value]) => (
            <div key={key} className="flex items-start gap-2">
              <Input
                value={key}
                onChange={e => updateKeyValue("attrs", key, e.target.value, value)}
                className="w-32 h-8 text-sm"
                placeholder="属性名"
              />
              <div className="flex-1">
                <ValueEditor value={value} onChange={newValue => updateKeyValue("attrs", key, key, newValue)} />
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => removeKeyValue("attrs", key)}
                className="h-8 w-8 p-0 text-red-600 hover:bg-red-50"
              >
                <X className="w-3 h-3" />
              </Button>
            </div>
          ))}
        </div>
      </div>

      {/* 参数配置 */}
      <div className="space-y-3 flex flex-col flex-1 overflow-y-auto">
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium">参数 (Parameters)</label>
          <Button size="sm" variant="outline" onClick={() => addKeyValue("params")} className="h-7">
            <Plus className="w-3 h-3 mr-1" />
            添加参数
          </Button>
        </div>

        <div className="space-y-2">
          {Object.entries(selectedAgent.params).map(([key, value]) => (
            <div key={key} className="flex items-start gap-2">
              <Input
                value={key}
                onChange={e => updateKeyValue("params", key, e.target.value, value)}
                className="w-32 h-8 text-sm"
                placeholder="参数名"
              />
              <div className="flex-1">
                <ValueEditor value={value} onChange={newValue => updateKeyValue("params", key, key, newValue)} />
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => removeKeyValue("params", key)}
                className="h-8 w-8 p-0 text-red-600 hover:bg-red-50"
              >
                <X className="w-3 h-3" />
              </Button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}