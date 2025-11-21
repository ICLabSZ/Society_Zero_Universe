import { NextRequest, NextResponse } from "next/server"
import { promises as fs } from "fs"
import path from "path"
import bcrypt from "bcryptjs"
import { provisionDefaultUserData } from "@/app/users/data_utils"

interface User {
  id: string
  email?: string
  name?: string
  password?: string // 密码变为可选
  role: string
  avatar?: string // 添加头像字段
  cas_data?: any // 存储CAS返回的完整信息
}

interface UserResponse {
  id: string
  email?: string
  name?: string
  role: string
  avatar?: string // 添加头像字段
  cas_data?: any // 存储CAS返回的完整信息
}

const DATA_FILE = path.join(process.cwd(), "data", "users.json")
const AVATARS_DIR = path.join(process.cwd(), "public", "avatars") // 头像存储目录

// 确保数据目录和文件存在
async function ensureDataFile() {
  try {
    const dataDir = path.dirname(DATA_FILE)
    await fs.mkdir(dataDir, { recursive: true })

    try {
      await fs.access(DATA_FILE)
    } catch {
      await fs.writeFile(DATA_FILE, JSON.stringify([]))
    }

    // 确保头像目录存在
    await fs.mkdir(AVATARS_DIR, { recursive: true })
  } catch (error) {
    console.error("Error ensuring data file:", error)
  }
}

// 读取用户数据
async function getUsers(): Promise<User[]> {
  try {
    await ensureDataFile()
    const data = await fs.readFile(DATA_FILE, "utf-8")
    return JSON.parse(data)
  } catch (error) {
    console.error("Error reading users:", error)
    return []
  }
}

// 保存用户数据
async function saveUsers(users: User[]): Promise<void> {
  try {
    await ensureDataFile()
    await fs.writeFile(DATA_FILE, JSON.stringify(users, null, 2))
  } catch (error) {
    console.error("Error saving users:", error)
  }
}

// 登录
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { action, email, password, name, newPassword } = body

    if (action === "login") {
      const users = await getUsers()
      const user = users.find(u => u.email === email)

      if (!user) {
        return NextResponse.json({ success: false, message: "邮箱或密码错误" })
      }

      // 检查是否为CAS用户（没有密码）
      if (!user.password) {
        return NextResponse.json({ success: false, message: "该账户为深圳大学统一认证账户，请使用CAS登录。" })
      }

      if (await bcrypt.compare(password, user.password)) {
        const userResponse: UserResponse = {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role || "user", // 默认为普通用户
          avatar: user.avatar,
          cas_data: user.cas_data
        }
        return NextResponse.json({ success: true, user: userResponse })
      } else {
        return NextResponse.json({ success: false, message: "邮箱或密码错误" })
      }
    }

    if (action === "register") {
      const users = await getUsers()
      const existingUser = users.find(u => u.email === email)

      if (existingUser) {
        return NextResponse.json({ success: false, message: "该邮箱已被注册" })
      }

      // 生成密码哈希
      const salt = await bcrypt.genSalt(10)
      const hashedPassword = await bcrypt.hash(password, salt)

      const newUser: User = {
        id: Date.now().toString(),
        email,
        password: hashedPassword, // 存储哈希后的密码
        name,
        role: "user", // 新注册用户默认为普通用户
        avatar: undefined,
        cas_data: undefined
      }

      users.push(newUser)
      await saveUsers(users)
      // 为新用户提供默认数据
      await provisionDefaultUserData(newUser.id)

      const userResponse: UserResponse = {
        id: newUser.id,
        email: newUser.email,
        name: newUser.name,
        role: newUser.role,
        avatar: newUser.avatar,
        cas_data: newUser.cas_data
      }

      return NextResponse.json({ success: true, user: userResponse })
    }

    if (action === "resetPassword") {
      const users = await getUsers()
      const userIndex = users.findIndex(u => u.email === email)

      if (userIndex === -1) {
        return NextResponse.json({ success: false, message: "该邮箱未注册" })
      }

      if (!newPassword) {
        return NextResponse.json({ success: false, message: "新密码不能为空" })
      }

      // 生成新密码的哈希
      const salt = await bcrypt.genSalt(10)
      const hashedPassword = await bcrypt.hash(newPassword, salt)

      // 更新密码为哈希值
      users[userIndex].password = hashedPassword
      await saveUsers(users)

      return NextResponse.json({ success: true, message: "密码重置成功" })
    }

    return NextResponse.json({ success: false, message: "无效的操作" })
  } catch (error) {
    console.error("API Error:", error)
    return NextResponse.json({ success: false, message: "服务器错误" })
  }
}

