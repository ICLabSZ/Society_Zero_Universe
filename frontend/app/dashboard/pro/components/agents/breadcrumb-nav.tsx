/** @format */

import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { ChevronRight } from "lucide-react"

interface BreadcrumbNavProps {
	groupName: string
	versionName: string
	typeName?: string
	onNavigateToGroups: () => void
	onNavigateToVersion: () => void
}

export function BreadcrumbNav({
	groupName,
	versionName,
	typeName,
	onNavigateToGroups,
	onNavigateToVersion,
}: BreadcrumbNavProps) {
	return (
		<Breadcrumb>
			<BreadcrumbList>
				<BreadcrumbItem>
					<BreadcrumbLink
						onClick={onNavigateToGroups}
						className="cursor-pointer"
					>
						Agents
					</BreadcrumbLink>
				</BreadcrumbItem>
				<BreadcrumbSeparator>
					<ChevronRight className="h-4 w-4" />
				</BreadcrumbSeparator>
				<BreadcrumbItem>
					{typeName ? (
						<BreadcrumbLink
							onClick={onNavigateToVersion}
							className="cursor-pointer"
						>
							{versionName}
						</BreadcrumbLink>
					) : (
						<BreadcrumbPage>{versionName}</BreadcrumbPage>
					)}
				</BreadcrumbItem>
				{typeName && (
					<>
						<BreadcrumbSeparator>
							<ChevronRight className="h-4 w-4" />
						</BreadcrumbSeparator>
						<BreadcrumbItem>
							<BreadcrumbPage>{typeName}</BreadcrumbPage>
						</BreadcrumbItem>
					</>
				)}
			</BreadcrumbList>
		</Breadcrumb>
	)
}
