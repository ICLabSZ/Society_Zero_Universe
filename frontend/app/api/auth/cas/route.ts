import { NextRequest, NextResponse } from "next/server"
import { promises as fs } from "fs"
import path from "path"
// import xml2js from "xml2js"
import { provisionDefaultUserData } from "@/app/users/data_utils"

// 定义用户接口
interface User {
  id: string
  email?: string
  name?: string
  password?: string
  role: string
  avatar?: string
  cas_data?: any
}

const DATA_FILE = path.join(process.cwd(), "data", "users.json")
const CAS_SERVER_URL = "https://authserver.szu.edu.cn/authserver/"

// 读取用户数据
async function getUsers(): Promise<User[]> {
  try {
    const data = await fs.readFile(DATA_FILE, "utf-8")
    return JSON.parse(data)
  } catch (error) {
    // 如果文件不存在，返回空数组
    if (error.code === "ENOENT") {
      return []
    }
    console.error("Error reading users:", error)
    return []
  }
}

// 保存用户数据
async function saveUsers(users: User[]): Promise<void> {
  try {
    await fs.writeFile(DATA_FILE, JSON.stringify(users, null, 2))
  } catch (error) {
    console.error("Error saving users:", error)
  }
}

// CAS回调处理
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const ticket = searchParams.get("ticket")
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  const serviceUrl = `${appUrl}`

  if (!ticket) {
    return NextResponse.redirect(`${appUrl}/login?error=cas_no_ticket`)
  }

  try {
    // 1. 验证ticket，并请求JSON格式的返回
    const validateUrl = `${CAS_SERVER_URL}serviceValidate?format=json&ticket=${ticket}&service=${encodeURIComponent(serviceUrl)}`
    const casResponse = await fetch(validateUrl)

    // 2. 直接解析JSON响应
    const result = await casResponse.json()

    const successData = result?.serviceResponse?.authenticationSuccess

    if (successData) {
      const casId = successData.user // 学工号
      const casAttributes = successData.attributes

      const users = await getUsers()
      let user = users.find(u => u.cas_data?.id === casId)

      const casUserData = {
        id: casId,
        cn: casAttributes.cn?.[0],
        eduPersonOrgDN: casAttributes.eduPersonOrgDN?.[0],
        // 根据需要可以添加更多字段
      }

      if (user) {
        // 更新现有用户
        user.name = casUserData.cn || user.name
        user.cas_data = { ...user.cas_data, ...casUserData }
      } else {
        // 创建新用户
        user = {
          id: Date.now().toString(),
          name: casUserData.cn,
          role: "user",
          cas_data: casUserData
        }
        users.push(user)
        // 创建新用户后，立即为他们提供默认数据
        await provisionDefaultUserData(user.id)
      }

      await saveUsers(users)

      const userPayload = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        cas_data: user.cas_data,
      }

      const encodedUser = Buffer.from(JSON.stringify(userPayload)).toString("base64")
      const urlEncodedUser = encodeURIComponent(encodedUser)

      return NextResponse.redirect(`${appUrl}/login/cas-complete?user=${urlEncodedUser}`)

    } else {
      // 处理认证失败的情况
      const failureData = result?.serviceResponse?.authenticationFailure
      const errorCode = failureData?.code || 'cas_auth_failed'
      console.error("CAS authentication failed:", failureData?.description || "Unknown error")
      return NextResponse.redirect(`${appUrl}/login?error=${errorCode}`)
    }

  } catch (error) {
    console.error("CAS validation error:", error)
    return NextResponse.redirect(`${appUrl}/login?error=cas_validation_error`)
  }
}