import { NextRequest, NextResponse } from "next/server"
import { promises as fs } from "fs"
import path from "path"

// 数据集文件映射
const DATASET_FILES: Record<string, string> = {
  "1": "South Asian Growth & Development Data (2000-23).zip",
  "2": "全球人口和移民数据集.zip",
  "3": "Fake News Classification.zip",
  "4": "世界幸福报告.zip",
  "5": "虚拟营销和销售数据.zip",
  "6": "学生抑郁症数据集.zip",
  "7": "韩国COVID-19数据集.zip",
  "8": "远程工作与心理健康.zip",
  "9": "Italy-mobile phone activity.zip",
  "10": "标准普尔 500 SPY 每日价格历史记录.zip",
  "11": "美国各地区犯罪数据（2020至今）.zip",
  "12": "保健品销售数据.zip",
}

const DATASETS_DIR = path.join(process.cwd(), "data", "datasets")

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const datasetId = searchParams.get("id")

    if (!datasetId || !DATASET_FILES[datasetId]) {
      return NextResponse.json({ success: false, message: "无效的数据集ID" }, { status: 400 })
    }

    const filename = DATASET_FILES[datasetId]
    const filePath = path.join(DATASETS_DIR, filename)

    try {
      // 检查文件是否存在并获取文件信息
      const stats = await fs.stat(filePath)
      
      // 设置响应头
      const headers = new Headers()
      headers.set("Content-Disposition", `attachment; filename="${encodeURIComponent(filename)}"`)
      headers.set("Content-Type", "application/octet-stream")
      headers.set("Content-Length", stats.size.toString())
      
             // 读取文件并返回
       const fileBuffer = await fs.readFile(filePath)
       
       return new NextResponse(fileBuffer, {
         status: 200,
         headers,
       })
    } catch (fileError) {
      console.error("File access error:", fileError)
      return NextResponse.json({ 
        success: false, 
        message: "文件不存在或无法访问" 
      }, { status: 404 })
    }
  } catch (error) {
    console.error("Download API Error:", error)
    return NextResponse.json({ 
      success: false, 
      message: "服务器错误" 
    }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { datasetId } = body

    if (!datasetId || !DATASET_FILES[datasetId]) {
      return NextResponse.json({ success: false, message: "无效的数据集ID" }, { status: 400 })
    }

    const filename = DATASET_FILES[datasetId]
    const filePath = path.join(DATASETS_DIR, filename)

    try {
      // 检查文件是否存在
      await fs.access(filePath)
      
      // 获取文件信息
      const stats = await fs.stat(filePath)
      
      return NextResponse.json({
        success: true,
        filename,
        size: stats.size,
        downloadUrl: `/api/datasets/download?id=${datasetId}`
      })
    } catch (fileError) {
      console.error("File access error:", fileError)
      return NextResponse.json({ 
        success: false, 
        message: "文件不存在或无法访问" 
      }, { status: 404 })
    }
  } catch (error) {
    console.error("Download API Error:", error)
    return NextResponse.json({ 
      success: false, 
      message: "服务器错误" 
    }, { status: 500 })
  }
} 