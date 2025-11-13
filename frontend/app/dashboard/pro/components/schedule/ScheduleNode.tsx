"use client"

import { memo, useState } from 'react';
import { Handle, Position, NodeProps } from 'reactflow';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Copy, Check, Info } from 'lucide-react';
import type { ScheduleNodeData, Operator } from '@/app/dashboard/pro/lib/schedule/types';

/**
 * 获取操作符类型对应的颜色
 */
function getOperatorColor(type: string): string {
  const colorMap: Record<string, string> = {
    instruct: 'bg-blue-500 text-white',
    behavior: 'bg-green-500 text-white',
    interview: 'bg-purple-500 text-white',
    rule: 'bg-orange-500 text-white',
  };
  return colorMap[type] || 'bg-gray-500 text-white';
}

/**
 * 获取操作的显示标题
 */
function getOperatorTitle(op: Operator): string {
  switch (op.type) {
    case 'instruct':
      return op.instruction || 'Instruct';
    case 'rule':
    case 'behavior':
      return op.name || op.type;
    case 'interview':
      return op.question || 'Interview';
    default:
      return op.id || op.type;
  }
}

/**
 * 从 JMESPath 表达式中提取特定字段的原始定义
 */
function extractFieldExpression(expression: string, fieldName: string): string {
  // 匹配 fieldName: expression 模式
  const regex = new RegExp(`${fieldName}:\\s*([^,}]+)`, 'i');
  const match = expression.match(regex);
  return match ? match[1].trim() : '';
}

/**
 * 复制文本组件
 */
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Button
      size="sm"
      variant="ghost"
      className="h-6 px-2"
      onClick={handleCopy}
    >
      {copied ? (
        <Check className="h-3 w-3 text-green-500" />
      ) : (
        <Copy className="h-3 w-3" />
      )}
    </Button>
  );
}

/**
 * 输出字段渲染（带 hover 显示原始表达式）
 */
function OutputFieldItem({ field, expression }: { field: any; expression?: string }) {
  const fieldExpression = expression ? extractFieldExpression(expression, field.name) : '';

  return (
    <div className="text-xs">
      <div className="flex items-start gap-2">
        <HoverCard openDelay={200}>
          <HoverCardTrigger asChild>
            <code className="font-mono text-blue-600 dark:text-blue-400 font-semibold cursor-pointer hover:underline">
              {field.name}
            </code>
          </HoverCardTrigger>
          {fieldExpression && (
            <HoverCardContent side="right" className="w-80">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">原始表达式</span>
                  <CopyButton text={fieldExpression} />
                </div>
                <pre className="text-xs bg-muted p-2 rounded overflow-x-auto whitespace-pre-wrap break-words font-mono">
                  {fieldExpression}
                </pre>
              </div>
            </HoverCardContent>
          )}
        </HoverCard>
        {field.type && (
          <Badge variant="outline" className="text-xs h-5">
            {field.type}
          </Badge>
        )}
      </div>
      <div className="text-muted-foreground mt-0.5">
        {field.desc}
      </div>
    </div>
  );
}

/**
 * JSON Schema 渲染器组件
 */
