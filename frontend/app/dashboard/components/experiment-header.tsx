"use client"

import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { ArrowLeft } from "lucide-react"

interface ExperimentHeaderProps {
  version: "basic" | "pro"
}

export function ExperimentHeader({ version }: ExperimentHeaderProps) {
  const router = useRouter()

  const handleVersionChange = (targetVersion: "basic" | "pro") => {
    if (version === targetVersion) return

    // Set the new version in sessionStorage and navigate directly
    sessionStorage.setItem("experimentVersion", targetVersion)
    router.push(`/dashboard/${targetVersion}`)
  }

  return (
    <div className="bg-background">
      <div className="flex items-center justify-end px-8 py-4">
        <div className="inline-flex h-10 items-center justify-center rounded-full bg-muted p-1 text-muted-foreground">
          <button
            onClick={() => handleVersionChange('basic')}
            disabled={version === 'basic'}
            className={`inline-flex items-center justify-center whitespace-nowrap rounded-full px-5 py-1.5 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-100
              ${
                version === 'basic'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'hover:text-foreground'
              }`}
          >
            基础版
          </button>
          <button
            onClick={() => handleVersionChange('pro')}
            disabled={version === 'pro'}
            className={`inline-flex items-center justify-center whitespace-nowrap rounded-full px-5 py-1.5 text-sm font-medium ring-offset-background transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-100
              ${
                version === 'pro'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'hover:text-foreground'
              }`}
          >
            Pro版
          </button>
        </div>
      </div>
    </div>
  )
}
