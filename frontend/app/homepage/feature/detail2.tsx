import Image from 'next/image';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';

// 将特性列表定义为一个数组，方便维护
const features = [
  '专业化的社会科学实验系统，涵盖问卷设计、实验流程管理、数据收集与分析等功能',
    '多样化的实验模板，支持在线实验、线下实验、混合实验等多种形式',
    '便捷的协作工具，支持团队成员共同设计与管理实验项目',
    '丰富的数据导出选项，支持多种格式，方便后续数据分析与处理',
];

const FeatureSection2 = () => {
  return (
    <section className="bg-secondary py-16 sm:py-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* 顶部标题区域 */}
        <div className="text-center">
          <h2 className="text-3xl sm:text-4xl font-bold text-primary tracking-tight">
            完善的实验生态
          </h2>
          <p className="mt-4 text-lg text-secondary-foreground sm:text-xl">
            “荔算万象”提供专业化的应用系统，满足不同科研场景的需求
          </p>
        </div>

        {/* 主要内容区域 - 网格布局 */}
        <div className="mt-16 grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-center">

          {/* 左侧图片展示 */}
          <div>
            <Image
              src="https://fastchart.cn/assets/feature_charts.webp" // 对应 public 文件夹中的图片路径
              alt="文献罗盘产品界面截图"
              width={1200}
              height={900}
              className="rounded-xl shadow-2xl"
            />
          </div>
          
          {/* 右侧文字描述 */}
          <div className="text-left">
            <ul className="mt-8 space-y-4">
              {features.map((feature, index) => (
                <li key={index} className="flex items-start">
                  <CheckCircle2 className="flex-shrink-0 w-6 h-6 text-primary mr-3 mt-1" />
                  <span className="text-secondary-foreground text-lg sm:text-xl">{feature}</span>
                </li>
              ))}
            </ul>
          </div>

        </div>
      </div>
    </section>
  );
};

export default FeatureSection2;