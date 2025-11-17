"use client"

import Link from "next/link"

export function SubNavBar() {
  return (
    <div className="bg-[#81D8CF] text-black py-4">
      <div className="pl-8">
        <div className="text-2xl font-bold mb-4 text-black">城市治理智能体</div>
        <div className="flex space-x-6">
          <Link href="/dashboard/basic/different_function/city/typhoon">
            <div className="text-yellow-300 border-b-2 border-yellow-300 pb-1">台风天气模拟</div>
          </Link>
          <Link href="/dashboard/basic/different_function/city/policy">
            <div className="hover:text-yellow-300 hover:border-b-2 hover:border-yellow-300 pb-1">政策实施模拟</div>
          </Link>
          <Link href="/dashboard/basic/different_function/city/update">
            <div className="hover:text-yellow-300 hover:border-b-2 hover:border-yellow-300 pb-1">城市更新影响</div>
          </Link>
          <Link href="/dashboard/basic/different_function/city/development">
            <div className="hover:text-yellow-300 hover:border-b-2 hover:border-yellow-300 pb-1">开发区开发模拟</div>
          </Link>
        </div>
      </div>
    </div>
  )
} 