import Image from 'next/image';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';

// 将特性列表定义为一个数组，方便维护
const features = [
  '提供实验记录本用以复现实验',
  '实验每个步骤产生的数据同步被记录，确保实验可重复。',
  '平台完整保存智能体的思考过程让实验过程逻辑清晰，纠错能力得到保证',
  '告别黑盒，自动生成“结构化实验记录本”，关键指标全程留痕',
];

const FeatureSection2 = () => {
  return (
    <section className="bg-secondary py-16 sm:py-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* 顶部标题区域 */}
        <div className="text-center">
          <h2 className="text-3xl sm:text-4xl font-bold text-primary tracking-tight">
            完善的实验记录
          </h2>
          <p className="mt-4 text-lg text-secondary-foreground sm:text-xl">
            “Society Zero Universe” 提供全程数据可追踪的设计理念，实现实验运行的“透明化”
          </p>
        </div>

        {/* 主要内容区域 - 网格布局 */}
        <div className="mt-16 grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-center">

          {/* 左侧图片展示 */}
          <div>
            <Image
              src="./feature/data.svg" // 对应 public 文件夹中的图片路径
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