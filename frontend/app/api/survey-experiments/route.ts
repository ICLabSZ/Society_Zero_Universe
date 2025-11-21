import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'fs';
import path from 'path';

interface ExperimentData {
  userId: string;
  experiments: any[];
  settings: {
    maxConcurrent: number;
    apiConfigs?: any[];
  };
}

// 确保用户实验数据目录存在
async function ensureUserExperimentDir(userId: string): Promise<string> {
  const userDir = path.join(process.cwd(), 'data', 'users', userId);
  const experimentDir = path.join(userDir, 'survey-experiments');
  
  try {
    await fs.access(experimentDir);
  } catch {
    await fs.mkdir(experimentDir, { recursive: true });
  }
  
  return experimentDir;
}

// 获取用户实验数据文件路径
function getExperimentFilePath(userId: string): string {
  return path.join(process.cwd(), 'data', 'users', userId, 'survey-experiments', 'experiments.json');
}

// GET - 获取用户实验数据
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    
    if (!userId) {
      return NextResponse.json({ success: false, message: '缺少用户ID' }, { status: 400 });
    }

    const filePath = getExperimentFilePath(userId);
    
    try {
      const data = await fs.readFile(filePath, 'utf-8');
      const experimentData = JSON.parse(data);
      return NextResponse.json({
        success: true,
        experiments: experimentData.experiments || [],
        settings: {
          maxConcurrent: experimentData.settings?.maxConcurrent || 3,
          apiConfigs: experimentData.settings?.apiConfigs || []
        }
      });
    } catch (error) {
      // 文件不存在，返回空数据
      return NextResponse.json({
        success: true,
        experiments: [],
        settings: { maxConcurrent: 3, apiConfigs: [] }
      });
    }
  } catch (error) {
    console.error('获取实验数据失败:', error);
    return NextResponse.json({ success: false, message: '服务器错误' }, { status: 500 });
  }
}

// POST - 保存用户实验数据
export async function POST(request: NextRequest) {
  try {
    const body: ExperimentData = await request.json();
    const { userId, experiments, settings } = body;
    
    if (!userId) {
      return NextResponse.json({ success: false, message: '缺少用户ID' }, { status: 400 });
    }

    // 确保目录存在
    await ensureUserExperimentDir(userId);
    
    const filePath = getExperimentFilePath(userId);
    const experimentData = {
      userId,
      experiments: experiments || [],
      settings: {
        maxConcurrent: settings?.maxConcurrent || 3,
        apiConfigs: settings?.apiConfigs || []
      },
      lastUpdated: new Date().toISOString()
    };
    
    await fs.writeFile(filePath, JSON.stringify(experimentData, null, 2));
    
    return NextResponse.json({ success: true, message: '实验数据保存成功' });
  } catch (error) {
    console.error('保存实验数据失败:', error);
    return NextResponse.json({ success: false, message: '服务器错误' }, { status: 500 });
  }
}

// DELETE - 删除特定实验
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const experimentId = searchParams.get('experimentId');
    
    if (!userId || !experimentId) {
      return NextResponse.json({ success: false, message: '缺少必要参数' }, { status: 400 });
    }

    const filePath = getExperimentFilePath(userId);
    
    try {
      const data = await fs.readFile(filePath, 'utf-8');
      const experimentData = JSON.parse(data);
      
      // 删除指定实验
      experimentData.experiments = experimentData.experiments.filter(
        (exp: any) => exp.config?.name !== experimentId
      );
      
      experimentData.lastUpdated = new Date().toISOString();
      
      await fs.writeFile(filePath, JSON.stringify(experimentData, null, 2));
      
      return NextResponse.json({ success: true, message: '实验删除成功' });
    } catch (error) {
      return NextResponse.json({ success: false, message: '实验数据不存在' }, { status: 404 });
    }
  } catch (error) {
    console.error('删除实验失败:', error);
    return NextResponse.json({ success: false, message: '服务器错误' }, { status: 500 });
  }
} 