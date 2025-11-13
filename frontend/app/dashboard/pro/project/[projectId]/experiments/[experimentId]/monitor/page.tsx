/** @format */

import { ExperimentMonitorView } from "@/app/dashboard/pro/components/experiments/experiment-monitor-view"
interface MonitorPageParams {
	projectId: string
	experimentId: string
}

export default async function ExperimentMonitorPage({
	params,
}: {
	params: Promise<MonitorPageParams>
}) {
	const { projectId, experimentId } = await params

	return (
		<div className='h-screen w-full overflow-hidden p-4'>
			<ExperimentMonitorView
				projectId={projectId}
				experimentId={experimentId}
			/>
		</div>
	)
}