function SchemaRenderer({ schema, level = 0 }: { schema: any; level?: number }) {
  if (!schema || typeof schema !== 'object') return null;

  const indent = level * 12;

  // 如果是对象类型的 schema
  if (schema.type === 'object' && schema.properties) {
    return (
      <div className="space-y-1">
        {Object.entries(schema.properties).map(([key, value]: [string, any]) => (
          <div key={key} style={{ paddingLeft: `${indent}px` }} className="text-xs">
            <div className="flex items-start gap-2">
              <code className="font-mono text-blue-600 dark:text-blue-400 font-semibold">
                {key}
              </code>
              <Badge variant="outline" className="text-xs h-5">
                {value.type || 'any'}
              </Badge>
              {value.enum && (
                <Badge variant="secondary" className="text-xs h-5">
                  enum
                </Badge>
              )}
            </div>
            {value.description && (
              <div className="text-muted-foreground mt-0.5 ml-0">
                {value.description}
              </div>
            )}
            {value.enum && (
              <div className="text-muted-foreground mt-0.5 ml-0 text-xs">
                可选值: {value.enum.join(', ')}
              </div>
            )}
            {/* 递归渲染嵌套对象 */}
            {value.type === 'object' && value.properties && (
              <div className="mt-1">
                <SchemaRenderer schema={value} level={level + 1} />
              </div>
            )}
            {/* 数组类型 */}
            {value.type === 'array' && value.items && (
              <div className="mt-1 ml-2">
                <div className="text-xs text-muted-foreground">数组项:</div>
                <SchemaRenderer schema={value.items} level={level + 1} />
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }

  // 简单类型
  return (
    <div className="text-xs">
      <Badge variant="outline">{schema.type || 'any'}</Badge>
      {schema.description && (
        <span className="text-muted-foreground ml-2">{schema.description}</span>
      )}
    </div>
  );
}

/**
 * 特殊字段渲染组件
 */
function SpecialFieldsRenderer({ op }: { op: Operator }) {
  const hasFovs = op.fovs && op.fovs.length > 0;
  const hasActionTags = op.action_tags && op.action_tags.length > 0;
  const hasInputMapping = op.input_mapping && Object.keys(op.input_mapping).length > 0;

  if (!hasFovs && !hasActionTags && !hasInputMapping) return null;

  return (
    <div className="space-y-2">
      {/* FOVs - Field of Views */}
      {hasFovs && (
        <div className="bg-muted p-2 rounded">
          <div className="text-xs font-semibold mb-1">视野函数：</div>
          <div className="flex flex-wrap gap-1">
            {op.fovs!.map((fov, idx) => (
              <Badge key={idx} variant="secondary" className="text-xs font-mono break-all">
                {fov}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* Action Tags */}
      {hasActionTags && (
        <div className="bg-muted p-2 rounded">
          <div className="text-xs font-semibold mb-1">允许动作：</div>
          <div className="flex flex-wrap gap-1">
            {op.action_tags!.map((tag, idx) => (
              <Badge
                key={idx}
                variant="outline"
                className="text-xs border-2"
                style={{
                  borderColor: tag === 'social' ? '#3b82f6' : tag === 'memory' ? '#8b5cf6' : '#64748b',
                  color: tag === 'social' ? '#3b82f6' : tag === 'memory' ? '#8b5cf6' : '#64748b'
                }}
              >
                {tag}
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* Input Mapping */}
      {hasInputMapping && (
        <div className="bg-muted p-2 rounded">
          <div className="text-xs font-semibold mb-1">参数映射：</div>
          <div className="space-y-1">
            {Object.entries(op.input_mapping!).map(([key, value]) => (
              <div key={key} className="text-xs flex flex-wrap items-center gap-2 break-words">
                <code className="font-mono text-orange-600 dark:text-orange-400 font-semibold break-all">
                  {key}
                </code>
                <span className="text-muted-foreground flex-shrink-0">←</span>
                <code className="font-mono text-blue-600 dark:text-blue-400 break-all">
                  {value}
                </code>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Schedule 节点组件
 */
export const ScheduleNode = memo(({ data }: NodeProps<ScheduleNodeData>) => {
  return (
    <Card className={cn(
      "w-80 transition-all shadow-md relative",
      // 起始节点特殊标识
      data.meta.isStartNode && "border-t-4 border-t-green-500",
      // 有转换器的节点标识
      data.meta.hasConverter && "border-l-4 border-l-blue-500"
    )}>
      {/* 详情按钮 */}
      <Button
        variant="ghost"
        size="sm"
        className="absolute top-2 right-2 h-6 w-6 p-0 hover:bg-muted"
        onClick={(e) => {
          e.stopPropagation();
          if (data.onNodeClick) {
            data.onNodeClick(e, { data: { id: data.id }, id: data.id });
          }
        }}
      >
        <Info className="h-3 w-3" />
      </Button>

      {/* 只在有依赖时显示 target handle */}
      {!data.meta.isStartNode && (
        <Handle
          type="target"
          position={Position.Left}
          id={`target-${data.id}`}
          className="w-3 h-3"
        />
      )}

      <CardHeader className="pr-8">
        <CardTitle className="text-lg font-semibold text-black">
          {/* {data.selector?.desc || data.displayDesc} */}
          {data.displayDesc || data.selector?.desc}
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-3">
        {/* 选择 Section - 面向对象显示 */}
        {/* <div>
          <div className="flex items-center justify-between mb-1">
            <h4 className="font-semibold text-sm">对象</h4>
            {data.selector?.desc && (
              <p className="text-xs text-muted-foreground">
                {data.selector?.desc}
              </p>
            )}
          </div>
        </div> */}

        {/* 其他 Section */}
        {(data.operators.length > 0 || data.converter) && (
          <div className="mt-2">
            <Accordion type="single" collapsible className="w-full">
              <AccordionItem value="others" className="border-b-0">
                <AccordionTrigger className="py-2 px-3 hover:no-underline h-auto bg-muted/50 rounded-md">
                  <div className="flex items-center justify-between w-full text-left">
                    <span className="text-sm font-medium">实验详情</span>
                    <span className="text-xs text-muted-foreground">
                      {data.operators.length + (data.converter ? 1 : 0)} 项
                    </span>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="pt-3 space-y-4 border-t mt-2">
                {/* 执行动作 Section */}
                {data.operators.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-sm mb-2 text-blue-600 dark:text-blue-400">
                      执行动作 ({data.operators.length})
                    </h4>
                    <Accordion type="multiple" className="w-full">
                      {data.operators.map((op, idx) => {
                        const hasOutputSchema = !!op.output_schema;
                        const title = getOperatorTitle(op);

                        return (
                          <AccordionItem
                            key={op.id || idx}
                            value={op.id || `op-${idx}`}
                            className="border-b-0"
                          >
                            <AccordionTrigger className="py-2 hover:no-underline">
                              <HoverCard openDelay={300}>
                                <HoverCardTrigger asChild>
                                  <div className="flex flex-wrap items-start gap-1.5 text-left flex-1">
                                    {/* Type Badge with ID on hover */}
                                    <HoverCard openDelay={200}>
                                      <HoverCardTrigger asChild>
                                        <Badge className={cn("text-xs flex-shrink-0 cursor-pointer", getOperatorColor(op.type))}>
                                          {op.type}
                                        </Badge>
                                      </HoverCardTrigger>
                                      {op.id && (
                                        <HoverCardContent side="top" className="w-auto p-2">
                                          <div className="text-xs">
                                            <span className="text-muted-foreground">ID: </span>
                                            <code className="font-mono">{op.id}</code>
                                          </div>
                                        </HoverCardContent>
                                      )}
                                    </HoverCard>
                                    <span className="text-xs leading-relaxed flex-1 min-w-0 line-clamp-3 break-all">
                                      {title}
                                    </span>
                                  </div>
                                </HoverCardTrigger>
                                <HoverCardContent
                                  side="right"
                                  className="w-80 max-h-60 overflow-y-auto"
                                >
                                  <div className="space-y-2">
                                    <Badge className={cn("text-xs", getOperatorColor(op.type))}>
                                      {op.type}
                                    </Badge>
                                    <p className="text-xs whitespace-pre-wrap break-all">
                                      {title}
                                    </p>
                                  </div>
                                </HoverCardContent>
                              </HoverCard>
                            </AccordionTrigger>
                            <AccordionContent className="pb-2 space-y-2">
                              {/* 显示 desc */}
                              {op.desc && (
                                <p className="text-xs text-muted-foreground">
                                  {op.desc}
                                </p>
                              )}

                              {/* 专门渲染 output_schema */}
                              {hasOutputSchema && (
                                <div className="bg-muted p-2 rounded">
                                  <div className="text-xs font-semibold mb-2">输出结构：</div>
                                  <SchemaRenderer schema={op.output_schema} />
                                </div>
                              )}

                              {/* 特殊字段渲染 */}
                              <SpecialFieldsRenderer op={op} />
                            </AccordionContent>
                          </AccordionItem>
                        );
                      })}
                    </Accordion>
                  </div>
                )}

                {/* 转换 Section */}
                {data.converter && (
                  <div>
                    <h4 className="font-semibold text-sm mb-2 text-green-600 dark:text-green-400">
                      转换
                    </h4>
                    <div className="flex items-center gap-2 mb-2">
                      <Badge variant="secondary" className="text-xs break-all">
                        {data.converter.type}
                      </Badge>
                      {data.converter.desc && (
                        <span className="text-xs text-muted-foreground line-clamp-1">
                          {data.converter.desc}
                        </span>
                      )}
                    </div>

                    {/* 输出字段（hover 显示原始表达式） */}
                    {data.converter.output_fields && data.converter.output_fields.length > 0 && (
                      <div className="bg-muted p-2 rounded">
                        <div className="text-xs font-semibold mb-1">输出字段：</div>
                        <div className="space-y-1">
                          {data.converter.output_fields.map(field => (
                            <OutputFieldItem
                              key={field.name}
                              field={field}
                              expression={data.converter!.expression}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </div>
        )}
      </CardContent>

      {/* 只在有后继节点时显示 source handle */}
      {!data.meta.isEndNode && (
        <Handle
          type="source"
          position={Position.Right}
          id={`source-${data.id}`}
          className="w-3 h-3"
        />
      )}
    </Card>
  );
}, (prev, next) => {
  // 只在数据真正变化时重新渲染
  return prev.data.id === next.data.id &&
         prev.data.operators.length === next.data.operators.length;
});

ScheduleNode.displayName = 'ScheduleNode';
