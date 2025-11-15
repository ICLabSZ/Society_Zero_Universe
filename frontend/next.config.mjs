import path from 'path'

/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  webpack: (config, { dev, isServer }) => {
    // 开发环境优化
    if (dev) {
      config.watchOptions = {
        aggregateTimeout: 300, // 减少轮询间隔
        poll: 1000,
        ignored: [
          '**/node_modules/**',
          '**/data/**',
          '**/public/**',
          '**/.git/**',
          '**/.next/**'
        ]
      }

      // 缓存优化 - 使用绝对路径
      config.cache = {
        type: 'filesystem',
        cacheDirectory: path.resolve(process.cwd(), '.next/cache/webpack')
      }

      // 减少解析时间
      config.resolve.symlinks = false
    }

    // 减少bundle分析
    config.optimization = {
      ...config.optimization,
      removeAvailableModules: false,
      removeEmptyChunks: false,
      splitChunks: dev ? false : config.optimization.splitChunks
    }

    return config
  },
  turbopack: {},
  experimental: {
    optimizeCss: true,
    optimizePackageImports: ['@/lib', '@/components', 'lucide-react'],
  },
  // 性能优化配置
  poweredByHeader: false,
  compress: true,
  // 允许的开发环境跨域来源
  allowedDevOrigins: [
    '172.31.233.184',
    'localhost',
    '127.0.0.1',
    '172.31.198.66',
    '172.31.198.66:8000',
    '172.31.198.141',
    '172.31.198.141:8000',
    '172.31.198.123'
  ],

  async rewrites() {
    return [
      // Pro版本API代理
      {
        source: '/api/pro/:path*',
        destination: 'http://172.31.198.123:8000/api/pro/:path*', // Pro版本后端API
      },
      // Basic版本API代理
      {
        source: '/api/basic/:path*',
        destination: 'http://172.31.198.123:8001/api/basic/:path*', // Basic版本后端API (端口8001)
      },
      // 保持向后兼容（默认代理到Pro版本）
      {
        source: '/api/:path*',
        destination: 'http://172.31.198.123:8000/api/pro/:path*', // 默认代理到Pro版本
      },
    ]
  },

  onDemandEntries: {
    // 页面缓存时间
    maxInactiveAge: 60 * 1000, // 1分钟
    pagesBufferLength: 5, // 缓存页面数
  },
}

export default nextConfig
