import { useState, useRef, useLayoutEffect } from "react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Search, Filter, Plus, Copy, Trash2, Users } from "lucide-react"
import { VirtualList } from "./virtual-list"
import { Agent, AgentType } from "../hooks/useAgents"
import { cn } from "@/lib/utils"

interface AgentsListPanelProps {
  agents: Agent[]
  selectedAgent: Agent | null
  searchTerm: string
  filterType: string
  agentTypes: AgentType[]
  onSearchTermChange: (value: string) => void
  onFilterTypeChange: (value: string) => void
  onSelectAgent: (agent: Agent) => void
  onAddAgent: () => void
  onCopyAgent: (agent: Agent) => void
  onDeleteAgent: (agent: Agent) => void
}

export const AgentsListPanel = ({
  agents,
  selectedAgent,
  searchTerm,
  filterType,
  agentTypes,
  onSearchTermChange,
  onFilterTypeChange,
  onSelectAgent,
  onAddAgent,
  onCopyAgent,
  onDeleteAgent,
}: AgentsListPanelProps) => {
  const listContainerRef = useRef<HTMLDivElement>(null)
  const [listHeight, setListHeight] = useState(600)
  const [isMobile, setIsMobile] = useState(false)

  // 检测是否为移动端
  useLayoutEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 640)
    }
    checkMobile()
    window.addEventListener('resize', checkMobile)
    return () => window.removeEventListener('resize', checkMobile)
  }, [])

  useLayoutEffect(() => {
    const measure = () => {
      if (listContainerRef.current) {
        setListHeight(listContainerRef.current.clientHeight)
      }
    }
    measure()
    window.addEventListener("resize", measure)
    return () => window.removeEventListener("resize", measure)
  }, [])

  const renderAgentItem = (agent: Agent) => {
    const typeInfo = agentTypes.find(t => t.value === agent.type) || {
      icon: Users,
      color: "bg-gray-400",
      label: agent.type,
      value: agent.type,
    }
    const Icon = typeInfo.icon
    const isSelected = selectedAgent?.actor_id === agent.actor_id

    // console.log(agent)

    return (
      <div
        key={agent.actor_id}
        onClick={() => onSelectAgent(agent)}
        className={cn(
          "group flex items-center gap-2 sm:gap-3 p-2 sm:p-3 border-b border-gray-100 cursor-pointer transition-all duration-200 hover:bg-gray-50",
          isSelected && "bg-blue-50 border-blue-200",
        )}
      >
        <div className={cn("w-6 h-6 sm:w-8 sm:h-8 rounded-full flex items-center justify-center flex-shrink-0", typeInfo.color)}>
          <Icon className="w-3 h-3 sm:w-4 sm:h-4 text-white" />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1 sm:gap-2">
            <span className="font-medium text-xs sm:text-sm truncate">{agent.name || agent.actor_id}</span>
            {agent.isModified && <div className="w-2 h-2 bg-orange-500 rounded-full flex-shrink-0" />}
          </div>
          <div className="text-xs text-gray-500 truncate hidden sm:block">{agent.role}</div>
        </div>

        <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-opacity">
          <Button
            size="sm"
            variant="ghost"
            onClick={e => {
              e.stopPropagation()
              onCopyAgent(agent)
            }}
            className="h-6 w-6 sm:h-7 sm:w-7 p-0 hover:bg-blue-100"
          >
            <Copy className="w-3 h-3" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={e => {
              e.stopPropagation()
              onDeleteAgent(agent)
            }}
            className="h-6 w-6 sm:h-7 sm:w-7 p-0 hover:bg-red-100 text-red-600"
          >
            <Trash2 className="w-3 h-3" />
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3 sm:space-y-4 flex flex-col h-full">
      {/* 列表工具栏 */}
      <div className="flex flex-col gap-2">
        {/* Mobile Layout: Single row */}
        <div className="flex gap-2 items-center sm:hidden">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-400" />
            <Input
              placeholder="搜索..."
              value={searchTerm}
              withLeftIcon
              onChange={e => onSearchTermChange(e.target.value)}
              className="pl-9 h-7 text-xs"
            />
          </div>

          <Button size="sm" onClick={onAddAgent} className="h-7 w-7 p-0 bg-blue-500 hover:bg-blue-600">
            <Plus className="w-3 h-3" />
          </Button>
        </div>

        {/* Desktop Layout: Original two rows */}
        <div className="hidden sm:flex sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <Input
              placeholder="按名称或ID筛选..."
              value={searchTerm}
              withLeftIcon
              onChange={e => onSearchTermChange(e.target.value)}
              className="pl-10 h-9 text-sm"
            />
          </div>

          <div className="flex gap-2">
            <Select value={filterType} onValueChange={onFilterTypeChange}>
              <SelectTrigger className="w-36 h-9 text-sm">
                <Filter className="w-4 h-4 mr-1" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">全部类型</SelectItem>
                {agentTypes.map(type => (
                  <SelectItem key={type.value} value={type.value}>
                    {type.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button size="sm" onClick={onAddAgent} className="h-9 w-9 p-0 bg-blue-500 hover:bg-blue-600">
              <Plus className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* 虚拟列表 */}
      <div ref={listContainerRef} className="bg-white rounded-lg border flex-1 overflow-hidden">
        <VirtualList
          items={agents}
          itemHeight={isMobile ? 56 : 64}
          height={listHeight}
          renderItem={renderAgentItem}
          className="rounded-lg"
        />
      </div>
    </div>
  )
}