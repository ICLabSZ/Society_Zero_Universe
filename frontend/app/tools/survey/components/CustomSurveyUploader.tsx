'use client';

import React, { useState, useCallback } from 'react';
import { Upload, FileText, AlertCircle, CheckCircle, Eye } from 'lucide-react';
import {
  CustomSurveyUpload,
  CustomSurveyData,
  SurveyValidationResult,
  ValidationError,
  ValidationWarning,
  SimpleSurveyUpload
} from '@/app/tools/survey/types';

interface Props {
  onSurveyUpload: (surveyData: CustomSurveyData) => void;
  disabled?: boolean;
}

export const CustomSurveyUploader: React.FC<Props> = ({ onSurveyUpload, disabled }) => {
  const [isUploading, setIsUploading] = useState(false);
  const [validationResult, setValidationResult] = useState<SurveyValidationResult | null>(null);
  const [previewSurvey, setPreviewSurvey] = useState<CustomSurveyData | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  // 转换简化格式到标准格式
  const convertSimpleFormat = useCallback((simpleData: SimpleSurveyUpload): CustomSurveyUpload => {
    return {
      survey: {
        name: simpleData.title,
        description: simpleData.description,
        questions: simpleData.questions.map((q, index) => {
          // 生成问题ID
          const questionId = q.id || `Q${index + 1}`;

          // 转换问题类型
          let type: 'multiple_choice' | 'yes_no' | 'text_input' | 'rating_scale' = 'multiple_choice';
          switch (q.type) {
            case 'yes_no':
              type = 'yes_no';
              break;
            case 'text':
              type = 'text_input';
              break;
            case 'rating':
              type = 'rating_scale';
              break;
            default:
              type = 'multiple_choice';
          }

          // 转换选项
          const choices = q.options ? q.options.map((option, optionIndex) => ({
            text: option,
            code: optionIndex + 1
          })) : undefined;

          return {
            key: questionId,
            text: q.question,
            type,
            choices,
            required: q.required ?? true
          };
        })
      }
    };
  }, []);

  // 问卷验证函数
  const validateSurvey = useCallback((data: CustomSurveyUpload | SimpleSurveyUpload): SurveyValidationResult => {
    // 检查是否是简化格式
    const isSimpleFormat = 'title' in data && 'questions' in data && !('survey' in data);

    let surveyData: CustomSurveyUpload;
    if (isSimpleFormat) {
      surveyData = convertSimpleFormat(data as SimpleSurveyUpload);
    } else {
      surveyData = data as CustomSurveyUpload;
    }

    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    if (!surveyData.survey) {
      errors.push({
        field: 'survey',
        message: '问卷数据格式错误：缺少 survey 字段',
        severity: 'error'
      });
      return { isValid: false, errors, warnings, questionCount: 0 };
    }

    const { name, questions } = surveyData.survey;

    // 验证基本信息
    if (!name || name.trim() === '') {
      errors.push({
        field: 'name',
        message: '问卷名称不能为空',
        severity: 'error'
      });
    }

    if (!questions || !Array.isArray(questions)) {
      errors.push({
        field: 'questions',
        message: '问题列表必须是数组格式',
        severity: 'error'
      });
      return { isValid: false, errors, warnings, questionCount: 0 };
    }

    if (questions.length === 0) {
      errors.push({
        field: 'questions',
        message: '问卷必须包含至少一个问题',
        severity: 'error'
      });
    }

    if (questions.length > 50) {
      warnings.push({
        field: 'questions',
        message: '问题数量较多（>50），可能会影响实验效率',
        severity: 'warning'
      });
    }

    // 验证每个问题
    const questionKeys = new Set<string>();
    questions.forEach((question, index) => {
      const questionPrefix = `问题 ${index + 1}`;

      // 验证必填字段
      if (!question.key || question.key.trim() === '') {
        errors.push({
          questionKey: question.key || `Q${index + 1}`,
          field: 'key',
          message: `${questionPrefix}: 问题标识符不能为空`,
          severity: 'error'
        });
      } else if (questionKeys.has(question.key)) {
        errors.push({
          questionKey: question.key,
          field: 'key',
          message: `${questionPrefix}: 问题标识符 "${question.key}" 重复`,
          severity: 'error'
        });
      } else {
        questionKeys.add(question.key);
      }

      if (!question.text || question.text.trim() === '') {
        errors.push({
          questionKey: question.key || `Q${index + 1}`,
          field: 'text',
          message: `${questionPrefix}: 问题内容不能为空`,
          severity: 'error'
        });
      }

      if (question.text && question.text.length > 500) {
        warnings.push({
          questionKey: question.key || `Q${index + 1}`,
          field: 'text',
          message: `${questionPrefix}: 问题文本较长（>500字符）`,
          severity: 'warning'
        });
      }

      // 验证问题类型
      const validTypes = ['multiple_choice', 'yes_no', 'text_input', 'rating_scale'];
      if (!question.type || !validTypes.includes(question.type)) {
        errors.push({
          questionKey: question.key || `Q${index + 1}`,
          field: 'type',
          message: `${questionPrefix}: 问题类型必须是 ${validTypes.join(', ')} 之一`,
          severity: 'error'
        });
      }

      // 验证选择题的选项
      if (question.type === 'multiple_choice') {
        if (!question.choices || !Array.isArray(question.choices)) {
          errors.push({
            questionKey: question.key || `Q${index + 1}`,
            field: 'choices',
            message: `${questionPrefix}: 多选题必须包含选项列表`,
            severity: 'error'
          });
        } else if (question.choices.length < 2) {
          errors.push({
            questionKey: question.key || `Q${index + 1}`,
            field: 'choices',
            message: `${questionPrefix}: 多选题至少需要2个选项`,
            severity: 'error'
          });
        } else if (question.choices.length > 10) {
          warnings.push({
            questionKey: question.key || `Q${index + 1}`,
            field: 'choices',
            message: `${questionPrefix}: 选项数量较多（>10），可能影响模型回答质量`,
            severity: 'warning'
          });
        } else {
          // 验证选项内容
          const choiceCodes = new Set<number>();
          question.choices.forEach((choice, choiceIndex) => {
            if (!choice.text || choice.text.trim() === '') {
              errors.push({
                questionKey: question.key || `Q${index + 1}`,
                field: 'choice',
                message: `${questionPrefix}: 选项 ${choiceIndex + 1} 内容不能为空`,
                severity: 'error'
              });
            }

            if (typeof choice.code !== 'number') {
              errors.push({
                questionKey: question.key || `Q${index + 1}`,
                field: 'code',
                message: `${questionPrefix}: 选项 ${choiceIndex + 1} 的代码值必须是数字`,
                severity: 'error'
              });
            } else if (choiceCodes.has(choice.code)) {
              errors.push({
                questionKey: question.key || `Q${index + 1}`,
                field: 'code',
                message: `${questionPrefix}: 选项代码值 ${choice.code} 重复`,
                severity: 'error'
              });
            } else {
              choiceCodes.add(choice.code);
            }
          });
        }
      }

      // 验证条件逻辑
      if (question.condition) {
        try {
          // 简单的条件语法检查
          const conditionVariables = question.condition.match(/[A-Z_][A-Z0-9_]*/g) || [];
          conditionVariables.forEach(variable => {
            if (!questionKeys.has(variable)) {
              warnings.push({
                questionKey: question.key || `Q${index + 1}`,
                field: 'condition',
                message: `${questionPrefix}: 条件中引用的问题 "${variable}" 不存在`,
                severity: 'warning'
              });
            }
          });
        } catch (error) {
          errors.push({
            questionKey: question.key || `Q${index + 1}`,
            field: 'condition',
            message: `${questionPrefix}: 条件语法错误`,
            severity: 'error'
          });
        }
      }
    });

    const isValid = errors.length === 0;
    return { isValid, errors, warnings, questionCount: questions.length };
  }, []);

  // 处理文件上传
  const handleFileUpload = useCallback(async (file: File) => {
    if (disabled) return;

    if (!file.name.endsWith('.json')) {
      alert('请上传 JSON 格式的问卷文件');
      return;
    }

    setIsUploading(true);
    setValidationResult(null);
    setPreviewSurvey(null);

    try {
      const fileContent = await file.text();
      const rawData = JSON.parse(fileContent);

      // 验证问卷数据
      const validation = validateSurvey(rawData);
      setValidationResult(validation);

      if (validation.isValid) {
        // 获取标准格式数据
        const standardData = 'title' in rawData ? convertSimpleFormat(rawData as SimpleSurveyUpload) : rawData as CustomSurveyUpload;

        // 转换为内部格式
        const customSurveyData: CustomSurveyData = {
          name: standardData.survey.name,
          description: standardData.survey.description,
          questions: standardData.survey.questions.map((q, index) => ({
            ...q,
            order: index + 1,
            required: q.required ?? true // 默认为必填
          })),
          uploadedAt: new Date().toISOString(),
          uploadedBy: 'current_user' // 这里可以替换为实际用户ID
        };

        setPreviewSurvey(customSurveyData);
        onSurveyUpload(customSurveyData);
      } else {
        alert(`问卷验证失败：\n${validation.errors.map(e => `• ${e.message}`).join('\n')}`);
      }
    } catch (error) {
      console.error('文件解析失败:', error);
      alert(`文件解析失败: ${error instanceof Error ? error.message : '未知错误'}\n\n请确保文件是有效的 JSON 格式`);
    } finally {
      setIsUploading(false);
    }
  }, [disabled, validateSurvey, onSurveyUpload, convertSimpleFormat]);

  // 处理拖拽事件
  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (disabled || isUploading) return;

    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      handleFileUpload(files[0]);
    }
  }, [disabled, isUploading, handleFileUpload]);

  return (
    <div className="space-y-6">
      {/* 上传区域 */}
      <div className="border-2 border-dashed border-gray-300 rounded-lg p-6">
        <div className="text-center">
          <div className="mb-4">
            <FileText className="mx-auto h-12 w-12 text-gray-400" />
          </div>

          <div className="mb-4">
            <h3 className="text-lg font-medium text-gray-900 mb-2">
              上传自定义问卷
            </h3>
            <p className="text-sm text-gray-600">
              支持 JSON 格式，包含问题定义和选项配置
            </p>
          </div>

          <div
            className={`relative rounded-lg border-2 ${dragActive ? 'border-blue-400 bg-blue-50' : 'border-gray-200'}
                     transition-colors duration-200 p-4 mb-4`}
            onDragEnter={handleDrag}
            onDragLeave={handleDrag}
            onDragOver={handleDrag}
            onDrop={handleDrop}
          >
            <input
              type="file"
              accept=".json"
              onChange={(e) => {
                const files = e.target.files;
                if (files && files.length > 0) {
                  handleFileUpload(files[0]);
                }
              }}
              disabled={disabled || isUploading}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
            />
            <div className="text-center">
              <Upload className="mx-auto h-6 w-6 text-gray-400 mb-2" />
              <p className="text-sm text-gray-600">
                {isUploading ? '上传中...' : '拖拽文件到此处或点击选择文件'}
              </p>
              <p className="text-xs text-gray-500 mt-1">
                仅支持 .json 格式
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* 验证结果显示 */}
      {validationResult && (
        <div className={`rounded-lg p-4 ${validationResult.isValid ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`}>
          <div className="flex items-start">
            {validationResult.isValid ? (
              <CheckCircle className="h-5 w-5 text-green-500 mt-0.5" />
            ) : (
              <AlertCircle className="h-5 w-5 text-red-500 mt-0.5" />
            )}
            <div className="ml-3 flex-1">
              <h4 className={`font-medium ${validationResult.isValid ? 'text-green-800' : 'text-red-800'}`}>
                {validationResult.isValid ? '验证通过' : '验证失败'}
              </h4>
              <p className={`text-sm ${validationResult.isValid ? 'text-green-700' : 'text-red-700'} mt-1`}>
                共 {validationResult.questionCount} 个问题
                {validationResult.errors.length > 0 && `，${validationResult.errors.length} 个错误`}
                {validationResult.warnings.length > 0 && `，${validationResult.warnings.length} 个警告`}
              </p>

              {/* 错误列表 */}
              {validationResult.errors.length > 0 && (
                <div className="mt-3 space-y-2">
                  {validationResult.errors.map((error, index) => (
                    <div key={index} className="flex items-start">
                      <div className="h-4 w-4 rounded-full bg-red-400 flex-shrink-0 mt-0.5"></div>
                      <p className="ml-2 text-sm text-red-700">{error.message}</p>
                    </div>
                  ))}
                </div>
              )}

              {/* 警告列表 */}
              {validationResult.warnings.length > 0 && (
                <div className="mt-3 space-y-2">
                  {validationResult.warnings.map((warning, index) => (
                    <div key={index} className="flex items-start">
                      <div className="h-4 w-4 rounded-full bg-yellow-400 flex-shrink-0 mt-0.5"></div>
                      <p className="ml-2 text-sm text-yellow-700">{warning.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 预览按钮 */}
      {previewSurvey && (
        <div className="flex justify-center">
          <button
            onClick={() => setShowPreview(!showPreview)}
            className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700"
          >
            <Eye className="w-4 h-4 mr-2" />
            {showPreview ? '隐藏预览' : '显示预览'}
          </button>
        </div>
      )}

      {/* 问卷预览 */}
      {showPreview && previewSurvey && (
        <div className="bg-white border border-gray-200 rounded-lg p-6">
          <div className="mb-6">
            <h3 className="text-xl font-semibold text-gray-900">
              {previewSurvey.name}
            </h3>
            {previewSurvey.description && (
              <p className="text-gray-600 mt-2">{previewSurvey.description}</p>
            )}
            <p className="text-sm text-gray-500 mt-2">
              共 {previewSurvey.questions.length} 个问题
            </p>
          </div>

          <div className="space-y-4">
            {previewSurvey.questions.map((question, index) => (
              <div key={question.key} className="border-b border-gray-100 pb-4 last:border-b-0">
                <div className="flex items-start">
                  <div className="flex-shrink-0 w-8 h-8 bg-blue-100 text-blue-800 rounded-full flex items-center justify-center text-sm font-medium">
                    {index + 1}
                  </div>
                  <div className="ml-4 flex-1">
                    <h4 className="font-medium text-gray-900">
                      {question.text}
                    </h4>
                    <p className="text-sm text-gray-500 mt-1">
                      类型: {question.type} | 标识符: {question.key}
                      {question.required && ' | 必填'}
                    </p>
                    {question.choices && (
                      <div className="mt-2 space-y-1">
                        {question.choices.map((choice, choiceIndex) => (
                          <div key={choiceIndex} className="text-sm text-gray-600 flex items-center">
                            <span className="font-mono bg-gray-100 px-2 py-0.5 rounded text-xs mr-2">
                              {choice.code}
                            </span>
                            {choice.text}
                          </div>
                        ))}
                      </div>
                    )}
                    {question.condition && (
                      <p className="text-sm text-yellow-600 mt-2">
                        条件: {question.condition}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 格式说明 */}
      <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
        <h4 className="font-medium text-gray-900 mb-3">JSON 格式说明：</h4>

        <div className="mb-6">
          <h5 className="text-sm font-medium text-gray-700 mb-2">✨ 简化格式（推荐）：</h5>
          <pre className="text-xs bg-white p-3 rounded border overflow-x-auto">
{`{
  "title": "我的调查问卷",
  "description": "这是一个简单的问卷示例",
  "questions": [
    {
      "question": "您的年龄范围是？",
      "type": "choice",
      "options": ["18-25岁", "26-35岁", "36-45岁", "46岁以上"],
      "required": true
    },
    {
      "question": "您对我们的服务满意吗？",
      "type": "yes_no",
      "required": true
    },
    {
      "question": "请留下您的建议：",
      "type": "text",
      "required": false
    }
  ]
}`}
          </pre>
        </div>

        <div>
          <h5 className="text-sm font-medium text-gray-700 mb-2">📋 字段说明：</h5>
          <div className="text-xs text-gray-600 space-y-1 bg-white p-3 rounded border">
            <div><strong>title</strong>：问卷标题（必填）</div>
            <div><strong>description</strong>：问卷描述（可选）</div>
            <div><strong>questions</strong>：问题数组</div>
            <div className="ml-4">• <strong>question</strong>：问题内容（必填）</div>
            <div className="ml-4">• <strong>type</strong>：问题类型，可选值：</div>
            <div className="ml-6"> - <code>"choice"</code>：选择题（默认）</div>
            <div className="ml-6"> - <code>"yes_no"</code>：是否题</div>
            <div className="ml-6"> - <code>"text"</code>：文本输入</div>
            <div className="ml-6"> - <code>"rating"</code>：评分题</div>
            <div className="ml-4">• <strong>options</strong>：选择题选项数组（选择类型时必需）</div>
            <div className="ml-4">• <strong>required</strong>：是否必填，默认 true</div>
          </div>
        </div>
      </div>
    </div>
  );
};