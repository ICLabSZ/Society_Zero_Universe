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
import { Switch } from "@/components/ui/switch"
import { Save, Plus, X, Bot } from "lucide-react"
import { useState } from "react"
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

  // 自定义值编辑器，包含类型选择
  const CustomValueEditor = ({ value, onChange }: { value: any, onChange: (value: any) => void }) => {
    const [editMode, setEditMode] = useState("auto")
    const [tempValue, setTempValue] = useState(value)

    // 检测值类型
    const detectType = (val: any): string => {
      if (val === null || val === undefined) return "string"
      if (typeof val === "boolean") return "boolean"
      if (typeof val === "number") return "number"
      if (Array.isArray(val)) return "array"
      if (typeof val === "object") return "object"
      return "string"
    }

    const currentType = editMode === "auto" ? detectType(value) : editMode

    const handleTypeChange = (type: string) => {
      setEditMode(type as any)
      // 类型改变时转换值
      if (type === "string") {
        onChange(String(value))
      } else if (type === "number") {
        onChange(Number(value) || 0)
      } else if (type === "boolean") {
        onChange(Boolean(value))
      } else if (type === "array") {
        onChange([])
      } else if (type === "object") {
        onChange({})
      }
    }

    const renderValueEditor = () => {
      switch (currentType) {
        case "boolean":
          return (
            <div className="flex items-center space-x-1">
              <Switch
                checked={Boolean(tempValue)}
                onCheckedChange={(checked) => {
                  setTempValue(checked)
                  onChange(checked)
                }}
              />
              <span className="text-xs text-gray-600 hidden sm:inline">
                {tempValue ? "true" : "false"}
              </span>
            </div>
          )

        case "number":
          return (
            <Input
              type="number"
              value={tempValue || ""}
              onChange={(e) => {
                const val = Number.parseFloat(e.target.value) || 0
                setTempValue(val)
                onChange(val)
              }}
              className="h-7 text-xs w-full"
            />
          )

        case "array":
        case "object":
          return (
            <Input
              value={JSON.stringify(tempValue)}
              onChange={(e) => {
                try {
                  const val = JSON.parse(e.target.value)
                  setTempValue(val)
                  onChange(val)
                } catch {
                  setTempValue(e.target.value)
                  onChange(e.target.value)
                }
              }}
              className="h-7 text-xs w-full"
              placeholder={currentType === "array" ? "[]" : "{}"}
            />
          )

        default: // string
          return (
            <Input
              value={tempValue || ""}
              onChange={(e) => {
                setTempValue(e.target.value)
                onChange(e.target.value)
              }}
              className="h-7 text-xs w-full"
            />
          )
      }
    }

    return (
      <div className="flex items-center gap-1 flex-1 w-full sm:flex sm:flex-row sm:flex-nowrap sm:items-center sm:gap-2">
        <Select value={currentType} onValueChange={handleTypeChange}>
          <SelectTrigger className="h-7 text-xs w-20 sm:w-32 sm:flex-shrink-0">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="z-50" position="popper">
            <SelectItem value="string">文本</SelectItem>
            <SelectItem value="number">数字</SelectItem>
            <SelectItem value="boolean">布尔</SelectItem>
            <SelectItem value="array">数组</SelectItem>
            <SelectItem value="object">对象</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex-1 min-w-[10rem]">{renderValueEditor()}</div>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-lg border h-full flex flex-col relative">
      {/* 浮动保存按钮 - 仅桌面端显示 */}
      {selectedAgent.isModified && (
        <div className="absolute top-4 right-4 z-10 hidden sm:block">
          <Button
            onClick={onSave}
            size="sm"
            disabled={isSaving}
            className="bg-green-500 hover:bg-green-600 text-white shadow-lg"
          >
            <Save className="w-4 h-4 mr-1" />
            {isSaving ? "保存中..." : "保存"}
          </Button>
        </div>
      )}

      {/* 固定头部 - 防止被滚动按钮遮挡 */}
      <div className="pt-4 sm:pt-20">
        {/* 滚动内容区域 */}
        <div className="h-[calc(100vh-280px)] sm:h-[calc(100%-5rem)] overflow-y-auto scrollbar-thin scrollbar-thumb-gray-300 scrollbar-track-gray-100 p-4 sm:p-6">
          <div className="space-y-6">
            {/* 头部信息 */}
            <div className="flex items-center gap-3">
              <Select value={selectedAgent.type} onValueChange={value => onUpdate({ type: value })}>
                <SelectTrigger className="w-32 sm:w-40 h-8">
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
              <span className="text-sm text-gray-600 truncate">{selectedAgent.actor_id}</span>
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
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium">属性 (Attributes)</label>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => addKeyValue("attrs")}
                  className="h-7 text-xs sm:text-sm"
                >
                  <Plus className="w-3 h-3 mr-1" />
                  添加属性
                </Button>
              </div>

              <div className="space-y-2">
                {Object.entries(selectedAgent.attrs).map(([key, value]) => (
                  <div key={key} className="w-full flex flex-col gap-1 sm:flex sm:flex-row sm:flex-nowrap sm:items-center sm:gap-3">
                    <Input
                      value={key}
                      onChange={e => updateKeyValue("attrs", key, e.target.value, value)}
                      className="h-7 text-xs w-24 sm:w-44 sm:flex-shrink-0"
                      placeholder="属性名"
                    />
                    <CustomValueEditor
                      value={value}
                      onChange={newValue => updateKeyValue("attrs", key, key, newValue)}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => removeKeyValue("attrs", key)}
                      className="h-6 sm:h-7 w-6 sm:w-7 p-0 text-red-600 hover:bg-red-50 flex-shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            {/* 参数配置 */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium">参数 (Parameters)</label>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => addKeyValue("params")}
                  className="h-7 text-xs sm:text-sm"
                >
                  <Plus className="w-3 h-3 mr-1" />
                  添加参数
                </Button>
              </div>

              <div className="space-y-2">
                {Object.entries(selectedAgent.params).map(([key, value]) => (
                  <div key={key} className="w-full flex flex-col gap-1 sm:flex sm:flex-row sm:flex-nowrap sm:items-center sm:gap-3">
                    <Input
                      value={key}
                      onChange={e => updateKeyValue("params", key, e.target.value, value)}
                      className="h-7 text-xs w-24 sm:w-44 sm:flex-shrink-0"
                      placeholder="参数名"
                    />
                    <CustomValueEditor
                      value={value}
                      onChange={newValue => updateKeyValue("params", key, key, newValue)}
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => removeKeyValue("params", key)}
                      className="h-6 sm:h-7 w-6 sm:w-7 p-0 text-red-600 hover:bg-red-50 flex-shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            {/* 底部留白确保滚动 */}
            <div className="h-20"></div>
          </div>
        </div>
      </div>
    </div>
  )
}
