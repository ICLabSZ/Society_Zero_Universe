/** @format */

import { Users } from "lucide-react"

interface EmptyAgentSetsProps {
	onCreate: () => void
}

export function EmptyAgentSets({ onCreate }: EmptyAgentSetsProps) {
	return (
		<div className="flex h-full items-center justify-center">
			<div className="flex flex-col items-center text-center p-8 max-w-md space-y-6">
				<div className="text-muted-foreground/50">
					<Users size={64} />
				</div>
				<div className="space-y-2">
					<h2 className="text-xl font-semibold">暂无可用智能体</h2>
					<p className="text-muted-foreground text-sm">
						与AI沟通一下吧
					</p>
				</div>
			</div>

			{/* 为移动端底部添加额外空白 */}
			<div className="h-20 md:hidden"></div>
		</div>
	)
}
