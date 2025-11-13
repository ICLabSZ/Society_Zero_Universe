import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'

// 获取用户数据目录路径
const getUserDataDir = (userId: string) => {
  const userDir = path.join(process.cwd(), 'data', 'users', userId)
  if (!fs.existsSync(userDir)) {
    fs.mkdirSync(userDir, { recursive: true })
  }
  return userDir
}

// 获取收藏文件路径
const getFavoritesFilePath = (userId: string) => {
  const userDir = getUserDataDir(userId)
  return path.join(userDir, 'favorites.json')
}

// 获取模型配置文件路径
const getModelConfigPath = (userId: string, modelId: string) => {
  const userDir = getUserDataDir(userId)
  const modelsDir = path.join(userDir, 'models')
  if (!fs.existsSync(modelsDir)) {
    fs.mkdirSync(modelsDir, { recursive: true })
  }
  return path.join(modelsDir, `${modelId}.json`)
}

// 读取用户的收藏列表
const readFavorites = (userId: string): string[] => {
  const filePath = getFavoritesFilePath(userId)
  try {
    if (fs.existsSync(filePath)) {
      const data = fs.readFileSync(filePath, 'utf-8')
      return JSON.parse(data)
    }
  } catch (error) {
    console.error('读取收藏列表失败:', error)
  }
  return []
}

// 保存用户的收藏列表
const saveFavorites = (userId: string, favorites: string[]) => {
  const filePath = getFavoritesFilePath(userId)
  try {
    fs.writeFileSync(filePath, JSON.stringify(favorites, null, 2))
    return true
  } catch (error) {
    console.error('保存收藏列表失败:', error)
    return false
  }
}

// 保存模型配置
const saveModelConfig = (userId: string, modelConfig: any) => {
  const configPath = getModelConfigPath(userId, modelConfig.id)
  try {
    // 读取现有配置以保留创建时间
    let existingConfig = {}
    if (fs.existsSync(configPath)) {
      try {
        const existingData = fs.readFileSync(configPath, 'utf-8')
        existingConfig = JSON.parse(existingData)
      } catch (e) {
        // 如果读取失败，继续使用空对象
      }
    }

    // 添加用户特定的配置
    const configWithUserData = {
      ...existingConfig,
      ...modelConfig,
      userId,
      createdAt: existingConfig.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
    fs.writeFileSync(configPath, JSON.stringify(configWithUserData, null, 2))
    return true
  } catch (error) {
    console.error('保存模型配置失败:', error)
    return false
  }
}

// 读取模型配置
const readModelConfig = (userId: string, modelId: string) => {
  const configPath = getModelConfigPath(userId, modelId)
  try {
    if (fs.existsSync(configPath)) {
      const data = fs.readFileSync(configPath, 'utf-8')
      return JSON.parse(data)
    }
  } catch (error) {
    console.error('读取模型配置失败:', error)
  }
  return null
}

// 获取用户的所有模型配置
const getAllUserModels = (userId: string) => {
  const userDir = getUserDataDir(userId)
  const modelsDir = path.join(userDir, 'models')

  if (!fs.existsSync(modelsDir)) {
    return []
  }

  try {
    const files = fs.readdirSync(modelsDir)
    return files
      .filter(file => file.endsWith('.json'))
      .map(file => {
        const configPath = path.join(modelsDir, file)
        const data = fs.readFileSync(configPath, 'utf-8')
        return JSON.parse(data)
      })
  } catch (error) {
    console.error('读取用户模型列表失败:', error)
    return []
  }
}

// 删除模型配置文件
const deleteModelConfig = (userId: string, modelId: string) => {
  const configPath = getModelConfigPath(userId, modelId)
  try {
    if (fs.existsSync(configPath)) {
      fs.unlinkSync(configPath)
      return true
    }
    return true // 文件不存在也算成功
  } catch (error) {
    console.error('删除模型配置失败:', error)
    return false
  }
}

// GET 请求处理
export async function GET(request: NextRequest) {
  const userId = request.nextUrl.searchParams.get('userId') || 'default_user'
  const favorites = readFavorites(userId)

  // 获取每个收藏模型的完整配置
  const favoriteConfigs = favorites.map(modelId => {
    const config = readModelConfig(userId, modelId)
    return config || { id: modelId }
  }).filter(config => config !== null)

  // 获取用户的所有模型配置
  const allModels = getAllUserModels(userId)

  return NextResponse.json({
    favorites: favoriteConfigs,
    models: allModels
  })
}

// POST 请求处理
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { userId = 'default_user', modelId, action, modelConfig } = body

    let favorites = readFavorites(userId)

    if (action === 'add') {
      // 添加新模型
      if (modelConfig) {
        const success = saveModelConfig(userId, modelConfig)
        if (!success) {
          return NextResponse.json(
            { success: false, message: '保存模型配置失败' },
            { status: 500 }
          )
        }
        if (!favorites.includes(modelConfig.id)) {
          favorites.push(modelConfig.id)
        }
      }
    } else if (action === 'remove') {
      // 从收藏列表中移除
      favorites = favorites.filter(id => id !== modelId)
      // 注意：我们不删除模型配置文件，因为它可能在其他地方被使用
    } else if (action === 'update') {
      // 更新模型配置
      if (modelConfig) {
        const success = saveModelConfig(userId, modelConfig)
        if (!success) {
          return NextResponse.json(
            { success: false, message: '更新模型配置失败' },
            { status: 500 }
          )
        }
        // 确保模型在收藏列表中
        if (!favorites.includes(modelConfig.id)) {
          favorites.push(modelConfig.id)
        }
      }
    } else if (action === 'delete') {
      // 完全删除模型（从收藏列表和配置文件）
      favorites = favorites.filter(id => id !== modelId)
      const success = deleteModelConfig(userId, modelId)
      if (!success) {
        return NextResponse.json(
          { success: false, message: '删除模型配置失败' },
          { status: 500 }
        )
      }
    }

    const success = saveFavorites(userId, favorites)
    if (success) {
      // 返回更新后的收藏列表和所有模型配置
      const favoriteConfigs = favorites.map(id => {
        const config = readModelConfig(userId, id)
        return config || { id }
      }).filter(config => config !== null)

      const allModels = getAllUserModels(userId)

      return NextResponse.json({
        success: true,
        favorites: favoriteConfigs,
        models: allModels
      })
    } else {
      return NextResponse.json(
        { success: false, error: '保存收藏失败' },
        { status: 500 }
      )
    }
  } catch (error) {
    console.error('处理收藏请求失败:', error)
    return NextResponse.json(
      { success: false, error: '处理请求失败' },
      { status: 500 }
    )
  }
}