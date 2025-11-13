/** @format */

"use client"

import { PauseCircle } from "lucide-react"

interface SystemMessageProps {
	content: string
}

export function SystemMessage({ content }: SystemMessageProps) {
	return (
		<div className='inline-flex items-center gap-1.5 rounded-md border border-border/60 bg-muted/40 px-2 py-1 text-xs text-muted-foreground'>
			<PauseCircle className='h-3.5 w-3.5 text-amber-500' aria-hidden='true' />
			<span>{content}</span>
		</div>
	)
}
