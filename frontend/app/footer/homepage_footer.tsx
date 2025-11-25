import Link from 'next/link';
import { Cat, MapPin, Mail, Phone, Code, GitFork } from 'lucide-react';

// 定义链接数据，方便管理和复用
const quickLinks = [
  { href: 'https://www.szu.edu.cn/', label: '深圳大学' },
  { href: 'https://cmc.szu.edu.cn/', label: '深圳大学传播学院' },
  { href: 'https://csse.szu.edu.cn/', label: '深圳大学计算机与软件学院' },
];

const socialLinks = [
  { href: '#', icon: Cat },
  { href: '#', icon: GitFork }, // 假设是另一个代码仓库图标
  { href: '#', icon: Code }, // 假设是相关技术社区图标
];

const Footer = () => {
  return (
    <footer className="bg-card text-secondary-foreground">
      <div className="max-w-7xl mx-auto py-12 px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
            {/* 第一列：品牌信息 */}
          <div className="space-y-4 md:col-span-2 lg:col-span-1">
            <div className="flex items-center space-x-3">
              <div className="w-20 h-16 flex">
                <img src="/logo/logob.png"  className="h-12 w-12 rounded-lg" />
                </div> 
              <div>
                <h2 className="text-xl font-bold text-foreground sm:text-2xl">Society Zero Universe</h2>
              </div>
            </div>
            <p className="text-sm">
              Society Zero Universe 致力于与国内同行一起打造优秀的 “社会科学+大语言模型” 仿真模拟平台
            </p>
            {/* <div className="flex space-x-4">
              {socialLinks.map((link, index) => (
                <Link key={index} href={link.href} className="text-gray-400 hover:text-white">
                  <link.icon className="w-6 h-6" />
                </Link>
              ))}
            </div> */}
          </div>

          {/* 第二列：快速链接 */}
          <div>
            <h3 className="text-base font-semibold text-foreground mb-4 sm:text-lg">快速链接</h3>
            <ul className="space-y-2">
              {quickLinks.map((link) => (
                <li key={link.label}>
                  <Link href={link.href} className="hover:text-primary transition-colors duration-200">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* 第三列：联系我们 */}
          <div>
            <h3 className="text-base font-semibold text-foreground mb-4 sm:text-lg">联系我们</h3>
            <ul className="space-y-3">
              <li className="flex items-start">
                <MapPin className="w-5 h-5 mt-1 mr-3 flex-shrink-0" />
                <span>深圳市南山区南海大道3688号深圳大学南校区</span>
              </li>
              <li className="flex items-start">
                <Mail className="w-5 h-5 mt-1 mr-3 flex-shrink-0" />
                <span>0755-26535207</span>
              </li>
              <li className="flex items-start">
                <Phone className="w-5 h-5 mt-1 mr-3 flex-shrink-0" />
                <span>周一至周五 9:00-18:00</span>
              </li>
            </ul>
          </div>

        </div>

        {/* 底部版权和备案信息 */}
        {/* <div className="mt-12 pt-8 border-t border-border flex flex-col md:flex-row justify-between items-center text-sm">
          <p className="mb-4 md:mb-0">&copy; 2025 Society Zero Universe (Society Zero Universe)</p>
          <p>粤ICP备xxxxxx号</p>
        </div> */}
      </div>
    </footer>
  );
};

export default Footer;