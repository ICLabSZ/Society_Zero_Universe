"use client"

import { FileCode, RefreshCw, HelpCircle, Edit } from "lucide-react"
import { Textarea } from "@/components/ui/textarea"
import { Button } from "@/components/ui/button"
import { SectionTitle } from "./SectionTitle"
import { HelpTooltip } from "./HelpTooltip"
import { Badge } from "@/components/ui/badge"

interface Props {
  codeRules: string
  rulesInstruction: string
  setRulesInstruction: (instruction: string) => void
  explainCodeRules: () => void
  isExplaining: boolean
  generateCodeRules: () => void
  isGenerating: boolean
  setTempCodeRules: (rules: string) => void
  setIsCodeDialogOpen: (isOpen: boolean) => void
  highlightPython: (code: string) => string
  enable: boolean
}


export function CodeRulesSection({
  codeRules,
  rulesInstruction,
  setRulesInstruction,
  explainCodeRules,
  isExplaining,
  generateCodeRules,
  isGenerating,
  setTempCodeRules,
  setIsCodeDialogOpen,
  highlightPython,
  enable
}: Props) {
  const enableFunction = enable;
  return (
    <div id="code-rules">
      <SectionTitle
        icon={<FileCode className="w-5 h-5 text-yellow-500" />}
        title="规则"
        helpText="定义实验的代码规则，这些规则将被用于控制实验的行为和逻辑。使用Python代码来表达复杂的规则和约束。"
      />
      {!enableFunction && (
        <Badge variant="outline" className="mb-2 bg-yellow-50 text-yellow-700 hover:bg-yellow-50">
          Coming Soon...
        </Badge>
      )}
      <div className="space-y-4">
        {/* 自然语言指令输入框 */}
        <div className="flex-1">
          <div className="flex items-center gap-1 mb-3">
            <label className="text-sm font-medium">规则指令与解释</label>
            <HelpTooltip content="输入自然语言指令来描述你想要的规则，或查看代码规则的解释。" />
          </div>
          <Textarea
            placeholder="输入自然语言指令来描述你想要的规则，或点击'解释'按钮查看当前代码规则的解释..."
            value={rulesInstruction}
            onChange={(e) => setRulesInstruction(e.target.value)}
            rows={4}
            className="text-sm resize-none"
            disabled={!enableFunction}
          />
        </div>

        {/* 按钮行 */}
        <div className="flex justify-center gap-4">
          <Button
            variant="outline"
            onClick={explainCodeRules}
            disabled={isExplaining || !codeRules || !enableFunction}
            className="w-32"
          >
            {isExplaining ? (
              <>
                <RefreshCw className="h-4 w-4 mr-1 animate-spin" />
                解释中...
              </>
            ) : (
              <>
                <HelpCircle className="w-4 h-4 mr-1" />
                解释规则
              </>
            )}
          </Button>
          <Button
            variant="outline"
            onClick={generateCodeRules}
            disabled={isGenerating || !enableFunction}
            className="w-32"
          >
            {isGenerating ? (
              <>
                <RefreshCw className="h-4 w-4 mr-1 animate-spin" />
                生成中...
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4 mr-1" />
                生成规则
              </>
            )}
          </Button>
        </div>

        {/* 代码显示区域 */}
        <div className="flex items-start gap-4">
          <div className="flex-1">
            <div className="flex items-center gap-1 mb-3">
              <label className="text-sm font-medium">代码规则</label>
              <HelpTooltip content="Python代码形式的规则，用于控制实验的行为和逻辑。" />
            </div>
            <div className="border rounded-md bg-gray-50 p-4 relative overflow-hidden">
              <pre
                className="font-mono text-sm whitespace-pre-wrap max-h-[300px] overflow-auto code-highlight"
                dangerouslySetInnerHTML={{
                  __html: highlightPython(codeRules || '# 代码规则将在蓝图生成后自动生成，或者点击编辑按钮手动输入')
                }}
              ></pre>
              {codeRules && codeRules.length > 500 && (
                <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-gray-50 to-transparent pointer-events-none"></div>
              )}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setTempCodeRules(codeRules);
                setIsCodeDialogOpen(true);
              }}
              className="flex-shrink-0"
            >
              <Edit className="w-4 h-4 mr-1" />
              编辑
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={generateCodeRules}
              className="flex-shrink-0"
              disabled={isGenerating || !enableFunction}
            >
              {isGenerating ? (
                <>
                  <RefreshCw className="h-4 w-4 mr-1 animate-spin" />
                  生成中...
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4 mr-1" />
                  重新生成
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
