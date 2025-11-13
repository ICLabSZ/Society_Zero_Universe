'use client';

import React, { useState, useCallback } from 'react';
import { Plus, Pencil, Trash, User, Check, X  } from "lucide-react"
import { Agent, AgentTemplate } from '@/app/tools/survey/types';
import { AGENT_TEMPLATES, AGENT_CATEGORIES } from '@/app/tools/survey/lib/constants';

interface Props {
  selectedAgents: string[];
  onAgentsChange: (selectedAgentIds: string[], allAgents: Agent[]) => void;
}

export const AgentManager: React.FC<Props> = ({ selectedAgents, onAgentsChange }) => {
  const [agents, setAgents] = useState<Agent[]>([
    // 将模板转换为默认智能体
    ...AGENT_TEMPLATES.map(template => ({
      id: template.id,
      name: template.name,
      description: template.description,
      systemPrompt: template.systemPrompt,
      attributes: template.attributes,
      isCustom: false,
      isEnabled: selectedAgents.includes(template.id)
    }))
  ]);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('demographic');

  // 新智能体表单状态
  const [newAgent, setNewAgent] = useState<Partial<Agent>>({
    name: '',
    description: '',
    systemPrompt: '',
    attributes: {},
    isCustom: true,
    isEnabled: true
  });

  // 切换智能体启用状态
  const toggleAgent = useCallback((agentId: string) => {
    const newSelectedAgents = selectedAgents.includes(agentId)
      ? selectedAgents.filter(id => id !== agentId)
      : [...selectedAgents, agentId];
    
    onAgentsChange(newSelectedAgents, agents);
    
    setAgents(prev => prev.map(agent => 
      agent.id === agentId 
        ? { ...agent, isEnabled: !agent.isEnabled }
        : agent
    ));
  }, [selectedAgents, onAgentsChange]);

  // 创建新智能体
  const createAgent = useCallback(() => {
    if (!newAgent.name || !newAgent.description) {
      alert('请填写智能体名称和描述');
      return;
    }

    const agent: Agent = {
      id: `custom_${Date.now()}`,
      name: newAgent.name!,
      description: newAgent.description!,
      systemPrompt: newAgent.systemPrompt || `你是${newAgent.name}，${newAgent.description}。请以这个身份回答问题。`,
      attributes: newAgent.attributes || {},
      isCustom: true,
      isEnabled: true
    };

    const newAgents = [...agents, agent];
    setAgents(newAgents);
    onAgentsChange([...selectedAgents, agent.id], newAgents);
    
    // 重置表单
    setNewAgent({
      name: '',
      description: '',
      systemPrompt: '',
      attributes: {},
      isCustom: true,
      isEnabled: true
    });
    setShowCreateForm(false);
  }, [newAgent, selectedAgents, onAgentsChange]);

  // 删除智能体
  const deleteAgent = useCallback((agentId: string) => {
    if (!confirm('确定要删除这个智能体吗？')) return;
    
    const newAgents = agents.filter(agent => agent.id !== agentId);
    setAgents(newAgents);
    onAgentsChange(selectedAgents.filter(id => id !== agentId), newAgents);
  }, [selectedAgents, onAgentsChange]);

  // 编辑智能体
  const updateAgent = useCallback((updatedAgent: Agent) => {
    setAgents(prev => prev.map(agent => 
      agent.id === updatedAgent.id ? updatedAgent : agent
    ));
    setEditingAgent(null);
  }, []);

  // 从模板创建智能体
  const createFromTemplate = useCallback((template: AgentTemplate) => {
    const agent: Agent = {
      id: `template_${template.id}_${Date.now()}`,
      name: `${template.name} (副本)`,
      description: template.description,
      systemPrompt: template.systemPrompt,
      attributes: { ...template.attributes },
      isCustom: true,
      isEnabled: true
    };

    const newAgents = [...agents, agent];
    setAgents(newAgents);
    onAgentsChange([...selectedAgents, agent.id], newAgents);
  }, [selectedAgents, onAgentsChange]);

  // 按类别过滤智能体
  const getAgentsByCategory = (category?: string) => {
    if (!category) return agents;
    
    return agents.filter(agent => {
      const template = AGENT_TEMPLATES.find(t => t.id === agent.id);
      return template?.category === category || (agent.isCustom && category === 'custom');
    });
  };

  return (
    <div className="space-y-6">
      {/* 头部 */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-gray-900">智能体管理</h3>
          <p className="text-sm text-gray-600">
            选择或创建智能体来模拟不同群体的回答模式
          </p>
        </div>
        <div className="flex space-x-2">
          <button
            onClick={() => setShowCreateForm(true)}
            className="inline-flex items-center px-3 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-blue-600 hover:bg-blue-700"
          >
            <Plus className="w-4 h-4 mr-2" />
            创建智能体
          </button>
        </div>
      </div>

      {/* 类别过滤 */}
      <div className="flex space-x-1 bg-gray-100 rounded-lg p-1">
        <button
          onClick={() => setSelectedCategory('')}
          className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${
            selectedCategory === '' 
              ? 'bg-white text-blue-600 shadow-sm' 
              : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          全部
        </button>
        {AGENT_CATEGORIES.map(category => (
          <button
            key={category.value}
            onClick={() => setSelectedCategory(category.value)}
            className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${
              selectedCategory === category.value 
                ? 'bg-white text-blue-600 shadow-sm' 
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            {category.label}
          </button>
        ))}
      </div>

      {/* 智能体列表 */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {getAgentsByCategory(selectedCategory).map(agent => (
          <div
            key={agent.id}
            className={`border rounded-lg p-4 transition-all cursor-pointer ${
              selectedAgents.includes(agent.id)
                ? 'border-blue-500 bg-blue-50'
                : 'border-gray-200 hover:border-gray-300'
            }`}
            onClick={() => toggleAgent(agent.id)}
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center space-x-2">
                <User className="w-5 h-5 text-gray-400" />
                <div className="flex-1 min-w-0">
                  <h4 className="text-sm font-medium text-gray-900 truncate">
                    {agent.name}
                  </h4>
                  <p className="text-xs text-gray-500 mt-1">
                    {agent.description}
                  </p>
                </div>
              </div>
              <div className="flex items-center space-x-1 ml-2">
                {selectedAgents.includes(agent.id) && (
                  <Check className="w-4 h-4 text-blue-600" />
                )}
                {agent.isCustom && (
                  <div className="flex space-x-1">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingAgent(agent);
                      }}
                      className="p-1 text-gray-400 hover:text-gray-600"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteAgent(agent.id);
                      }}
                      className="p-1 text-gray-400 hover:text-red-600"
                    >
                      <Trash className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* 属性预览 */}
            <div className="mt-3 space-y-1">
              {agent.attributes.age && (
                <span className="inline-block px-2 py-1 text-xs bg-gray-100 text-gray-700 rounded">
                  年龄: {agent.attributes.age}
                </span>
              )}
              {agent.attributes.profession && (
                <span className="inline-block px-2 py-1 text-xs bg-gray-100 text-gray-700 rounded ml-1">
                  职业: {agent.attributes.profession}
                </span>
              )}
              {agent.attributes.education && (
                <span className="inline-block px-2 py-1 text-xs bg-gray-100 text-gray-700 rounded ml-1">
                  教育: {agent.attributes.education}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* 已选择的智能体统计 */}
      {selectedAgents.length > 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="text-sm font-medium text-blue-900">
                已选择 {selectedAgents.length} 个智能体
              </h4>
              <p className="text-xs text-blue-700 mt-1">
                实验将为每个模型和智能体组合生成响应
              </p>
            </div>
            <button
              onClick={() => onAgentsChange([], agents)}
              className="text-blue-600 hover:text-blue-800 text-sm font-medium"
            >
              清空选择
            </button>
          </div>
        </div>
      )}

      {/* 创建智能体模态框 */}
      {showCreateForm && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold">创建自定义智能体</h3>
              <button
                onClick={() => setShowCreateForm(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  智能体名称 *
                </label>
                <input
                  type="text"
                  value={newAgent.name || ''}
                  onChange={(e) => setNewAgent(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                  placeholder="例如：中年医生"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  智能体描述 *
                </label>
                <textarea
                  value={newAgent.description || ''}
                  onChange={(e) => setNewAgent(prev => ({ ...prev, description: e.target.value }))}
                  rows={3}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                  placeholder="描述这个智能体的基本特征和背景"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  系统提示词
                </label>
                <textarea
                  value={newAgent.systemPrompt || ''}
                  onChange={(e) => setNewAgent(prev => ({ ...prev, systemPrompt: e.target.value }))}
                  rows={4}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                  placeholder="可选，如果不填写将自动生成基础提示词"
                />
              </div>

              {/* 基本属性 */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    年龄
                  </label>
                  <input
                    type="number"
                    value={newAgent.attributes?.age || ''}
                    onChange={(e) => setNewAgent(prev => ({
                      ...prev,
                      attributes: { ...prev.attributes, age: parseInt(e.target.value) || undefined }
                    }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    性别
                  </label>
                  <select
                    value={newAgent.attributes?.gender || ''}
                    onChange={(e) => setNewAgent(prev => ({
                      ...prev,
                      attributes: { ...prev.attributes, gender: e.target.value as any || undefined }
                    }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="">请选择</option>
                    <option value="male">男性</option>
                    <option value="female">女性</option>
                    <option value="other">其他</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    教育水平
                  </label>
                  <select
                    value={newAgent.attributes?.education || ''}
                    onChange={(e) => setNewAgent(prev => ({
                      ...prev,
                      attributes: { ...prev.attributes, education: e.target.value as any || undefined }
                    }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="">请选择</option>
                    <option value="high_school">高中</option>
                    <option value="college">大学</option>
                    <option value="graduate">研究生</option>
                    <option value="phd">博士</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    职业
                  </label>
                  <input
                    type="text"
                    value={newAgent.attributes?.profession || ''}
                    onChange={(e) => setNewAgent(prev => ({
                      ...prev,
                      attributes: { ...prev.attributes, profession: e.target.value || undefined }
                    }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                    placeholder="例如：软件工程师"
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-3 pt-4">
                <button
                  onClick={() => setShowCreateForm(false)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-md"
                >
                  取消
                </button>
                <button
                  onClick={createAgent}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md"
                >
                  创建智能体
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 编辑智能体模态框 */}
      {editingAgent && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold">编辑智能体</h3>
              <button
                onClick={() => setEditingAgent(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  智能体名称 *
                </label>
                <input
                  type="text"
                  value={editingAgent.name}
                  onChange={(e) => setEditingAgent(prev => prev ? ({ ...prev, name: e.target.value }) : null)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  智能体描述 *
                </label>
                <textarea
                  value={editingAgent.description}
                  onChange={(e) => setEditingAgent(prev => prev ? ({ ...prev, description: e.target.value }) : null)}
                  rows={3}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  系统提示词
                </label>
                <textarea
                  value={editingAgent.systemPrompt}
                  onChange={(e) => setEditingAgent(prev => prev ? ({ ...prev, systemPrompt: e.target.value }) : null)}
                  rows={4}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                />
              </div>

              <div className="flex justify-end space-x-3 pt-4">
                <button
                  onClick={() => setEditingAgent(null)}
                  className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-md"
                >
                  取消
                </button>
                <button
                  onClick={() => editingAgent && updateAgent(editingAgent)}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md"
                >
                  保存更改
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}; 