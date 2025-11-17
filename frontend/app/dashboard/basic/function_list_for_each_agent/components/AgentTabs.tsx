'use client'

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const agentTabs = [
  { 
    title: '传播智能体', 
    href: '/dashboard/basic/function_list_for_each_agent/dissemination',
    id: 'dissemination'
  },
  { 
    title: '管理智能体', 
    href: '/dashboard/basic/function_list_for_each_agent/management',
    id: 'management'
  },
  { 
    title: '城市治理智能体', 
    href: '/dashboard/basic/function_list_for_each_agent/city',
    id: 'city'
  },
  { 
    title: '经济智能体', 
    href: '/dashboard/basic/function_list_for_each_agent/economy',
    id: 'economy'
  },
];

export function AgentTabs() {
  const pathname = usePathname();

  return (
    <div className="border-b border-gray-300 bg-gray-50">
      <nav className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 bg-gray-50" aria-label="智能体导航">
        <div className="flex space-x-8 bg-gray-50">
          {agentTabs.map((tab) => {
            const isActive = pathname.includes(tab.id);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`
                  py-6 px-3 border-b-2 font-medium text-m whitespace-nowrap 
                  ${isActive 
                    ? 'border-yellow-500 text-yellow-600' 
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'}
                `}
              >
                {tab.title}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
} 