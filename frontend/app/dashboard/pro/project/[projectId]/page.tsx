import { AppContainer } from "@/app/dashboard/pro/components/app-container"

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ projectId: string }>
}) {
  const { projectId } = await params
  return <AppContainer initialProjectId={projectId || "default"} />
}