// 获取所有用户（仅用于管理，不返回密码）
export async function GET() {
  try {
    const users = await getUsers()
    const usersResponse: UserResponse[] = users.map(user => ({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role || "user",
      avatar: user.avatar,
      cas_data: user.cas_data
    }))
    return NextResponse.json({ success: true, users: usersResponse })
  } catch (error) {
    console.error("API Error:", error)
    return NextResponse.json({ success: false, message: "服务器错误" })
  }
}

// 删除用户
export async function DELETE(request: NextRequest) {
  try {
    const body = await request.json()
    const { userId } = body

    if (!userId) {
      return NextResponse.json({ success: false, message: "用户ID不能为空" })
    }

    const users = await getUsers()
    const userIndex = users.findIndex(u => u.id === userId)

    if (userIndex === -1) {
      return NextResponse.json({ success: false, message: "用户不存在" })
    }

    // 不允许删除管理员账户（安全措施）
    if (users[userIndex].role === "admin") {
      return NextResponse.json({ success: false, message: "不能删除管理员账户" })
    }

    users.splice(userIndex, 1)
    await saveUsers(users)

    return NextResponse.json({ success: true, message: "用户删除成功" })
  } catch (error) {
    console.error("API Error:", error)
    return NextResponse.json({ success: false, message: "服务器错误" })
  }
}

// 更新用户
export async function PUT(request: NextRequest) {
  try {
    // 检查是否是multipart/form-data请求
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      const formData = await request.formData()
      const action = formData.get("action") as string
      const userId = formData.get("userId") as string
      const name = formData.get("name") as string
      const avatar = formData.get("avatar") as File | null

      if (action === "update") {
        const users = await getUsers()
        const userIndex = users.findIndex(u => u.id === userId)

        if (userIndex === -1) {
          return NextResponse.json({ success: false, message: "用户不存在" })
        }

        // 更新用户信息
        if (name) users[userIndex].name = name

        // 处理头像上传
        if (avatar) {
          const buffer = Buffer.from(await avatar.arrayBuffer())
          const filename = `${userId}-${Date.now()}.${avatar.name.split('.').pop()}`
          const avatarPath = path.join(AVATARS_DIR, filename)

          await fs.writeFile(avatarPath, buffer)

          // 删除旧头像（仅删除自定义头像，不删除默认头像）
          if (users[userIndex].avatar && !users[userIndex].avatar?.startsWith('/default/')) {
            try {
              const oldAvatarPath = path.join(process.cwd(), "public", users[userIndex].avatar)
              await fs.unlink(oldAvatarPath)
              console.log("已删除旧头像:", users[userIndex].avatar)
            } catch (error) {
              console.error("Error deleting old avatar:", error)
            }
          }

          users[userIndex].avatar = `/avatars/${filename}`
        }

        await saveUsers(users)

        const userResponse: UserResponse = {
          id: users[userIndex].id,
          email: users[userIndex].email,
          name: users[userIndex].name,
          role: users[userIndex].role,
          avatar: users[userIndex].avatar,
          cas_data: users[userIndex].cas_data
        }

        return NextResponse.json({ success: true, user: userResponse, message: "用户更新成功" })
      }
    } else {
      const body = await request.json()
      const { action, userId, email, name, role, avatar } = body

      if (action === "update") {
        const users = await getUsers()
        const userIndex = users.findIndex(u => u.id === userId)

        if (userIndex === -1) {
          return NextResponse.json({ success: false, message: "用户不存在" })
        }

        // 更新用户信息
        if (email) users[userIndex].email = email
        if (name) users[userIndex].name = name
        if (role) users[userIndex].role = role

        // 处理默认头像路径
        if (avatar) {
          // 删除旧头像（仅删除自定义头像，不删除默认头像）
          if (users[userIndex].avatar && !users[userIndex].avatar?.startsWith('/default/')) {
            try {
              const oldAvatarPath = path.join(process.cwd(), "public", users[userIndex].avatar)
              await fs.unlink(oldAvatarPath)
              console.log("已删除旧头像:", users[userIndex].avatar)
            } catch (error) {
              console.error("Error deleting old avatar:", error)
            }
          }
          users[userIndex].avatar = avatar
        }

        await saveUsers(users)

        const userResponse: UserResponse = {
          id: users[userIndex].id,
          email: users[userIndex].email,
          name: users[userIndex].name,
          role: users[userIndex].role,
          avatar: users[userIndex].avatar,
          cas_data: users[userIndex].cas_data
        }

        return NextResponse.json({ success: true, user: userResponse, message: "用户更新成功" })
      }
    }

    return NextResponse.json({ success: false, message: "无效的操作" })
  } catch (error) {
    console.error("API Error:", error)
    return NextResponse.json({ success: false, message: "服务器错误" })
  }
}