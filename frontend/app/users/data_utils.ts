import { promises as fs } from "fs"
import path from "path"

/**
 * 将默认用户目录的内容递归复制到新用户的目录中。
 * 这用于为新用户提供一组初始的默认配置，如模型、收藏夹等。
 * @param newUserId 新用户的ID
 */
export async function provisionDefaultUserData(newUserId: string) {
  const defaultUserDir = path.join(process.cwd(), "data", "users", "default_user")
  const newUserDir = path.join(process.cwd(), "data", "users", newUserId)

  try {
    // 确保源目录存在，如果不存在则不执行任何操作
    await fs.access(defaultUserDir)

    // 确保新用户目录存在
    await fs.mkdir(newUserDir, { recursive: true })

    // 递归复制目录内容
    await fs.cp(defaultUserDir, newUserDir, { recursive: true, force: true }) // force: true 允许覆盖

    console.log(`Default user data provisioned for user ${newUserId}`)
  } catch (error) {
    // 如果默认用户目录不存在，这是一个正常情况，直接返回即可
    if (error.code === 'ENOENT') {
      console.log(`Default user directory not found at ${defaultUserDir}. Skipping provisioning.`)
      return;
    }
    console.error(`Failed to provision default user data for user ${newUserId}:`, error)
    // 根据策略，这里可以选择抛出错误或者只是记录错误
  }
}