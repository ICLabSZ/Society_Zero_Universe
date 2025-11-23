import { NextRequest, NextResponse } from "next/server"
import nodemailer from "nodemailer"

// 存储验证码的临时对象（生产环境建议使用Redis）
// 使用 globalThis 确保在开发环境热重载时不丢失数据
const globalForCodes = globalThis as unknown as {
  verificationCodes: { [email: string]: { code: string; expiry: number } }
}

if (!globalForCodes.verificationCodes) {
  globalForCodes.verificationCodes = {}
}

const verificationCodes = globalForCodes.verificationCodes

// 创建邮件传输器（配置为QQ邮箱）
const createTransporter = () => {
  return nodemailer.createTransport({
    host: 'smtp.qq.com',
    port: 587,
    secure: false, // true for 465, false for other ports
    auth: {
      user: process.env.EMAIL_USER || '1260718436@qq.com',
      pass: process.env.EMAIL_PASS || 'relhojuxmthajhig'
    }
  })
}

// 生成6位随机验证码
const generateVerificationCode = (): string => {
  return Math.random().toString().slice(2, 8).padStart(6, '0')
}

// 发送验证码
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { action, email, code, type } = body

    if (action === "send") {
      // 发送验证码
      const verificationCode = generateVerificationCode()
      const expiry = Date.now() + 5 * 60 * 1000 // 5分钟后过期

      // 存储验证码
      verificationCodes[email] = {
        code: verificationCode,
        expiry: expiry
      }

      // 开发环境下输出验证码到控制台
      console.log(`🔐 [Email API] 验证码发送到 ${email}: ${verificationCode}`)
      console.log(`🔐 [Email API] 当前存储的所有验证码:`, Object.keys(verificationCodes))

      try {
        const transporter = createTransporter()

        // 根据类型设置不同的邮件内容
        const isPasswordReset = type === "reset"
        const subject = isPasswordReset ? 'Society Zero Universe 密码重置验证码' : 'Society Zero Universe 注册验证码'
        const purpose = isPasswordReset ? '重置密码' : '注册 Society Zero Universe 账户'

        const mailOptions = {
          from: process.env.EMAIL_USER || '1260718436@qq.com',
          to: email,
          subject: subject,
          html: `
            <div style="max-width: 600px; margin: 0 auto; padding: 20px; font-family: Arial, sans-serif;">
              <h2 style="color: #333; text-align: center;">Society Zero Universe 邮箱验证</h2>
              <div style="background-color: #f9f9f9; border-radius: 8px; padding: 20px; margin: 20px 0;">
                <p style="font-size: 16px; color: #333;">您好，</p>
                <p style="font-size: 16px; color: #333;">您正在${purpose}，验证码为：</p>
                <div style="text-align: center; margin: 30px 0;">
                  <span style="display: inline-block; background-color: #007bff; color: white; padding: 12px 24px; font-size: 24px; font-weight: bold; border-radius: 6px; letter-spacing: 3px;">${verificationCode}</span>
                </div>
                <p style="font-size: 14px; color: #666;">验证码有效期为5分钟，请及时使用。</p>
                <p style="font-size: 14px; color: #666;">如果您没有请求此验证码，请忽略此邮件。</p>
              </div>
              <div style="text-align: center; margin-top: 30px; padding-top: 20px; border-top: 1px solid #eee;">
                <p style="font-size: 12px; color: #999;">此邮件由 Society Zero Universe 系统自动发送，请勿回复。</p>
              </div>
            </div>
          `
        }

        await transporter.sendMail(mailOptions)

        return NextResponse.json({
          success: true,
          message: "验证码已发送到您的邮箱"
        })
      } catch (error) {
        console.error("邮件发送失败:", error)
        return NextResponse.json({
          success: false,
          message: "验证码发送失败，请稍后重试"
        })
      }
    }

    if (action === "verify") {
      // 验证验证码
      // 验证验证码
      console.log(`🔍 [Email API] 收到验证请求: email=${email}, code=${code}`)
      const storedData = verificationCodes[email]
      console.log(`🔍 [Email API] 存储的数据:`, storedData)

      if (!storedData) {
        return NextResponse.json({
          success: false,
          message: "请先获取验证码"
        })
      }

      if (Date.now() > storedData.expiry) {
        delete verificationCodes[email]
        return NextResponse.json({
          success: false,
          message: "验证码已过期，请重新获取"
        })
      }

      if (storedData.code !== code) {
        return NextResponse.json({
          success: false,
          message: "验证码错误"
        })
      }

      // 验证成功，删除验证码
      delete verificationCodes[email]
      return NextResponse.json({
        success: true,
        message: "验证码验证成功"
      })
    }

    return NextResponse.json({
      success: false,
      message: "无效的操作"
    })
  } catch (error) {
    console.error("API Error:", error)
    return NextResponse.json({
      success: false,
      message: "服务器错误"
    })
  }
}