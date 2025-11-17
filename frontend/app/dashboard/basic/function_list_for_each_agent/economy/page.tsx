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
    title: '宏观经济菲利普斯曲线现象模拟',
    description: '该模拟构建了一个包含100个家庭、政府和银行的宏观经济体。家庭Agent根据收入、税收和宏观环境自主决策，其个体行为汇集后将动态影响价格、工资和利率。实验旨在考察在微观异质性决策下，通货膨胀、失业率等宏观经济规律及菲利普斯曲线等现象是否会自发涌现。',
    href: '/dashboard/basic/experiment/blueprint?experimentID=2162bd6e-c9b1-4e13-887b-7e77294f71e1',
    colorClass: {
      border: 'after:bg-sky-300',
      hoverBg: 'hover:bg-sky-50',
      hoverBorder: 'hover:border-sky-200'
    }
  },
  {
    title: '资产泡沫的形成与崩溃的内生动力学实验',
    description: '该实验构建一个包含基本面投资者和趋势投资者（噪音交易者）的金融市场。智能体根据不同的预期和策略进行资产买卖。实验旨在不依赖外部冲击，仅通过智能体间的相互作用，模拟出资产价格脱离基本价值、持续上涨并最终突然崩溃的全过程。通过调整交易者的构成比例和信贷杠杆，研究可以揭示市场非理性繁荣和系统性风险的内生机制。',
    href: '/different_function/economy/risk',
    colorClass: {
      border: 'after:bg-sky-300',
      hoverBg: 'hover:bg-sky-50',
      hoverBorder: 'hover:border-sky-200'
    }
  },
  {
    title: '全民基本收入（UBI）对劳动力供给与消费行为的影响实验',
    description: '实验设置一个包含不同技能水平和收入阶层的智能体劳动力市场。在实验中期，为所有智能体引入无条件的全民基本收入。实验将重点观察智能体的工作意愿、工作时长、职业选择以及消费模式（如风险消费、教育投资）的变化。研究旨在评估UBI政策对宏观经济可能产生的激励效应或抑制效应，为相关社会政策的制定提供前瞻性分析。',
    href: '/different_function/economy/investment',
    colorClass: {
      border: 'after:bg-emerald-300',
      hoverBg: 'hover:bg-emerald-50',
      hoverBorder: 'hover:border-emerald-200'
    }
  },
  {
    title: '供应链网络中的牛鞭效应与缓解策略实验',
    description: '该实验模拟一个由零售商、分销商、制造商和供应商组成的四级供应链。由于各级智能体仅根据其直接下游的需求进行预测和订货，微小的终端需求波动被逐级放大，形成“牛鞭效应”。实验将测试信息共享、缩短前置时间、协同规划等策略，量化它们在平滑需求波动、降低库存成本和提升供应链整体效率方面的作用。',
    href: '/different_function/economy/policy',
    colorClass: {
      border: 'after:bg-emerald-300',
      hoverBg: 'hover:bg-emerald-50',
      hoverBorder: 'hover:border-emerald-200'
    }
  },
  {
    title: '算法合谋与反垄断规制有效性实验',
    description: '在一个寡头垄断市场中，多个公司的定价策略由独立的强化学习智能体控制。这些智能体在没有明确协议的情况下，通过观察市场价格和竞争对手的行为，自主学习并可能达到一种心照不宣的合谋状态，维持高价。实验将测试不同的反垄断工具（如价格上限、市场透明度要求），评估其在侦测和瓦解由AI驱动的新型合谋行为方面的有效性。',
    href: '/different_function/economy/industry',
    colorClass: {
      border: 'after:bg-amber-300',
      hoverBg: 'hover:bg-amber-50',
      hoverBorder: 'hover:border-amber-200'
    }
  },
  {
    title: '零工经济中平台规则对劳工福利的影响实验',
    description: '实验构建一个模拟的零工经济平台（如网约车或外卖），智能体分为平台方、劳工（零工）和消费者。平台方可以调整派单算法、动态定价和激励机制。实验将系统地改变这些平台规则，分析其对劳工平均收入、工作稳定性、收入不平等等福利指标的影响。此研究旨在探索如何设计更公平、更可持续的平台经济模式，平衡效率与劳工权益。',
    href: '/different_function/economy/forecast',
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
          <h1 className="text-2xl font-bold mb-6">经济智能体</h1>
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