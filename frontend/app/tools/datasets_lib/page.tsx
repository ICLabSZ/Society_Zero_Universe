"use client"

import DatasetsShowcase from "@/app/tools/datasets_lib/components/datatsets-showcase"

export default function toolsPage() {
  return (
    <main className="flex flex-col flex-grow px-[5%] overflow-y-auto">
      <div className="flex-1">
        <DatasetsShowcase />
      </div>
    </main>
  )
}
