import Image from 'next/image';
import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';

// 将特性列表定义为一个数组，方便维护
const features = [
  '所见即所得，通过与大语言模型对话，实时调整实验内容与流程',
  '深度设计实验方案，涵盖世界环境、智能体设定、变量控制、数据收集等环节',
  '保存实验记录本，便于回顾与修改，支持多轮迭代完善实验设计',
  '低门槛使用，无需编程基础，任何用户均可轻松上手设计复杂实验',
];

const FeatureSection = () => {
  return (
    <section className="bg-secondary py-16 sm:py-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        
        {/* 顶部标题区域 */}
        <div className="text-center">
          <h2 className="text-3xl sm:text-4xl font-bold text-primary tracking-tight">
            强大的实验扩展功能
          </h2>
          <p className="mt-4 text-lg text-secondary-foreground sm:text-xl">
            “荔算万象”提供自由度极高的实验扩展功能，通过与先进的大语言模型对话，来逐渐设计实验实验内容
          </p>
        </div>

        {/* 主要内容区域 - 网格布局 */}
        <div className="mt-16 grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          
          {/* 左侧文字描述 */}
          <div className="text-left">
            <ul className="mt-8 space-y-4">
              {features.map((feature, index) => (
                <li key={index} className="flex items-start">
                  <CheckCircle2 className="flex-shrink-0 w-6 h-6 text-primary mr-3 mt-1" />
                  <span className="text-secondary-foreground text-lg sm:text-xl">{feature}</span>
                </li>
              ))}
            </ul>

            {/* <Link href="#" className="mt-10 inline-flex items-center justify-center px-6 py-3 bg-blue-600 text-white font-semibold rounded-lg shadow-md hover:bg-blue-700 transition-colors duration-300">
              立即体验
              <ArrowRight className="w-5 h-5 ml-2" />
            </Link> */}
          </div>

          {/* 右侧图片展示 */}
          <div>
            <Image
              src="./images/chat-jiemian.png" // 对应 public 文件夹中的图片路径
              alt="文献罗盘产品界面截图"
              width={1200}
              height={900}
              className="rounded-xl shadow-2xl"
            />
          </div>
        </div>
      </div>
    </section>
  );
};

export default FeatureSection;