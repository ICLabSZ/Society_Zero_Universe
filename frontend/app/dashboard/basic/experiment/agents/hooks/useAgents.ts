import { useState, useEffect, useMemo, useCallback, useRef } from "react"
import apiClient from "@/app/dashboard/basic/lib/api/client"
import { toast } from "@/hooks/use-toast"
import { Users } from "lucide-react"
import { AGENT_TYPES as AgentTypeDefinitions } from "../lib/constants"
import { compare } from "fast-json-patch"

export interface Agent {
  actor_id: string
  type: string
  name: string
  role: string
  attrs: Record<string, any>
  params: Record<string, any>
  isModified?: boolean
}

export interface AgentType {
  value: string
  label: string
  icon: React.ElementType
  color: string
}

// 定义操作类型
type Operation =
  | { op: "add", actor_data: Omit<Agent, "isModified"> }
  | { op: "update", actor_id: string, patch: any[] }
  | { op: "remove", actor_id: string };

export const useAgents = (experimentID: string | null) => {
  const [agents, setAgents] = useState<Agent[]>([])
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null)
  const [searchTerm, setSearchTerm] = useState("")
  const [filterType, setFilterType] = useState<string>("all")
  const [agentTypes, setAgentTypes] = useState<AgentType[]>([])
  const [isSaving, setIsSaving] = useState(false)

  // 保存待处理的操作
  const pendingOperations = useRef<Operation[]>([])
  // 保存最后一次从服务器获取的agents状态
  const serverAgents = useRef<Record<string, Agent>>({})
  // 添加自动保存的防抖计时器
  const autoSaveTimeout = useRef<NodeJS.Timeout | null>(null)

  const fetchAgents = useCallback(async () => {
    if (!experimentID) return
    try {
      const res = await apiClient.get<any[]>(`/experiments/${experimentID}/actors`)
      console.log("res", res)
      const mappedAgents: Agent[] = (res || []).map(d => ({
        actor_id: d.id,
        name: d.name,
        type: d.type,
        role: d.role,
        attrs: d.attrs,
        params: d.params,
        isModified: false,
      }))
      console.log("mappedAgents", mappedAgents)
      setAgents(mappedAgents)

      // 更新服务器状态缓存
      serverAgents.current = mappedAgents.reduce((acc, agent) => {
        acc[agent.actor_id] = { ...agent };
        return acc;
      }, {} as Record<string, Agent>);

      // 清空待处理操作
      pendingOperations.current = [];

      if (mappedAgents.length > 0) {
        setSelectedAgent(currentSelected => {
          if (!currentSelected) return mappedAgents[0]
          const newSelected = mappedAgents.find(a => a.actor_id === currentSelected.actor_id)
          return newSelected ?? mappedAgents[0]
        })
      } else {
        setSelectedAgent(null)
      }
    } catch (error) {
      console.error("Failed to fetch actors:", error)
      toast({ title: "获取智能体失败", variant: "destructive" })
    }
  }, [experimentID])

  const fetchAgentTypes = useCallback(async () => {
    if (!experimentID) return
    try {
      const res = await apiClient.get(`/experiments/${experimentID}/blueprint`)
      const categories = res?.actor_categories

      if (categories && Array.isArray(categories)) {
        const mappedTypes = categories
          .map((cat: { type: string; label?: string }) => {
            const definition = AgentTypeDefinitions.find(def => def.value === cat.type)
            return {
              value: cat.type,
              label: cat.label || cat.type.charAt(0).toUpperCase() + cat.type.slice(1),
              icon: definition?.icon || Users,
              color: definition?.color || "bg-gray-400",
            }
          })
          .filter((type, index, arr) => arr.findIndex(t => t.value === type.value) === index)
        setAgentTypes(mappedTypes)
      } else {
        setAgentTypes(AgentTypeDefinitions)
      }
    } catch (error) {
      console.error("Failed to fetch agent types from blueprint:", error)
      toast({ title: "获取智能体类型失败", description: "将使用默认类型。", variant: "destructive" })
      setAgentTypes(AgentTypeDefinitions) // Fallback on error
    }
  }, [experimentID])

  useEffect(() => {
    if (experimentID) {
      fetchAgents()
      fetchAgentTypes()
    }
  }, [experimentID, fetchAgents, fetchAgentTypes])

  const filteredAgents = useMemo(() => {
    return agents.filter(agent => {
      const matchesSearch =
        agent.actor_id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        agent.role.toLowerCase().includes(searchTerm.toLowerCase()) ||
        ( agent.attrs?.name && String(agent.name).toLowerCase().includes(searchTerm.toLowerCase()))
      const matchesFilter = filterType === "all" || agent.type === filterType
      return matchesSearch && matchesFilter
    })
  }, [agents, searchTerm, filterType])

  const updateAgent = (updates: Partial<Agent>) => {
    if (!selectedAgent) return
    const updatedAgent = { ...selectedAgent, ...updates, isModified: true }
    setSelectedAgent(updatedAgent)
    setAgents(prev => prev.map(agent => (agent.actor_id === selectedAgent.actor_id ? updatedAgent : agent)))

    // 添加更新操作
    const serverAgent = serverAgents.current[selectedAgent.actor_id];
    if (serverAgent) {
      // 移除前端特有的 isModified 属性，避免生成与后端无关的 patch 操作
      const { isModified: _, ...cleanServerAgent } = serverAgent;
      const { isModified: __, ...cleanUpdatedAgent } = updatedAgent;

      // 使用fast-json-patch的compare函数生成标准JSON Patch
      const patch = compare(cleanServerAgent, cleanUpdatedAgent);

      // 查找并替换现有的更新操作，或添加新操作
      const existingOpIndex = pendingOperations.current.findIndex(
        op => op.op === "update" && op.actor_id === selectedAgent.actor_id
      );

      if (existingOpIndex >= 0) {
        pendingOperations.current[existingOpIndex] = { op: "update", actor_id: selectedAgent.actor_id, patch };
      } else {
        pendingOperations.current.push({ op: "update", actor_id: selectedAgent.actor_id, patch });
      }
    }

    // 触发自动保存
    scheduleAutoSave();
  }

  const addAgent = () => {
    const newAgent: Agent = {
      actor_id: `new_agent_${Date.now()}`,
      name: "新智能体",
      type: "citizen",
      role: "新创建的智能体，请编辑其角色描述...",
      attrs: { name: "新智能体", age: 25, active: true },
      params: { energy: 100, happiness: 50 },
      isModified: true,
    }
    setAgents(prev => [...prev, newAgent])
    setSelectedAgent(newAgent)

    // 添加新增操作
    const { isModified, ...actorData } = newAgent;
    pendingOperations.current.push({ op: "add", actor_data: actorData });

    // 触发自动保存
    scheduleAutoSave();

    toast({ title: "添加成功", description: "新智能体已创建，请完善其信息" })
  }

  const copyAgent = (agentToCopy: Agent) => {
    const newAgent: Agent = {
      ...agentToCopy,
      actor_id: `${agentToCopy.type}_${String(Date.now()).slice(-3)}`,
      isModified: true,
    }
    setAgents(prev => [...prev, newAgent])

    // 添加新增操作
    const { isModified, ...actorData } = newAgent;
    pendingOperations.current.push({ op: "add", actor_data: actorData });

    // 触发自动保存
    scheduleAutoSave();

    toast({ title: "复制成功", description: `已创建 ${agentToCopy.actor_id} 的副本` })
  }

  const deleteAgent = (agentToDelete: Agent) => {
    setAgents(prev => prev.filter(a => a.actor_id !== agentToDelete.actor_id))
    if (selectedAgent?.actor_id === agentToDelete.actor_id) {
      setSelectedAgent(agents.find(a => a.actor_id !== agentToDelete.actor_id) || null)
    }

    // 添加删除操作
    // 如果是新添加的还未保存到服务器的智能体，则从待处理操作中移除相关操作
    if (!serverAgents.current[agentToDelete.actor_id]) {
      pendingOperations.current = pendingOperations.current.filter(op =>
        !(op.op === "add" && op.actor_data.actor_id === agentToDelete.actor_id)
      );
    } else {
      // 如果是服务器上已有的智能体，添加删除操作
      pendingOperations.current.push({ op: "remove", actor_id: agentToDelete.actor_id });
    }

    // 触发自动保存
    scheduleAutoSave();

    toast({ title: "删除成功", description: `智能体 ${agentToDelete.actor_id} 已被删除` })
  }

  const saveAgent = async () => {
    if (!selectedAgent) return

    // 更新本地状态
    const savedAgent = { ...selectedAgent, isModified: false }
    setSelectedAgent(savedAgent)
    setAgents(prev => prev.map(agent => (agent.actor_id === selectedAgent.actor_id ? savedAgent : agent)))

    // 保存到服务器
    await saveChanges();
  }

  // 保存所有待处理的操作到服务器
  const saveChanges = async () => {
    if (!experimentID || pendingOperations.current.length === 0) return;

    try {
      setIsSaving(true);

      // 调用后端API，发送批量操作
      await apiClient.patch(
        `/experiments/${experimentID}/actors`,
        pendingOperations.current
      );

      // 操作成功，更新本地状态
      const updatedAgents = agents.map(agent => ({ ...agent, isModified: false }));
      setAgents(updatedAgents);
      if (selectedAgent) {
        setSelectedAgent({ ...selectedAgent, isModified: false });
      }

      // 更新服务器状态缓存
      serverAgents.current = updatedAgents.reduce((acc, agent) => {
        acc[agent.actor_id] = { ...agent };
        return acc;
      }, {} as Record<string, Agent>);

      // 清空待处理操作
      pendingOperations.current = [];

      toast({ title: "保存成功", description: "所有智能体修改已保存" });
    } catch (error) {
      console.error("保存智能体失败:", error);
      toast({
        title: "保存失败",
        description: error instanceof Error ? error.message : "保存智能体时发生错误",
        variant: "destructive"
      });
    } finally {
      setIsSaving(false);
    }
  };

  // 检查是否有未保存的更改
  const hasUnsavedChanges = useMemo(() => {
    return pendingOperations.current.length > 0 || agents.some(agent => agent.isModified);
  }, [agents]);

  // 添加自动保存调度函数
  const scheduleAutoSave = () => {
    // 清除现有的定时器
    if (autoSaveTimeout.current) {
      clearTimeout(autoSaveTimeout.current);
    }

    // 设置新的定时器，2秒后自动保存
    autoSaveTimeout.current = setTimeout(() => {
      if (pendingOperations.current.length > 0) {
        saveChanges();
      }
    }, 2000);
  };

  // 清理自动保存定时器
  useEffect(() => {
    return () => {
      if (autoSaveTimeout.current) {
        clearTimeout(autoSaveTimeout.current);
      }
    };
  }, []);

  return {
    agents,
    selectedAgent,
    setSelectedAgent,
    filteredAgents,
    searchTerm,
    setSearchTerm,
    filterType,
    setFilterType,
    fetchAgents,
    addAgent,
    agentTypes,
    copyAgent,
    deleteAgent,
    updateAgent,
    saveAgent,
    saveChanges,
    hasUnsavedChanges,
    isSaving
  }
}
