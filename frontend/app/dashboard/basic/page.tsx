
import { ExperimentHeader } from "@/app/dashboard/components/experiment-header"
import { BasicExperimentContent } from "@/app/dashboard/basic/components/society_sim_shouye"

export default function BasicExperimentPage() {
  return (
    <div className="flex h-full flex-col bg-gray-50 dark:bg-gray-900">
      <ExperimentHeader version="basic" />
      <div className="flex-1">
        <BasicExperimentContent />
      </div>
    </div>
  )
}
