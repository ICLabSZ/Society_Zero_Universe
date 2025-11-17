
import { ExperimentHeader } from "@/app/dashboard/components/experiment-header"
import { BasicExperimentContent } from "@/app/dashboard/basic/components/society_sim_shouye"

export default function BasicExperimentPage() {
  return (
    <div className="flex h-full flex-col">
      <ExperimentHeader version="basic" />
      <div className="flex-1 p-8">
        <BasicExperimentContent />
      </div>
    </div>
  )
}
