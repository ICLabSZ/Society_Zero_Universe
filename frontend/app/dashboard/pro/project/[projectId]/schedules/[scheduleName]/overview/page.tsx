import { ScheduleOverviewContent } from "@/app/dashboard/pro/components/schedules/overview/schedule-overview-content"

export default async function ScheduleOverviewPage({
  params,
}: {
  params: Promise<{ projectId: string; scheduleName: string }>
}) {
  const { projectId, scheduleName } = await params
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 pb-16">
      <ScheduleOverviewContent
        projectId={decodeURIComponent(projectId ?? "")}
        scheduleName={decodeURIComponent(scheduleName ?? "")}
      />
    </div>
  )
}
