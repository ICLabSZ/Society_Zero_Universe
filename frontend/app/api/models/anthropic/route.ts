import { NextRequest, NextResponse } from 'next/server';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { apiKey, baseUrl, ...requestData } = body;

    if (!apiKey) {
      return NextResponse.json(
        { error: '缺少API密钥' },
        { status: 400 }
      );
    }

    // 使用自定义baseUrl或默认的Anthropic API URL
    const apiUrl = baseUrl 
      ? `${baseUrl.replace(/\/$/, '')}/v1/messages`
      : 'https://api.anthropic.com/v1/messages';

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        ...requestData,
        max_tokens: requestData.max_tokens || 1,
      }),
    });

    // 获取响应文本
    const responseText = await response.text();

    if (!response.ok) {
      let errorMessage = 'API请求失败';
      try {
        if (responseText) {
          const errorData = JSON.parse(responseText);
          errorMessage = errorData.error?.message || errorData.message || errorMessage;
        }
      } catch (parseError) {
        console.error('解析错误响应失败:', parseError);
        errorMessage = `HTTP ${response.status}: ${responseText || response.statusText}`;
      }
      
      return NextResponse.json(
        { error: errorMessage },
        { status: response.status }
      );
    }

    // 解析成功响应
    try {
      if (!responseText) {
        throw new Error('API返回空响应');
      }
      const data = JSON.parse(responseText);
      return NextResponse.json(data);
    } catch (parseError) {
      console.error('解析成功响应失败:', parseError);
      return NextResponse.json(
        { error: '解析API响应失败: ' + (parseError instanceof Error ? parseError.message : String(parseError)) },
        { status: 500 }
      );
    }
  } catch (error) {
    console.error('Anthropic API代理错误:', error);
    return NextResponse.json(
      { error: '服务器内部错误' },
      { status: 500 }
    );
  }
} 