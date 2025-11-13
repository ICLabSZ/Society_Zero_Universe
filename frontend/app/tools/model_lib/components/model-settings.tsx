"use client"

import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import type { ModelConfig } from "@/app/tools/model_lib/page"

interface ModelSettingsProps {
  config: ModelConfig
  onUpdate: (updates: Partial<ModelConfig>) => void
}

export default function ModelSettings({ config, onUpdate }: ModelSettingsProps) {
  return (
    <div className="space-y-4 max-h-96 overflow-y-auto">
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="name">模型名称</Label>
          <Input id="name" value={config.name} onChange={(e) => onUpdate({ name: e.target.value })} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="model">模型</Label>
          <Input
            id="model"
            value={config.model}
            onChange={(e) => onUpdate({ model: e.target.value })}
            placeholder="Qwen/QwQ-32B-Preview"
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="baseUrl">Base URL</Label>
        <Input
          id="baseUrl"
          value={config.baseUrl}
          onChange={(e) => onUpdate({ baseUrl: e.target.value })}
          placeholder="https://api.siliconflow.cn/v1"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="apiKey">API Key</Label>
        <Input
          id="apiKey"
          type="password"
          value={config.apiKey}
          onChange={(e) => onUpdate({ apiKey: e.target.value })}
          placeholder="sk-..."
        />
      </div>

      <div className="space-y-2">
        <Label>Temperature: {config.temperature}</Label>
        <Slider
          value={[config.temperature]}
          onValueChange={([value]) => onUpdate({ temperature: value })}
          max={2}
          min={0}
          step={0.1}
          className="w-full"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Max Tokens: {config.maxTokens}</Label>
          <Slider
            value={[config.maxTokens]}
            onValueChange={([value]) => onUpdate({ maxTokens: value })}
            max={4096}
            min={1}
            step={1}
            className="w-full"
          />
        </div>
        <div className="space-y-2">
          <Label>Top P: {config.topP}</Label>
          <Slider
            value={[config.topP]}
            onValueChange={([value]) => onUpdate({ topP: value })}
            max={1}
            min={0}
            step={0.01}
            className="w-full"
          />
        </div>
      </div>

      {/* SiliconFlow 特有参数 */}
      <div className="border-t pt-4">
        {/* <h4 className="text-sm font-medium mb-3">SiliconFlow 参数</h4> */}
        
        <div className="space-y-4">
          {/* <div className="flex items-center justify-between"> */}
            {/* <Label htmlFor="enableThinking">启用思考模式</Label>
            <Switch
              id="enableThinking"
              checked={config.enableThinking || false}
              onCheckedChange={(checked) => onUpdate({ enableThinking: checked })}
            />
          </div> */}

          {config.enableThinking && (
            <div className="space-y-2">
              <Label>思考预算: {config.thinkingBudget || 4096}</Label>
              <Slider
                value={[config.thinkingBudget || 4096]}
                onValueChange={([value]) => onUpdate({ thinkingBudget: value })}
                max={8192}
                min={1024}
                step={256}
                className="w-full"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Min P: {config.minP || 0.05}</Label>
              <Slider
                value={[config.minP || 0.05]}
                onValueChange={([value]) => onUpdate({ minP: value })}
                max={1}
                min={0}
                step={0.01}
                className="w-full"
              />
            </div>
            {/* <div className="space-y-2">
              <Label>Top K: {config.topK || 50}</Label>
              <Slider
                value={[config.topK || 50]}
                onValueChange={([value]) => onUpdate({ topK: value })}
                max={100}
                min={1}
                step={1}
                className="w-full"
              />
            </div> */}
            <div className="space-y-2">
              <Label>频率惩罚: {config.frequencyPenalty || 0.5}</Label>
              <Slider
                value={[config.frequencyPenalty || 0.5]}
                onValueChange={([value]) => onUpdate({ frequencyPenalty: value })}
                max={2}
                min={0}
                step={0.1}
                className="w-full"
              />
            </div>
          </div>

          {/* <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>频率惩罚: {config.frequencyPenalty || 0.5}</Label>
              <Slider
                value={[config.frequencyPenalty || 0.5]}
                onValueChange={([value]) => onUpdate({ frequencyPenalty: value })}
                max={2}
                min={0}
                step={0.1}
                className="w-full"
              />
            </div> */}
            {/* <div className="space-y-2">
              <Label>生成数量: {config.n || 1}</Label>
              <Slider
                value={[config.n || 1]}
                onValueChange={([value]) => onUpdate({ n: value })}
                max={4}
                min={1}
                step={1}
                className="w-full"
              />
            </div> */}
          {/* </div> */}

          <div className="space-y-2">
            <Label htmlFor="stop">停止词 (用逗号分隔)</Label>
            <Input
              id="stop"
              value={Array.isArray(config.stop) ? config.stop.join(", ") : config.stop || ""}
              onChange={(e) => {
                const value = e.target.value.trim()
                if (value === "") {
                  onUpdate({ stop: null })
                } else {
                  const stopWords = value.split(",").map(s => s.trim()).filter(s => s.length > 0)
                  onUpdate({ stop: stopWords.length === 1 ? stopWords[0] : stopWords })
                }
              }}
              placeholder="例如: 停止, end, ..."
            />
          </div>
                  </div>
        </div>
      </div>
  )
}
