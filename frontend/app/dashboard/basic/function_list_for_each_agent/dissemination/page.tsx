'use client'

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AgentTabs } from '../components/AgentTabs';
import { motion } from "framer-motion";
import Image from "next/image";
import { Play, Eye } from "lucide-react";

const gridItems = [
  {
    title: '意见领袖在算法推荐下的社交网络群体观点极化模拟实验',
    description: '探究在个性化算法推荐环境下，不同性格特质的用户群体观点如何从初始的正态分布演变为两极分化。实验设置了“意见领袖”、“积极参与者”和“沉默大众”三类具有不同行为模式的用户，并围绕一个可量化的争议性议题（如“是否支持宠物保护立法”）展开互动。评估算法推荐是否加剧了“回音室效应”。',
    href: '/dashboard/basic/experiment/blueprint?experimentID=6771a229-c395-4b58-9bd3-6e6e5421a7fd',
    colorClass: {
      border: 'after:bg-sky-300',
      hoverBg: 'hover:bg-sky-50',
      hoverBorder: 'hover:border-sky-200'
    }
  },
  {
    title: '信息茧房形成与极化现象的动力学实验',
    description: '本实验构建了一个个性化推荐算法环境，其中的智能体根据自身兴趣和已有观点选择性地接收和分享信息。算法不断强化推送与智能体历史偏好一致的内容。实验旨在观察和度量信息茧房的形成速度、社群的内聚性以及群体间观点极化的程度。通过改变算法的推荐多样性，可以探索打破信息壁ăpadă、促进跨群体对话的有效策略。',
    href: '/different_function/dissemination/verify',
    colorClass: {
      border: 'after:bg-sky-300',
      hoverBg: 'hover:bg-sky-50',
      hoverBorder: 'hover:border-sky-200'
    }
  },
  {
    title: '社会网络结构对新观念采纳的影响实验',
    description: '实验在一个虚拟社群中引入一种创新的观念或产品。社群中的智能体拥有不同的社会影响力（如意见领袖）和采纳门槛。实验将对比在随机网络、小世界网络和无标度网络等不同拓扑结构下，新观念的传播轨迹和最终采纳率。研究目的在于验证网络结构（如“弱连接”的桥梁作用）如何影响信息扩散的效率和广度，为新事物的推广策略提供理论支持。',
    href: '/different_function/dissemination/analysis',
    colorClass: {
      border: 'after:bg-emerald-300',
      hoverBg: 'hover:bg-emerald-50',
      hoverBorder: 'hover:border-emerald-200'
    }
  },
  {
    title: '文化模因演化与竞争的生态系统实验',
    description: '该实验将不同的文化符号或观念（模因）设定为具有复制、变异和淘汰属性的智能体。这些模因在人群智能体中传播，争夺有限的注意力资源。实验将模拟不同模因（如传统与现代观念、不同流行语）的兴衰过程，并分析其成功传播的关键基因（如新奇性、实用性）。此实验旨在探索文化演化的内在机制，解释特定文化现象为何能成为主流。',
    href: '/different_function/dissemination/content',
    colorClass: {
      border: 'after:bg-emerald-300',
      hoverBg: 'hover:bg-emerald-50',
      hoverBorder: 'hover:border-emerald-200'
    }
  },
  {
    title: '群体智慧与集体谬误的边界条件实验',
    description: '本实验设定一个共同的决策任务，如市场预测或公共问题判断。智能体可以独立思考，也可以参考邻近智能体的决策。实验将系统地调整信息透明度、群体同质性以及是否存在强烈的外部引导。研究旨在发现群体从“三个臭皮匠赛过诸葛亮”的智慧状态，转变为“乌合之众”的谬误状态的边界条件，为优化集体决策过程提供科学依据。',
    href: '/different_function/dissemination/audience',
    colorClass: {
      border: 'after:bg-amber-300',
      hoverBg: 'hover:bg-amber-50',
      hoverBorder: 'hover:border-amber-200'
    }
  },
  {
    title: '多渠道信息整合与认知过载的模拟实验',
    description: '实验模拟个体在日常生活中同时接收来自社交媒体、新闻门户、即时通讯等多个渠道的信息流。智能体具有有限的注意力和信息处理能力。实验将度量在不同信息流速和信息复杂度下，智能体的决策准确率和满意度如何下降，并识别导致认知过载的关键因素。该研究有助于理解现代信息环境对个体认知行为的影响，并为信息产品的界面设计提供优化建议。',
    href: '/different_function/dissemination/evaluation',
    colorClass: {
      border: 'after:bg-amber-300',
      hoverBg: 'hover:bg-amber-50',
      hoverBorder: 'hover:border-amber-200'
    }
  },
]

