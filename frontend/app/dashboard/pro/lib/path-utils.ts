/**
 * 统一的路径处理工具类
 * 提供安全、一致的路径验证、标准化和转换功能
 *
 * @format
 */

import { posix } from "path"

/**
 * 路径验证错误
 */
export class PathValidationError extends Error {
	constructor(message: string) {
		super(message)
		this.name = "PathValidationError"
	}
}

/**
 * 路径处理工具类
 */
export class PathUtils {
	// 工作区根目录前缀
	private static readonly WORKSPACE_PREFIX = "/workspace"

	// 允许的文件扩展名
	private static readonly ALLOWED_EXTENSIONS = new Set([
		".py",
		".js",
		".ts",
		".tsx",
		".jsx",
		".html",
		".css",
		".scss",
		".sass",
		".json",
		".yaml",
		".yml",
		".xml",
		".md",
		".txt",
		".csv",
		".sql",
		".sh",
		".bat",
		".ps1",
		".dockerfile",
		".gitignore",
		".env",
		".png",
		".jpg",
		".jpeg",
		".gif",
		".svg",
		".ico",
		".webp",
		".pdf",
		".doc",
		".docx",
		".xls",
		".xlsx",
		".ppt",
		".pptx",
	])

	/**
	 * 验证和标准化路径
	 * @param userPath 用户提供的路径
	 * @returns 验证结果和标准化后的路径
	 */
	static validateAndNormalizePath(userPath: string): {
		isValid: boolean
		normalizedPath: string
		error?: string
	} {
		try {
			// 1. 基本验证
			if (!userPath || !userPath.trim()) {
				return {
					isValid: false,
					normalizedPath: "",
					error: "Empty path not allowed",
				}
			}

			// 去除首尾空格
			let path = userPath.trim()

			// 2. 路径标准化 - 使用posix路径处理（统一使用Unix风格路径）
			path = posix.normalize(path)

			// 3. 路径遍历攻击防护
			if (path.includes("..")) {
				return {
					isValid: false,
					normalizedPath: "",
					error: "Path traversal detected: '..' not allowed",
				}
			}

			// 4. 检查危险字符
			const dangerousChars = /[<>:"|?*\x00-\x1f]/
			if (dangerousChars.test(path)) {
				return {
					isValid: false,
					normalizedPath: "",
					error: "Path contains dangerous characters",
				}
			}

			// 5. 绝对路径检查
			if (posix.isAbsolute(path)) {
				// 绝对路径必须在workspace内
				if (!path.startsWith(this.WORKSPACE_PREFIX)) {
					return {
						isValid: false,
						normalizedPath: "",
						error: `Absolute path must be within ${this.WORKSPACE_PREFIX}`,
					}
				}
			}

			return { isValid: true, normalizedPath: path }
		} catch (error) {
			return {
				isValid: false,
				normalizedPath: "",
				error: `Path validation failed: ${
					error instanceof Error ? error.message : String(error)
				}`,
			}
		}
	}

	/**
	 * 标准化路径（抛出异常版本）
	 * @param path 原始路径
	 * @returns 标准化后的路径
	 * @throws PathValidationError 如果路径无效
	 */
	static normalizePath(path: string): string {
		const result = this.validateAndNormalizePath(path)
		if (!result.isValid) {
			throw new PathValidationError(result.error || "Invalid path")
		}
		return result.normalizedPath
	}

	/**
	 * 将路径转换为workspace内的绝对路径
	 * @param path 相对或绝对路径
	 * @returns workspace内的绝对路径
	 */
	static toAbsoluteWorkspacePath(path: string): string {
		const normalized = this.normalizePath(path)

		if (posix.isAbsolute(normalized)) {
			return normalized
		} else {
			return posix.join(this.WORKSPACE_PREFIX, normalized)
		}
	}

	/**
	 * 将路径转换为相对于workspace的路径
	 * @param path 绝对或相对路径
	 * @returns 相对于workspace的路径
	 */
	static toRelativeWorkspacePath(path: string): string {
		const normalized = this.normalizePath(path)

		if (posix.isAbsolute(normalized)) {
			if (normalized.startsWith(this.WORKSPACE_PREFIX)) {
				// 移除workspace前缀
				const relative = posix.relative(
					this.WORKSPACE_PREFIX,
					normalized
				)
				return relative === "." ? "" : relative
			} else {
				throw new PathValidationError(
					`Path outside workspace: ${normalized}`
				)
			}
		} else {
			return normalized
		}
	}

	/**
	 * 转换为Sandpack格式的路径
	 * Sandpack使用相对路径，不包含workspace前缀
	 * @param absolutePath 绝对路径
	 * @returns Sandpack格式的相对路径
	 */
	static toSandpackPath(absolutePath: string): string {
		const normalized = this.normalizePath(absolutePath)

		if (posix.isAbsolute(normalized)) {
			if (normalized.startsWith(this.WORKSPACE_PREFIX)) {
				const relative = posix.relative(
					this.WORKSPACE_PREFIX,
					normalized
				)
				// Sandpack路径以 '/' 开头
				return relative === "." ? "/" : `/${relative}`
			} else {
				throw new PathValidationError(
					`Path outside workspace: ${normalized}`
				)
			}
		} else {
			// 相对路径直接转换
			return normalized.startsWith("/") ? normalized : `/${normalized}`
		}
	}

	/**
	 * 从Sandpack格式转换为绝对路径
	 * @param sandpackPath Sandpack格式的路径
	 * @returns workspace内的绝对路径
	 */
	static fromSandpackPath(sandpackPath: string): string {
		const normalized = this.normalizePath(sandpackPath)

		// 移除开头的斜杠（如果有）
		const relativePath = normalized.startsWith("/")
			? normalized.slice(1)
			: normalized

		if (relativePath === "") {
			return this.WORKSPACE_PREFIX
		}

		return posix.join(this.WORKSPACE_PREFIX, relativePath)
	}

	/**
	 * URL安全编码路径
	 * @param path 需要编码的路径
	 * @returns URL编码后的路径
	 */
	static encodeForUrl(path: string): string {
		// 对路径的每个部分分别编码，保留路径分隔符
		return path
			.split("/")
			.map((segment) => encodeURIComponent(segment))
			.join("/")
	}

	/**
	 * URL解码路径
	 * @param encodedPath URL编码的路径
	 * @returns 解码后的路径
	 */
	static decodeFromUrl(encodedPath: string): string {
		try {
			return decodeURIComponent(encodedPath)
		} catch (error) {
			throw new PathValidationError(
				`Failed to decode URL path: ${encodedPath}`
			)
		}
	}

	/**
	 * 清理文件名，移除不安全字符
	 * @param filename 原始文件名
	 * @returns 清理后的安全文件名
	 */
	static sanitizeFilename(filename: string): string {
		// 移除不安全字符
		let safe = filename.replace(/[<>:"/\\|?*\x00-\x1f]/g, "")

		// 移除开头和结尾的点和空格
		safe = safe.replace(/^[\s.]+|[\s.]+$/g, "")

		// 确保不为空
		if (!safe) {
			safe = "untitled"
		}

		// 限制长度
		if (safe.length > 255) {
			const ext = posix.extname(safe)
			const name = posix.basename(safe, ext)
			safe = name.slice(0, 255 - ext.length) + ext
		}

		return safe
	}

	/**
	 * 检查路径是否安全
	 * @param path 待检查的路径
	 * @returns 路径是否安全
	 */
	static isSafePath(path: string): boolean {
		const result = this.validateAndNormalizePath(path)
		return result.isValid
	}

	/**
	 * 获取文件扩展名
	 * @param path 文件路径
	 * @returns 文件扩展名（包含点）
	 */
	static getExtension(path: string): string {
		return posix.extname(path).toLowerCase()
	}

	/**
	 * 检查文件扩展名是否被允许
	 * @param path 文件路径
	 * @returns 扩展名是否被允许
	 */
	static isAllowedExtension(path: string): boolean {
		const ext = this.getExtension(path)
		return ext === "" || this.ALLOWED_EXTENSIONS.has(ext)
	}

	/**
	 * 获取父目录路径
	 * @param path 文件路径
	 * @returns 父目录路径
	 */
	static getParentPath(path: string): string {
		const normalized = this.normalizePath(path)
		return posix.dirname(normalized)
	}

	/**
	 * 获取文件名（不包含路径）
	 * @param path 文件路径
	 * @returns 文件名
	 */
	static getFilename(path: string): string {
		const normalized = this.normalizePath(path)
		return posix.basename(normalized)
	}

	/**
	 * 连接路径
	 * @param paths 路径片段
	 * @returns 连接后的路径
	 */
	static joinPaths(...paths: string[]): string {
		const joined = posix.join(...paths)
		return this.normalizePath(joined)
	}
}

// 注意：便捷函数已移除，请直接使用 PathUtils 类方法
