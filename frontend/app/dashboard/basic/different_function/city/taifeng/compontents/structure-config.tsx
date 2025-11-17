"use client"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip"
import { Building, Network, Settings, MapPin, Hash, ToggleLeft, HelpCircle } from "lucide-react"

interface StructureConfigProps {
  structureType: string
  config: Record<string, any>
  onTypeChange: (type: string) => void
  onConfigChange: (config: Record<string, any>) => void
}

// 帮助提示组件
function HelpTooltip({ content }: { content: string }) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <HelpCircle className="w-3 h-3 text-gray-400 hover:text-gray-600 cursor-help" />
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">
          <p className="text-xs">{content}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

// 根据提供的schema定义结构
const STRUCTURE_SCHEMAS = [
  {
    name: "City",
    description: "基于真实地图数据，模拟角色在城市中的行动。",
    fields: [
      {
        name: "center",
        label: "城市中心坐标",
        description: "初始城市中心点经纬度",
        type: "array-number",
        defaultValue: [114.058, 22.547],
        helpText: "设置城市的地理中心点，格式为[经度, 纬度]。这将作为Agent生成和活动的参考点。",
      },
    ],
  },
  {
    name: "Network",
    description: "基于网络结构，模拟社交网络、社会网络、人际关系网络等。",
    fields: [
      {
        name: "distribution",
        label: "网络分布类型",
        description: "选择一个网络分布，配置相应参数",
        type: "select",
        helpText: "不同的网络分布模式决定了Agent之间的连接模式和信息传播路径。",
        options: [
          {
            label: "随机网络",
            value: "random",
            helpText: "每对节点之间以固定概率建立连接，适合模拟完全随机的社交关系。",
            subFields: [
              {
                name: "connection_probability",
                label: "连接概率",
                description: "连接概率",
                type: "number",
                defaultValue: 0.1,
                helpText: "任意两个Agent之间建立连接的概率，范围0-1。值越高网络越密集。",
              },
            ],
          },
          {
            label: "小世界网络",
            value: "small_world",
            helpText: "具有高聚类系数和短路径长度的网络，模拟现实中的社交网络特征。",
            subFields: [
              {
                name: "k_neighbors",
                label: "邻居数量",
                description: "每个节点的邻居数量",
                type: "integer",
                defaultValue: 4,
                helpText: "每个Agent的直接邻居数量，影响局部聚类程度。",
              },
              {
                name: "rewiring_probability",
                label: "重连概率",
                description: "重新连接概率",
                type: "number",
                defaultValue: 0.1,
                helpText: "将局部连接重新连接到远程节点的概率，创造'小世界'效应。",
              },
            ],
          },
          {
            label: "无标度网络",
            value: "scale_free",
            helpText: "少数节点拥有大量连接的网络，模拟社交媒体等平台的影响者结构。",
            subFields: [
              {
                name: "m_edges",
                label: "新增边数",
                description: "每个新节点添加的边数",
                type: "integer",
                defaultValue: 2,
                helpText: "每个新加入的Agent会连接到现有网络的边数，影响网络的增长模式。",
              },
            ],
          },
          {
            label: "连通网络",
            value: "connected",
            helpText: "确保所有节点都能相互到达的网络结构。",
            subFields: [],
          },
        ],
        defaultValue: "random",
      },
      {
        name: "node_count",
        label: "节点数量",
        description: "网络中的节点总数",
        type: "integer",
        defaultValue: 100,
        helpText: "网络中Agent的总数量，影响网络的规模和复杂度。",
      },
      {
        name: "edge_count",
        label: "边数量",
        description: "网络中的连接总数",
        type: "integer",
        defaultValue: 100,
        helpText: "Agent之间的连接总数，决定网络的密度和信息传播效率。",
      },
      {
        name: "is_directed",
        label: "有向网络",
        description: "是否为有向网络",
        type: "boolean",
        defaultValue: false,
        helpText: "有向网络中连接有方向性（如关注关系），无向网络中连接是双向的（如朋友关系）。",
      },
      {
        name: "is_weighted",
        label: "加权网络",
        description: "是否为加权网络",
        type: "boolean",
        defaultValue: false,
        helpText: "加权网络中每条连接有权重值，可以表示关系强度、距离或影响力。",
      },
      {
        name: "use_social_media",
        label: "社交媒体功能",
        description: "是否启用社交媒体功能",
        type: "boolean",
        defaultValue: false,
        helpText: "启用后Agent可以发布消息、转发内容、点赞评论等社交媒体行为。",
      },
    ],
  },
]

