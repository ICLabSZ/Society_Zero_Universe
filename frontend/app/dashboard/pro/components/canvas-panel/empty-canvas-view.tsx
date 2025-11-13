/** @format */

"use client"

export function EmptyCanvasView() {
	return (
		<div className="h-full w-full flex items-center justify-center dot-pattern-background">
			<div className="text-center space-y-2">
				<p className="text-sm text-muted-foreground">
					从左侧选择功能，或与智能体对话开始工作
				</p>
			</div>
		</div>
	)
}
