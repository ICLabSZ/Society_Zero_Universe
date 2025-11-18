/** @format */

import { ExperimentView } from "@/app/dashboard/pro/components/canvas-panel/views/experiment-view"

interface ExperimentDetailPageParams {
	projectId: string
	experimentId: string
}

export default async function ExperimentDetailPage({
	params,
}: {
	params: Promise<ExperimentDetailPageParams>
}) {
	const { projectId, experimentId } = await params

	return (
		<div className='h-screen w-full overflow-hidden'>
			<ExperimentView
				projectId={projectId}
				experimentId={experimentId}
			/>
		</div>
	)
}