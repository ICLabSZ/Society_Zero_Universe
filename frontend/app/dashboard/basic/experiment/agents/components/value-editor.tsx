"use client"

import { useState } from "react"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Plus, X } from "lucide-react"

interface ValueEditorProps {
  value: any
  onChange: (value: any) => void
}

export function ValueEditor({ value, onChange }: ValueEditorProps) {
  const [editMode, setEditMode] = useState<"auto" | "string" | "number" | "boolean" | "array" | "object">("auto")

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

  // 渲染不同类型的编辑器
  const renderEditor = () => {
    switch (currentType) {
      case "boolean":
        return (
          <div className="flex items-center space-x-2">
            <Switch checked={Boolean(value)} onCheckedChange={onChange} />
            <span className="text-sm text-gray-600">{value ? "true" : "false"}</span>
          </div>
        )

      case "number":
        return (
          <Input
            type="number"
            value={value || ""}
            onChange={(e) => onChange(Number.parseFloat(e.target.value) || 0)}
            className="h-8 text-sm"
          />
        )

      case "array":
        const arrayValue = Array.isArray(value) ? value : []
        return (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1">
              {arrayValue.map((item, index) => (
                <Badge key={index} variant="secondary" className="flex items-center gap-1">
                  {String(item)}
                  <button
                    onClick={() => {
                      const newArray = [...arrayValue]
                      newArray.splice(index, 1)
                      onChange(newArray)
                    }}
                    className="ml-1 hover:bg-gray-300 rounded-full p-0.5"
                  >
                    <X className="w-2 h-2" />
                  </button>
                </Badge>
              ))}
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const newItem = prompt("输入新项目:")
                  if (newItem !== null) {
                    onChange([...arrayValue, newItem])
                  }
                }}
                className="h-6 px-2 text-xs"
              >
                <Plus className="w-3 h-3" />
              </Button>
            </div>
          </div>
        )

      case "object":
        const objectValue = typeof value === "object" && value !== null ? value : {}
        return (
          <div className="space-y-2 p-2 border rounded">
            {Object.entries(objectValue).map(([key, val]) => (
              <div key={key} className="flex items-center gap-2 text-xs">
                <span className="w-16 text-gray-600">{key}:</span>
                <span className="flex-1 font-mono">{JSON.stringify(val)}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    const newObj = { ...objectValue }
                    delete newObj[key]
                    onChange(newObj)
                  }}
                  className="h-5 w-5 p-0 text-red-600"
                >
                  <X className="w-2 h-2" />
                </Button>
              </div>
            ))}
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                const key = prompt("输入键名:")
                const val = prompt("输入值:")
                if (key && val !== null) {
                  onChange({ ...objectValue, [key]: val })
                }
              }}
              className="h-6 px-2 text-xs"
            >
              <Plus className="w-3 h-3 mr-1" />
              添加
            </Button>
          </div>
        )

      default:
        return <Input value={String(value || "")} onChange={(e) => onChange(e.target.value)} className="h-8 text-sm" />
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Select value={editMode} onValueChange={(val) => setEditMode(val as any)}>
          <SelectTrigger className="w-20 h-6 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="auto">自动</SelectItem>
            <SelectItem value="string">文本</SelectItem>
            <SelectItem value="number">数字</SelectItem>
            <SelectItem value="boolean">布尔</SelectItem>
            <SelectItem value="array">数组</SelectItem>
            <SelectItem value="object">对象</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex-1">{renderEditor()}</div>
      </div>
    </div>
  )
}
