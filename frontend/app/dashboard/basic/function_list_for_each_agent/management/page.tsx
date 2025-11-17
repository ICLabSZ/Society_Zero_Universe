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
    title: '基于“规划优先”策略的大模型推荐智能体',
    description: '此模拟实验旨在严格复现并验证一个大型语言模型驱动的推荐助理。该助理采用“规划优先”策略，通过与用户对话来理解意图并调用工具。实验包含一个“评论家”角色的模拟引擎、20个有隐藏目标商品的用户智能体，以及1个核心推荐助理。最终通过“命中率”和“平均成功轮次”两大指标，评估该助理在限定对话内成功推荐目标商品的能力。',
    href: '/dashboard/basic/experiment/blueprint?experimentID=1fcca2cd-14c4-466d-8db3-54b18db822a8',
    colorClass: {
      border: 'after:bg-sky-300',
      hoverBg: 'hover:bg-sky-50',
      hoverBorder: 'hover:border-sky-200'
    }
  },
  {
    title: '组织层级与信息传递效率的模拟实验',
    description: '实验模拟一个企业组织，并设置不同的层级结构（如扁平化 vs. 科层制）。一条重要的战略信息从高层智能体向下传递，或一个关键的市场洞察从基层员工向上传递。信息在传递过程中可能被延迟、曲解或过滤。实验将度量不同组织结构下信息传递的保真度、速度和员工的响应能力，为组织设计和沟通流程优化提供依据。',
    href: '/different_function/management/resource',
    colorClass: {
      border: 'after:bg-sky-300',
      hoverBg: 'hover:bg-sky-50',
      hoverBorder: 'hover:border-sky-200'
    }
  },
  {
    title: '不同激励机制对员工努力程度与合作行为的影响实验',
    description: '实验设置一个需要个体努力和团队协作才能完成的生产任务。智能体员工将依据不同的薪酬体系获得回报，例如固定工资、个人绩效奖金、团队绩效奖金或混合模式。实验将观察并比较在各种激励机制下，员工的个人产出水平、与其他同事的合作频率以及可能出现的“搭便车”行为，以探寻最优的激励方案设计。',
    href: '/different_function/management/process',
    colorClass: {
      border: 'after:bg-emerald-300',
      hoverBg: 'hover:bg-emerald-50',
      hoverBorder: 'hover:border-emerald-200'
    }
  },
  {
    title: '企业文化对员工离职倾向与组织韧性的影响实验',
    description: '实验将“企业文化”操作化为一组智能体共享的行为准则和价值观，如合作导向、竞争导向或创新导向。当组织遭遇外部冲击（如市场衰退、关键员工离职）时，实验将观察不同文化背景下的员工离职率、知识流失程度以及组织恢复正常运营的速度。研究旨在量化企业文化作为一种非正式管理机制，在提升组织韧性方面的重要作用。',
    href: '/different_function/management/performance',
    colorClass: {
      border: 'after:bg-emerald-300',
      hoverBg: 'hover:bg-emerald-50',
      hoverBorder: 'hover:border-emerald-200'
    }
  },
  {
    title: '领导风格与团队适应性变革的动力学实验',
    description: '该实验模拟一个面临动态变化市场环境的团队。领导者智能体被设定为不同的风格，如交易型（明确奖惩）和变革型（激励愿景）。实验将观察在面对新技术出现或竞争格局改变时，不同领导风格的团队如何调整其内部流程、学习新技能和适应外部环境变化。此研究旨在探索何种领导力能更有效地引导组织成功实现适应性变革。',
    href: '/different_function/management/risk',
    colorClass: {
      border: 'after:bg-amber-300',
      hoverBg: 'hover:bg-amber-50',
      hoverBorder: 'hover:border-amber-200'
    }
  },
  {
    title: '内部晋升与外部招聘对组织知识存量的影响实验',
    description: '实验构建一个拥有特定知识结构和技能存量的组织。当出现职位空缺时，组织可以选择从内部提拔现有智能体，或从外部招聘新智能体。内部晋升能巩固现有知识，但可能导致思维僵化；外部招聘能引入新知识，但存在磨合成本。实验将长期模拟这两种策略，分析其对组织整体知识广度、深度以及创新能力演变的长期影响。',
    href: '/different_function/management/strategy',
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
          <h1 className="text-2xl font-bold mb-6">管理智能体</h1>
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