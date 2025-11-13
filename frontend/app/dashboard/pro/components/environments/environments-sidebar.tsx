/** @format */

"use client"

import type { EnvAssetSummary } from "@/src/types/environments"
import { Button } from "@/components/ui/button"

export function EnvironmentsSidebar({
  envs,
  selectedName,
  onSelect,
  onBack,
}: {
  envs: EnvAssetSummary[]
  selectedName: string | null
  onSelect: (name: string) => void
  onBack: () => void
}) {
  return (
    <div className="h-full border-r flex flex-col">
      <div className="px-4 py-3 border-b flex items-center justify-between">
        <div className="font-semibold">Environments</div>
        <Button variant="ghost" size="sm" onClick={onBack}>返回</Button>
      </div>
      <div className="flex-1 overflow-auto p-2 space-y-1">
        {envs.map((e) => (
          <button
            key={e.name}
            className={[
              "w-full text-left px-3 py-2 rounded-md",
              selectedName === e.name ? "bg-accent" : "hover:bg-muted/60",
            ].join(" ")}
            onClick={() => onSelect(e.name)}
          >
            <div className="font-medium">{e.name}</div>
            <div className="text-xs text-muted-foreground">{e.type}</div>
          </button>
        ))}
      </div>
    </div>
  )
}

