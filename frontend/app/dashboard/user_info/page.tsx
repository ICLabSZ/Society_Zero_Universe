"use client"

import UserProfile from "@/app/dashboard/user_info/components/user-profile"

export default function DashboardPage() {
  return (
    <main className="flex flex-col flex-grow overflow-y-auto ml-[3vw]">
      <div className="flex-1">
        <UserProfile />
      </div>
    </main>
  )
}
