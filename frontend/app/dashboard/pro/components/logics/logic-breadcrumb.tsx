/** @format */

"use client"

import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"

interface LogicBreadcrumbProps {
	onBack: () => void
	moduleDisplayName: string
}

export function LogicBreadcrumb({ onBack, moduleDisplayName }: LogicBreadcrumbProps) {
	return (
		<Breadcrumb>
			<BreadcrumbList>
				<BreadcrumbItem>
					<BreadcrumbLink
						href="#"
						onClick={(event) => {
							event.preventDefault()
							onBack()
						}}
					>
						控制逻辑
					</BreadcrumbLink>
				</BreadcrumbItem>
				<BreadcrumbSeparator />
				<BreadcrumbItem>
					<BreadcrumbPage>{moduleDisplayName}</BreadcrumbPage>
				</BreadcrumbItem>
			</BreadcrumbList>
		</Breadcrumb>
	)
}
