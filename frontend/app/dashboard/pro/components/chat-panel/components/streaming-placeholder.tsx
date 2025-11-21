/** @format */

"use client"

import { Loader2 } from "lucide-react"

export function StreamingPlaceholder() {
	return (
		<div className='flex items-center gap-2 text-sm text-muted-foreground'>
			<Loader2 className='h-3.5 w-3.5 animate-spin text-primary' />
			<span>AI 正在生成内容...</span>
		</div>
	)
}

