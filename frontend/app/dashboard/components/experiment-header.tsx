"use client"

import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ArrowLeft } from "lucide-react"

interface ExperimentHeaderProps {
  version: "basic" | "pro"
}

export function ExperimentHeader({ version }: ExperimentHeaderProps) {
  const router = useRouter()

  const handleChangeVersion = () => {
    sessionStorage.removeItem("experimentVersion")
    router.push("/dashboard")
  }

  return (
    <div className="bg-card">
      <div className="flex items-center justify-end px-8 py-4">
        <Button variant="outline" size="sm" onClick={handleChangeVersion}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          切换版本
        </Button>
      </div>
    </div>
  )
}