export function StructureConfig({ structureType, config, onTypeChange, onConfigChange }: StructureConfigProps) {
  const currentSchema = STRUCTURE_SCHEMAS.find((schema) => schema.name.toLowerCase() === structureType)

  const handleFieldChange = (fieldName: string, value: any) => {
    onConfigChange({
      ...config,
      [fieldName]: value,
    })
  }

  const handleSubFieldChange = (parentField: string, subFieldName: string, value: any) => {
    const parentValue = config[parentField] || {}
    onConfigChange({
      ...config,
      [parentField]: {
        ...parentValue,
        [subFieldName]: value,
      },
    })
  }

  const getFieldIcon = (type: string) => {
    switch (type) {
      case "array-number":
        return <MapPin className="w-3 h-3" />
      case "integer":
      case "number":
        return <Hash className="w-3 h-3" />
      case "boolean":
        return <ToggleLeft className="w-3 h-3" />
      case "select":
        return <Settings className="w-3 h-3" />
      default:
        return <Settings className="w-3 h-3" />
    }
  }

  const renderField = (field: any) => {
    const value = config[field.name] ?? field.defaultValue

    switch (field.type) {
      case "array-number":
        const arrayValue = Array.isArray(value) ? value : field.defaultValue || []
        return (
          <div className="flex gap-2">
            {arrayValue.map((val: number, index: number) => (
              <Input
                key={index}
                type="number"
                step="any"
                value={val}
                onChange={(e) => {
                  const newArray = [...arrayValue]
                  newArray[index] = Number.parseFloat(e.target.value) || 0
                  handleFieldChange(field.name, newArray)
                }}
                className="text-sm"
                placeholder={index === 0 ? "经度" : "纬度"}
              />
            ))}
          </div>
        )

      case "integer":
        return (
          <Input
            type="number"
            step="1"
            value={value}
            onChange={(e) => handleFieldChange(field.name, Number.parseInt(e.target.value) || field.defaultValue)}
            className="text-sm max-w-xs"
            placeholder={`请输入${field.label}`}
          />
        )

      case "number":
        return (
          <Input
            type="number"
            step="any"
            value={value}
            onChange={(e) => handleFieldChange(field.name, Number.parseFloat(e.target.value) || field.defaultValue)}
            className="text-sm max-w-xs"
            placeholder={`请输入${field.label}`}
          />
        )

      case "boolean":
        return (
          <div className="flex items-center space-x-2">
            <Switch checked={value} onCheckedChange={(checked) => handleFieldChange(field.name, checked)} />
            <span className="text-sm text-gray-600">{value ? "是" : "否"}</span>
          </div>
        )

      case "select":
        const selectedOption = field.options?.find((opt: any) => opt.value === value)
        return (
          <div className="space-y-4">
            <Select value={value} onValueChange={(val) => handleFieldChange(field.name, val)}>
              <SelectTrigger className="max-w-xs">
                <SelectValue placeholder={`选择${field.label}`} />
              </SelectTrigger>
              <SelectContent>
                {field.options?.map((option: any) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* 渲染子字段 */}
            {selectedOption?.subFields && selectedOption.subFields.length > 0 && (
              <Card className="bg-gray-50 border-gray-200">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Settings className="w-4 h-4" />
                    {selectedOption.label} 参数
                    <HelpTooltip content={selectedOption.helpText || "配置该网络类型的特定参数"} />
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {selectedOption.subFields.map((subField: any) => (
                    <div key={subField.name}>
                      <div className="flex items-center gap-1 mb-1">
                        <label className="text-xs font-medium flex items-center gap-1">
                          {getFieldIcon(subField.type)}
                          {subField.label}
                        </label>
                        <HelpTooltip content={subField.helpText || subField.description} />
                      </div>
                      {renderSubField(field.name, subField)}
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </div>
        )

      default:
        return (
          <Input
            value={value}
            onChange={(e) => handleFieldChange(field.name, e.target.value)}
            className="text-sm max-w-xs"
            placeholder={`请输入${field.label}`}
          />
        )
    }
  }

  const renderSubField = (parentFieldName: string, subField: any) => {
    const parentConfig = config[parentFieldName] || {}
    const value = parentConfig[subField.name] ?? subField.defaultValue

    switch (subField.type) {
      case "integer":
        return (
          <Input
            type="number"
            step="1"
            value={value}
            onChange={(e) =>
              handleSubFieldChange(
                parentFieldName,
                subField.name,
                Number.parseInt(e.target.value) || subField.defaultValue,
              )
            }
            className="text-sm max-w-xs"
          />
        )

      case "number":
        return (
          <Input
            type="number"
            step="any"
            value={value}
            onChange={(e) =>
              handleSubFieldChange(
                parentFieldName,
                subField.name,
                Number.parseFloat(e.target.value) || subField.defaultValue,
              )
            }
            className="text-sm max-w-xs"
          />
        )

      case "boolean":
        return (
          <div className="flex items-center space-x-2">
            <Switch
              checked={value}
              onCheckedChange={(checked) => handleSubFieldChange(parentFieldName, subField.name, checked)}
            />
            <span className="text-sm text-gray-600">{value ? "是" : "否"}</span>
          </div>
        )

      default:
        return (
          <Input
            value={value}
            onChange={(e) => handleSubFieldChange(parentFieldName, subField.name, e.target.value)}
            className="text-sm max-w-xs"
          />
        )
    }
  }

  const getSchemaIcon = (schemaName: string) => {
    switch (schemaName.toLowerCase()) {
      case "city":
        return <Building className="w-4 h-4 text-blue-500" />
      case "network":
        return <Network className="w-4 h-4 text-purple-500" />
      default:
        return <Settings className="w-4 h-4" />
    }
  }

  return (
    <TooltipProvider>
      <div className="space-y-4">
        <div>
          <div className="flex items-center gap-1 mb-2">
            <label className="text-sm font-medium">Structure 类型</label>
            <HelpTooltip content="选择实验的空间结构类型。城市结构适合地理位置相关的实验，网络结构适合社交关系和信息传播实验。" />
          </div>
          <Select value={structureType} onValueChange={onTypeChange}>
            <SelectTrigger className="max-w-xs">
              <SelectValue placeholder="选择Structure类型" />
            </SelectTrigger>
            <SelectContent>
              {STRUCTURE_SCHEMAS.map((schema) => (
                <SelectItem key={schema.name.toLowerCase()} value={schema.name.toLowerCase()}>
                  <div className="flex items-center gap-2">
                    {getSchemaIcon(schema.name)}
                    {schema.name}
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {currentSchema && (
          <div className="space-y-4 p-4 bg-gray-50 rounded-lg border">
            <div className="flex items-center gap-2">
              {getSchemaIcon(currentSchema.name)}
              <h4 className="text-sm font-semibold">{currentSchema.name} 配置</h4>
              <Badge variant="outline" className="text-xs">
                动态生成
              </Badge>
            </div>
            <p className="text-xs text-gray-600">{currentSchema.description}</p>

            <div className="space-y-4">
              {currentSchema.fields.map((field) => (
                <div key={field.name}>
                  <div className="flex items-center gap-1 mb-2">
                    <label className="text-xs font-medium flex items-center gap-1">
                      {getFieldIcon(field.type)}
                      {field.label}
                    </label>
                    <HelpTooltip content={field.helpText || field.description} />
                  </div>
                  {renderField(field)}
                </div>
              ))}
            </div>
          </div>
        )}

        {!structureType && (
          <div className="text-center py-6 text-gray-500 bg-gray-50 rounded-lg">
            <p className="text-sm">请先选择一个Structure类型以开始配置</p>
          </div>
        )}
      </div>
    </TooltipProvider>
  )
}