export default function Dashboard() {
  const pathname = usePathname();

  // 视频数据
  const videoTutorial = {
      title: "平台入门指南",
      duration: "5:32",
      views: "2.3K",
      videoUrl: "/videos/oceans.mp4",
      thumbnail: "/videos/thumbnails/howtouse.png",
    };

  const [isPlaying, setIsPlaying] = useState(false);

  return (
    <div className="flex-1 flex flex-col min-w-0 overflow-y-auto bg-gray-50">
      {/* Tabs at the top */}
      <div className="bg-white w-full">
        <AgentTabs />
      </div>

      {/* Content area */}
      <main className="flex-1">
        <div className="w-full px-4 sm:px-6 lg:px-8 py-8">
          {/* 视频教程*/}
          <h1 className="text-2xl font-bold mb-6">使用指南</h1>
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="mb-8"
          >
            <div className="group relative max-w-xl mx-auto">
              <div className="aspect-video relative">
                {isPlaying ? (
                  <iframe
                    src={videoTutorial.videoUrl}
                    className="w-full h-full rounded-xl"
                    allow="autoplay; fullscreen; picture-in-picture"
                    allowFullScreen
                  />
                ) : (
                  <div
                    className="absolute inset-0 flex items-center justify-center cursor-pointer group rounded-xl overflow-hidden"
                    onClick={() => setIsPlaying(true)}
                  >
                    <div className="absolute inset-0">
                      <Image
                        src={videoTutorial.thumbnail}
                        alt={videoTutorial.title}
                        fill
                        className="object-cover opacity-70"
                        priority
                      />
                    </div>
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-900/50 to-transparent"></div>
                    <motion.div
                      whileHover={{ scale: 1.1 }}
                      whileTap={{ scale: 0.9 }}
                      transition={{ type: "spring", stiffness: 400, damping: 17 }}
                    >
                      <button
                        className="relative z-10 size-16 rounded-full p-0 bg-white/80 hover:bg-white transition-all duration-200 backdrop-blur-sm border border-gray-300 flex items-center justify-center"
                      >
                        <Play className="size-6 text-gray-700" />
                      </button>
                    </motion.div>
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between text-white text-xs">
                      <span className="bg-slate-900/70 px-2 py-1 rounded-md backdrop-blur-sm">{videoTutorial.duration}</span>
                      <span className="bg-slate-900/70 px-2 py-1 rounded-md backdrop-blur-sm flex items-center">
                        <Eye className="w-3 h-3 mr-1" />
                        {videoTutorial.views}
                      </span>
                    </div>
                  </div>
                )}
              </div>
              <div className="mt-4 text-center">
                <h3 className="font-medium text-gray-800">
                  {/* {videoTutorial.title} */}
                </h3>
              </div>
            </div>
          </motion.div>
          <h1 className="text-2xl font-bold mb-6">传播智能体</h1>
          {/* Function Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {gridItems.map((item, index) => (
              <div key={index} className="group relative h-96">
                <div className={`
                  p-8 h-full bg-white rounded-xl shadow-sm
                  group-hover:shadow-xl transition-all duration-300
                  relative after:absolute after:top-0 after:left-0 after:right-0 after:h-[4px] ${item.colorClass.border}
                `}>
                  <h3 className="text-2xl font-bold mb-4 text-gray-800">{item.title}</h3>
                  <p className="text-base text-gray-600 mb-6 leading-relaxed">{item.description}</p>
                  <Link
                    href={item.href}
                    className={`
                      absolute bottom-8 right-8
                      inline-flex items-center justify-center px-6 py-3
                      bg-white border border-gray-200
                      text-base font-medium rounded-lg text-gray-800
                      ${item.colorClass.hoverBg} ${item.colorClass.hoverBorder}
                      transition-colors duration-200 hover:shadow-md
                    `}
                  >
                    启动模拟
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}