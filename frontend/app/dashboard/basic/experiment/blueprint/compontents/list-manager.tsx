"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Plus, Edit, Trash2, Package } from "lucide-react"

interface ListItem {
  id: string
  [key: string]: any
}

interface Field {
  key: string
  label: string
  type: "text" | "textarea" | "number"
}

interface ListManagerProps {
  items: ListItem[]
  onItemsChange: (items: ListItem[]) => void
  itemType: string
  fields: Field[]
}

export function ListManager({ items = [], onItemsChange, itemType, fields }: ListManagerProps) {
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<ListItem | null>(null)
  const [formData, setFormData] = useState<Record<string, any>>({})

  const openAddDialog = () => {
    setEditingItem(null)
    setFormData({})
    setIsDialogOpen(true)
  }

  const openEditDialog = (item: ListItem) => {
    setEditingItem(item)
    setFormData({ ...item })
    setIsDialogOpen(true)
  }

  const handleSave = () => {
    if (editingItem) {
      // 编辑现有项目
      const updatedItems = items.map((item) =>
        item.id === editingItem.id ? { ...formData, id: editingItem.id } : item,
      )
      onItemsChange(updatedItems)
    } else {
      // 添加新项目
      const newItem: Omit<ListItem, 'id'> & { id?: string } = {
        ...formData,
      }
      onItemsChange([...items, newItem as ListItem])
    }
    setIsDialogOpen(false)
    setFormData({})
  }

  const handleDelete = (id: string) => {
    const updatedItems = items.filter((item) => item.id !== id)
    onItemsChange(updatedItems)
  }

  const renderField = (field: Field) => {
    const value = formData[field.key] || ""

    if (field.type === "textarea") {
      return (
        <Textarea
          value={value}
          onChange={(e) => setFormData({ ...formData, [field.key]: e.target.value })}
          placeholder={`请输入${field.label}`}
          rows={3}
        />
      )
    }

    return (
      <Input
        type={field.type}
        value={value}
        onChange={(e) => setFormData({ ...formData, [field.key]: e.target.value })}
        placeholder={`请输入${field.label}`}
      />
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-xs text-gray-600 flex items-center gap-1">
          <Package className="w-3 h-3" />
          {/* 已添加 {items.length} 个{itemType} */}
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm" onClick={openAddDialog} className="h-7 text-xs">
              <Plus className="w-3 h-3 mr-1" />
              添加{itemType}
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="text-base">{editingItem ? `编辑${itemType}` : `添加${itemType}`}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              {fields.map((field) => (
                <div key={field.key}>
                  <label className="text-xs font-medium mb-1 block">{field.label}</label>
                  {renderField(field)}
                </div>
              ))}
              <div className="flex justify-end gap-2 pt-3">
                <Button variant="outline" size="sm" onClick={() => setIsDialogOpen(false)}>
                  取消
                </Button>
                <Button size="sm" onClick={handleSave}>
                  {editingItem ? "保存" : "添加"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {items && items.length > 0 && (
        <div className="space-y-2">
          {items.map((item) => (
            <div key={item.id} className="flex items-center justify-between p-2 bg-gray-50 rounded-md">
              <div className="flex-1">
                <div className="font-medium text-sm">{item.name}</div>
                {item.value && <div className="text-xs text-gray-600 mt-0.5">值: {item.value}</div>}
                {item.description && <div className="text-xs text-gray-500 mt-0.5">{item.description}</div>}
              </div>
              <div className="flex items-center gap-1">
                <Button size="sm" variant="ghost" onClick={() => openEditDialog(item)} className="h-6 w-6 p-0">
                  <Edit className="w-3 h-3" />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => handleDelete(item.id)} className="h-6 w-6 p-0">
                  <Trash2 className="w-3 h-3" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
