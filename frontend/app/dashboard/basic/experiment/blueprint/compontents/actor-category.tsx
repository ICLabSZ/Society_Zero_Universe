"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Plus, Trash2, GripVertical, Edit, Users, Settings, Network, Package, ChevronDown, ChevronRight } from "lucide-react"
import { ListManager } from "./list-manager"
import { McpSelector } from "./mcp-selector"
import { Badge } from "@/components/ui/badge"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"

interface ActorParam {
  id: string
  name: string
  value: string
  description: string
}

interface ActorAttr {
  id: string
  name: string
  value: string
  description: string
}

interface ActorCategoryData {
  id: string
  type: string
  logic: string
  params: ActorParam[]
  attrs: ActorAttr[]
  count: number
  mcps: string[] // 添加这一行
}

interface ActorCategoryProps {
  categories: ActorCategoryData[]
  onCategoriesChange: (categories: ActorCategoryData[]) => void
}

export function ActorCategory({ categories = [], onCategoriesChange }: ActorCategoryProps) {
  const [isDialogOpen, setIsDialogOpen] = useState(false)
  const [editingCategory, setEditingCategory] = useState<ActorCategoryData | null>(null)
  const [formData, setFormData] = useState({
    type: "",
    logic: "",
    count: 1,
    mcps: [] as string[], // 添加这一行
  })

  const openAddDialog = () => {
    setEditingCategory(null)
    setFormData({ type: "", logic: "", count: 1, mcps: [] as string[] })
    setIsDialogOpen(true)
  }

  const openEditDialog = (category: ActorCategoryData) => {
    setEditingCategory(category)
    setFormData({
      type: category.type,
      logic: category.logic,
      count: category.count,
      mcps: category.mcps || [], // 添加这一行
    })
    setIsDialogOpen(true)
  }

  const handleSave = () => {
    if (editingCategory) {
      const updatedCategories = categories.map((cat) => (cat.id === editingCategory.id ? { ...cat, ...formData } : cat))
      onCategoriesChange(updatedCategories)
    } else {
      const newCategory: Omit<ActorCategoryData, 'id'> & { id?: string } = {
        ...formData,
        params: [],
        attrs: [],
      }
      onCategoriesChange([...categories, newCategory as ActorCategoryData])
    }
    setIsDialogOpen(false)
  }

  const handleDelete = (id: string) => {
    const updatedCategories = categories.filter((cat) => cat.id !== id)
    onCategoriesChange(updatedCategories)
  }

  const updateCategoryParams = (categoryId: string, params: ActorParam[]) => {
    const updatedCategories = categories.map((cat) => (cat.id === categoryId ? { ...cat, params } : cat))
    onCategoriesChange(updatedCategories)
  }

  const updateCategoryAttrs = (categoryId: string, attrs: ActorAttr[]) => {
    const updatedCategories = categories.map((cat) => (cat.id === categoryId ? { ...cat, attrs } : cat))
    onCategoriesChange(updatedCategories)
  }

  // 拖拽排序功能（简化版）
  const moveCategory = (fromIndex: number, toIndex: number) => {
    const newCategories = [...categories]
    const [movedCategory] = newCategories.splice(fromIndex, 1)
    newCategories.splice(toIndex, 0, movedCategory)
    onCategoriesChange(newCategories)
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-sm text-gray-600">已创建 {categories.length} 个Agent分类</div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm" onClick={openAddDialog}>
              <Plus className="w-4 h-4 mr-2" />
              添加分类
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-base flex items-center gap-2">
                <Users className="w-4 h-4" />
                {editingCategory ? "编辑Agent分类" : "添加Agent分类"}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <label className="text-xs font-medium mb-1 block">分类名称</label>
                <Input
                  value={formData.type}
                  onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                  placeholder="请输入分类名称"
                  className="text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium mb-1 block">行动逻辑</label>
                <Textarea
                  value={formData.logic}
                  onChange={(e) => setFormData({ ...formData, logic: e.target.value })}
                  placeholder="描述该分类Agent的行动逻辑..."
                  rows={3}
                  className="text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium mb-1 block">生成数量</label>
                <Input
                  type="number"
                  value={formData.count}
                  onChange={(e) => setFormData({ ...formData, count: Number.parseInt(e.target.value) || 1 })}
                  min="1"
                  className="text-sm max-w-24"
                />
              </div>
              <div>
                <label className="text-xs font-medium mb-1 flex items-center gap-1">
                  <Network className="w-3 h-3" />
                  MCPs 配置
                </label>
                <McpSelector
                  selectedMcps={formData.mcps}
                  onMcpsChange={(mcps) => setFormData({ ...formData, mcps })}
                  placeholder="为此分类选择MCP..."
                />
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <Button variant="outline" size="sm" onClick={() => setIsDialogOpen(false)}>
                  取消
                </Button>
                <Button size="sm" onClick={handleSave}>
                  {editingCategory ? "保存" : "添加"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {categories.length > 0 && (
        <div className="space-y-4">
          {categories.map((category, index) => (
            <Card key={category.id} className="relative">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <GripVertical className="w-4 h-4 text-gray-400 cursor-move" />
                    <Users className="w-4 h-4 text-purple-500" />
                    {category.type}
                    <span className="text-xs font-normal text-gray-500 bg-gray-100 px-2 py-0.5 rounded">
                      × {category.count}
                    </span>
                  </CardTitle>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" onClick={() => openEditDialog(category)} className="h-7 w-7 p-0">
                      <Edit className="w-3 h-3" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => handleDelete(category.id)} className="h-7 w-7 p-0">
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </div>
                </div>
                {category.logic && <p className="text-xs text-gray-600 mt-1">{category.logic}</p>}
                {category.mcps && category.mcps.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {category.mcps.map((mcp, index) => (
                      <Badge key={`${mcp}-${index}`} variant="outline" className="text-xs">
                        {mcp}
                      </Badge>
                    ))}
                  </div>
                )}
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <h4 className="text-xs font-medium mb-2 flex items-center gap-1">
                    <Settings className="w-3 h-3" />
                    参数配置
                  </h4>
                  <Collapsible defaultOpen={false} className="w-full">
                    <CollapsibleTrigger asChild>
                      <Button variant="ghost" size="sm" className="flex items-center justify-between w-full border rounded-md px-3 py-1 mb-2">
                        <span className="text-xs font-medium">
                          {category.params?.length || 0} 个参数
                        </span>
                        <span className="flex items-center text-xs text-gray-500">
                          点击展开/折叠
                        </span>
                      </Button>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <ListManager
                        items={category.params}
                        onItemsChange={(params) => updateCategoryParams(category.id, params as ActorParam[])}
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
                  <h4 className="text-xs font-medium mb-2 flex items-center gap-1">
                    <Package className="w-3 h-3" />
                    属性配置
                  </h4>
                  <Collapsible defaultOpen={false} className="w-full">
                    <CollapsibleTrigger asChild>
                      <Button variant="ghost" size="sm" className="flex items-center justify-between w-full border rounded-md px-3 py-1 mb-2">
                        <span className="text-xs font-medium">
                          {category.attrs?.length || 0} 个属性
                        </span>
                        <span className="flex items-center text-xs text-gray-500">
                          点击展开/折叠
                        </span>
                      </Button>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <ListManager
                        items={category.attrs}
                        onItemsChange={(attrs) => updateCategoryAttrs(category.id, attrs as ActorAttr[])}
                        itemType="属性"
                        fields={[
                          { key: "name", label: "属性名称", type: "text" },
                          { key: "value", label: "属性值", type: "text" },
                          { key: "description", label: "描述", type: "textarea" },
                        ]}
                      />
                    </CollapsibleContent>
                  </Collapsible>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
