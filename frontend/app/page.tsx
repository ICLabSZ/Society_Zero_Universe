"use client"

import { useAuth } from "@/app/login/context"
import { Button } from "@/components/ui/button"
import Link from "next/link"
import Image from "next/image"
import { ArrowRight, Sparkles} from "lucide-react"
import Footer from "@/app/footer/homepage_footer"
import { motion } from "framer-motion"
import { FeaturedStudies } from "@/app/homepage/feature/feature"
import FeatureSection from "@/app/homepage/feature/detail1"
import FeatureSection2 from "@/app/homepage/feature/detail2"
import ThreeBackground from "@/app/homepage/animation/background"


export default function HomePage() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-600"></div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-black">
      <ThreeBackground />
      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-xl">
        <nav className="flex justify-between items-center px-4 sm:px-6 lg:px-8 bg-black">
          <div className="flex items-center space-x-4 sm:space-x-6 space-y-0 py-3 sm:py-4 px-2">
            <Image
              src="/logo/logow.png"
              alt="Society Zero Universe Logo"
              width={40}
              height={40}
              className="text-black sm:w-12 sm:h-12 lg:w-16 lg:h-16"
            />
          </div>
          <div className="flex gap-2 sm:gap-4">
            {user ? (
              <Link href="/dashboard">
                <Button className="bg-gradient-to-r from-cyan-400 to-violet-500 text-sm sm:text-base lg:text-lg text-black hover:from-cyan-500 hover:to-violet-600 px-2 sm:px-4 py-1 sm:py-2">
                  <span className="hidden sm:inline">回到 实验控制面板</span>
                  <span className="sm:hidden">控制面板</span>
                  <ArrowRight className="ml-1 sm:ml-2 h-3 w-3 sm:h-4 sm:w-4" />
                </Button>
              </Link>
            ) : (
              <Link href="/login">
                <Button className="bg-gradient-to-r from-cyan-400 to-violet-500 text-sm sm:text-base lg:text-lg text-black hover:from-cyan-500 hover:to-violet-600 px-2 sm:px-4 py-1 sm:py-2">
                  登录
                  <ArrowRight className="ml-1 sm:ml-2 h-3 w-3 sm:h-4 sm:w-4" />
                </Button>
              </Link>
            )}
          </div>
        </nav>
      </header>
      {/* Animated Background was here */}

      {/* Hero Section */}
      <main className="relative z-10 flex min-h-screen items-start justify-center overflow-hidden pt-24 sm:pt-32 lg:pt-48 text-white">
        <div className="text-center max-w-4xl px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1 }}
            className="mx-auto max-w-3xl space-y-6 sm:space-y-8"
          >
            <h1 className="mb-4 sm:mb-6 text-balance text-3xl sm:text-4xl md:text-5xl lg:text-6xl xl:text-8xl font-bold leading-tight tracking-tight text-primary-foreground">
              LLMs社会仿真
              <br />
              <span className="gradient-text">模拟平台</span>
            </h1>
            <h3 className="text-xl sm:text-2xl md:text-3xl lg:text-4xl xl:text-6xl font-bold tracking-tighter text-primary">Society Zero Universe</h3>
            <p className="mx-auto mb-6 sm:mb-10 max-w-2xl text-pretty text-sm sm:text-base md:text-lg lg:text-xl leading-relaxed text-gray-300">
            本平台设计的AI智能体可由不同的大语言模型（LLMs）驱动，具备复杂的认知能力。针对社科研究，可以模拟不同社交网络中的意见领袖、模拟消费者/企业/政府等不同角色、模拟不同人格特质的个体。每个智能体都能进行推理、记忆，并基于自身状态（如情绪、目标）的变化做出决策，贴近现实的动态与不确定性。
            </p>

            <div className="mb-16 ">
              {user ? (
                <div className="space-y-3 sm:space-y-4">
                  <p className="text-base sm:text-lg text-primary-foreground">
                    欢迎回来，<span className="font-semibold text-blue-600">{user.name}</span>！
                  </p>
                  <Link href="/dashboard">
                    <Button size="lg" className="text-base sm:text-lg px-4 sm:px-6 lg:px-8 py-2 sm:py-3 lg:py-4 bg-gradient-to-r from-cyan-400 to-violet-500 text-black hover:from-cyan-500 hover:to-violet-600">
                      <span className="hidden sm:inline">回到 实验控制面板</span>
                      <span className="sm:hidden">控制面板</span>
                      <ArrowRight className="ml-1 sm:ml-2 h-4 w-4 sm:h-5 sm:w-5" />
                    </Button>
                  </Link>
                </div>
              ) : (
                <Link href="/login">
                  <Button size="lg" className="text-base sm:text-lg px-4 sm:px-6 lg:px-8 py-2 sm:py-3 lg:py-4 bg-gradient-to-r from-cyan-400 to-violet-500 text-black hover:from-cyan-500 hover:to-violet-600">
                    登录
                    <ArrowRight className="ml-1 sm:ml-2 h-4 w-4 sm:h-5 sm:w-5" />
                  </Button>
                </Link>
              )}
            </div>
          </motion.div>
        </div>
      </main>

      <div className="bg-gradient-to-r from-black to-white">
        {/* Featured Studies Section */}
        <FeaturedStudies />

        {/* Feature Detail Section */}
        <FeatureSection />
        <FeatureSection2 />
        {/* Footer */}
        <Footer />
      </div>
    </div>
  )
}
