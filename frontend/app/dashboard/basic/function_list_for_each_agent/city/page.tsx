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
    title: '台风登陆前后城市居民响应',
    description: '本实验构建一个虚拟城市，将居民设为具有不同风险感知、信息渠道和社会经济属性的智能体。实验模拟台风从预警发布至登陆过境的全过程，观察智能体在官方预警和网络信息影响下，如何做出储备物资、疏散撤离或居家避险等关键决策。通过分析个体选择如何汇聚并演化为群体性行为模式（如交通拥堵、物资抢购），本研究旨在揭示影响应急响应效率的关键因素，为优化城市防灾预案与公共信息发布策略提供决策支持。',
    href: '/dashboard/basic/experiment/blueprint?experimentID=42372dbc-f71d-47d4-87cc-f740c7a743de',
    colorClass: {
      border: 'after:bg-sky-300',
      hoverBg: 'hover:bg-sky-50',
      hoverBorder: 'hover:border-sky-200'
    }
  },
  {
    title: '垃圾分类政策执行中“邻避效应”与激励机制的实验 ',
    description: '实验模拟一个居民社区，政府推行强制垃圾分类政策。居民智能体具有不同的环保意识、便利性成本和从众心理。实验将引入垃圾处理设施（如中转站）的选址问题，观察由此引发的“邻避效应”（Not-In-My-Backyard）。同时，实验将测试奖励、罚款、社区评比等不同激励措施，在提高居民参与率和克服邻避阻力方面的有效性。',
    href: '/dashboard/basic/different_function/city/taifeng',
    colorClass: {
      border: 'after:bg-sky-300',
      hoverBg: 'hover:bg-sky-50',
      hoverBorder: 'hover:border-sky-200'
    }
  },
  {
    title: '公共租赁住房选址与社会融合的模拟实验',
    description: '该实验在一个包含不同收入阶层和社区类型的城市空间模型中，模拟公共租赁住房的建设与分配。实验将对比集中建设（大型廉租房社区）和分散建设（散布于各商品房社区）两种选址模式。通过观察公租房住户智能体与周边社区居民在就业、消费和社交活动上的互动频率，研究不同选址策略对促进或阻碍社会融合的长期效果。',
    href: '/different_function/city/energy',
    colorClass: {
      border: 'after:bg-emerald-300',
      hoverBg: 'hover:bg-emerald-50',
      hoverBorder: 'hover:border-emerald-200'
    }
  },
  {
    title: '城市更新中绅士化进程与干预策略实验',
    description: '实验模拟一个老旧城区，因其潜在价值吸引了高收入智能体和开发商的进入。随着资本流入和环境改善，房租和物价上涨，导致原有低收入居民智能体被迫迁出，即“绅士化”。实验将测试多种政策干预手段，如租金管制、包容性分区（要求新开发项目保留一定比例的平价住房），评估其在平衡地区发展与保护原住民居住权方面的效果。',
    href: '/different_function/city/environment',
    colorClass: {
      border: 'after:bg-emerald-300',
      hoverBg: 'hover:bg-emerald-50',
      hoverBorder: 'hover:border-emerald-200'
    }
  },
  {
    title: '突发公共卫生事件下城市社区网格化管理的有效性实验',
    description: '该实验模拟一种传染病在城市内的传播。城市被划分为多个网格化管理单元（社区），每个单元内的智能体有其活动规律。在疫情爆发后，实验将对比不同精细化程度的网格化管控措施（如单元封闭、出入限制、物资统一配送）的效果。研究旨在评估网格化管理在阻断病毒传播链、保障居民基本生活和优化资源配置方面的综合效能。',
    href: '/different_function/city/emergency',
    colorClass: {
      border: 'after:bg-amber-300',
      hoverBg: 'hover:bg-amber-50',
      hoverBorder: 'hover:border-amber-200'
    }
  },
  {
    title: '共享单车投放与潮汐调度策略的优化实验',
    description: '实验构建一个城市模型，其中智能体在不同时间点有从源点（如地铁站）到汇点（如写字楼）的短途出行需求，形成“潮汐现象”。共享单车公司作为智能体，需要在城市中投放和调度单车。实验旨在通过模拟用户的用车和还车行为，测试不同的初始投放布局和动态调度算法，以找到能最大限度减少用户“无车可用”和“无处可还”情况的最优策略。',
    href: '/different_function/city/public',
    colorClass: {
      border: 'after:bg-amber-300',
      hoverBg: 'hover:bg-amber-50',
      hoverBorder: 'hover:border-amber-200'
    }
  },
];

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
          <h1 className="text-2xl font-bold mb-6">城市治理智能体</h1>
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